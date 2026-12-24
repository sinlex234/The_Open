// Live site health (Dec 12, part of the 24/7 monitor): every page and data feed on the real site answers,
// quickly, with real content and no error. Prints one line per problem; exits 1 if any.
// Usage: SITE=https://the-open-one.vercel.app node tests/live.health.mjs
const SITE = (process.env.SITE || "https://the-open-one.vercel.app").replace(/\/$/, "");
const PAGES = ["/", "/news", "/markets", "/heatmaps", "/futures", "/forex", "/crypto", "/memecoins", "/options", "/calendar", "/glossary"];
const FEEDS = [
  ["desk", "the Today briefing"], ["desk&focus=futures", "the Futures briefing"], ["desk&focus=crypto", "the Crypto briefing"],
  ["wire", "the News feed"], ["markets&section=futures", "Futures prices"], ["markets&section=forex", "Forex prices"], ["markets&section=options", "Options data"],
  ["world", "World markets"], ["calendar", "the calendar"], ["earnings", "earnings"], ["pulse", "the Live read"],
  ["memes", "memecoins"], ["movers", "movers"], ["timing", "session timing"], ["fedlive", "the Fed live room"],
];
const SLOW_PAGE = 4000, SLOW_FEED = 12000;
const problems = [];
const get = async (url, ms = 25000) => {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { "user-agent": "open-one-monitor" }, signal: AbortSignal.timeout(ms) });
    const text = await r.text();
    return { status: r.status, text, ms: Date.now() - t0 };
  } catch (e) { return { status: 0, text: String(e.message || e), ms: Date.now() - t0 }; }
};

for (const p of PAGES) {
  const r = await get(SITE + p);
  if (r.status !== 200) problems.push(`page ${p} answered ${r.status || "nothing"} (${r.text.slice(0, 80)})`);
  else if (!/<main|id="main"/.test(r.text)) problems.push(`page ${p} came back without the page body`);
  else if (r.ms > SLOW_PAGE) problems.push(`page ${p} took ${(r.ms / 1000).toFixed(1)} s to start loading`);
}
for (const [q, what] of FEEDS) {
  const r = await get(`${SITE}/api/data?fn=${q}`);
  let j = null; try { j = JSON.parse(r.text); } catch {}
  if (r.status !== 200) problems.push(`${what} feed answered ${r.status || "nothing"}${j && j.error ? `: ${String(j.error).slice(0, 100)}` : ""}`);
  else if (!j) problems.push(`${what} feed sent something that isn't data`);
  else if (j.error) problems.push(`${what} feed reports an error: ${String(j.error).slice(0, 100)}`);
  else if (r.ms > SLOW_FEED) problems.push(`${what} feed took ${(r.ms / 1000).toFixed(1)} s`);
  else if (/\bundefined\b|\bNaN\b|\[object Object\]/.test(r.text.replace(/"[a-z_]+":null/gi, ""))) problems.push(`${what} feed contains a broken value (undefined / NaN)`);
}
// Dec 20 (the Anthropic key went bad and nothing noticed): the Live read asks Claude every few minutes, so its status
// says whether the site's AI works at all (briefings, Explain this, Breakdowns, Ask the market, web lookups)
{
  const r = await get(`${SITE}/api/data?fn=pulse&x=${Date.now()}`);
  let j = null; try { j = JSON.parse(r.text); } catch {}
  const st = String(j && j.aiStatus || "");
  if (j && st && st !== "ok") {
    const fix = /x-api-key|authentication|invalid api key/i.test(st) ? " The Anthropic API key is no longer valid: Alex needs to make a new key at console.anthropic.com and put it in Vercel (ANTHROPIC_API_KEY, then Redeploy) and Railway."
      : /credit|balance|billing/i.test(st) ? " The Anthropic account is out of credits: Alex needs to top up at console.anthropic.com."
      : /usage limit|spend(ing)? limit/i.test(st) ? ` The Anthropic account hit the monthly spending limit Alex set${(st.match(/regain access on (\S+)/i) || [])[1] ? ` (it comes back by itself on ${st.match(/regain access on (\S+)/i)[1]})` : ""}: to bring it back sooner, Alex needs to raise the limit at console.anthropic.com (Settings, Limits).`
      : st === "no key" ? " There is no Anthropic API key set in Vercel." : "";
    problems.push(`the site's AI isn't working (Live read says: ${st.slice(0, 120)}).${fix}`);
  }
}
if (problems.length) { console.log(`Live site problems (${problems.length}):`); problems.forEach((p) => console.log("- " + p)); process.exit(1); }
console.log(`Live site OK: ${PAGES.length} pages and ${FEEDS.length} feeds answered.`);
