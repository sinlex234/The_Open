// Release replay rules (replay.js)
const test = require("node:test");
const assert = require("node:assert");
const R = require("../replay.js");

test("rule 1: our calendar's titles map to the right FRED release; non-US releases have no replay", () => {
  assert.equal(R.kindOf("CPI m/m", "USD").rid, 10);
  assert.equal(R.kindOf("Core CPI m/m", "USD").rid, 10);
  assert.equal(R.kindOf("Core PCE Price Index m/m", "USD").rid, 54);
  assert.equal(R.kindOf("Non-Farm Employment Change", "USD").rid, 50);
  assert.equal(R.kindOf("Unemployment Claims", "USD").rid, 180);
  assert.equal(R.kindOf("Federal Funds Rate", "USD").fed, true);
  assert.equal(R.kindOf("CPI y/y", "EUR"), null);
  assert.equal(R.kindOf("Crude Oil Inventories", "USD"), null);
});

test("rule 1: the FRED calendar page is read in New York time (Central + 1 hour)", () => {
  const html = `<table><tr><td>Tuesday January 13, 2026 <span>Updated</span></td></tr><tr><td>7:30 am</td><td><a href="/release?rid=10">Consumer Price Index</a></td></tr>
    <tr><td>Friday February 13, 2026 Updated</td></tr><tr><td>7:30 am</td><td><a>Consumer Price Index</a></td></tr>
    <tr><td>Thursday January 22, 2026</td></tr><tr><td>9:00 am</td></tr><tr><td>Wednesday March 11, 2026</td></tr><tr><td>1:00 pm</td></tr></table>`;
  assert.deepEqual(R.parseFredCalendar(html), [
    { date: "2026-01-13", mins: 8 * 60 + 30 }, { date: "2026-01-22", mins: 10 * 60 }, { date: "2026-02-13", mins: 8 * 60 + 30 }, { date: "2026-03-11", mins: 14 * 60 }
  ]);
});

test("rule 2: only past weekday releases count, newest last", () => {
  const list = [{ date: "2026-11-07", mins: 510 }, { date: "2026-11-10", mins: 510 }, { date: "2026-12-03", mins: 510 }, { date: "2026-12-10", mins: 510 }];
  assert.deepEqual(R.pastDates(list, "2026-12-03", 500, 6).map((x) => x.date), ["2026-11-10"], "Saturday dropped, today's not out yet, next week's in the future");
  assert.deepEqual(R.pastDates(list, "2026-12-03", 520, 6).map((x) => x.date), ["2026-11-10", "2026-12-03"]);
});

test("rule 3: the right row is picked by country, time and name; surprises read the right way round", () => {
  const rows = [
    { name: "CPI (YoY)", ccy: "USD", mins: 510, actual: "3.1%", consensus: "3.0%" },
    { name: "CPI (MoM)", ccy: "USD", mins: 510, actual: "0.2%", consensus: "0.3%" },
    { name: "Core CPI (MoM)", ccy: "USD", mins: 510, actual: "0.3%", consensus: "0.3%" },
    { name: "CPI (MoM)", ccy: "EUR", mins: 300, actual: "0.5%", consensus: "0.1%" }
  ];
  assert.equal(R.pickRow(rows, "CPI m/m", 510).name, "CPI (MoM)");
  assert.equal(R.pickRow(rows, "Core CPI m/m", 511).name, "Core CPI (MoM)");
  assert.equal(R.pickRow(rows, "CPI m/m", 600), null, "wrong time");
  assert.equal(R.surpriseOf(R.pickRow(rows, "CPI m/m", 510), "cpi"), "cool");
  assert.equal(R.surpriseOf(R.pickRow(rows, "Core CPI m/m", 510), "cpi"), "inline");
  assert.equal(R.surpriseOf({ name: "Initial Jobless Claims", actual: "250K", consensus: "220K" }, "claims"), "cool", "more claims = weaker");
  const nfp = [{ name: "Nonfarm Payrolls", ccy: "USD", mins: 510, actual: "180K", consensus: "150K" }];
  assert.equal(R.surpriseOf(R.pickRow(nfp, "Non-Farm Employment Change", 510), "jobs"), "hot");
});

