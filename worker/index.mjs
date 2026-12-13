// The Open One's always-on watcher (runs on Railway, not Vercel).
// Every minute: checks 8 markets for sudden moves and finds the news behind them.
// Every 3 minutes: scans DexScreener for memecoins taking off, with their warning signs.
// Every minute after a big release: makes sure the site's release calls are saved (saves them itself if not).
// Every 15 minutes: the watchdog warns the admins on Telegram when accuracy drops under 60% or records stop saving.
// Every minute on weekdays: checks the Fed's live page. When a broadcast is live, it transcribes it (Deepgram) and
// the AI flags the lines that can move markets, every 30 seconds.
// Every 2 minutes: reads new Fed (Board and all 12 regional presidents) and ECB speeches and statements as soon as they're posted and flags the lines
// that can move markets. Everything is saved to Supabase, and the site shows it.
// Settings (Railway > Variables): OPEN_SYNC_SECRET (required, same as Vercel), ANTHROPIC_API_KEY (for causes and
// speech flags), DEEPGRAM_API_KEY (live Fed transcript), SITE_URL (optional, defaults to the live site).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("./logic.js");
const AL = require("./alerts.js");
const WD = require("./watch.js");
const FL = require("./fedlive.js");
const { spawn } = require("node:child_process");

const SB_URL = "https://jcuimqwbhxzwrnpukgra.supabase.co";
const SB_KEY = "sb_publishable__TMrzNDk1EE7EZI0gv0xaQ_KyDcGH6r";
const SITE = (process.env.SITE_URL || "https://the-open-one.vercel.app").replace(/\/$/, "");
const SECRET = process.env.OPEN_SYNC_SECRET;
const AI_KEY = process.env.ANTHROPIC_API_KEY;
const UA = "Mozilla/5.0 (compatible; TheOpenOne/1.0; +https://the-open-one.vercel.app)";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const stats = { moves: 0, radar: 0, speeches: 0, errors: 0, started: Date.now(), last: [] };
// the last few problems, saved with the heartbeat so they can be read without the Railway logs
const oops = (where, e) => { stats.errors++; stats.last.unshift(new Date().toISOString().slice(5, 16) + " " + where + ": " + String(e && e.message || e).slice(0, 160)); stats.last.length = Math.min(stats.last.length, 8); };

