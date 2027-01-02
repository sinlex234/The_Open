// Layout check: every page, at phone, tablet, laptop and big-monitor widths, must load without script errors and fit the screen.
// Fails if the page scrolls sideways, if a button or tab is cut off, if content is clipped by a box
// that doesn't show it can scroll, if boxes in the same row or grid overlap each other, or if a box spills out of
// the column it sits in. Every tab on a page is opened in turn and every "show more" section is expanded, so hidden
// panels are checked too (Dec 4: the memecoin cards sat in a tab this check never opened, and spilled over the chart).
// Uses sample data (tests/harness), so it needs no network.
// Run: node tests/layout.check.mjs   (needs Playwright: npm i -D playwright && npx playwright install chromium)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, webkit } = require("playwright");
import { AUDIT, GAPS, SCROLLERS } from "./audit.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const PORT = +(process.env.LAYOUT_PORT || 3411), BASE = `http://127.0.0.1:${PORT}`;
const PAGES = ["/", "/news", "/markets", "/heatmaps", "/futures", "/forex", "/crypto", "/memecoins", "/options", "/calendar", "/glossary"]; // /scorecard is admins only (readers get "Page not found")
// Screens, in three sets (GitHub runs each set as its own job, side by side):
//  main:   phones, tablet, laptops and big monitors (Chrome's engine)
//  extra:  phones held sideways, browser zoom at 125/150/200%, and phones with the system text size turned up
//  safari: iPhone, iPad and a Mac laptop in Safari's engine (WebKit), which lays some things out differently
// Dec 7: Alex asked that every update fits every device, not just the eight widths.
const SETS = {
  main: [[360, 740], [390, 844], [768, 1024], [1024, 768], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]].map(([w, h]) => ({ w, h, name: `${w}px` })),
  extra: [
    { w: 844, h: 390, name: "iPhone sideways", mobile: true },
    { w: 740, h: 360, name: "Android phone sideways", mobile: true },
    { w: 1093, h: 614, zoom: 1.25, name: "1366px laptop zoomed to 125%" },
    { w: 1280, h: 720, zoom: 1.5, name: "1920px monitor zoomed to 150%" },
    { w: 683, h: 384, zoom: 2, name: "1366px laptop zoomed to 200%" },
    { w: 390, h: 844, text: 1.3, name: "iPhone with larger text (130%)", mobile: true },
    { w: 360, h: 740, text: 1.3, name: "Android phone with larger text (130%)", mobile: true },
  ],
  safari: [
    { w: 390, h: 844, engine: "webkit", mobile: true, name: "iPhone (Safari)" },
    { w: 768, h: 1024, engine: "webkit", mobile: true, name: "iPad (Safari)" },
    { w: 1440, h: 900, engine: "webkit", name: "Mac laptop (Safari)" },
  ],
};
const SET = process.env.LAYOUT_SET || "main";
if (SET !== "all" && !SETS[SET]) { console.log(`Unknown LAYOUT_SET "${SET}" (main, extra, safari or all)`); process.exit(1); }
const WIDTHS = SET === "all" ? [...SETS.main, ...SETS.extra, ...SETS.safari] : SETS[SET];
// to re-check a few pages or sizes quickly: LAYOUT_PAGES=/forex,/calendar LAYOUT_WIDTHS=1024,1366 node tests/layout.check.mjs
if (process.env.LAYOUT_PAGES) PAGES.splice(0, PAGES.length, ...process.env.LAYOUT_PAGES.split(","));
if (process.env.LAYOUT_WIDTHS) { const ws = process.env.LAYOUT_WIDTHS.split(",").map(Number); WIDTHS.splice(0, WIDTHS.length, ...WIDTHS.filter(({ w }) => ws.includes(w))); }
const MOCK = readFileSync(path.join(here, "harness/mock-supabase.js"), "utf8");
// a signed-in reader who trades everything, with lots of strategies, so every chip row is as full as it gets
const ans = { v: 2, done: true, markets: ["futures", "options", "forex", "crypto", "memes", "stocks"], "futures.strategy": ["ict", "pa", "orderflow", "news"], "forex.strategy": ["ict", "carry"], "crypto.strategy": ["swing", "perps"], "memes.strategy": ["launches", "trending"], "futures.assets": ["NQ", "ES", "GC"], "forex.assets": ["EURUSD", "GBPUSD", "USDJPY"], "crypto.assets": ["BTC", "ETH", "SOL"], level: "pro" };
const db = { users: [], profiles: [], open: [{ user_id: "u1", answers: ans }] };
const seed = `localStorage.setItem('__mocksess',JSON.stringify({user:{id:'u1',email:'t@x.com',user_metadata:{full_name:'Alex'}}}));localStorage.setItem('__mockdb',${JSON.stringify(JSON.stringify(db))});`;

