// Watchdog: what the admins get warned about on Telegram (tests/watch.test.js checks each rule).
// 1. Any kind of call that's right under 60% over enough graded results (the site's own accuracy check).
// 2. Live read records stop being saved (Bitcoin trades all week, so a read is saved at least every 5 minutes).
// 3. A big US or euro-area release came out with a clear beat or miss, and no release call was saved for it.
// 4. The site's data can't be reached.
// Each warning goes out at most once a day (the key + date is saved, so a restart doesn't repeat it).
"use strict";

const PCT = (x) => Math.round(x * 100) + "%";

function watchProblems({ guard, guardFailed = 0, pulseLast = null, rel = [], now = Date.now() }) {
  const out = [];
  if (guardFailed >= 2) out.push({ key: "site", text: "The site’s data couldn’t be reached twice in a row. Check the-open-one.vercel.app and Vercel." });
  if (guard && Array.isArray(guard.checks)) {
    const min = guard.rule && guard.rule.min || 20;
    guard.checks.forEach((c) => {
      if (c.ok || !c.n) return;
      if (c.area === "Live read" && c.n < min) return; // still proving itself, already hidden
      out.push({ key: `acc:${c.area}:${c.market}`, text: `${c.area} for ${c.market} is right ${c.right} of ${c.n} times (${PCT(c.rate)}), under the 60% bar.${c.area === "Live read" ? " Its leans are hidden until it recovers." : ""}` });
    });
  }
  if (pulseLast != null && now - pulseLast > 20 * 6e4) out.push({ key: "pulse", text: `Live read records stopped saving ${Math.round((now - pulseLast) / 6e4)} minutes ago. Check the 5-minute schedule in Supabase and the site.` });
  rel.forEach((r) => {
    if (!r.released || (r.dir !== "up" && r.dir !== "down") || r.mins < 35 || r.mins > 180 || r.saved) return;
    out.push({ key: "rel:" + r.key, text: `No release call was saved for ${r.title || r.key} (${r.actual} vs ${r.forecast}). The site said: ${r.log || "nothing"}.` });
  });
  return out;
}

module.exports = { watchProblems };
