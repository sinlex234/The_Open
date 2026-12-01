// Accuracy guard + watchdog rules (worker/watch.js and the guard in data.js).
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const WD = require("../worker/watch.js");

// load data.js with a few inner functions exposed
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "data.js"), "utf8");
const m = { exports: {} };
new Function("module", "exports", "require", "process", src + "\n;module.exports.__t = { leanEpisodes, GUARD, PULSE_MIN };")(m, m.exports, (p) => require(p.startsWith(".") ? path.join(root, p) : p), { ...process, env: {} });
const D = m.exports.__t;

const NOW = Date.parse("2026-11-30T15:00:00Z");
const guard = (checks) => ({ rule: { rate: 0.6, min: 20, days: 30 }, checks });

test("guard: the bar is 60% over 20+ graded leans, and weak leans (under 0.45) aren't leans", () => {
  assert.equal(D.GUARD.rate, 0.6);
  assert.equal(D.GUARD.min, 20);
  assert.equal(D.PULSE_MIN, 0.45);
});

test("guard: a lean held across back-to-back reads counts once; a flip or a 15+ minute gap starts a new one", () => {
  const t = (min) => NOW + min * 6e4;
  const rows = [
    { market: "NQ", slot: t(0), lean: "up" }, { market: "NQ", slot: t(5), lean: "up" }, { market: "NQ", slot: t(10), lean: "up" },
    { market: "NQ", slot: t(15), lean: "down" },
    { market: "NQ", slot: t(40), lean: "down" },
    { market: "BTC", slot: t(5), lean: "up" }, { market: "NQ", slot: t(20), lean: "none" }
  ];
  const e = D.leanEpisodes(rows);
  assert.equal(e.filter((x) => x.market === "NQ").length, 3);
  assert.equal(e.filter((x) => x.market === "BTC").length, 1);
  assert.equal(e[0].slot, t(0), "graded from its first read");
});

test("watchdog: anything under 60% with enough results is flagged; a live read still proving itself isn't", () => {
  const p = WD.watchProblems({ guard: guard([
    { area: "Live read", market: "NQ", right: 26, n: 57, rate: 0.456, ok: false },
    { area: "Live read", market: "Bitcoin", right: 5, n: 9, rate: 0.55, ok: false },
    { area: "Live read", market: "EUR/USD", right: 24, n: 38, rate: 0.63, ok: true },
    { area: "Story calls (1 hour)", market: "EUR/USD", right: 5, n: 16, rate: 0.31, ok: false }
  ]), now: NOW });
  assert.deepEqual(p.map((x) => x.key), ["acc:Live read:NQ", "acc:Story calls (1 hour):EUR/USD"]);
  assert.match(p[0].text, /26 of 57 times \(46%\)/);
});

test("watchdog: records that stop saving and a release with no saved call are flagged", () => {
  const p = WD.watchProblems({ guard: guard([]), pulseLast: NOW - 30 * 6e4, now: NOW, rel: [
    { key: "USD|CPI m/m|1", title: "CPI m/m", released: true, dir: "up", actual: "0.5%", forecast: "0.3%", mins: 40, saved: false, log: "none" },
    { key: "USD|PPI m/m|2", released: true, dir: "up", mins: 40, saved: true },
    { key: "USD|GDP|3", released: true, dir: "inline", mins: 40 },
    { key: "USD|ISM|4", released: true, dir: "down", mins: 10 }
  ] });
  assert.deepEqual(p.map((x) => x.key), ["pulse", "rel:USD|CPI m/m|1"]);
  assert.deepEqual(WD.watchProblems({ guard: guard([]), pulseLast: NOW - 6 * 6e4, now: NOW }), []);
});

test("watchdog: the site being unreachable twice in a row is flagged", () => {
  assert.equal(WD.watchProblems({ guard: null, guardFailed: 1, now: NOW }).length, 0);
  assert.equal(WD.watchProblems({ guard: null, guardFailed: 2, now: NOW })[0].key, "site");
});
