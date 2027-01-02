// Load speed (Jan 2, Alex: "the website still takes ages to load"). Opens each page the way a signed-in reader does,
// with today's real data, and reports when the loading screen went, when every box had filled, and the slowest data
// requests (with whether Vercel's cache answered: HIT / STALE = instant, MISS = built fresh while you wait).
// Each page is opened twice: a first visit, then a return visit in the same browser.
// Usage: LIVE_DATA=https://the-open-one.vercel.app node tests/speed.mjs    (SPEED_PAGES=/,/futures  SPEED_CPU=4 slows the computer 4x)
// Exits 1 if a page took longer than SPEED_MAX seconds (default 6) to show, so the monitor reports it.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const PORT = +(process.env.SPEED_PORT || 3431), BASE = `http://127.0.0.1:${PORT}`;
const PAGES = (process.env.SPEED_PAGES || "/,/news,/markets,/futures,/forex,/crypto,/memecoins,/options,/calendar").split(",");
const MAX = +(process.env.SPEED_MAX || 6);
const MOCK = readFileSync(path.join(here, "harness/mock-supabase.js"), "utf8");
const ans = { v: 2, done: true, markets: ["futures", "options", "forex", "crypto", "memes", "stocks"], "futures.strategy": ["ict", "pa", "orderflow", "news"], "forex.strategy": ["ict", "carry"], "crypto.strategy": ["swing", "perps"], "memes.strategy": ["launches", "trending"], "futures.assets": ["NQ", "ES", "GC"], "forex.assets": ["EURUSD", "GBPUSD", "USDJPY"], "crypto.assets": ["BTC", "ETH", "SOL"], level: "pro" };
const db = { users: [], profiles: [], open: [{ user_id: "u1", answers: ans }] };
const seed = `localStorage.setItem('__mocksess',JSON.stringify({user:{id:'u1',email:'t@x.com',user_metadata:{full_name:'Alex'}}}));localStorage.setItem('__mockdb',${JSON.stringify(JSON.stringify(db))});`;
const server = spawn(process.execPath, [path.join(here, "harness/server.mjs"), root, String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok) => server.stdout.on("data", (d) => /test server/.test(String(d)) && ok()));
const browser = await chromium.launch();
const slow = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(seed);
  await ctx.route("**/*", (r) => r.request().url().includes("supabase-js") ? r.fulfill({ body: MOCK, contentType: "application/javascript" }) : r.request().url().startsWith(BASE) || /fonts\.(googleapis|gstatic)\.com/.test(r.request().url()) ? r.continue() : r.abort());
  const pg = await ctx.newPage();
  if (process.env.SPEED_CPU) { const cdp = await ctx.newCDPSession(pg); await cdp.send("Emulation.setCPUThrottlingRate", { rate: +process.env.SPEED_CPU }); }
  for (const p of PAGES) for (const visit of ["first visit", "return visit"]) {
    const reqs = new Map();
    const onReq = (r) => { if (r.url().includes("/api/data")) reqs.set(r, { t0: Date.now(), url: r.url().split("fn=")[1] || r.url() }); };
    const onDone = async (r) => { const e = reqs.get(r); if (!e) return; e.ms = Date.now() - e.t0; try { const h = await r.response(); e.cache = h && (h.headers()["x-vercel-cache"] || ""); e.status = h && h.status(); } catch {} };
    pg.on("request", onReq); pg.on("requestfinished", onDone); pg.on("requestfailed", onDone);
    // Jan 2 bug check: a real return visit comes later, not while the first visit's background loading is still running.
    // The test server is one process, so timing it straight away measured the server's queue, not the site.
    if (visit === "return visit") { await pg.waitForTimeout(7000); await pg.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}); }
    const t0 = Date.now();
    await pg.goto(BASE + p);
    const shown = await pg.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 40000, polling: 50 }).then(() => (Date.now() - t0) / 1000, () => 99);
    const filled = await pg.waitForFunction(() => ![...document.querySelectorAll("main .ld, main .skel")].some((x) => x.offsetParent), null, { timeout: 45000, polling: 100 }).then(() => (Date.now() - t0) / 1000, () => 99);
    await pg.waitForTimeout(300);
    pg.off("request", onReq); pg.off("requestfinished", onDone); pg.off("requestfailed", onDone);
    const list = [...reqs.values()].filter((e) => e.ms != null).sort((a, b) => b.ms - a.ms);
    console.log(`${p} (${visit}): page showed after ${shown.toFixed(1)} s, every box filled after ${filled.toFixed(1)} s, ${list.length} data requests`);
    list.slice(0, 8).forEach((e) => console.log(`   ${(e.ms / 1000).toFixed(1).padStart(5)} s  ${(e.cache || "-").padEnd(6)} ${String(e.status || "").padEnd(4)} ${decodeURIComponent(e.url).slice(0, 110)}`));
    if (shown > MAX) slow.push(`${p} (${visit}) took ${shown.toFixed(1)} s to show`);
  }
  await ctx.close();
} finally { await browser.close(); server.kill(); }
if (slow.length) { console.log("\nSlow pages:\n- " + slow.join("\n- ")); process.exit(1); }
console.log(`\nSpeed OK: every page showed within ${MAX} s.`);