async function get(url, { json = true, timeout = 12e3, headers = {} } = {}) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": UA, Accept: json ? "application/json" : "*/*", ...headers } });
    if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 80)}`);
    return json ? r.json() : r.text();
  } finally { clearTimeout(t); }
}
async function save(tbl, rows) {
  if (!rows.length) return 0;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/open_log`, { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ secret: SECRET, tbl, rows }) });
  const txt = await r.text();
  if (!r.ok) throw new Error(`save ${tbl}: ${r.status} ${txt.slice(0, 160)}`);
  return +txt || 0;
}
async function ask(system, user, maxTokens = 900) {
  if (!AI_KEY) return null;
  const call = (model, thinking = { type: "disabled" }) => fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": AI_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, thinking, system, messages: [{ role: "user", content: user }] }) });
  // each model wants "thinking off" said its own way: if one refuses the setting, use the way its error names
  const run = async (model) => {
    let r = await call(model), j = await r.json();
    if (r.status === 400 && /thinking/i.test(j.error && j.error.message || "")) { r = await call(model, { type: "between_tools" }); j = await r.json(); }
    return { r, j };
  };
  let { r, j } = await run(process.env.ANTHROPIC_WATCH_MODEL || "claude-sonnet-5-5");
  if (!r.ok && r.status !== 401) { log("watch model", r.status, j.error && j.error.message); ({ r, j } = await run(process.env.ANTHROPIC_MODEL || "claude-haiku-5-5")); }
  if (!r.ok) throw new Error("Claude: " + (j.error && j.error.message || r.status));
  const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}
const VOICE = `You write for The Open One, a market-news site for everyday traders. Plain English, short sentences, no hype. Never tell anyone to buy or sell. Use only the text you are given; never invent numbers.`;

// ---------- mover watch ----------
const lastAlert = {};
async function bars1m(sym) {
  // two days, so right after midnight (when "today" has no bars yet) there's still a full day to compare with
  const path = `/v8/finance/chart/${encodeURIComponent(sym)}?range=2d&interval=1m&includePrePost=true`;
  // Yahoo's two hosts: if one blips, the other usually answers
  const j = await get("https://query1.finance.yahoo.com" + path).catch(() => get("https://query2.finance.yahoo.com" + path));
  const r = j.chart && j.chart.result && j.chart.result[0]; if (!r || !r.timestamp || !r.indicators || !r.indicators.quote) return [];
  const c = r.indicators.quote[0].close;
  return r.timestamp.map((t, i) => ({ t: t * 1000, c: c[i] })).filter((b) => b.c != null);
}
async function moverTick() {
  const found = [];
  for (const [key, cfg] of Object.entries(L.MOVERS)) {
    try {
      const mv = L.detectMove(await bars1m(cfg.sym), cfg);
      if (L.shouldAlert(mv, lastAlert[key])) found.push([key, cfg, mv]);
    } catch (e) { oops("bars " + key, e); log("bars", key, e.message); }
  }
  if (!found.length) return;
  // the site's headlines and results when it's up, plus the watcher's own fast news feeds and calendar,
  // so causes are still found when the site is offline
  const [res, wire, own, cal] = await Promise.all([get(`${SITE}/api/data?fn=results`).catch(() => null), get(`${SITE}/api/data?fn=wire`).catch(() => null), ownHeadlines(), ownCalendar()]);
  const heads = [...((wire && wire.items) || [])];
  own.forEach((h) => { if (!heads.some((x) => x.title === h.title)) heads.push(h); });
  const events = (res && res.events && res.events.length) ? res.events : cal;
  const rows = [];
  for (const [key, cfg, mv] of found) {
    const cause = L.findCause(mv, key, events, heads);
    let why = "";
    // with several possible headlines, the AI picks the one that fits (or none) and says why in one sentence
    if ((cause.kind === "headline" || cause.kind === "maybe") && cause.candidates.length && AI_KEY) {
      const pick = await ask(VOICE + `\nA market just made a sudden move. Pick the headline that most likely caused it ONLY if it is clearly about this market or something that directly moves it right now (a rate decision, an intervention, a hack), AND it explains a move in THIS direction (good news for a jump, bad news for a drop). A general headline that happened to come out at the same time, or one that points the other way, is not a cause: then pick -1.\nReturn JSON only: {"pick": index of the headline that most likely caused the move, or -1 if none fits, "why": "one short sentence linking it to the move"}`,
        JSON.stringify({ market: cfg.name, move: `${mv.pct > 0 ? "+" : ""}${mv.pct}% in 5 minutes`, headlines: cause.candidates.map((h, i) => ({ i, headline: h.title, source: h.source })) }), 200).catch((e) => { oops("cause AI", e); return null; });
      if (pick && Number.isInteger(pick.pick)) {
        if (pick.pick < 0) { cause.kind = "none"; cause.text = "No clear news behind it yet. Moves like this can come from big orders, stop-loss runs or news that hasn't hit the wires."; }
        else if (cause.candidates[pick.pick]) { cause.kind = "headline"; cause.text = cause.candidates[pick.pick].title; cause.source = cause.candidates[pick.pick].source || ""; why = String(pick.why || "").slice(0, 240); }
      }
    }
    lastAlert[key] = { t: mv.t, pct: mv.pct };
    rows.push({ id: `${key}:${Math.floor(mv.t / 6e4)}`, t: new Date(mv.t).toISOString(), mkt: key, name: cfg.name, pct: mv.pct, ratio: mv.ratio, price: +mv.price.toFixed(cfg.dp), price_from: +mv.from.toFixed(cfg.dp),
      cause_kind: cause.kind, cause: cause.text.slice(0, 300), cause_source: cause.source || null, why: why || null });
    log("MOVE", key, mv.pct + "%", mv.ratio + "x", cause.kind, cause.text.slice(0, 60));
  }
  stats.moves += await save("open_moves", rows);
  rows.forEach((r) => alertMove(r).catch((e) => oops("alert move", e)));
}

// ---------- the watcher's own news and calendar (doesn't depend on the website) ----------
const NEWS = {
  FinancialJuice: "https://www.financialjuice.com/feed.ashx?xy=rss",
  investingLive: "https://rss.investinglive.com/rss/",
  "MarketWatch": "https://feeds.content.dowjones.io/public/rss/mw_marketpulse",
  "CNBC": "https://www.cnbc.com/id/20910258/device/rss/rss.html",
  "CoinDesk": "https://www.coindesk.com/arc/outboundfeeds/rss/",
  "Cointelegraph": "https://cointelegraph.com/rss",
  "Google News": "https://news.google.com/rss/search?q=" + encodeURIComponent("stocks OR markets OR Fed OR dollar OR oil OR bitcoin when:1h") + "&hl=en-US&gl=US&ceid=US:en"
};
let ownHeadsAt = 0, ownHeads = [];
async function ownHeadlines() {
  if (Date.now() - ownHeadsAt < 60e3) return ownHeads;
  const lists = await Promise.all(Object.entries(NEWS).map(([src, url]) => get(url, { json: false, timeout: 8e3 }).then((x) => L.parseFeed(x).map((h) => ({ title: h.title, time: h.t, source: src }))).catch(() => [])));
  ownHeads = lists.flat().filter((h) => h.time && Date.now() - h.time < 3 * 36e5); ownHeadsAt = Date.now();
  return ownHeads;
}
let calAt = 0, cal = [];
async function ownCalendar() {
  // ForexFactory blocks frequent requests, so at most every 30 minutes, keeping the last good copy
  if (Date.now() - calAt < 30 * 6e4) return cal;
  calAt = Date.now();
  try {
    const j = await get("https://nfs.faireconomy.media/ff_calendar_thisweek.json");
    cal = (Array.isArray(j) ? j : []).map((e) => ({ title: e.title, country: e.country, time: Date.parse(e.date), impact: e.impact, forecast: e.forecast || null, previous: e.previous || null, actual: e.actual || null, scheduled: true })).filter((e) => isFinite(e.time));
  } catch (e) { oops("calendar", e); }
  return cal;
}

// ---------- memecoin radar ----------
const CHAINS = new Set(["solana", "base", "ethereum", "bsc"]);
const rugCache = new Map();
async function rugcheck(mint) {
  const c = rugCache.get(mint); if (c && Date.now() - c.t < 30 * 6e4) return c.v;
  let v = null;
  try {
    const j = await get(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`, { timeout: 8e3 });
    v = { score: Math.round(j.score_normalised ?? j.score ?? 0), risks: (j.risks || []).filter((r) => r.level === "danger" || r.level === "warn").map((r) => String(r.name)).slice(0, 3) };
  } catch {}
  rugCache.set(mint, { t: Date.now(), v });
  return v;
}
async function radarTick() {
  const lists = await Promise.all(["token-boosts/latest/v1", "token-boosts/top/v1", "token-profiles/latest/v1"].map((p) => get(`https://api.dexscreener.com/${p}`).catch(() => [])));
  const boosted = new Set([...lists[0], ...lists[1]].map((x) => x.chainId + ":" + x.tokenAddress));
  const byChain = {};
  lists.flat().forEach((x) => { if (x && CHAINS.has(x.chainId) && x.tokenAddress) (byChain[x.chainId] = byChain[x.chainId] || new Set()).add(x.tokenAddress); });
  const pairs = [];
  for (const [chain, set] of Object.entries(byChain)) {
    const addrs = [...set];
    for (let i = 0; i < addrs.length; i += 30) {
      const j = await get(`https://api.dexscreener.com/tokens/v1/${chain}/${addrs.slice(i, i + 30).join(",")}`).catch(() => []);
      // best pair per token: the one with the most liquidity
      const best = {};
      (Array.isArray(j) ? j : []).forEach((p) => { const a = p.baseToken && p.baseToken.address; if (!a || !set.has(a)) return; if (!best[a] || (p.liquidity && p.liquidity.usd || 0) > (best[a].liquidity && best[a].liquidity.usd || 0)) best[a] = p; });
      pairs.push(...Object.values(best));
    }
  }
  const hour = Math.floor(Date.now() / 36e5), rows = [];
  for (const p of pairs) {
    const score = L.radarScore(p); if (score == null) continue;
    const key = p.chainId + ":" + p.baseToken.address;
    const rug = p.chainId === "solana" ? await rugcheck(p.baseToken.address) : null;
    rows.push({ id: key + ":" + hour, t: new Date().toISOString(), chain: p.chainId, address: p.baseToken.address, symbol: String(p.baseToken.symbol || "").slice(0, 20), name: String(p.baseToken.name || "").slice(0, 60),
      url: p.url, price: +p.priceUsd || null, mcap: p.marketCap || p.fdv || null, liq: p.liquidity && p.liquidity.usd || null, vol_h1: p.volume && p.volume.h1 || null,
      chg_h1: p.priceChange && p.priceChange.h1, chg_h6: p.priceChange && p.priceChange.h6, chg_h24: p.priceChange && p.priceChange.h24, buys_h1: p.txns && p.txns.h1 && p.txns.h1.buys, sells_h1: p.txns && p.txns.h1 && p.txns.h1.sells,
      age_h: p.pairCreatedAt ? +((Date.now() - p.pairCreatedAt) / 36e5).toFixed(1) : null, score, flags: L.radarFlags(p, { boosted: boosted.has(key), rug }) });
  }
  // a coin already saved this hour is skipped by the database; it gets a fresh row next hour if it's still running
  stats.radar += await save("open_radar", rows);
  rows.filter((r) => r.score >= 80 && !(r.flags || []).some((f) => /RugCheck rates it high risk/.test(f.text))).slice(0, 1).forEach((r) => alertMeme(r).catch((e) => oops("alert meme", e)));
  if (rows.length) log("RADAR", rows.length, "taking off:", rows.map((r) => r.symbol).join(" "));
}

// ---------- speech scanner ----------
const FEEDS = [
  { bank: "Federal Reserve", kind: "speech", url: "https://www.federalreserve.gov/feeds/speeches.xml" },
  { bank: "Federal Reserve", kind: "statement", url: "https://www.federalreserve.gov/feeds/press_monetary.xml" },
  { bank: "European Central Bank", kind: "statement", url: "https://www.ecb.europa.eu/rss/press.html" },
  // regional Fed presidents: two banks post to their own feeds the same day, Fed in Print covers the other ten
  { bank: "Federal Reserve Bank of Dallas", city: "Dallas", kind: "speech", url: "https://www.dallasfed.org/rss/speeches" },
  { bank: "Federal Reserve Bank of Minneapolis", city: "Minneapolis", kind: "speech", url: "https://minneapolisfed.org/speeches/rss" },
  ...Object.entries(L.FED_BANKS).filter(([, c]) => c !== "Dallas" && c !== "Minneapolis")
    .map(([k, c]) => ({ bank: "Federal Reserve Bank of " + c, city: c, kind: "speech", url: `https://fedinprint.org/rss/${k}.rss`, fip: true }))
];
const seen = new Set(), polled = {};
let pdfParse = null; try { pdfParse = require("pdf-parse/lib/pdf-parse.js"); } catch {}
async function pdfText(url) {
  if (!pdfParse) throw new Error("PDF reader not installed");
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 80)}`);
  return (await pdfParse(Buffer.from(await r.arrayBuffer()))).text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
}
// the speech's text and where readers can read it
async function speechSource(f, it) {
  if (!f.fip) return { url: L.publicLink(it.link), text: L.htmlText(await get(it.link, { json: false })) };
  const s = L.fipSpeech(await get(it.link, { json: false }));
  if (!s) return null; // research paper, not a speech
  return { url: s.url, text: s.pdf ? await pdfText(s.url) : L.htmlText(await get(s.url, { json: false })) };
}
async function speechTick() {
  if (!AI_KEY) return;
  for (const f of FEEDS) {
    // Fed in Print is a shared index: every 10 minutes is plenty
    if (f.fip && Date.now() - (polled[f.url] || 0) < 10 * 6e4) continue;
    polled[f.url] = Date.now();
    let items = [];
    try { items = L.parseFeed(await get(f.url, { json: false })); } catch (e) { oops("feed " + (f.city || f.bank), e); log("feed", f.bank, e.message); continue; }
    for (const it of items.filter((x) => x.t && Date.now() - x.t < 48 * 36e5 && !seen.has(x.link)).slice(0, 3)) {
      seen.add(it.link);
      const have = await fetch(`${SB_URL}/rest/v1/open_speech?select=id&id=eq.${encodeURIComponent(it.link)}`, { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } }).then((r) => r.ok ? r.json() : []).catch(() => []);
      if (have.length) continue;
      let src = null;
      try { src = await speechSource(f, it); } catch (e) { log("speech page", e.message); continue; }
      if (!src) continue;
      const text = src.text.slice(0, 60000);
      if (text.length < 800) continue;
      const out = await ask(VOICE + `
You read central bank speeches and statements for traders the moment they are posted.
Return JSON only:
{"speaker": "who is speaking or which body issued it (name and role, e.g. Beth Hammack, Cleveland Fed president)", "summary": "2 short sentences: the message and what it means for rates",
 "tone": "hawkish (leaning to higher rates or holding them high), dovish (leaning to cuts), or neutral",
 "lines": [{"quote": "copy the sentence WORD FOR WORD from the text", "means": "one short sentence in plain English", "markets": ["which of: US stocks, Treasury yields, US dollar, euro, gold, Bitcoin"], "dir": "hawkish or dovish or neutral"}]}
Pick at most 4 lines that could move markets: hints about the next rate decision, inflation, jobs, the balance sheet, or financial stability. Skip greetings, history and thanks. If nothing in it matters for markets (for example a talk about community banking or local history), return "lines": [].`,
        `${f.bank} ${f.kind}: ${it.title}\n\n${text}`, 1400).catch((e) => { oops("speech AI", e); log("speech AI", e.message); return null; });
      if (!out) continue;
      const lines = L.keepQuotes(out.lines, text).slice(0, 4).map((l) => ({ quote: l.quote.slice(0, 400), means: String(l.means || "").slice(0, 240), markets: (Array.isArray(l.markets) ? l.markets : []).slice(0, 4), dir: /hawk/i.test(l.dir) ? "hawkish" : /dov/i.test(l.dir) ? "dovish" : "neutral" }));
      const tone = /hawk/i.test(out.tone) ? "hawkish" : /dov/i.test(out.tone) ? "dovish" : "neutral";
      const sp = { id: it.link, t: new Date(it.t).toISOString(), bank: f.bank, kind: f.kind, title: it.title.slice(0, 240), speaker: String(out.speaker || "").slice(0, 120), url: src.url, summary: String(out.summary || "").slice(0, 500), tone, lines };
      const n = await save("open_speech", [sp]); stats.speeches += n;
      if (n) alertSpeech(sp, f.city).catch((e) => oops("alert speech", e));
      log("SPEECH", f.bank, tone, lines.length, "lines:", it.title.slice(0, 60));
    }
  }
}

// ---------- story explainers: look up the top 3 developing stories ahead of time so AI reads are instant ----------
async function explainTick() {
  const d = await get(`${SITE}/api/data?fn=threads`).catch(() => null);
  for (const t of (d && d.threads || []).slice(0, 3)) {
    await get(`${SITE}/api/data?fn=bg&kind=story&id=${encodeURIComponent(t.id)}`, { timeout: 50e3 }).then((x) => log("explainer", t.title, x && x.text ? "ready" : "empty")).catch((e) => log("explainer", t.title, e.message));
  }
}
// ---------- Smart alerts on Telegram ----------
const TG = process.env.TELEGRAM_BOT_TOKEN;
const MK_NAME = { NQ: "NQ", ES: "ES", GC: "Gold", CL: "Oil", EURUSD: "EUR/USD", USDJPY: "USD/JPY", BTC: "Bitcoin", ETH: "Ethereum", MEME: "memecoins" };
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TG}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`telegram ${method}: ${j.description || r.status}`);
  return j.result;
}
async function rpc(fn, args) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ secret: SECRET, ...args }) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${t.slice(0, 120)}`);
  return t ? JSON.parse(t) : null;
}
let targets = [], targetsAt = 0;
async function loadTargets(force) {
  if (!force && Date.now() - targetsAt < 20e3) return targets;
  targets = (await rpc("open_alert_targets", {})) || []; targetsAt = Date.now();
  return targets;
}
const kb = (rows) => ({ inline_keyboard: rows });
const openBtn = (path = "/") => ({ text: "Open on The Open One", url: SITE + path });
const muteBtn = (m) => ({ text: `Mute ${MK_NAME[m] || m} today`, callback_data: "mute:" + m });
// send one event to everyone it fits; the saved row (unique per reader + event) stops repeats, even after a restart
async function dispatch(ev, html, buttons) {
  if (!TG) return 0;
  let n = 0;
  for (const u of await loadTargets()) {
    if (AL.decide(ev, u, Date.now()) !== "send") continue;
    const fresh = await save("open_alert_sent", [{ id: (u.user + ":" + ev.key).slice(0, 200), user_id: u.user, kind: ev.kind, title: ev.title.slice(0, 200) }]).catch((e) => { oops("alert log", e); return 0; });
    if (!fresh) continue;
    try { await tg("sendMessage", { chat_id: u.chat, text: html, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb(buttons(u)) }); u.sent24 = (u.sent24 || 0) + 1; n++; }
    catch (e) { oops("alert send", e); if (/blocked|chat not found|deactivated/i.test(e.message)) rpc("open_alert_chat", { chat: u.chat, action: "unlink" }).catch(() => {}); }
  }
  if (n) log("ALERT", ev.key, "sent to", n);
  stats.alerts = (stats.alerts || 0) + n;
  return n;
}
const E = AL.tgEsc;
async function alertMove(m) {
  const cfg = L.MOVERS[m.mkt]; if (!cfg) return;
  const big = m.ratio >= 8 || Math.abs(m.pct) >= 2 * cfg.min;
  const cause = m.cause_kind === "release" || m.cause_kind === "headline" ? `<b>Behind it:</b> ${E(m.cause)}${m.why ? `\n${E(m.why)}` : ""}`
    : m.cause_kind === "maybe" ? `<b>Possibly linked:</b> ${E(m.cause)}` : E(m.cause);
  const html = `${m.pct > 0 ? "🟢" : "🔻"} <b>${E(m.name)} ${m.pct > 0 ? "jumped" : "dropped"} ${Math.abs(m.pct).toFixed(2)}% in 5 minutes</b> (${m.ratio}× a normal move)\n${cause}`;
  await dispatch({ key: "move:" + m.id, kind: "moves", level: big ? "big" : "normal", markets: [m.mkt], title: `${m.name} ${m.pct}%` }, html, () => [[openBtn("/"), muteBtn(m.mkt)]]);
}
async function alertSpeech(sp, city) {
  const statement = /statement|decision|fomc/i.test(sp.title);
  const mkts = AL.BANK_MKTS[sp.bank] || (/^Federal Reserve/.test(sp.bank) ? AL.BANK_MKTS["Federal Reserve"] : []);
  // a regional president who doesn't vote on rates this year moves markets less
  const level = statement ? "big" : sp.tone === "neutral" || !(sp.lines || []).length ? "minor" : city ? L.regionalLevel(city) : "normal";
  const lean = sp.tone === "hawkish" ? "leans to higher rates" : sp.tone === "dovish" ? "leans to rate cuts" : "no clear lean on rates";
  const lines = (sp.lines || []).slice(0, 2).map((l) => `“${E(l.quote)}”\n${E(l.means)}`).join("\n\n");
  const html = `🏛 <b>${E(sp.speaker || sp.bank)}: ${E(lean)}</b>\n${E(sp.summary)}${lines ? "\n\n" + lines : ""}`;
  await dispatch({ key: "speech:" + sp.id, kind: "speeches", level, markets: mkts, title: sp.title },
    html, () => [[{ text: "Read it", url: sp.url }, openBtn("/news")]]);
}
async function alertMeme(r) {
  const warn = (r.flags || []).slice(0, 3).map((f) => "⚠️ " + E(f.text)).join("\n");
  const html = `🚀 <b>${E(r.symbol)} is taking off</b> (${E(r.name)} on ${E(r.chain)})\nUp ${Math.round(r.chg_h1)}% in the last hour, $${Math.round((r.vol_h1 || 0) / 1e3)}K traded this hour.\n${warn || "No major warning signs found, but most runs like this reverse."}\n<i>High risk. Not advice.</i>`;
  await dispatch({ key: "meme:" + r.chain + ":" + r.address + ":" + new Date().toISOString().slice(0, 10), kind: "memes", level: "normal", markets: [], title: r.symbol },
    html, () => [[{ text: "Chart on DexScreener", url: r.url }, openBtn("/memecoins")]]);
}
// economic releases: a heads-up about 10 minutes before, then the result
async function releaseTick() {
  if (!TG) return;
  const d = await get(`${SITE}/api/data?fn=results`).catch(() => null);
  const now = Date.now();
  for (const e of (d && d.events) || []) {
    if (e.impact !== "High" || !AL.BY_CUR[e.country]) continue;
    const huge = /cpi|consumer price|nonfarm|non-farm|payroll|fomc|interest rate|fed funds|gdp|pce/i.test(e.title);
    const mk = AL.BY_CUR[e.country];
    const when = new Date(e.time).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    if (!e.released && e.time - now > 8 * 6e4 && e.time - now <= 11 * 6e4) {
      const html = `📅 <b>${E(e.title)} in 10 minutes</b> (${when} ET)${e.forecast ? `\nForecast ${E(e.forecast)}${e.previous ? `, last time ${E(e.previous)}` : ""}.` : ""}${e.text ? `\n${E(String(e.text).split(/(?<=\.)\s/)[0])}` : ""}`;
      await dispatch({ key: "pre:" + e.key, kind: "pre", level: huge ? "big" : "normal", markets: mk, title: e.title }, html, () => [[openBtn("/calendar")]]);
    }
    if (e.released && e.actual && now - e.time < 20 * 6e4) {
      const v = e.meter && e.meter.v;
      const html = `📊 <b>${E(e.title)} came out at ${E(e.actual)}</b>${e.forecast ? ` (forecast ${E(e.forecast)}${e.previous ? `, last ${E(e.previous)}` : ""})` : ""}${e.label ? `\n<b>${E(e.label)}</b>` : ""}${e.text ? `\n${E(e.text)}` : ""}${v ? `\n<i>${E(v.head)}${v.text ? ": " + E(v.text) : ""}</i>` : ""}`;
      await dispatch({ key: "rel:" + e.key, kind: "releases", level: huge || (v && /shock|big/i.test(v.kind || v.head)) ? "big" : "normal", markets: mk, title: e.title }, html, () => [[openBtn("/calendar")]]);
    }
  }
}
// morning summary at 8 AM in each reader's time zone on weekdays (doesn't count toward the daily limit)
async function summaryTick() {
  if (!TG) return;
  const due = (await loadTargets()).filter((u) => { const p = u.prefs || {}, lp = AL.localParts(Date.now(), p.tz); return p.summary && lp.mins >= 480 && lp.mins < 495 && lp.wd !== "Sat" && lp.wd !== "Sun"; });
  if (!due.length) return;
  const [res, th] = await Promise.all([get(`${SITE}/api/data?fn=results`).catch(() => null), get(`${SITE}/api/data?fn=threads`).catch(() => null)]);
  const evs = ((res && res.events) || []).filter((e) => e.impact === "High" && !e.released).slice(0, 5)
    .map((e) => `• ${new Date(e.time).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })} ET: ${E(e.title)}${e.forecast ? ` (forecast ${E(e.forecast)})` : ""}`);
  const stories = ((th && th.threads) || []).slice(0, 3).map((t) => `• ${E(t.title)}${t.latest ? `: ${E(t.latest.title || t.latest)}` : ""}`);
  const html = `☀️ <b>Good morning. Here's today.</b>\n\n<b>Big events</b>\n${evs.join("\n") || "No big releases today."}\n\n<b>Stories moving markets</b>\n${stories.join("\n") || "Quiet so far."}`;
  for (const u of due) {
    const lp = AL.localParts(Date.now(), u.prefs.tz);
    const fresh = await save("open_alert_sent", [{ id: u.user + ":summary:" + lp.date, user_id: u.user, kind: "summary", title: "Morning summary" }]).catch(() => 0);
    if (fresh) await tg("sendMessage", { chat_id: u.chat, text: html, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb([[openBtn("/")]]) }).catch((e) => oops("summary", e));
  }
}
// "Send me a test alert" on the site
async function testTick() {
  if (!TG) return;
  for (const u of await loadTargets(true)) {
    const t = u.prefs && u.prefs.test_at && Date.parse(u.prefs.test_at);
    if (!t || Date.now() - t > 10 * 6e4) continue;
    await tg("sendMessage", { chat_id: u.chat, parse_mode: "HTML", disable_web_page_preview: true, text: `✅ <b>Test alert</b>\nThis is what alerts look like. You'll get them for: ${(u.prefs.markets || []).map((m) => MK_NAME[m] || m).join(", ")}.\nChange anything on the Alerts page. Send /stop to turn alerts off.`, reply_markup: kb([[openBtn("/alerts")]]) }).catch((e) => oops("test", e));
    await rpc("open_alert_chat", { chat: u.chat, action: "tested" }).catch((e) => oops("test done", e));
  }
}
// the bot itself: /start <code> links the chat, /stop unlinks it, "Mute" buttons
let tgOffset = 0;
async function botLoop() {
  if (!TG) { log("Telegram alerts off: add TELEGRAM_BOT_TOKEN in Railway > Variables."); return; }
  try { const me = await tg("getMe", {}); log("Telegram bot @" + me.username + " ready"); stats.bot = me.username; } catch (e) { oops("bot", e); }
  for (;;) {
    try {
      const ups = await tg("getUpdates", { offset: tgOffset, timeout: 25, allowed_updates: ["message", "callback_query"] });
      for (const up of ups) {
        tgOffset = up.update_id + 1;
        await handleUpdate(up).catch((e) => oops("bot update", e));
      }
    } catch (e) { oops("bot poll", e); await new Promise((r) => setTimeout(r, 5e3)); }
  }
}
async function handleUpdate(up) {
  if (up.callback_query) {
    const q = up.callback_query, m = /^mute:([A-Z]{2,8})$/.exec(q.data || "");
    if (!m) return tg("answerCallbackQuery", { callback_query_id: q.id });
    const u = (await loadTargets()).find((x) => String(x.chat) === String(q.message && q.message.chat.id));
    const until = new Date(AL.endOfDay(Date.now(), (u && u.prefs && u.prefs.tz) || "America/New_York")).toISOString();
    await rpc("open_alert_chat", { chat: q.message.chat.id, action: "mute", mkt: m[1], until });
    targetsAt = 0;
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: `Muted ${MK_NAME[m[1]] || m[1]} until tomorrow` });
  }
  const msg = up.message; if (!msg || !msg.text || msg.chat.type !== "private") return;
  const chat = msg.chat.id, text = msg.text.trim();
  const start = /^\/start(?:\s+([a-f0-9]{16,64}))?$/i.exec(text);
  if (start && start[1]) {
    const ok = await rpc("open_alert_link", { code: start[1].toLowerCase(), chat, name: msg.from.username ? "@" + msg.from.username : (msg.from.first_name || "you") });
    targetsAt = 0;
    return tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text: ok
      ? "✅ <b>Connected!</b> You'll get alerts for your markets here, with what happened and why.\nChange what you get any time on the Alerts page. Send /stop to turn alerts off."
      : "That link has expired. Go back to the Alerts page on The Open One and tap <b>Connect Telegram</b> again.", reply_markup: kb([[openBtn("/alerts")]]) });
  }
  if (start) return tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text: "👋 This is the alerts bot for <b>The Open One</b>.\nTo get alerts, sign in on the site, open the Alerts page and tap <b>Connect Telegram</b>.", reply_markup: kb([[openBtn("/alerts")]]) });
  if (/^\/stop\b/i.test(text)) {
    await rpc("open_alert_chat", { chat, action: "unlink" }); targetsAt = 0;
    return tg("sendMessage", { chat_id: chat, text: "Alerts are off and this chat is disconnected. You can reconnect any time from the Alerts page." });
  }
  return tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text: "I only send alerts. Change them on the Alerts page, or send /stop to turn them off.", reply_markup: kb([[openBtn("/alerts")]]) });
}

// ---------- records + watchdog ----------
// Release calls: the site saves its call when it builds the results. If that save fails, the results hand the rows
// back and the watcher saves them (the table ignores duplicates, so saving twice is harmless).
const relSeen = new Map(); // event key -> what happened, for the watchdog
// ForexFactory sometimes rate-limits the watcher; the site's own calendar is the fallback
let siteCal = [], siteCalAt = 0;
async function releaseCalendar() {
  const own = await ownCalendar();
  if (own.length) return own;
  if (Date.now() - siteCalAt > 30 * 6e4) { siteCalAt = Date.now(); siteCal = ((await get(`${SITE}/api/data?fn=calendar`).catch(() => null)) || {}).events || []; }
  return siteCal;
}
async function recordTick() {
  // only around big US / euro-area releases (the hour after), so this doesn't run the site's results every minute
  const now = Date.now();
  if (!(await releaseCalendar()).some((e) => e.impact === "High" && (e.country === "USD" || e.country === "EUR") && now >= e.time && now - e.time <= 60 * 6e4)) return;
  const d = await get(`${SITE}/api/data?fn=results&w=${Math.floor(Date.now() / 6e4)}`, { timeout: 25e3 });
  if (d.relRows && d.relRows.length) {
    const n = await save("open_relcalls", d.relRows);
    stats.relSaved = (stats.relSaved || 0) + n;
    log("release calls saved by the watcher:", n, "(site said:", d.relLog + ")");
  }
  (d.relDiag || []).forEach((x) => relSeen.set(x.key, { ...x, t0: now - x.mins * 6e4, title: x.key.split("|")[1], saved: (relSeen.get(x.key) || {}).saved, log: d.relLog }));
}
const sbRead = (path) => get(`${SB_URL}/rest/v1/${path}`, { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } });
let guardFailed = 0;
async function watchTick() {
  let guard = null;
  try { guard = await get(`${SITE}/api/data?fn=guard`, { timeout: 40e3 }); guardFailed = 0; } catch (e) { guardFailed++; oops("watch guard", e); }
  const last = await sbRead("open_pulse?select=slot&order=slot.desc&limit=1").catch(() => []);
  const rel = [];
  for (const [key, x] of relSeen) {
    x.mins = Math.round((Date.now() - x.t0) / 6e4);
    if (x.mins > 240) { relSeen.delete(key); continue; }
    if (x.released && (x.dir === "up" || x.dir === "down") && x.mins >= 35 && !x.saved) {
      const rows = await sbRead(`open_relcalls?select=market&event_key=eq.${encodeURIComponent(key)}`).catch(() => null);
      if (rows && rows.length) x.saved = true;
    }
    rel.push(x);
  }
  const probs = WD.watchProblems({ guard, guardFailed, pulseLast: last[0] ? +last[0].slot : null, rel });
  stats.watch = probs.map((p) => p.key);
  if (!probs.length || !TG) return;
  const admins = await rpc("open_admin_chats", {}).catch((e) => { oops("admin chats", e); return []; });
  const day = new Date().toISOString().slice(0, 10);
  for (const a of admins || []) for (const p of probs) {
    const fresh = await save("open_alert_sent", [{ id: `${a.user}:watch:${p.key}:${day}`.slice(0, 200), user_id: a.user, kind: "watch", title: p.key.slice(0, 200) }]).catch((e) => { oops("watch log", e); return 0; });
    if (!fresh) continue;
    await tg("sendMessage", { chat_id: a.chat, text: `⚠️ <b>The Open One check</b>\n${E(p.text)}`, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb([[openBtn("/scorecard#scGuard")]]) }).catch((e) => oops("watch send", e));
  }
}

// ---------- live Fed transcript ----------
const DG_KEY = process.env.DEEPGRAM_API_KEY;
let FFMPEG = "ffmpeg"; try { FFMPEG = require("ffmpeg-static") || "ffmpeg"; } catch {}
let live = null;                 // the broadcast being transcribed right now
const liveChecked = new Map();   // video id -> { live, at }
async function bcVideo(account, id) {
  if (!bcVideo.pk || Date.now() - bcVideo.at > 6 * 36e5) {
    const c = await get(`https://players.brightcove.net/${account}/default_default/config.json`);
    bcVideo.pk = c.video_cloud && c.video_cloud.policy_key; bcVideo.at = Date.now();
  }
  return get(`https://edge.api.brightcove.com/playback/v1/accounts/${account}/videos/${id}`, { headers: { Accept: `application/json;pk=${bcVideo.pk}` } });
}
// New York weekday working hours (Fed events are 8 AM to 6 PM ET)
function fedHours() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return !["Sat", "Sun"].includes(p.weekday) && +p.hour >= 8 && +p.hour < 18;
}
async function fedLiveTick() {
  if (!DG_KEY || live || !fedHours()) return;
  const v = FL.liveVideoId(await get(FL.LIVE_PAGE, { json: false }));
  if (!v) return;
  const c = liveChecked.get(v.id);
  if (c && !c.live && Date.now() - c.at < 10 * 6e4) return;
  const video = await bcVideo(v.account, v.id);
  const isLive = FL.isLive(video);
  liveChecked.set(v.id, { live: isLive, at: Date.now() });
  if (!isLive) return;
  const srcs = FL.pickSources(video.sources);
  if (!srcs.length) { oops("fed live", "no stream address for " + v.id); return; }
  runLive({ id: `${v.id}-${new Date().toISOString().slice(0, 10)}`, videoId: v.id, title: video.name || "Federal Reserve live", srcs, test: false }).catch((e) => { oops("fed live", e); live = null; });
}
async function runLive({ id, videoId, title, srcs, test, speed }) {
  live = { id, title, test, seq: 0, lines: [], sent: 0, flagged: 0, alerts: 0, aiAt: 0, started: Date.now(), bytes: 0, dgMsgs: 0, ffErr: "" };
  const S = live;
  await save("open_live_sessions", [{ id, title: title.slice(0, 200), video_id: videoId, url: FL.LIVE_PAGE, test }]);
  log("FED LIVE start", id, title, test ? "(practice run)" : "");
  const liner = FL.makeLiner();
  const addLines = (arr) => arr.forEach((text) => S.lines.push({ seq: ++S.seq, t: new Date().toISOString(), text }));
  // Deepgram connection; if it drops while audio is still coming, a new one is opened (up to 30 times)
  const queue = [];
  let ws = null, finishing = false, dgClosed;
  const dgDone = new Promise((r) => { dgClosed = r; });
  S.dgCloses = [];
  const openDG = () => {
    const sock = new WebSocket("wss://api.deepgram.com/v1/listen?model=nova-3&language=en-US&encoding=linear16&sample_rate=16000&channels=1&smart_format=true&punctuate=true&endpointing=300", ["token", DG_KEY]);
    sock.binaryType = "arraybuffer";
    sock.onopen = () => { while (queue.length && sock.readyState === 1) sock.send(queue.shift()); };
    sock.onmessage = (m) => {
      try {
        const j = JSON.parse(typeof m.data === "string" ? m.data : Buffer.from(m.data).toString());
        S.dgMsgs++;
        if (j.type === "Error" || j.err_code) { oops("deepgram", j.description || j.err_msg || JSON.stringify(j).slice(0, 120)); return; }
        if (j.type !== "Results" || !j.is_final) return;
        addLines(liner.add(j.channel && j.channel.alternatives && j.channel.alternatives[0] && j.channel.alternatives[0].transcript, j.speech_final));
      } catch (e) { oops("deepgram message", e); }
    };
    sock.onerror = (e) => oops("deepgram", e.message || "socket error");
    sock.onclose = (e) => {
      S.dgCloses.push(`${Math.round((Date.now() - S.started) / 1e3)}s:${e.code}${e.reason ? " " + String(e.reason).slice(0, 60) : ""}`);
      if (finishing) { dgClosed(); return; }
      oops("deepgram closed", `${e.code} ${e.reason || ""} (reconnecting)`);
      if (S.dgCloses.length > 30) { dgClosed(); return; }
      setTimeout(() => { if (!finishing) ws = openDG(); else dgClosed(); }, 1000);
    };
    return sock;
  };
  ws = openDG();
  const sendAudio = (chunk) => { if (ws.readyState === 1) ws.send(chunk); else { queue.push(chunk); if (queue.length > 4000) queue.shift(); } };
  const stopAt = Date.now() + 3 * 36e5;
  const kill = setTimeout(() => { if (S.ff) S.ff.kill("SIGTERM"); }, 3 * 36e5 + 6e4);
  // every 30 seconds: save new lines, then let the AI read them
  const tick = setInterval(() => liveFlush(S).catch((e) => oops("fed live save", e)), 30e3);
  // the audio: the watcher reads the stream itself and hands ffmpeg the raw bytes (ffmpeg only decodes)
  const args = ["-loglevel", "error", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"];
  const ff = spawn(FFMPEG, args, { stdio: ["pipe", "pipe", "pipe"] });
  S.ff = ff;
  ff.on("error", (e) => { S.ffErr = "start: " + e.message; oops("ffmpeg start", e); });
  ff.stdin.on("error", () => {}); // ffmpeg closing early shows up as its exit code
  ff.stdout.on("data", (chunk) => { S.bytes += chunk.length; sendAudio(chunk); });
  ff.stderr.on("data", (d) => { S.ffErr = String(d).slice(0, 200); log("ffmpeg", S.ffErr); });
  const closed = new Promise((done) => ff.on("close", (c, sig) => done(c == null ? "signal " + sig : c)));
  S.pump = await FL.hlsPump(srcs.find((u) => /m3u8/i.test(u)) || srcs[0], ff.stdin, { speed, stop: () => Date.now() > stopAt || ff.exitCode != null, S, ua: UA }).catch((e) => { oops("fed live stream", e); return { error: e.message }; });
  try { ff.stdin.end(); } catch {}
  const code = await closed;
  const tries = [{ host: (srcs[0].match(/^https?:\/\/([^/]+)/) || [])[1], code, pump: S.pump, err: S.ffErr.slice(0, 120) }];
  if (code) oops("ffmpeg", `exit ${code}: ${S.ffErr || "no message"}`);
  stats.fedLiveLast = { id, code, bytesMB: +(S.bytes / 1e6).toFixed(1), dgMsgs: S.dgMsgs, dgCloses: S.dgCloses.slice(0, 10), lines: S.seq, tries, secs: Math.round((Date.now() - S.started) / 1e3) };
  clearTimeout(kill);
  // Deepgram may still be working through audio it was sent (a practice run sends it faster than real time):
  // ask it to finish, then wait until it has sent everything and hung up (up to 15 minutes)
  finishing = true;
  try { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "CloseStream" })); else dgClosed(); } catch { dgClosed(); }
  await Promise.race([dgDone, new Promise((r) => setTimeout(r, 15 * 6e4))]);
  try { ws.close(); } catch {}
  clearInterval(tick);
  addLines(liner.flush());
  await liveFlush(S, true).catch((e) => oops("fed live save", e));
  await save("open_live_ends", [{ session: id, lines: S.seq, flags: S.flagged }]).catch((e) => oops("fed live end", e));
  log("FED LIVE end", id, S.seq, "lines,", S.flagged, "flagged", Date.now() > stopAt ? "(3-hour limit)" : "");
  stats.fedLive = { id, lines: S.seq, flags: S.flagged, at: new Date().toISOString() };
  if (test) await liveTestReport(S).catch((e) => oops("fed live report", e));
  if (test && S.seq <= 40) practiced = false; // too little came through: try again (at most 3 times)
  live = null;
}
async function liveFlush(S, last) {
  const fresh = S.lines.slice(S.sent);
  if (fresh.length) { await save("open_live_lines", fresh.map((l) => ({ session: S.id, seq: l.seq, t: l.t, text: l.text.slice(0, 2000) }))); S.sent += fresh.length; }
  // the AI reads what's new since its last look, with the 4 lines before it for context
  const from = S.aiAt, upto = S.lines.length;
  if (!AI_KEY || upto <= from || (!last && upto - from < 2)) return;
  S.aiAt = upto;
  const ctx = S.lines.slice(Math.max(0, from - 4), upto);
  S.flagList = S.flagList || [];
  const already = S.flagList.slice(-12).map((f) => `- “${f.quote.slice(0, 140)}”`).join("\n") || "(none yet)";
  const out = await ask(VOICE + `
You are listening to a live ${S.title} for traders. Below is the newest part of the transcript, one numbered line each.
Your job is to catch the few lines a trader would act on. A whole press conference usually has 4 to 8 of them, so most batches have none.
FLAG a line only if it:
- hints at the direction or timing of the next rate decision (for example "a further hike is on the table", "we're not thinking about cuts", "a December move is not a foregone conclusion", "we're prepared to act if"), or
- clearly changes what markets expect (a surprise about inflation, jobs, the balance sheet, or the rate projections), or
- gives a new, concrete number about policy (projections, balance sheet runoff pace).
DO NOT flag: descriptions of the economy (growth is strong, inflation is elevated, jobs are fine), restating today's decision or the statement, routine phrases ("data dependent", "meeting by meeting", "our dual mandate", "we're committed to 2%"), history, background, or reporters' questions.
Don't flag a point that was already flagged earlier. Already flagged:
${already}
"level": "big" ONLY for an explicit hint about the next move or a real surprise; everything else you flag is "normal".
Return JSON only: {"flags": [{"seq": line number, "quote": "copy the words WORD FOR WORD from that line (one sentence or part of one)", "means": "one short sentence in plain English: what it means for rates", "dir": "hawkish (higher or longer rates) or dovish (cuts) or neutral", "level": "big or normal"}]}. At most 1 flag unless two lines are both big.`,
    ctx.map((l) => `${l.seq}. ${l.text}`).join("\n"), 900).catch((e) => { oops("fed live AI", e); return null; });
  // hard limits on top of the prompt: 2 a batch, and after 10 normal flags only big ones
  const normals = S.flagList.filter((f) => f.level === "normal").length;
  const flags = FL.keepFlags(out && out.flags, ctx).filter((f) => f.seq > (S.lines[from - 1] || { seq: 0 }).seq).filter((f) => f.level === "big" || normals < 10).slice(0, 2);
  if (!flags.length) return;
  S.flagList.push(...flags);
  const n = await save("open_live_flags", flags.map((f) => ({ session: S.id, ...f })));
  S.flagged += n;
  for (const f of flags) if (FL.shouldAlert(f, S)) {
    S.alerts++;
    const lean = f.dir === "hawkish" ? "leans to higher rates" : "leans to rate cuts";
    dispatch({ key: `live:${S.id}:${f.seq}`, kind: "speeches", level: "big", markets: AL.BANK_MKTS["Federal Reserve"], title: S.title }, `🔴 <b>Live: ${E(S.title)}</b>\n“${E(f.quote)}”\n${E(f.means)} (${lean})`, () => [[openBtn("/fed-live")]]).catch((e) => oops("fed live alert", e));
  }
}
// The practice run on a recording: the admins get one message with what it caught
async function liveTestReport(S) {
  if (!TG || S.seq <= 40) return; // a run that got (almost) nothing is retried, not reported
  const admins = await rpc("open_admin_chats", {}).catch(() => []);
  const html = `🧪 <b>Live transcript practice run finished</b>\n${E(S.title)}: ${S.seq} lines transcribed, ${S.flagged} flagged as market-moving.`;
  for (const a of admins || []) await tg("sendMessage", { chat_id: a.chat, text: html, parse_mode: "HTML", reply_markup: kb([[openBtn("/fed-live")]]) }).catch((e) => oops("fed live report", e));
}
// Startup check: is the audio tool there and working? (saved in the heartbeat as stats.ffmpeg)
function ffmpegCheck() {
  try {
    const p = spawn(FFMPEG, ["-version"]);
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.on("error", (e) => { stats.ffmpeg = "missing: " + e.message + " (" + FFMPEG + ")"; });
    p.on("close", (c) => { if (c === 0) stats.ffmpeg = out.split("\n")[0].slice(0, 80); else if (!stats.ffmpeg) stats.ffmpeg = "exit " + c; });
  } catch (e) { stats.ffmpeg = "missing: " + e.message; }
}
ffmpegCheck();
// One practice run on the Oct 28 press conference recording, at normal speed like a real broadcast. It counts as done only once a practice run
// has finished (an end row); one cut off by a restart is started again with a fresh id.
// v2: the first finished run (Dec 1) lost most of its transcript by hanging up on Deepgram too early
const PRACTICE = { id: "6407552581112", account: FL.ACCOUNT, v: "v4" };
let practiceTries = 0;
let practiced = false;
async function livePractice() {
  if (!DG_KEY || live || practiced || practiceTries >= 3) return;
  const H = { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } };
  const ends = await get(`${SB_URL}/rest/v1/open_live_ends?select=session&session=like.test-*-${PRACTICE.v}-*&lines=gt.40`, H).catch(() => null);
  if (!ends) return; // the tables aren't there yet: try again later
  if (ends.length) { practiced = true; return; }
  practiced = true;
  const video = await bcVideo(PRACTICE.account, PRACTICE.id);
  const srcs = FL.pickSources(video.sources);
  if (!srcs.length) throw new Error("no stream address for the practice video");
  practiceTries++;
  runLive({ id: `test-${PRACTICE.id}-${PRACTICE.v}-${Date.now().toString(36)}`, videoId: PRACTICE.id, title: video.name || "FOMC Press Conference (recording)", srcs, test: true, speed: 1 })
    .catch((e) => { oops("fed live practice", e); live = null; practiced = false; });
}

// ---------- keep the slow feeds warm (Dec 13, Alex) ----------
// The briefings and earnings took ~19 s for the first visitor after a quiet spell. Asking for them every few minutes keeps
// the site's servers and their saved news fresh, so visitors get them in about a second. One at a time, so it's gentle.
const WARM = ["desk", "desk&focus=futures", "desk&focus=stocks", "desk&focus=forex", "desk&focus=crypto", "desk&focus=memes", "desk&focus=options", "earnings", "calendar", "wire", "pulse", "memes"];
async function warmTick() {
  const t0 = Date.now(); let slow = 0, bad = 0, worst = 0;
  for (const q of WARM) {
    const s = Date.now();
    try { const r = await fetch(`${SITE}/api/data?fn=${q}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(40e3) }); await r.arrayBuffer(); if (!r.ok) bad++; } catch { bad++; }
    const ms = Date.now() - s; worst = Math.max(worst, ms); if (ms > 8000) slow++;
  }
  stats.warm = { at: new Date().toISOString(), ms: Date.now() - t0, worst, slow, bad };
}

// ---------- loop ----------
async function beat() {
  await save("open_beat", [{ id: new Date(Math.floor(Date.now() / 6e5) * 6e5).toISOString(), t: new Date().toISOString(), stats: { ...stats, ai: !!AI_KEY, deepgram: !!DG_KEY, liveNow: live ? { id: live.id, lines: live.seq, flags: live.flagged, segs: live.segs || 0, audioMB: +(live.bytes / 1e6).toFixed(1), dgMsgs: live.dgMsgs, ffErr: live.ffErr } : null } }]).catch((e) => log("beat", e.message));
}
function every(ms, name, fn) {
  let busy = false;
  const run = async () => { if (busy) return; busy = true; try { await fn(); } catch (e) { oops(name, e); log(name, "failed:", e.message); } finally { busy = false; } };
  run(); setInterval(run, ms);
}
if (!SECRET) { console.error("OPEN_SYNC_SECRET is missing. Add it in Railway > Variables (the same value as in Vercel)."); process.exit(1); }
log("The Open One watcher starting.", AI_KEY ? "AI on." : "AI off: add ANTHROPIC_API_KEY for causes and speech flags.");
every(60e3, "movers", moverTick);
every(180e3, "radar", radarTick);
every(120e3, "speeches", speechTick);
every(600e3, "beat", beat);
every(20 * 60e3, "explainers", explainTick);
every(60e3, "releases", releaseTick);
every(60e3, "records", recordTick);
every(15 * 60e3, "watchdog", watchTick);
every(5 * 60e3, "summary", summaryTick);
every(20e3, "tests", testTick);
every(60e3, "fed live", fedLiveTick);
every(4 * 60e3, "warm", warmTick);
every(10 * 60e3, "fed live practice", livePractice);
botLoop();
process.on("unhandledRejection", (e) => { oops("unhandled", e); log("unhandled", e && e.message); });
