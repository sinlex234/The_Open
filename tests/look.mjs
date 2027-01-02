// The twice-daily look (Jan 2, Alex: "add a bug check like there is in Ecce"). The hourly scan only runs rules; this one
// also takes pictures, so Claude can look at every screen the way Alex does on his phone and laptop.
// For each screen size it opens every page as a signed-in reader, scrolls through it one screen at a time, opens every
// tab, and (DEEP=1) taps the buttons that open something: a story, "What happened last time", "Explain this", a market
// term, a fold, a calendar event, the search, the alerts and the account menu. Every one of those screens is saved as
// a picture, checked with the same layout rules as the hourly scan (audit.mjs), and put on contact sheets to look at.
// It also times how long each page took to show and to fill.
//
// Usage: OUT=/tmp/look LOOK_SCREENS=phone,laptop DEEP=1 node tests/look.mjs
//   LIVE_DATA=https://the-open-one.vercel.app  today's real data (the AI write-ups are made from sample data, so a look costs nothing)
//   LOOK_PAGES=/,/futures  only some pages
//   Screens: phone (390), small (360), laptop (1366), monitor (1920), safari (iPhone in Safari's engine), sideways (844x390)
// Writes OUT/report.txt (problems + load times) and OUT/<screen>/sheet-NN.jpg (the pictures, 8 phone or 4 laptop screens each).
import { spawn } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";
import { AUDIT, GAPS, SCROLLERS } from "./audit.mjs";
const require = createRequire(import.meta.url);
const { chromium, webkit } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const OUT = path.resolve(process.env.OUT || "/tmp/look"), DEEP = !!process.env.DEEP;
const PORT = +(process.env.LOOK_PORT || 3471), BASE = `http://127.0.0.1:${PORT}`;
const PAGES = (process.env.LOOK_PAGES || "/,/news,/markets,/heatmaps,/futures,/forex,/crypto,/memecoins,/options,/calendar,/glossary").split(",");
const SCREENS = {
  phone: { w: 390, h: 844, mobile: true, cols: 4 },
  small: { w: 360, h: 740, mobile: true, cols: 4 },
  safari: { w: 390, h: 844, mobile: true, engine: "webkit", cols: 4 },
  sideways: { w: 844, h: 390, mobile: true, cols: 2 },
  laptop: { w: 1366, h: 768, cols: 2 },
  monitor: { w: 1920, h: 1080, cols: 2 },
};
const WANT = (process.env.LOOK_SCREENS || "phone,laptop").split(",").filter((s) => SCREENS[s]);
const MAX_SCROLLS = +(process.env.LOOK_SCROLLS || 8);
// Buttons that open something, and how many of each to tap on a page
const TAPS = [
  [".st-card[data-sid]", 2, "story"], ["[data-rhbox], .rh-btn", 1, "last time"], [".wi-x", 1, "explain"], [".gl-t", 1, "term"],
  ["main details > summary", 2, "fold"], [".th-item", 1, "developing story"], [".ff-row[data-k]", 1, "calendar event"],
  [".air-btn, .ai-read", 1, "breakdown"], ["#qsBtn", 1, "search"], ["#bellBtn", 1, "alerts"], ["#acctBtn", 1, "account"],
];
const MOCK = fs.readFileSync(path.join(here, "harness/mock-supabase.js"), "utf8");
const ans = { v: 2, done: true, markets: ["futures", "options", "forex", "crypto", "memes", "stocks"], "futures.strategy": ["ict", "pa", "orderflow", "news"], "forex.strategy": ["ict", "carry"], "crypto.strategy": ["swing", "perps"], "memes.strategy": ["launches", "trending"], "futures.assets": ["NQ", "ES", "GC"], "forex.assets": ["EURUSD", "GBPUSD", "USDJPY"], "crypto.assets": ["BTC", "ETH", "SOL"], level: "pro" };
const db = { users: [], profiles: [], open: [{ user_id: "u1", answers: ans }] };
const seed = `localStorage.setItem('__mocksess',JSON.stringify({user:{id:'u1',email:'t@x.com',user_metadata:{full_name:'Alex'}}}));localStorage.setItem('__mockdb',${JSON.stringify(JSON.stringify(db))});`;