test("rules 4-5: the path starts at the last close before the release; moves at 15 minutes and 1 hour", () => {
  const t = Date.parse("2026-11-10T13:30:00Z"), m = 5 * 6e4;
  const bars = [];
  for (let i = -8; i < 24; i++) { const c = 100 + (i >= 0 ? i * 0.1 : 0); bars.push({ t: t + i * m, o: c, h: c + 0.05, l: c - 0.05, c }); }
  const p = R.pathAt(bars, t, m);
  assert.equal(p.p0, 100, "bar that ended exactly at the release");
  assert.equal(p.m15, +((100.2 - 100) / 100 * 100).toFixed(3), "3 bars after: the close of the bar ending at +15 min");
  assert.equal(p.m60, +((101.1 - 100) / 100 * 100).toFixed(3));
  assert.deepEqual(p.pts[0], [-25, 0], "starts 30 minutes before (the first bar that ends inside that window)");
  assert.ok(p.pts.some((x) => x[0] === 0 && x[1] === 0), "the release moment is 0%");
  assert.ok(p.up > p.m60 && p.down <= 0.05);
  const gap = bars.filter((b) => b.t < t - 40 * 6e4 || b.t >= t);
  assert.equal(R.pathAt(gap, t, m), null, "no bar right before the release");
});

test("summary: facts only, and only with 2+ reports", () => {
  const mk = (m60, s) => ({ vs: s === "hot" ? "above" : s === "cool" ? "below" : "same", mk: { NQ: { m60, up: Math.max(m60, 0.1), down: Math.min(m60, -0.1) } } });
  assert.equal(R.summarize([mk(0.4, "hot")], "NQ", "CPI reports", "NQ"), null);
  const s = R.summarize([mk(-0.5, "hot"), mk(-0.3, "hot"), mk(0.6, "cool"), mk(0.2, "cool")], "NQ", "CPI reports", "NQ");
  assert.match(s, /last 4 CPI reports, NQ was higher an hour later 2 times and lower 2 times/);
  assert.match(s, /above forecast, NQ rose 0 of 2 times/);
  assert.doesNotMatch(s, /will|likely/i);
});

test("Nasdaq times are fixed UTC-5: an hour early in summer, right in winter", () => {
  assert.equal(R.nqMins("2026-10-14", "07:30"), 8 * 60 + 30, "October (summer time): 07:30 on Nasdaq is 8:30 AM New York");
  assert.equal(R.nqMins("2026-11-10", "08:30"), 8 * 60 + 30, "November (winter time): no change");
  assert.equal(R.nqMins("2026-11-10", ""), null);
});

test("claims means initial claims, and the first of two same-named CPI rows (the monthly one) wins", () => {
  const rows = [{ name: "Continuing Jobless Claims", ccy: "USD", mins: 510, actual: "1,730K", consensus: "1,720K" }, { name: "Initial Jobless Claims", ccy: "USD", mins: 510, actual: "220K", consensus: "225K" }, { name: "Jobless Claims 4-Week Avg.", ccy: "USD", mins: 510, actual: "222K", consensus: "" }];
  assert.equal(R.pickRow(rows, "Unemployment Claims", 510).name, "Initial Jobless Claims");
  const cpi = [{ name: "CPI", ccy: "USD", mins: 510, actual: "0.6%", consensus: "0.6%" }, { name: "CPI", ccy: "USD", mins: 510, actual: "3.7%", consensus: "3.6%" }, { name: "CPI Index, n.s.a.", ccy: "USD", mins: 510, actual: "336.94", consensus: "336.65" }];
  assert.equal(R.pickRow(cpi, "CPI m/m", 510).actual, "0.6%");
});

test("where the number landed is plain: above, below or the same as forecast (claims too)", () => {
  assert.equal(R.vsOf({ actual: "181K", consensus: "192K" }), "below");
  assert.equal(R.vsOf({ actual: "0.4%", consensus: "0.3%" }), "above");
  assert.equal(R.vsOf({ actual: "3.75%", consensus: "3.75%" }), "same");
  assert.equal(R.pickRow([{ name: "FOMC Statement", ccy: "USD", mins: 840, actual: "", consensus: "" }, { name: "Fed Interest Rate Decision", ccy: "USD", mins: 840, actual: "4.00%", consensus: "4.00%" }], "Federal Funds Rate", 840).name, "Fed Interest Rate Decision");
});
