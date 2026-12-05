// Release calls (data.js): numbers out at the same moment get one call per market, none when they point opposite ways.
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "data.js"), "utf8");
const m = { exports: {} };
new Function("module", "exports", "require", "process", src + "\n;module.exports.__t = { relMoments, relCallsToLog, _relLogged };")(m, m.exports, (p) => require(p.startsWith(".") ? path.join(root, p) : p), { ...process, env: {} });
const { relMoments, relCallsToLog, _relLogged } = m.exports.__t;

const t = Date.now() - 20 * 6e4;
const since = [{ label: "NQ", from: 27200, now: 27250, change: 50 }, { label: "Bitcoin", from: 52000, now: 52100, change: 100 }, { label: "EUR/USD", from: 1.084, now: 1.085, change: 0.001 }];
const ev = (title, dir, extra = {}) => ({ key: `USD|${title}|${t}`, title, name: title, country: "USD", impact: "High", time: t, released: true, dir, actual: "1", forecast: "2", since, ...extra });

test("the Dec 4 jobs report: payrolls and the unemployment rate disagreed, so no call for any market", () => {
  _relLogged.clear();
  // weak payrolls ("down" = below forecast) and a lower unemployment rate ("down" = below forecast, which is the stronger side)
  const out = [ev("Non-Farm Employment Change", "down"), ev("Unemployment Rate", "down")];
  const mo = relMoments(out);
  assert.equal(mo.length, 1, "one moment");
  assert.equal(mo[0].lead.title, "Non-Farm Employment Change", "payrolls lead");
  assert.ok(Object.values(mo[0].mk).some((x) => x.conflict), "the parts point different ways");
  const rows = relCallsToLog(out);
  assert.ok(rows.every((r) => !mo[0].mk[r.market].conflict), "no call for a market whose parts disagree");
});

test("parts that agree make one call per market, on the lead release, priced at the moment of the call", () => {
  _relLogged.clear();
  const out = [ev("Non-Farm Employment Change", "up"), ev("Unemployment Rate", "down")]; // strong payrolls, lower unemployment: both strong
  const rows = relCallsToLog(out);
  const byMk = {}; rows.forEach((r) => { byMk[r.market] = (byMk[r.market] || 0) + 1; });
  assert.ok(Object.values(byMk).every((n) => n === 1), "never two calls for one market");
  assert.ok(rows.length >= 1);
  assert.ok(rows.every((r) => /Non-Farm/.test(r.title) && /with 1 more/.test(r.title)));
  const nq = rows.find((r) => r.market === "NQ"); if (nq) assert.equal(nq.price, 27250, "price when the call is made");
});

test("a release on its own is unchanged: one call per market", () => {
  _relLogged.clear();
  const rows = relCallsToLog([ev("CPI m/m", "up")]);
  assert.ok(rows.length >= 1 && new Set(rows.map((r) => r.market)).size === rows.length);
});