const server = spawn(process.execPath, [path.join(here, "harness/server.mjs"), root, String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok) => server.stdout.on("data", (d) => /test server/.test(String(d)) && ok()));
const problems = [], browsers = {};
const browserFor = async (engine) => {
  if (browsers[engine] !== undefined) return browsers[engine];
  try { browsers[engine] = await (engine === "webkit" ? webkit : chromium).launch(); }
  catch (e) {
    // Safari's engine is installed on GitHub; on a machine without it, say so instead of passing quietly
    if (process.env.CI) throw e;
    console.log(`Skipping ${engine} screens here: ${String(e.message).split("\n")[0]}`); browsers[engine] = null;
  }
  return browsers[engine];
};
try {
  for (const S of WIDTHS) {
    const { w, h, name } = S;
    const browser = await browserFor(S.engine || "chromium"); if (!browser) continue;
    // zoom = the browser's zoom setting: the page gets a narrower layout drawn with bigger pixels
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: S.zoom || (S.mobile ? 2 : 1), isMobile: !!S.mobile, hasTouch: !!S.mobile });
    await ctx.addInitScript(seed);
    // larger text = the phone's text-size setting, which makes every rem bigger
    if (S.text) await ctx.addInitScript((t) => document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = `${t * 100}%`; }), S.text);
    // a wide test font everywhere (here and on GitHub), so results match and anything that fits also fits the site's narrower font
    await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = ':root{--sans:"DejaVu Sans",sans-serif!important;--mono:"DejaVu Sans Mono",monospace!important}'; document.head.append(st); }));
    await ctx.route("**/*", (r) => r.request().url().includes("supabase-js") ? r.fulfill({ body: MOCK, contentType: "application/javascript" }) : r.request().url().startsWith(BASE) ? r.continue() : r.abort());
    const pg = await ctx.newPage();
    let errs = [];
    // any script error fails the check: a script that doesn't load leaves a blank page that "fits" any screen
    // Safari's engine reports the previous page's unfinished data requests as errors when the check moves to the next
    // page ("... due to access control checks"). That's the test leaving the page, not a site error; a page whose data
    // really fails to load is still caught by the "nearly empty" rule below.
    pg.on("pageerror", (e) => { const m = String(e.message || e); if (S.engine === "webkit" && /due to access control checks|Load failed$/.test(m)) return; errs.push(m.slice(0, 160)); });
    for (const p of PAGES) {
      errs = [];
      await pg.goto(BASE + p); await pg.waitForTimeout(4500);
      // with live data, judge the page only once it has finished loading (real feeds can take 20 s; half-loaded boxes aren't glitches)
      if (process.env.LIVE_DATA) await pg.waitForFunction(() => !document.getElementById("boot") && !document.querySelector("main .skel, main .ld"), null, { timeout: 45000 }).catch(() => {});
      else await pg.waitForFunction(() => !document.getElementById("boot") && !document.querySelector("main .ld"), null, { timeout: 25000 }).catch(() => {});
      // the page rises in for about a second after the loading screen goes
      await pg.waitForFunction(() => !document.documentElement.classList.contains("entering") && !document.querySelector("main.pg-in"), null, { timeout: 5000 }).catch(() => {});
      [...new Set(errs)].forEach((e) => problems.push(`${p} on ${name}: script error: ${e}`));
      // LAYOUT_SHOTS=dir saves what each screen actually drew (GitHub keeps them, so Safari's rendering can be looked at)
      if (process.env.LAYOUT_SHOTS) { const t0 = Date.now(); await pg.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 25000 }).catch(() => {}); await pg.waitForTimeout(1500); console.log(`loading screen on ${name} ${p}: gone after about ${((Date.now() - t0 + 4500 - 1500) / 1000).toFixed(1)} s`); }
      if (process.env.LAYOUT_SHOTS) { const fs = require("fs"); fs.mkdirSync(process.env.LAYOUT_SHOTS, { recursive: true }); await pg.screenshot({ path: `${process.env.LAYOUT_SHOTS}/${name.replace(/[^a-z0-9]+/gi, "-")}${p === "/" ? "-today" : p.replace(/[^a-z0-9]+/gi, "-")}.png` }).catch(() => {}); }
      const text = await pg.evaluate(() => (document.querySelector("main") || document.body).innerText.trim().length);
      if (text < 200) problems.push(`${p} on ${name}: page is nearly empty (${text} characters), so something didn't load`);
      // check the page as it opens, then with each tab open in turn (every "show more" section expanded)
      const tabCount = await pg.evaluate(() => { document.querySelectorAll("details").forEach((d) => { d.open = true; }); return [...document.querySelectorAll("main [role=tab]")].length; });
      const states = [null, ...Array.from({ length: tabCount }, (_, k) => k)];
      for (const k of states) {
        let label = "";
        if (k != null) {
          label = await pg.evaluate((k) => { const t = [...document.querySelectorAll("main [role=tab]")][k]; if (!t || !t.offsetParent) return null; t.click(); document.querySelectorAll("details").forEach((d) => { d.open = true; }); return (t.innerText || "").trim().slice(0, 30); }, k);
          if (label == null) continue;
          await pg.waitForTimeout(350);
          await pg.waitForFunction(() => ![...document.querySelectorAll("main .ld")].some((x) => x.offsetParent), null, { timeout: 5000 }).catch(() => {}); // a tab's boxes finish loading first
        }
        // Dec 13: boxes rise in when the site opens or a page changes; measure once they've settled (spinners and tickers loop forever, so they're skipped)
        await pg.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; }).map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 2500))])).catch(() => {});
        const found = process.env.ONLY_GAPS ? [] : await pg.evaluate(AUDIT, { SCROLLERS });
        if (w >= 1024) found.push(...await pg.evaluate(GAPS));
        found.forEach((f) => problems.push(`${p} on ${name}${label ? ` (tab "${label}")` : ""}: ${f}`));
      }

    }
    await ctx.close();
  }
} finally { for (const b of Object.values(browsers)) if (b) await b.close(); server.kill(); }
if (problems.length) { console.log(problems.join("\n")); console.log(`\n${problems.length} layout problem(s).`); process.exit(1); }
console.log(`Layout OK (${SET}): ${PAGES.length} pages on ${WIDTHS.length} screens fit: ${WIDTHS.map((s) => s.name).join(", ")}.`);
