// Release replay: how markets moved the last several times a release came out. Facts about the past, never a call.
// Rules (tests/replay.test.js checks each one):
// 1. Past release dates come from the official FRED release calendar (times there are US Central; we use New York
//    time). Fed decisions come from the Fed's published meeting schedule (2:00 PM New York time).
// 2. A past release counts only if it is in the past and on a weekday.
// 3. The number that came out (and what was expected) comes from that day's Nasdaq economic calendar, matched by
//    country, time (within 5 minutes) and the closest name. If nothing matches well enough, the surprise is left blank.
// 4. A price path starts at the price when the release came out: the close of the last bar that ended at or before
//    the release time. No bar from before a gap of over 30 minutes is used.
// 5. Moves are measured at fixed times after the release (15 minutes and 1 hour on 5-minute bars, the session close on
//    hourly bars), plus the biggest move up and down inside the first hour.
"use strict";

// rule 1: event title (our calendar's wording) -> FRED release id, or the Fed's schedule
const KINDS = [
  { re: /\bcore pce\b|\bpce\b|personal (income|spending)/i, rid: 54, kind: "pce", name: "PCE inflation", many: "PCE inflation reports" },
  { re: /\bcore cpi\b|\bcpi\b|consumer price/i, rid: 10, kind: "cpi", name: "CPI", many: "CPI reports" },
  { re: /\bcore ppi\b|\bppi\b|producer price/i, rid: 46, kind: "ppi", name: "PPI", many: "PPI reports" },
  { re: /non-?farm|payroll|unemployment rate|average hourly earnings|employment change/i, rid: 50, kind: "jobs", name: "Jobs report", many: "jobs reports" },
  { re: /unemployment claims|jobless claims|initial claims/i, rid: 180, kind: "claims", name: "Jobless claims", many: "weekly jobless claims reports" },
  { re: /\bretail sales\b/i, rid: 9, kind: "retail", name: "Retail sales", many: "retail sales reports" },
  { re: /\bgdp\b|gross domestic/i, rid: 53, kind: "gdp", name: "GDP", many: "GDP reports" },
  { re: /jolts|job openings/i, rid: 192, kind: "jolts", name: "Job openings (JOLTS)", many: "job openings reports" },
  { re: /federal funds rate|fomc statement|fed interest rate|rate decision/i, fed: true, kind: "fed", name: "Fed decision", many: "Fed decisions" }
];
function kindOf(title, country) {
  if (country && country !== "USD") return null;
  return KINDS.find((k) => k.re.test(String(title || ""))) || null;
}

// Fed decision days (statement at 2:00 PM New York time), from the Fed's published schedule
const FOMC = ["2025-01-29", "2025-03-19", "2025-05-07", "2025-06-18", "2025-07-30", "2025-09-17", "2025-10-29", "2025-12-10",
  "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09"];

const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12 };
// The FRED calendar page as text -> [{ date: "2026-01-13", mins: 510 }] in New York time (Central + 1 hour)
function parseFredCalendar(html) {
  const text = String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const out = [], re = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+([A-Z][a-z]+)\s+(\d{1,2}),\s+(\d{4})(?:(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+[A-Z][a-z]+\s+\d).){0,160}?(\d{1,2}):(\d{2})\s*([ap])\.?m/gi;
  let m;
  while ((m = re.exec(text))) {
    const mo = MONTHS[m[2]]; if (!mo) continue;
    let h = +m[5] % 12; if (/p/i.test(m[7])) h += 12;
    out.push({ date: `${m[4]}-${String(mo).padStart(2, "0")}-${String(+m[3]).padStart(2, "0")}`, mins: h * 60 + +m[6] + 60 });
  }
  const seen = new Set();
  return out.filter((x) => !seen.has(x.date) && seen.add(x.date)).sort((a, b) => a.date < b.date ? -1 : 1);
}

// rule 2
function pastDates(list, todayDate, nowMins, n) {
  return list.filter((x) => {
    const dow = new Date(x.date + "T12:00:00Z").getUTCDay();
    if (dow === 0 || dow === 6) return false;
    return x.date < todayDate || (x.date === todayDate && x.mins + 5 <= nowMins);
  }).slice(-n);
}

// Nasdaq's calendar gives times in fixed US winter time (UTC-5) all year, so in summer they read an hour early
// (an 8:30 AM CPI shows as 07:30). This turns its "hh:mm" on a date into New York minutes after midnight.
function nqMins(date, hhmm) {
  const [hh, mm] = String(hhmm || "").split(":").map(Number);
  if (!/^\d{1,2}:\d{2}$/.test(String(hhmm || "").trim()) || isNaN(hh) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
  const [y, m, d] = date.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d, hh + 5, mm || 0);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return +p.hour * 60 + +p.minute;
}