fs.mkdirSync(OUT, { recursive: true });
const env = { ...process.env, LIVE_LOCAL: "explain,bg,rhyme" };
const server = spawn(process.execPath, [path.join(here, "harness/server.mjs"), root, String(PORT)], { stdio: ["ignore", "pipe", "inherit"], env });
await new Promise((ok) => server.stdout.on("data", (d) => /test server/.test(String(d)) && ok()));
const report = [], problems = [], times = [];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
const settle = (pg) => pg.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => { const t = a.effect && a.effect.getComputedTiming(); return t && t.iterations !== Infinity; }).map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 2500))])).catch(() => {});
const loaded = (pg, ms = 15000) => pg.waitForFunction(() => ![...document.querySelectorAll("main .ld, .modal .ld, [role=dialog] .ld")].some((x) => x.offsetParent), null, { timeout: ms, polling: 150 }).catch(() => {});
const browsers = {};
try {
  for (const sname of WANT) {
    const S = SCREENS[sname], dir = path.join(OUT, sname), shots = [];
    fs.mkdirSync(dir, { recursive: true });
    const engine = S.engine || "chromium";
    if (!browsers[engine]) browsers[engine] = await (engine === "webkit" ? webkit : chromium).launch().catch((e) => { report.push(`(${sname}: couldn't start ${engine}: ${String(e.message).split("\n")[0]})`); return null; });
    if (!browsers[engine]) continue;
    const ctx = await browsers[engine].newContext({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: 1, isMobile: !!S.mobile, hasTouch: !!S.mobile });
    await ctx.addInitScript(seed);
    await ctx.route("**/*", (r) => { const u = r.request().url(); return u.includes("supabase-js") ? r.fulfill({ body: MOCK, contentType: "application/javascript" }) : u.startsWith(BASE) || /fonts\.(googleapis|gstatic)\.com/.test(u) ? r.continue() : r.abort(); });
    const pg = await ctx.newPage();
    let errs = [];
    pg.on("pageerror", (e) => { const m = String(e.message || e); if (engine === "webkit" && /access control checks|Load failed$/.test(m)) return; errs.push(m.slice(0, 160)); });
    const shoot = async (name, label) => { const f = path.join(dir, `${String(shots.length).padStart(3, "0")}-${slug(name)}.png`); await pg.screenshot({ path: f }).catch(() => {}); if (fs.existsSync(f)) shots.push({ f, label }); };
    const audit = async (where) => { const found = await pg.evaluate(AUDIT, { SCROLLERS }).catch((e) => [`the check itself failed: ${String(e.message).slice(0, 80)}`]); if (S.w >= 1024) found.push(...await pg.evaluate(GAPS).catch(() => [])); found.forEach((f) => problems.push(`${where} on ${sname}: ${f}`)); };
    for (const p of PAGES) {
      errs = [];
      const pname = p === "/" ? "Today" : p.slice(1);
      const t0 = Date.now();
      await pg.goto(BASE + p).catch(() => {});
      const shown = await pg.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 30000, polling: 100 }).then(() => (Date.now() - t0) / 1000, () => 99);
      await loaded(pg, 40000);
      const filled = (Date.now() - t0) / 1000;
      await pg.waitForFunction(() => !document.documentElement.classList.contains("entering") && !document.querySelector("main.pg-in"), null, { timeout: 5000 }).catch(() => {});
      await settle(pg);
      times.push(`${pname} on ${sname}: showed after ${shown.toFixed(1)} s, filled after ${filled.toFixed(1)} s`);
      // the page, a screen at a time
      const H = await pg.evaluate(() => document.documentElement.scrollHeight), step = Math.round(S.h * 0.9), n = Math.min(MAX_SCROLLS, Math.max(1, Math.ceil((H - S.h) / step) + 1));
      for (let k = 0; k < n; k++) {
        await pg.evaluate((y) => window.scrollTo(0, y), k * step); await pg.waitForTimeout(180);
        await shoot(`${pname}-${k}`, `${pname} · screen ${k + 1} of ${n}`);
      }
      await pg.evaluate(() => window.scrollTo(0, 0));
      await audit(pname);
      // every tab
      const tabs = await pg.evaluate(() => [...document.querySelectorAll("main [role=tab]")].filter((t) => t.offsetParent).map((t) => (t.innerText || "").trim().slice(0, 30)));
      for (let k = 0; k < tabs.length; k++) {
        const ok = await pg.evaluate((k) => { const t = [...document.querySelectorAll("main [role=tab]")].filter((t) => t.offsetParent)[k]; if (!t) return false; t.click(); t.scrollIntoView({ block: "start" }); window.scrollBy(0, -70); return true; }, k);
        if (!ok) continue;
        await pg.waitForTimeout(400); await loaded(pg, 8000); await settle(pg);
        await shoot(`${pname}~${tabs[k]}`, `${pname} · tab “${tabs[k]}”`);
        await audit(`${pname} (tab "${tabs[k]}")`);
      }
      // the buttons that open something
      if (DEEP) for (const [sel, max, what] of TAPS) {
        if (/^#(qs|bell|acct)Btn$/.test(sel) && p !== PAGES[0]) continue; // header buttons: once
        const count = await pg.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent || e.getClientRects().length).length, sel);
        for (let k = 0; k < Math.min(count, max); k++) {
          const label = await pg.evaluate(([sel, k]) => { const e = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent || e.getClientRects().length)[k]; if (!e) return null; e.scrollIntoView({ block: "center" }); return (e.innerText || e.getAttribute("aria-label") || "").trim().split("\n")[0].slice(0, 40); }, [sel, k]);
          if (label == null) continue;
          await pg.waitForTimeout(150);
          const clicked = await pg.evaluate(([sel, k]) => { const e = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent || e.getClientRects().length)[k]; if (!e) return false; e.click(); return true; }, [sel, k]);
          if (!clicked) continue;
          await pg.waitForTimeout(700); await loaded(pg, 12000); await settle(pg);
          await shoot(`${pname}!${what}-${label}`, `${pname} · tapped ${what}: “${label}”`);
          await audit(`${pname} (tapped ${what} "${label}")`);
          // close whatever opened (Escape, a close button, or tap the same thing again for folds)
          await pg.keyboard.press("Escape").catch(() => {});
          await pg.evaluate((sel) => { const x = document.querySelector("[role=dialog]:not([hidden]) .x, [role=dialog]:not([hidden]) [aria-label^=Close], .modal:not([hidden]) [aria-label^=Close]"); if (x && x.offsetParent) x.click(); if (/summary/.test(sel)) document.querySelectorAll("main details[open]").forEach((d) => { d.open = false; }); }, sel).catch(() => {});
          await pg.waitForTimeout(350);
        }
      }
      [...new Set(errs)].forEach((e) => problems.push(`${pname} on ${sname}: script error: ${e}`));
      const text = await pg.evaluate(() => (document.querySelector("main") || document.body).innerText.trim().length).catch(() => 0);
      if (text < 200) problems.push(`${pname} on ${sname}: page is nearly empty (${text} characters)`);
    }
    await ctx.close();
    // contact sheets: each screen at its real size (phones 4 across, wider screens 2 across), two rows a sheet, with a label
    const per = S.cols * 2, sb = await browsers.chromium?.newPage?.() || await (browsers.chromium = await chromium.launch()).newPage();
    for (let i = 0; i < shots.length; i += per) {
      const group = shots.slice(i, i + per);
      const cells = group.map((s) => `<figure><img src="data:image/png;base64,${fs.readFileSync(s.f).toString("base64")}"><figcaption>${s.label.replace(/</g, "&lt;")}</figcaption></figure>`).join("");
      await sb.setViewportSize({ width: S.cols * (S.w + 16) + 16, height: 400 });
      await sb.setContent(`<style>body{margin:0;padding:8px;background:#333;font:600 15px/1.3 system-ui,sans-serif;color:#fff;display:grid;grid-template-columns:repeat(${S.cols},${S.w}px);gap:8px}figure{margin:0}img{display:block;width:${S.w}px;outline:1px solid #777}figcaption{padding:4px 2px 6px}</style>${cells}`);
      await sb.screenshot({ path: path.join(dir, `sheet-${String(i / per + 1).padStart(2, "0")}.jpg`), fullPage: true, type: "jpeg", quality: 82 });
    }
    await sb.close();
    report.push(`${sname} (${S.w}x${S.h}${S.engine ? ", Safari's engine" : ""}): ${shots.length} screens on ${Math.ceil(shots.length / per)} sheets`);
  }
} finally { for (const b of Object.values(browsers)) if (b) await b.close().catch(() => {}); server.kill(); }
// the same finding on the same page and screen is listed once (a tapped panel re-checks the whole page under it)
const seenP = new Set(), uniq = problems.filter((p) => { const k = p.replace(/ \((tab|tapped)[^)]*\)/, ""); if (seenP.has(k)) return false; seenP.add(k); return true; });
const txt = [`Look at ${new Date().toISOString()}${process.env.LIVE_DATA ? " with today's real data" : " with sample data"}${DEEP ? ", buttons tapped" : ""}`, ...report, "", `Load times:`, ...times.map((t) => "- " + t), "", uniq.length ? `Problems the rules found (${uniq.length}):` : "The rules found no problems.", ...uniq.map((p) => "- " + p)].join("\n");
fs.writeFileSync(path.join(OUT, "report.txt"), txt);
console.log(txt);