// rule 3: the closest name among that day's rows for the same country, within 5 minutes
const words = (s) => String(s || "").toLowerCase().replace(/federal funds rate|fed interest rate decision/g, "fed rate decision").replace(/unemployment claims/g, "initial jobless claims").replace(/non-?farm/g, "nonfarm").replace(/payrolls?/g, "nonfarm").replace(/employment change/g, "nonfarm").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !["the", "of", "and", "us", "s", "sa"].includes(w));
function pickRow(rows, title, mins) {
  const want = new Set(words(title));
  const wantMm = /m\/m|mom/i.test(title), wantYy = /y\/y|yoy/i.test(title);
  let best = null, bestScore = 0;
  (rows || []).forEach((r) => {
    if (r.ccy !== "USD" || r.mins == null || Math.abs(r.mins - mins) > 5) return;
    const w = words(r.name), hit = w.filter((x) => want.has(x)).length;
    if (!hit) return;
    let score = hit / Math.max(want.size, 1);
    if (/\bcore\b/i.test(r.name) !== /\bcore\b/i.test(title)) score -= 0.5;
    if (/continuing/i.test(r.name) && !/continuing/i.test(title)) score -= 0.5;
    if (/index|n\.s\.a|cleveland|government|private|manufacturing|4-week/i.test(r.name) && !/index|n\.s\.a/i.test(title)) score -= 0.3;
    if (wantMm && /y\/y|yoy/i.test(r.name)) score -= 0.4;
    if (wantYy && /m\/m|mom/i.test(r.name)) score -= 0.4;
    if (numOf(r.actual) != null) score += 0.01; // a row with a number beats a same-named one without
    if (score > bestScore) { best = r; bestScore = score; }
  });
  return bestScore >= 0.5 ? best : null;
}
const numOf = (v) => { const m = String(v || "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
// "hot" = came in above what was expected, "cool" = below, "inline" = the same. Jobless claims run backwards (more claims = weaker).
function surpriseOf(row, kind) {
  if (!row) return null;
  const a = numOf(row.actual), c = numOf(row.consensus);
  if (a == null || c == null) return null;
  if (a === c) return "inline";
  const above = a > c;
  return kind === "claims" || /unemployment rate/i.test(row.name) ? (above ? "cool" : "hot") : (above ? "hot" : "cool");
}

// rule 4 and 5: bars [{ t, o, h, l, c }] (t = bar start), bar length in ms
function pathAt(bars, t, barMs, { before = 30 * 6e4, after = 120 * 6e4 } = {}) {
  if (!bars || bars.length < 3) return null;
  let i0 = -1;
  for (let i = 0; i < bars.length; i++) { if (bars[i].t + barMs <= t) i0 = i; else break; }
  if (i0 < 0) return null;
  const base = bars[i0];
  if (t - (base.t + barMs) > 30 * 6e4) return null; // a gap in the feed right before the release
  const p0 = base.c;
  const pts = bars.filter((b) => b.t + barMs > t - before && b.t + barMs <= t + after).map((b) => [Math.round((b.t + barMs - t) / 6e4), +((b.c - p0) / p0 * 100).toFixed(4)]);
  const after1h = bars.filter((b) => b.t + barMs > t && b.t + barMs <= t + 60 * 6e4);
  if (!after1h.length) return null;
  const at = (min) => { const b = bars.filter((x) => x.t + barMs <= t + min * 6e4 && x.t + barMs > t); const last = b[b.length - 1]; return last ? +((last.c - p0) / p0 * 100).toFixed(3) : null; };
  const hi = Math.max(...after1h.map((b) => b.h)), lo = Math.min(...after1h.map((b) => b.l));
  return { p0, pts: [[0, 0], ...pts.filter((p) => p[0] !== 0)].sort((a, b) => a[0] - b[0]), m15: at(15), m60: at(60), m120: at(120), up: +((hi - p0) / p0 * 100).toFixed(3), down: +((lo - p0) / p0 * 100).toFixed(3) };
}

// Plainly where the number landed against the forecast (what readers see; no "good or bad" judgment)
function vsOf(row) {
  if (!row) return null;
  const a = numOf(row.actual), c = numOf(row.consensus);
  if (a == null || c == null) return null;
  return a > c ? "above" : a < c ? "below" : "same";
}

// A plain-words summary of the history (facts only)
function summarize(releases, mk, name, label) {
  const done = releases.filter((r) => r.mk[mk] && r.mk[mk].m60 != null);
  if (done.length < 2) return null;
  const up = done.filter((r) => r.mk[mk].m60 > 0).length, down = done.filter((r) => r.mk[mk].m60 < 0).length;
  const avg = done.reduce((s, r) => s + Math.abs(r.mk[mk].m60), 0) / done.length;
  const big = done.reduce((s, r) => s + Math.max(Math.abs(r.mk[mk].up), Math.abs(r.mk[mk].down)), 0) / done.length;
  const hot = done.filter((r) => r.vs === "above"), cool = done.filter((r) => r.vs === "below");
  const lean = (list) => { const u = list.filter((r) => r.mk[mk].m60 > 0).length; return `${label} rose ${u} of ${list.length} times`; };
  const times = (n) => n === 1 ? "once" : `${n} times`;
  const parts = [`Over the last ${done.length} ${name}, ${label} was higher an hour later ${times(up)} and lower ${times(down)}, moving ${avg.toFixed(2)}% on average (and up to ${big.toFixed(2)}% at some point inside the hour).`];
  if (hot.length >= 2) parts.push(`When it came in above forecast, ${lean(hot)}.`);
  if (cool.length >= 2) parts.push(`When it came in below forecast, ${lean(cool)}.`);
  return parts.join(" ");
}

module.exports = { vsOf, nqMins, KINDS, FOMC, kindOf, parseFredCalendar, pastDates, pickRow, surpriseOf, pathAt, summarize, numOf };
