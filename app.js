// The Open One: front end. Plain JavaScript modules, no build step.
import {
  initMe, me, myMarkets, myAssets, isBeginner, isLearning, depth, hasStrat, levelTrader, intraday, stratsFor, followUps,
  forYouEvent, forYouHeadline, forYouStrength, relevance, greeting, windowStatus, startAlerts, openAlerts, editSetup,
  profileQuery, marketLabel, myStruggles, isProp, newsRestricted, notify,
  userTZ, plan, isPaid, authToken, rpc, loadPlan, signedIn, mySessions as mySessionsC, sbClient, setProfileLocal, hasProfile, SESSIONS as SESSIONS_C, toast, STRAT_SHORT,
} from './me.js';
import { GLOSSARY } from './glossary.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const $ = s => document.querySelector(s);
const main = $('#main');
const MKT_TZ = 'America/New_York'; // market hours
const TERMINAL = true; // Jan 2, 2027 (Alex: "scrap the old site's design"): the whole site is the command center
let TZ = userTZ();               // what the reader sees (Settings → Time zone)
const tzAbbr = (t = Date.now()) => (new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'short' }).formatToParts(new Date(t)).find(x => x.type === 'timeZoneName') || {}).value || '';
const tzCity = () => TZ.split('/').pop().replace(/_/g, ' ');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '#';

// ---------- per-viewer conveniences ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('open:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('open:' + k, JSON.stringify(v)); } catch {} },
};
function applyTheme() { const t = store.get('theme', null); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
applyTheme();
$('#themeBtn').onclick = () => { store.set('theme', document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); applyTheme(); if (started) { mountStrip(true); route(); } };

let lastRefresh = Date.now(); // when page data last refreshed (shown in the status line)
const MS_NAME = { futures: 'Futures', stocks: 'Stocks', options: 'Options', forex: 'Forex' };
// ---------- time ----------
const nyParts = (t = Date.now()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: +p.hour, mi: +p.minute, mins: +p.hour * 60 + +p.minute, dow: p.weekday };
};
const fmtTime = t => new Date(t).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const fmtDay = (t, o = { weekday: 'long', month: 'short', day: 'numeric' }) => new Date(t).toLocaleDateString('en-US', { timeZone: TZ, ...o });
const dayLabel = ds => { const today = nyParts().date; const d = new Date(ds + 'T12:00:00Z'), tm = new Date(today + 'T12:00:00Z'); const diff = Math.round((d - tm) / 864e5); const b = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }); return diff === 0 ? 'Today, ' + b : diff === 1 ? 'Tomorrow, ' + b : b; };
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60e3); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + 'h ago'; return Math.round(h / 24) + 'd ago'; };
const until = t => { const m = Math.round((t - Date.now()) / 60e3); if (m <= 0) return 'now'; if (m < 60) return `in ${m} min`; const h = Math.floor(m / 60), r = m % 60; if (h < 24) return `in ${h}h${r ? ' ' + r + 'm' : ''}`; return 'on ' + fmtDay(t, { weekday: 'long' }); };

// ---------- numbers ----------
const num = (v, dp = 2) => v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const usd = v => { if (v == null || !isFinite(v)) return '—'; if (v >= 1) return '$' + num(v, v >= 1000 ? 0 : 2); const d = Math.max(2, -Math.floor(Math.log10(v)) + 3); return '$' + v.toFixed(Math.min(d, 10)); };
const big = v => v == null ? '—' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(0) + 'K' : '$' + Math.round(v);
const chg = v => { if (v == null || !isFinite(v)) return '<span class="chg flat">—</span>'; const c = v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'flat'; return `<span class="chg ${c}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%</span>`; };
const priceOf = r => r.unit === '%' ? num(r.price, 2) + '%' : num(r.price, r.dp);
function spark(vals, w = 64, h = 20) {
  vals = (vals || []).filter(v => v != null && isFinite(v));
  if (vals.length < 3) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(h - 2 - (v - mn) / r * (h - 4)).toFixed(1)}`).join(' ');
  const col = vals[vals.length - 1] >= vals[0] ? 'var(--up)' : 'var(--down)';
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// ---------- data ----------
const cache = new Map();
// { free: true } asks for the shared (cached, instant) version even for a paid reader
// what the page on screen asked for: the 1-minute refresh only throws these away, so data loaded ahead for the
// other tabs stays ready
const pageKeys = new Set();
function apiFetch(path, free) {
  const planRoute = !free && isPaid() && /^(desk|brief|explain|memedesk|recap)\b/.test(path);
  return (planRoute ? authToken() : Promise.resolve(null)).then(tok => fetch('/api/data?fn=' + path.replace('?', '&') + (tok ? '&plan=' + plan.tier : ''), tok ? { headers: { Authorization: 'Bearer ' + tok } } : undefined)).then(async r => {
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) throw new Error('the data service isn’t reachable');
    if (!r.ok || j.error) throw new Error(j.error || 'request failed, ' + r.status);
    return j;
  });
}
// Dec 5: data loaded earlier (up to 15 minutes ago) shows straight away while a fresh copy loads in the background,
// so a tab never sits on a loading bar because its data turned a minute and a half old. When the fresh copy arrives
// the page on screen redraws itself (the same quiet redraw the 1-minute refresh does).
const STALE_OK = 15 * 60e3;
function api(path, maxAgeMs = 90e3, { free = false, ahead = false } = {}) {
  const key = (free ? 'free:' : '') + path;
  if (!ahead) pageKeys.add(key);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < maxAgeMs) return hit.p;
  if (hit && hit.ok && Date.now() - hit.t < (hit.saved ? SAVE_MAX : STALE_OK)) {
    if (!hit.next) {
      hit.next = apiFetch(path, free).then(j => {
        if (cache.get(key) === hit) cache.set(key, { t: Date.now(), p: Promise.resolve(j), ok: true, v: j });
        if (pageKeys.has(key)) redrawSoon();
        return j;
      }, e => { hit.next = null; throw e; });
      hit.next.catch(() => {});
    }
    return ahead ? hit.next : hit.p;
  }
  const p = apiFetch(path, free), ent = { t: Date.now(), p };
  cache.set(key, ent);
  p.then((j) => { ent.ok = true; ent.v = j; }, () => { if (cache.get(key) === ent) cache.delete(key); });
  return p;
}
// Jan 2 (Alex: "the website still takes ages to load"): what was loaded on the last visit (up to 45 minutes ago) is kept
// on this device, so a return visit draws every box at once from it while fresh copies load in the background (the page
// redraws itself when they arrive). Prices, the Live read and other by-the-second data are never kept. Only this reader's
// own copy is used (another account on the same device starts fresh), and signing out throws it away.
const SAVE_KEY = 'open:datacache', SAVE_MAX = 45 * 60e3, SAVE_SKIP = /^(free:)?(ticks|results|fedlive|watch|crowdtally|pulse|since|streams)\b/;
const saveWho = () => (me.user ? me.user.id : 'guest') + '|' + TZ;
function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'), now = Date.now();
    if (!s || s.w !== saveWho()) return;
    for (const [k, t, v] of s.e || []) if (now - t < SAVE_MAX && v && !cache.has(k)) cache.set(k, { t, p: Promise.resolve(v), ok: true, v, saved: true });
  } catch {}
}
function saveNow() {
  if (!started) return;
  try {
    const now = Date.now(), parts = []; let size = 0;
    [...cache.entries()].filter(([k, h]) => h.ok && h.v && now - h.t < SAVE_MAX && !SAVE_SKIP.test(k) && !h.v.error).sort((a, b) => b[1].t - a[1].t).forEach(([k, h]) => {
      const j = JSON.stringify(h.v); if (j.length > 400e3 || size + j.length > 2.5e6) return; size += j.length; parts.push(`[${JSON.stringify(k)},${h.t},${j}]`);
    });
    localStorage.setItem(SAVE_KEY, `{"w":${JSON.stringify(saveWho())},"e":[${parts.join(',')}]}`);
  } catch { try { localStorage.removeItem(SAVE_KEY); } catch {} }
}
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
let redrawT = 0;
function redrawSoon() {
  clearTimeout(redrawT);
  redrawT = setTimeout(() => { if (bootFills) { redrawSoon(); return; } if (started && document.visibilityState === 'visible' && !document.body.classList.contains('locked')) route(true); }, 700);
}
// Paid readers get an AI-written version of some data, which can take 15+ seconds. Show the shared (instant)
// version first and hand back the AI one to swap in when it's ready. Free readers just get the one request.
// Dec 8: the AI version is written only when the reader asks for it (a button), never on its own. If they asked in
// the last few minutes, the one they got shows straight away.
function twoStep(path, ttl) {
  if (!isPaid()) { const full = api(path, ttl); return { first: full, full: null, ask: null }; }
  const have = aiReady(path);
  if (have) return { first: have, full: null, ask: null };
  // each press asks afresh: a version that came back without the AI is never reused
  return { first: api(path, ttl, { free: true }), full: null, ask: () => { cache.delete(path); return api(path, ttl); } };
}
// an AI version the reader asked for keeps showing for 30 minutes (no new one is written without another press)
function aiReady(path) { const hit = cache.get(path); return hit && hit.ok && hit.v && hit.v.source === 'ai' && Date.now() - hit.t < 30 * 60e3 ? hit.p : null; }
// The button, then a bar with a countdown that updates every second. The estimate is how long the last few took.
const AI_ETA = { get: k => { try { return +localStorage.getItem('aiEta:' + k) || 20; } catch { return 20; } }, set: (k, s) => { try { localStorage.setItem('aiEta:' + k, String(Math.round(s))); } catch {} } };
// When the AI couldn't write it, the note stays (through the page's own refreshes) for 15 minutes or until a retry works
const aiFail = new Map();
const aiOffRow = (what, credits) => `<div class="ai-ask-row"><span class="ai-ask-note ai-off"><b>Your ${esc(what)} couldn’t be written right now.</b> ${credits
  ? (plan.admin ? 'Admin: the writing service’s credits have run out. Top up in the Anthropic Console (Plans & Billing), then press Try again.' : 'The writing service is down for the moment.')
  : 'The writing service didn’t answer.'} The ${esc(what)} below is the regular version, and it’s up to date.</span><button type="button" class="btn-ghost ai-go">Try again</button></div>`;
const aiAskHTML = (what = 'briefing', from = 'today’s news') => {
  const f = aiFail.get(what);
  if (f && Date.now() - f.t < 15 * 60e3) return `<li class="ai-ask">${aiOffRow(what, f.credits)}</li>`;
  return `<li class="ai-ask"><div class="ai-ask-row"><button type="button" class="btn-primary ai-go">Write my ${esc(what)}</button><span class="ai-ask-note">Written for your markets and strategy from ${esc(from)}. Takes about ${AI_ETA.get(what)} seconds.</span></div></li>`;
};
// Dec 13: a closed market still gets the button; the briefing it writes is from the weekend's headlines
const WKND_FROM = 'the headlines since the close';
function bindAiAsk(scope, what, ask, onReady) {
  const box = scope && scope.querySelector('.ai-ask'); if (!box || !ask) return;
  const go = box.querySelector('.ai-go');
  go.onclick = () => {
    track('ai-' + what.replace(/\W+/g, '-'));
    const eta = AI_ETA.get(what), t0 = Date.now();
    box.innerHTML = `<div class="ai-run" role="status"><div class="ai-run-top"><span><span class="ls-dot ai"></span>Writing your ${esc(what)}…</span><b class="ai-left">about ${eta}s left</b></div><div class="ai-bar"><i></i></div></div>`;
    const bar = box.querySelector('.ai-bar i'), left = box.querySelector('.ai-left');
    const tick = () => {
      const s = (Date.now() - t0) / 1000;
      // fills steadily toward the estimate, then creeps on slowly instead of stopping at 100%
      const p = s < eta ? s / eta * 90 : 90 + 9 * (1 - Math.exp(-(s - eta) / 15));
      bar.style.width = p.toFixed(1) + '%';
      left.textContent = s < eta ? `about ${Math.max(1, Math.ceil(eta - s))}s left` : 'almost done…';
    };
    tick(); const iv = setInterval(tick, 1000);
    ask().then(d => {
      clearInterval(iv);
      // the AI didn't write it (the server fell back to the regular version): say why instead of pretending it worked
      if (d && d.source !== 'ai' && /^error/.test(String(d.aiStatus || ''))) {
        const credits = /credit/i.test(d.aiStatus);
        aiFail.set(what, { credits, t: Date.now() });
        box.innerHTML = aiOffRow(what, credits);
        bindAiAsk(box.parentElement, what, ask, onReady);
        track('ai-unavailable');
        return;
      }
      aiFail.delete(what);
      AI_ETA.set(what, Math.min(90, Math.max(5, (AI_ETA.get(what) + (Date.now() - t0) / 1000) / 2)));
      bar.style.width = '100%'; left.textContent = 'done';
      setTimeout(() => onReady(d), 250);
    }).catch(e => {
      clearInterval(iv);
      box.innerHTML = `<div class="ai-ask-row"><button type="button" class="btn-ghost ai-go">Try again</button><span class="ai-ask-note">Couldn’t write it (${esc(e.message || 'error')}). The briefing below is still up to date.</span></div>`;
      bindAiAsk(box.parentElement, what, ask, onReady);
    });
  };
}
const errBox = (what, m) => `<div class="err" role="alert"><span>Couldn’t load ${esc(what)} (${esc(m)}). It will try again in two minutes.</span><button class="btn-ghost" onclick="location.reload()">Reload now</button></div>`;
// Dec 13: a loading box says what it's loading (a spinner, the words and a moving bar), never just grey lines
const LD_SPIN = '<i class="ld-spin" aria-hidden="true"></i>';
const skel = (n = 4, label = 'Loading…') => (label ? `<div class="ld" role="status">${LD_SPIN}<span class="ld-t">${esc(label)}</span></div><div class="ld-bar" aria-hidden="true"><i></i></div>` : '') + Array.from({ length: n }, (_, i) => `<div class="skel" style="width:${92 - i * 13}%"></div>`).join('');
// Something the reader opened or is typing in: an AI read, an explanation, past headlines, a report form
const busy = el => !!(el && (el.querySelector('.ai-run, .air-box, .repform, .wi-explain:not([hidden]), .rh-box:not([hidden])') || (el.contains(document.activeElement) && document.activeElement.matches('input, textarea, select, [contenteditable]'))));
// The loading screen waits for the first page's sections (each fill started while it's up)
let bootFills = [], bootSettled = 0;
const bootTick = () => { bootSettled++; };
// Dec 5: it also loads every other page's data before it opens, so every tab is ready the moment it's tapped.
// (A slow or failed request never holds it up past 18 seconds; anything late keeps loading in the background.)
async function bootFinish() {
  await new Promise(r => setTimeout(r, 60)); // let the page start its sections
  // Jan 2 (Alex: "the website still takes ages to load"): the loading screen no longer waits for every section (it used to
  // wait up to 18 seconds, then 3 more for the other pages). The page opens as soon as its sections are in, or after
  // 1.2 seconds at most (with the logo's 1.7-second drawing, about 2 seconds in all); a slower section shows its own
  // loading line and fills in when it arrives. The other pages' data loads after this page has filled, so it doesn't
  // slow this one down, and a tab is usually ready by the time it's tapped.
  const mine = [...(bootFills || [])];
  let done = 0;
  mine.forEach(p => p.then(() => { done++; if (window.bootProgress) window.bootProgress(0.08 + 0.92 * done / mine.length); }));
  await Promise.race([Promise.allSettled(mine), new Promise(r => setTimeout(r, 1200))]);
  bootFills = null;
  prefetchAt = Date.now();
  if (window.bootDone) window.bootDone();
  Promise.race([Promise.allSettled(mine), new Promise(r => setTimeout(r, 6000))]).then(() => {
    const go = () => { preloadEverything(); saveNow(); };
    (window.requestIdleCallback || (f => setTimeout(f, 200)))(go, { timeout: 1500 });
  });
}
async function fill(el, what, promise, render) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  if (bootFills) { const p = Promise.resolve(promise).then(() => {}, () => {}); bootFills.push(p); p.then(bootTick); }
  const isRefresh = refreshing; // the automatic refresh leaves alone anything the reader has open
  if (!el.innerHTML.trim()) el.innerHTML = skel(el.matches('.page-intro, p, span') ? 1 : 3, el.matches('.page-intro, p, span') ? '' : 'Loading ' + what + '…');
  const wasLoading = !!el.querySelector(':scope > .ld, :scope > li > .ld, :scope > .skel');
  try { const d = await promise; if (el.isConnected && !(isRefresh && busy(el))) { setHTML(el, render(d)); if (wasLoading) fadeIn(el); } }
  catch (e) { if (el.isConnected && !(isRefresh && busy(el))) { el.innerHTML = errBox(what, e.message); el._html = null; } }
}
// Dec 13: the 1-minute refresh only touches a box when what it shows has changed, so nothing on screen reloads
// When it has changed, only the parts that changed are swapped (a story's "4m ago" doesn't redraw the session plan under it).
function setHTML(el, html) {
  if (el._html === html && el.innerHTML && ![...el.children].some(c => c._src == null)) return false;
  const had = el._html != null && el.children.length;
  el._html = html;
  const t = document.createElement('template'); t.innerHTML = html;
  const nodes = [...t.content.childNodes], loose = n => n.nodeType === 3 && n.textContent.trim();
  if (!had || nodes.some(loose) || [...el.childNodes].some(loose) || [...el.children].some(c => c._src == null)) {
    el.innerHTML = html; [...el.children].forEach(c => { c._src = c.outerHTML; });
    afterDraw(el); return true;
  }
  const fresh = nodes.filter(n => n.nodeType === 1), old = [...el.children];
  fresh.forEach((n, i) => {
    const src = n.outerHTML, o = old[i];
    if (o && o._src === src) return;
    n._src = src;
    // anything the reader opened in it (a "more" fold) stays open
    if (o) { const was = [...o.querySelectorAll('details')].map(d => d.open), now = [...n.querySelectorAll('details')]; if (was.length === now.length) now.forEach((d, k) => { if (was[k]) d.open = true; }); o.replaceWith(n); } else el.appendChild(n);
  });
  old.slice(fresh.length).forEach(o => o.remove());
  afterDraw(el); return true;
}
// boxes inside that fill themselves (session timeline, recaps) are filled right away, from what they showed last time
function afterDraw(el) { if (el.querySelector('.dp-when[data-tk]:not([data-done])')) fillDayWhen(); }
function fadeIn(el) { if (!el.animate) return; el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' }); } // a fade only, so it's kept for "reduce motion" too
const stamp = d => `<p class="stamp">Updated ${fmtTime(d.updated || Date.now())}</p>`;
// The Scorecard is for admins only (Dec 1): links to it only show for them
const scLink = (label = 'Scorecard', hash = '') => plan.admin ? ` <a href="/scorecard${hash}">${label}</a>` : '';

// ---------- masthead: date, which exchanges are open ----------
const EXCH = [
  { name: 'New York', tz: 'America/New_York', open: 570, close: 960 },
  { name: 'London', tz: 'Europe/London', open: 480, close: 990 },
  { name: 'Frankfurt', tz: 'Europe/Berlin', open: 540, close: 1050 },
  { name: 'Tokyo', tz: 'Asia/Tokyo', open: 540, close: 930 },
  { name: 'Hong Kong', tz: 'Asia/Hong_Kong', open: 570, close: 960 },
];
function exchState(x) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: x.tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(y => [y.type, y.value]));
  const mins = +p.hour * 60 + +p.minute, wkend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const open = !wkend && mins >= x.open && mins < x.close;
  const hm = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'PM' : 'AM'}`;
  return { open, tip: open ? `${x.name} stock market is open until ${hm(x.close)} local time` : `${x.name} stock market is closed. It opens at ${hm(x.open)} local time${wkend ? ' on Monday' : ''}` };
}
function tick() {
  const now = new Date();
  $('#mastDate').innerHTML = `${now.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}<br><b>${now.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}</b> in ${esc(tzCity())}`;
  $('#exchanges').innerHTML = EXCH.map(x => { const s = exchState(x); return `<li class="${s.open ? 'open' : ''}" title="${esc(s.tip)}">${esc(x.name)}</li>`; }).join('');
}

// ---------- live ticker: our own, updated every second ----------
// Crypto streams from Coinbase in real time; everything else comes from /api/data?fn=ticks once a second.
const LOGO = 'https://s3-symbol-logo.tradingview.com/';
const TAPE = [
  { k: 'NQ', y: 'NQ=F', logo: 'indices/nasdaq-100.svg', dp: 2 },
  { k: 'S&P 500', y: 'ES=F', logo: 'indices/s-and-p-500.svg', dp: 2 },
  { k: 'Dow', y: 'YM=F', logo: 'indices/dow-30.svg', dp: 0 },
  { k: 'DAX', y: '^GDAXI', logo: 'indices/dax.svg', dp: 1 },
  { k: 'Nikkei', y: '^N225', logo: 'indices/nikkei-225.svg', dp: 1 },
  { k: 'EUR/USD', y: 'EURUSD=X', flags: ['EU', 'US'], dp: 5 },
  { k: 'USD/JPY', y: 'USDJPY=X', flags: ['US', 'JP'], dp: 3 },
  { k: 'GBP/USD', y: 'GBPUSD=X', flags: ['GB', 'US'], dp: 5 },
  { k: 'Gold', y: 'GC=F', logo: 'metal/gold.svg', dp: 1 },
  { k: 'Oil', y: 'CL=F', logo: 'crude-oil.svg', dp: 2 },
  { k: 'BTC', cb: 'BTC-USD', logo: 'crypto/XTVCBTC.svg', dp: 0 },
  { k: 'ETH', cb: 'ETH-USD', logo: 'crypto/XTVCETH.svg', dp: 2 },
  { k: 'SOL', cb: 'SOL-USD', logo: 'crypto/XTVCSOL.svg', dp: 2 },
];
const CB_EXTRA = { XRP: ['XRP-USD', 'crypto/XTVCXRP.svg', 4], DOGE: ['DOGE-USD', 'crypto/XTVCDOGE.svg', 5] };
const FLAG = { USD: 'US', EUR: 'EU', JPY: 'JP', GBP: 'GB', CHF: 'CH', AUD: 'AU', CAD: 'CA', NZD: 'NZ' };
function tapeItems() {
  const mine = [];
  myAssets().forEach(a => {
    const hit = TAPE.find(t => (a.ysym && t.y === a.ysym) || (t.cb && t.k === a.id));
    if (hit) { if (!mine.includes(hit)) mine.push(hit); return; }
    if (CB_EXTRA[a.id]) { const [cb, logo, dp] = CB_EXTRA[a.id]; mine.push({ k: a.id, cb, logo, dp }); return; }
    if (a.ysym && /^[A-Z]{6}=X$/.test(a.ysym)) { const b = a.ysym.slice(0, 3), q = a.ysym.slice(3, 6); mine.push({ k: b + '/' + q, y: a.ysym, flags: [FLAG[b], FLAG[q]].filter(Boolean), dp: q === 'JPY' ? 3 : 5 }); return; }
    if (a.ysym) mine.push({ k: shortName(a), y: a.ysym, dp: 2 });
  });
  // phones get a shorter strip (a very wide moving strip can render blank on iPhones)
  return [...mine, ...TAPE.filter(t => !mine.includes(t))].slice(0, innerWidth < 700 ? 10 : 16);
}
const tape = { items: [], key: '', q: {}, cb: {}, prev: {}, timer: null, ws: null, wsKeys: '', backoff: 1000 };
function tkLogo(t) {
  if (t.flags && t.flags.length) return `<span class="tk-logo pair">${t.flags.map(f => `<img src="${LOGO}country/${f}.svg" alt="" loading="lazy" onerror="this.remove()">`).join('')}</span>`;
  if (t.logo) return `<span class="tk-logo"><img src="${LOGO}${t.logo}" alt="" loading="lazy" onerror="this.parentNode.remove()"></span>`;
  return '';
}
// The command bar's key numbers (Jan 2, 2027): live from the price stream when it has them, otherwise from the
// world markets feed (refreshed every 2 minutes)
const CMD_SYMS = [['NQ=F', 'NQ', 2], ['ES=F', 'ES', 2], ['^VIX', 'VIX', 2], ['^TNX', '10Y', 3], ['DX-Y.NYB', 'DXY', 2], ['GC=F', 'Gold', 1], ['BTC-USD', 'BTC', 0], ['EURUSD=X', 'EUR/USD', 4]];
let cmdWorld = new Map();
function cmdStats() {
  const el = document.getElementById('cmdStats'); if (!el) return;
  const html = CMD_SYMS.map(([y, label, dp]) => {
    const live = tape && tape.q && tape.q[y], w = cmdWorld.get(y);
    const p = live && live.p != null ? live.p : w ? w.price : null, pc = live && live.pc ? live.pc : w && w.pct != null ? w.price / (1 + w.pct / 100) : null;
    if (p == null) return '';
    const pct = pc ? (p - pc) / pc * 100 : null, cls = pct > 0.005 ? 'up' : pct < -0.005 ? 'down' : '';
    return `<div class="cs"><small>${label}</small><span>${num(p, dp)}${y === '^TNX' ? '%' : ''}${pct != null ? `<i class="${cls}">${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(2)}%</i>` : ''}</span></div>`;
  }).join('');
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
}
function cmdWorldLoad() { api('world', 120e3, { ahead: true }).then(d => { cmdWorld = new Map(); (d.groups || []).forEach(g => (g.rows || []).forEach(r => cmdWorld.set(r.sym, r))); cmdStats(); }).catch(() => {}); }
function mountStrip(force = false) {
  const items = tapeItems();
  const key = items.map(t => t.k).join('|');
  const el = $('#strip');
  if (force || key !== tape.key || !el.querySelector('.tk-track')) {
    tape.key = key; tape.items = items;
    const row = items.map(t => `<span class="tk" data-k="${esc(t.k)}">${tkLogo(t)}<b>${esc(t.k)}</b><span class="tk-p">—</span><span class="tk-c"></span></span>`).join('');
    el.innerHTML = `<div class="tk-track" aria-hidden="true"><div class="tk-row">${row}</div><div class="tk-row">${row}</div></div><span class="sr-only">Live prices</span>`;
    el.style.setProperty('--tk-dur', Math.max(40, items.length * 6) + 's');
    renderTape(); if (typeof markTape === 'function') markTape();
  }
  startTape();
}
function renderTape() {
  if (!cmdStats._t) cmdStats._t = setTimeout(() => { cmdStats._t = 0; cmdStats(); }, 1000);
  tape.items.forEach(t => {
    let p, pc;
    if (t.cb) { const c = tape.cb[t.cb]; if (!c) return; p = c.p; pc = c.o; }
    else { const r = tape.q[t.y]; if (!r) return; p = r.p; pc = r.pc; }
    if (p == null) return;
    const ch = pc ? p - pc : null, pct = pc ? (p - pc) / pc * 100 : null;
    const dir = ch == null ? '' : ch > 0 ? 'up' : ch < 0 ? 'down' : '';
    const last = tape.prev[t.k];
    const flash = last != null && p !== last ? (p > last ? 'fl-up' : 'fl-down') : '';
    tape.prev[t.k] = p;
    const pTxt = num(p, t.dp);
    const cTxt = ch == null ? '' : `${ch > 0 ? '+' : ch < 0 ? '−' : ''}${num(Math.abs(ch), t.dp)} (${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(2)}%)`;
    document.querySelectorAll(`#strip .tk[data-k="${CSS.escape(t.k)}"]`).forEach(n => {
      const pe = n.querySelector('.tk-p'), ce = n.querySelector('.tk-c');
      // Dec 14: no forced re-layout per price (it froze slower computers for up to half a second during page changes)
      if (pe.textContent !== pTxt) { pe.textContent = pTxt; if (flash) { pe.classList.remove(flash === 'fl-up' ? 'fl-down' : 'fl-up'); pe.classList.add(flash); } }
      if (ce.textContent !== cTxt) ce.textContent = cTxt;
      const cc = 'tk-c ' + dir; if (ce.className !== cc) ce.className = cc;
    });
  });
}
async function pollTicks() {
  // Anything that streamed in the last 20 seconds is already fresher than the snapshot
  const ys = tape.items.filter(t => t.y && !(tape.q[t.y] && tape.q[t.y].live && Date.now() - tape.q[t.y].at < 20e3)).map(t => t.y);
  if (!ys.length) return;
  try {
    const r = await fetch('/api/data?fn=ticks&s=' + encodeURIComponent(ys.join(',')), { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); Object.entries(j.q || {}).forEach(([k, v]) => { const cur = tape.q[k]; if (!(cur && cur.live && Date.now() - cur.at < 20e3)) tape.q[k] = { ...v, at: Date.now() }; }); }
  } catch {}
}
// Yahoo's own live price stream (protobuf messages). Streams currencies, indexes and stocks; US futures don't stream for free.
function pbDecode(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dv = new DataView(u.buffer), out = {};
  let i = 0;
  const vint = () => { let r = 0, m = 1, b; do { b = u[i++]; r += (b & 127) * m; m *= 128; } while (b & 128 && i < u.length); return r; };
  while (i < u.length) {
    const tag = vint(), f = Math.floor(tag / 8), w = tag & 7;
    if (w === 0) out[f] = vint();
    else if (w === 5) { out[f] = dv.getFloat32(i, true); i += 4; }
    else if (w === 1) { out[f] = dv.getFloat64(i, true); i += 8; }
    else if (w === 2) { const n = vint(); out[f] = new TextDecoder().decode(u.subarray(i, i + n)); i += n; }
    else break;
  }
  return out;
}
function connectYahoo() {
  const syms = [...new Set(tape.items.filter(t => t.y).map(t => t.y))];
  const keyS = syms.join(',');
  if (tape.yws && tape.ywsKeys === keyS && tape.yws.readyState <= 1) return;
  if (tape.yws) { try { tape.yws.onclose = null; tape.yws.close(); } catch {} tape.yws = null; }
  tape.ywsKeys = keyS;
  if (!syms.length || !('WebSocket' in window)) return;
  let ws;
  try { ws = new WebSocket('wss://streamer.finance.yahoo.com/?version=2'); } catch { return; }
  tape.yws = ws;
  ws.onopen = () => { tape.ybackoff = 1000; ws.send(JSON.stringify({ subscribe: syms })); };
  ws.onmessage = e => {
    try {
      let raw = e.data; if (typeof raw !== 'string') return;
      if (raw[0] === '{') { const m = JSON.parse(raw); if (!m.message) return; raw = m.message; }
      const d = pbDecode(raw), id = d[1], p = d[2];
      if (!id || !(p > 0)) return;
      const ch = typeof d[12] === 'number' ? d[12] : null;
      const prevC = tape.q[id] && tape.q[id].pc;
      tape.q[id] = { p, pc: ch != null ? p - ch : prevC ?? null, live: true, at: Date.now() };
    } catch {}
  };
  ws.onclose = () => { if (tape.yws !== ws) return; tape.yws = null; const wait = tape.ybackoff || 1000; setTimeout(() => { if (document.visibilityState === 'visible') connectYahoo(); }, wait); tape.ybackoff = Math.min(wait * 2, 30000); };
}
function connectCoinbase() {
  const ids = [...new Set(tape.items.filter(t => t.cb).map(t => t.cb))];
  const keyIds = ids.join(',');
  if (tape.ws && tape.wsKeys === keyIds && tape.ws.readyState <= 1) return;
  if (tape.ws) { try { tape.ws.onclose = null; tape.ws.close(); } catch {} tape.ws = null; }
  tape.wsKeys = keyIds;
  if (!ids.length || !('WebSocket' in window)) return;
  let ws;
  try { ws = new WebSocket('wss://ws-feed.exchange.coinbase.com'); } catch { return; }
  tape.ws = ws;
  ws.onopen = () => { tape.backoff = 1000; ws.send(JSON.stringify({ type: 'subscribe', product_ids: ids, channels: ['ticker'] })); };
  ws.onmessage = e => { try { const d = JSON.parse(e.data); if (d.type === 'ticker' && d.product_id) tape.cb[d.product_id] = { p: +d.price, o: +d.open_24h }; } catch {} };
  ws.onclose = () => { if (tape.ws !== ws) return; tape.ws = null; setTimeout(() => { if (document.visibilityState === 'visible') connectCoinbase(); }, tape.backoff); tape.backoff = Math.min(tape.backoff * 2, 30000); };
}
function startTape() {
  connectCoinbase(); connectYahoo();
  if (tape.timer) return;
  let busy = false;
  const tick = async () => {
    if (document.visibilityState !== 'visible' || busy) return;
    busy = true; await pollTicks(); busy = false; renderTape();
  };
  tick();
  let n = 0;
  tape.timer = setInterval(() => { renderTape(); if (++n % 3 === 0) tick(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { connectCoinbase(); connectYahoo(); tick(); } });
}

// ---------- TradingView live charts and heatmaps ----------
const tvTheme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
// The page grows with the screen (app.css sizes everything in rem); pixel sizes set from here follow the same scale
const remScale = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;
function tvWidget(el, kind, cfg, height) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  el.innerHTML = '';
  if (!el.classList.contains('chartbox')) el.style.height = height + 'px';
  const c = document.createElement('div'); c.className = 'tradingview-widget-container'; c.style.height = '100%'; c.style.width = '100%';
  const w = document.createElement('div'); w.className = 'tradingview-widget-container__widget'; w.style.height = '100%'; c.appendChild(w);
  const sc = document.createElement('script'); sc.src = `https://s3.tradingview.com/external-embedding/embed-widget-${kind}.js`; sc.async = true; sc.innerHTML = JSON.stringify(cfg); c.appendChild(sc);
  el.appendChild(c);
  // If TradingView doesn't load (slow network, blocked script), try again once, then offer a button.
  const token = String(Math.random()); el.dataset.tvToken = token;
  const tries = +(el.dataset.tvTries || 0);
  const check = () => {
    if (el.dataset.tvToken !== token || !el.isConnected) return;
    // An iframe means TradingView answered and is drawing (it can be hidden in a closed tab, so don't judge by size)
    const f = el.querySelector('iframe');
    if (f) { el.dataset.tvTries = '0'; return; }
    if (kind === 'ticker-tape') return;
    if (tries < 1) { el.dataset.tvTries = String(tries + 1); tvWidget(el, kind, cfg, height); return; }
    el.dataset.tvTries = '0';
    el.innerHTML = `<div class="tv-fail"><p>The live chart didn’t load. This is usually a slow connection or an ad blocker blocking TradingView.</p><button type="button" class="btn-ghost">Reload chart</button></div>`;
    el.querySelector('button').onclick = () => tvWidget(el, kind, cfg, height);
  };
  sc.onerror = () => setTimeout(check, 500);
  setTimeout(check, 15000);
}
// ---------- countdown to bar close (TradingView's embed forces its own one off, so we draw it) ----------
const TFS = [['1', '1m', 1], ['5', '5m', 5], ['60', '1h', 60], ['240', '4h', 240], ['D', '1D', 1440]];
const chartTf = () => { const v = store.get('chartTf', null); return TFS.some(t => t[0] === v) ? v : (intraday() ? '5' : 'D'); };
function nyOffset(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: MKT_TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t / 60e3) * 60e3;
}
function marketKind(sym) {
  if (/^(BINANCE|COINBASE|BYBIT|KRAKEN|BITSTAMP|CRYPTO|OKX|BITGET|MEXC|GATEIO):/i.test(sym)) return 'crypto';
  if (/^(NASDAQ|NYSE|AMEX|ARCA|BATS|NYSEARCA):/i.test(sym)) return 'stock';
  return 'fx';
}
function barClose(sym, tf, t = Date.now()) {
  const kind = marketKind(sym), H = 36e5, M = 6e4;
  const mins = (TFS.find(x => x[0] === tf) || TFS[1])[2];
  if (kind === 'crypto') {
    if (mins === 1440) return { at: Math.floor(t / 864e5) * 864e5 + 864e5 };
    const P = mins * M; return { at: Math.floor(t / P) * P + P };
  }
  const off = nyOffset(t), ny = t + off, dayStart = Math.floor(ny / 864e5) * 864e5, tod = ny - dayStart;
  const dow = new Date(ny).getUTCDay();
  if (kind === 'stock') {
    const open = 9.5 * H, close = 16 * H;
    if (dow === 0 || dow === 6 || tod < open || tod >= close) return { closed: 'Market closed' };
    if (mins === 1440) return { at: dayStart + close - off };
    const P = mins * M; const k = Math.floor((tod - open) / P) * P + P + open;
    return { at: dayStart + Math.min(k, close) - off };
  }
  const anchor = 17 * H;
  if (dow === 6 || (dow === 5 && tod >= anchor) || (dow === 0 && tod < anchor)) return { closed: 'Market closed for the weekend' };
  if (mins === 1440) return { at: dayStart + (tod < anchor ? anchor : anchor + 864e5) - off };
  const P = mins * M; const k = Math.floor((ny - anchor) / P) * P + P + anchor;
  return { at: k - off };
}
// ---------- weekend: no news while the user's markets are shut ----------
// Futures, stocks and options: Fri 5 PM to Sun 6 PM ET. Forex: Fri 5 PM to Sun 5 PM ET. Crypto never closes.
const REOPEN_H = { futures: 18, stocks: 18, options: 18, forex: 17 };
function marketShut(m, t = Date.now()) {
  const h = REOPEN_H[m]; if (h == null) return null;
  const off = nyOffset(t), ny = t + off, day = Math.floor(ny / 864e5) * 864e5, tod = (ny - day) / 36e5, dow = new Date(ny).getUTCDay();
  if (!(dow === 6 || (dow === 5 && tod >= 17) || (dow === 0 && tod < h))) return null;
  // The Sunday reopen in New York wall time, so a clock change over the weekend doesn't put it an hour off
  const sun = new Date(day + ((7 - dow) % 7) * 864e5).toISOString().slice(0, 10);
  return wallMs(sun, `${h}:00`, 'America/New_York');
}
// null if any of these markets is open, otherwise the time the first one reopens
function allShut(markets) {
  const list = markets.filter(m => m !== 'learning');
  if (!list.length) return null;
  const r = list.map(m => marketShut(m));
  return r.some(x => x == null) ? null : Math.min(...r);
}
const SHUT_NAME = { futures: 'futures', stocks: 'stock', options: 'options', forex: 'forex' };
const showWeekendNews = () => { try { return sessionStorage.getItem('weekendNews') === '1'; } catch { return false; } };
const hmLeft = left => { left = Math.max(0, left); const h = Math.floor(left / 36e5), m = Math.floor(left % 36e5 / 6e4); return `${h ? h + 'h ' : ''}${m}m`; };
function closedHTML(reopen, label = 'The market') {
  const day = new Date(reopen).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' });
  return `<div class="closed"><p class="closed-h"><span class="closed-dot"></span>No news. ${esc(label)} is closed.</p>
    <p>Reopens ${esc(day)} at ${fmtTime(reopen)} ${tzAbbr(reopen)}, in <span data-until="${reopen}">${hmLeft(reopen - Date.now())}</span>. The briefing comes back before the open.</p>
    <button class="linkbtn" type="button" data-weekend>Show weekend headlines anyway</button></div>`;
}
function bindWeekend() { main.querySelectorAll('[data-weekend]').forEach(b => b.onclick = () => { try { sessionStorage.setItem('weekendNews', '1'); } catch {} refreshing = false; route(); }); }

const fmtLeft = ms => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
let cdTimer = null;
function tickCountdowns() {
  document.querySelectorAll('.cd[data-sym]').forEach(el => {
    if (!el.isConnected) return;
    const tf = el.dataset.tf, r = barClose(el.dataset.sym, tf), label = (TFS.find(x => x[0] === tf) || [])[1] || tf;
    el.innerHTML = r.closed ? `<span>${esc(r.closed)}</span>` : `<span>${esc(label)}<span class="cd-l"> bar closes in</span></span><b>${fmtLeft(r.at - Date.now())}</b>`;
  });
}
function ensureCdTimer() { if (!cdTimer) cdTimer = setInterval(() => { if (document.visibilityState === 'visible') tickCountdowns(); }, 1000); }
function tvChart(el, symbol) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  el.classList.add('chartbox');
  el.dataset.sym = symbol;
  const dark = tvTheme() === 'dark';
  const tf = chartTf();
  const shell = el.parentElement;
  let cd = shell && shell.querySelector(':scope > .cd, :scope > .tfrow > .cd');
  if (shell && !cd) { cd = document.createElement('div'); cd.className = 'cd'; cd.setAttribute('aria-live', 'off'); (shell.querySelector(':scope > .tfrow') || shell).appendChild(cd); }
  if (cd) { cd.dataset.sym = symbol; cd.dataset.tf = tf; tickCountdowns(); ensureCdTimer(); }
  tvWidget(el, 'advanced-chart', { autosize: true, symbol, interval: tf, timezone: 'America/New_York', theme: tvTheme(), style: '1', locale: 'en', allow_symbol_change: true, hide_volume: true, save_image: false, calendar: false, support_host: 'https://www.tradingview.com', backgroundColor: dark ? 'rgba(18,18,21,1)' : 'rgba(255,255,255,1)', gridColor: dark ? 'rgba(42,42,49,0.45)' : 'rgba(9,9,11,0.06)' }, 500);
}
function chartPicker(boxId, pickId, options) {
  const pick = document.getElementById(pickId); if (!pick) return;
  const seen = new Set(); const uniq = options.filter(o => o && o.tv && !seen.has(o.tv) && seen.add(o.tv)).slice(0, 7);
  if (!uniq.length) return;
  pick.innerHTML = uniq.map((o, i) => `<button class="chip" data-tv="${esc(o.tv)}" aria-pressed="${i === 0}">${esc(o.name || o.id)}</button>`).join('');
  pick.querySelectorAll('button[data-tv]').forEach(b => b.onclick = () => { pick.querySelectorAll('button[data-tv]').forEach(x => x.setAttribute('aria-pressed', x === b)); tvChart(boxId, b.dataset.tv); });
  addFullscreen(boxId, pick);
  const box = document.getElementById(boxId), shell = box && box.parentElement;
  if (shell && !shell.querySelector(':scope > .tfrow')) {
    const bar = document.createElement('div'); bar.className = 'tfbar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Timeframe');
    bar.innerHTML = TFS.map(([v, l]) => `<button type="button" data-tf="${v}" aria-pressed="${v === chartTf()}">${l}</button>`).join('') + `<button type="button" class="tf-reload" title="Reload chart" aria-label="Reload chart"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg></button>`;
    bar.querySelector('.tf-reload').onclick = () => tvChart(boxId, box.dataset.sym);
    bar.querySelectorAll('button[data-tf]').forEach(b => b.onclick = () => { store.set('chartTf', b.dataset.tf); document.querySelectorAll('.tfbar button[data-tf]').forEach(x => x.setAttribute('aria-pressed', x.dataset.tf === b.dataset.tf)); tvChart(boxId, box.dataset.sym); });
    // The bar-close countdown sits right next to the timeframe buttons
    const row = document.createElement('div'); row.className = 'tfrow'; row.appendChild(bar);
    const oldCd = shell.querySelector(':scope > .cd'); if (oldCd) row.appendChild(oldCd);
    shell.insertBefore(row, box);
  }
  tvChart(boxId, uniq[0].tv);
}
function addFullscreen(boxId, pick) {
  const box = document.getElementById(boxId); if (!box) return;
  let shell = box.parentElement;
  if (!shell.classList.contains('chart-shell')) {
    shell = document.createElement('div'); shell.className = 'chart-shell';
    box.parentNode.insertBefore(shell, box); shell.appendChild(box);
    const x = document.createElement('button'); x.className = 'fs-exit'; x.type = 'button';
    x.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>Exit full screen';
    x.onclick = () => exitFs(shell); shell.appendChild(x);
  }
  if (!pick.querySelector('.fs-btn')) {
    const b = document.createElement('button'); b.className = 'chip fs-btn'; b.type = 'button'; b.setAttribute('aria-label', 'Full screen'); b.title = 'Full screen';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg><span class="fs-t">Full screen</span>';
    b.onclick = () => { shell.classList.add('fs'); document.body.classList.add('fs-open'); if (shell.requestFullscreen) shell.requestFullscreen().catch(() => {}); };
    pick.appendChild(b);
  }
}
function exitFs(shell) {
  shell = shell || document.querySelector('.chart-shell.fs'); if (!shell) return;
  shell.classList.remove('fs'); document.body.classList.remove('fs-open');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exitFs(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.chart-shell.fs')) exitFs(); });

// ---------- release results: the actual number the moment data comes out ----------
const results = { map: {}, loaded: false, timer: null };
const relKey = e => `${e.country}|${e.title}|${e.time}`;
function releaseFor(e) { const r = results.map[relKey(e)]; return r && r.released && r.actual ? r : null; }
function relEffects(r) {
  const mk = myMarkets().filter(m => m !== 'learning');
  const pairs = myAssets().map(a => a.id).filter(id => /^[A-Z]{6}$/.test(id));
  const out = [];
  (r.effects || []).forEach(e => {
    if (mk.length && !mk.includes(e.market)) return;
    if (e.market === 'forex' && e.ccy) {
      const mine = pairs.filter(p => p === 'EURUSD' && p.includes(e.ccy));
      if (mine.length) { mine.forEach(p => { const flip = p.slice(3) === e.ccy; const d = e.dir === 'mixed' ? 'mixed' : flip ? (e.dir === 'up' ? 'down' : 'up') : e.dir; out.push({ ...e, label: p.slice(0, 3) + '/' + p.slice(3), dir: d }); }); return; }
    }
    if (!out.some(x => x.label === e.label)) out.push(e);
  });
  return out.slice(0, 4);
}
// Turn a release into a plain up/down call. When the rule cuts both ways, follow the market's first real move.
const REL_REACT = { futures: ['NQ', 3, 'pts'], stocks: ['NQ', 3, 'pts'], options: ['NQ', 3, 'pts'], crypto: ['BTC', 20, '$'], memes: ['BTC', 20, '$'] };
function relResolve(e, r) {
  if (e.dir === 'up' || e.dir === 'down') return { ...e, how: 'rule' };
  // held back by the 60% rule: no direction at all, not even by following the first move
  if (e.gated) return { ...e, dir: 'mixed', how: 'gated' };
  let ref = REL_REACT[e.market], flip = 1;
  if (!ref && e.market === 'forex') { ref = ['EUR/USD', 2, 'pips']; if (!/EUR\/USD/i.test(e.label) && /^(the )?(us )?dollar|^USD\b|DXY/i.test(e.label)) flip = -1; }
  const s = ref && (r.since || []).find(x => x.label === ref[0]);
  if (!s || Math.abs(s.change) < ref[1]) return { ...e, dir: 'mixed', how: 'wait' };
  return { ...e, dir: s.change * flip > 0 ? 'up' : 'down', how: 'react', move: s };
}
function relMoveTxt(m) {
  const amt = Math.abs(m.change).toLocaleString('en-US', { maximumFractionDigits: m.unit === 'pts' ? 1 : 0 });
  return `${m.label} is ${m.change < 0 ? 'down' : 'up'} ${m.unit === '$' ? '$' + amt : amt + ' ' + m.unit}`;
}
const relLens = v => v.main ? lensHTML(v.main.market === 'futures' ? 'NQ & ES' : v.main.label, v.main.dir === 'up' || v.main.dir === 'down' ? v.main.dir : null, { head: false }) : '';
function relVerdict(r) {
  const effs = relEffects(r).map(e => relResolve(e, r));
  const main = effs[0] || null;
  const name = r.name || r.title;
  const cmp = r.dir === 'up' ? 'above' : r.dir === 'down' ? 'below' : 'right at';
  const what = r.forecast ? `${name} came in at ${r.actual}, ${cmp} the ${r.forecast} expected${r.label && r.dir !== 'inline' ? `: ${r.label.toLowerCase()}` : ''}.` : `${name} came in at ${r.actual}.`;
  let head = 'No clear lean', cls = '', why = [what], risk = '';
  if (r.dir === 'inline') { why.push('Close to what markets expected, so the move usually fades fast.'); return { head: 'Little reaction expected', cls, why: why.join(' '), effs, main }; }
  if (main && (main.dir === 'up' || main.dir === 'down')) {
    head = `${main.market === 'futures' ? 'NQ & ES' : main.label} ${main.dir === 'up' ? '↗ leans higher' : '↘ leans lower'}`; cls = main.dir;
    risk = main.how === 'rule' ? main.risk || 'high' : 'high';
    if (main.how === 'rule') { if (r.text) why.push(r.text); if (main.reason) why.push(main.reason); if (main.record) why.push(main.record); }
    else if (main.paused) { why.push(main.reason); why.push(`So far, ${relMoveTxt(main.move)} since the release.`); }
    else { const rs = (main.reason || '').replace(/\s*Watch the first reaction\.?/i, '').replace(/\.$/, ''); why.push(`On paper this cuts both ways: ${rs.charAt(0).toLowerCase() + rs.slice(1)}.`); why.push(`When it's a toss-up, the first real move usually decides it, and ${relMoveTxt(main.move)} since the release.`); }
  } else if (main && (main.gated || main.mixedParts)) {
    // held back by the 60% rule: say so plainly, and don't promise a call that won't come
    head = `${main.market === 'futures' ? 'NQ & ES' : main.label}: no lean yet`;
    why.push((main.reason || '').replace(/^No (call|lean)( yet)?:\s*/i, 'No lean yet: '));
  } else if (main) {
    head = `${main.market === 'futures' ? 'NQ & ES' : main.label}: waiting for the first move`;
    why.push((main.reason || '').replace(/\s*Watch the first reaction\.?/i, ''), main.paused ? 'The lean shows as soon as the market picks a side, usually within a minute or two.' : 'The lean shows as soon as the market picks a side, usually within a minute or two.');
  }
  return { head, cls, risk, why: why.filter(Boolean).join(' '), effs, main };
}
// ---------- Surprise meter: how big the surprise was vs normal, and how hard the market reacted ----------
const SM_OF = { futures: 'NQ', stocks: 'NQ', options: 'NQ', forex: 'EURUSD', crypto: 'BTC', memes: 'BTC' };
const SM_SEG = { inline: 1, small: 2, big: 3, shock: 4, normal: 1, moved: 2, huge: 4 };
function meterMkt(m) {
  // the reader's own market first; if it has no price data (e.g. futures closed), the next one that does
  const want = [...new Set(myMarkets().map(x => SM_OF[x]).filter(Boolean)), 'NQ', 'EURUSD', 'BTC'];
  return want.find(k => m.r && m.r[k]) || null;
}
const smBar = (b, lvl) => `<span class="smt-bar" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= lvl ? 'on l' + lvl : ''}"></i>`).join('')}</span>`;
const smPct = v => (v >= 1 ? v.toFixed(2) : v.toFixed(v >= 0.1 ? 2 : 3)) + '%';
function meterHTML(r, compact = false) {
  const m = r && r.meter; if (!m) return '';
  const k = meterMkt(m), S = m.s, R = k && m.r[k], V = k && m.v[k], name = k ? m.names[k] || (k === 'EURUSD' ? 'EUR/USD' : k === 'BTC' ? 'Bitcoin' : k) : '';
  if (!S || (!S.sized && !R)) return '';
  const rows = [];
  if (S.sized) rows.push(`<div class="smt-row"><span class="smt-l">Surprise</span>${smBar(S.band, SM_SEG[S.band])}<b class="smt-w l${SM_SEG[S.band]}">${esc(S.word)}</b></div>`);
  if (R) rows.push(`<div class="smt-row"><span class="smt-l">${esc(name)} reaction</span>${smBar(R.band, SM_SEG[R.band])}<b class="smt-w l${SM_SEG[R.band]}">${esc(R.word)}${R.done ? '' : ' <small>so far</small>'}</b></div>`);
  const how = [S.sized ? `Came in ${esc(S.missTxt.replace(/^[+-]/, ''))} ${S.miss > 0 ? 'above' : 'below'} the forecast. ${S.base === 'change' ? `This number usually changes about ${esc(S.usualTxt)} from one report to the next.` : `Forecasts for this release are usually off by about ${esc(S.usualTxt)}.`}` : '',
    R ? `${esc(name)} swung ${smPct(R.pct)} in the first 15 minutes${R.done ? '' : ' so far'}, against ${smPct(R.typical)} on a normal day at this time (${R.days} days).` : ''].filter(Boolean).join(' ');
  return `<div class="smt${compact ? ' smt-c' : ''}"><p class="smt-cap">Surprise meter</p>${rows.join('')}
    ${V && V.text ? `<p class="smt-v"><b>${esc(V.head)}.</b> ${esc(V.text)}</p>` : ''}
    ${compact ? '' : `<p class="smt-how">${how}</p>`}</div>`;
}
const meterChip = r => { const S = r && r.meter && r.meter.s; return S && S.sized && (S.band === 'big' || S.band === 'shock') ? `<span class="smt-chip l${SM_SEG[S.band]}">${esc(S.word)}</span>` : ''; };
// ---------- Crowd vs the bot: readers call up or down before a big release; the site calls it after the number ----------
const CROWD = { mine: {}, tally: {}, loaded: false, err: {}, res: {} };
const CW_NAME = { NQ: 'NQ', BTC: 'Bitcoin', EURUSD: 'EUR/USD' };
const crowdOk = e => e && !e.allDay && e.impact === 'High' && (e.country === 'USD' || e.country === 'EUR');
const crowdMks = () => { const k = [...new Set(myMarkets().map(m => SM_OF[m]).filter(Boolean))]; return (k.length ? k : ['NQ']).slice(0, 3); };
const cwId = (key, mk) => key + '#' + mk;
const cwPct = (t, dir) => { const n = (t.up || 0) + (t.down || 0); return n ? Math.round((dir === 'up' ? t.up : t.down) / n * 100) : 0; };
function cwSplit(t) {
  if (!t || !(t.up + t.down)) return `<span class="cw-split faint">No other calls yet</span>`;
  const n = t.up + t.down, up = cwPct(t, 'up');
  return `<span class="cw-split"><span class="cw-bar" aria-hidden="true"><i class="up" style="width:${up}%"></i><i class="down" style="width:${100 - up}%"></i></span>${up}% up · ${n} call${n === 1 ? '' : 's'}</span>`;
}
const cwDir = d => d === 'up' ? '↑ Up' : d === 'down' ? '↓ Down' : '';
function crowdInner(key, t, r) {
  const now = Date.now(), mks = crowdMks(), done = r && r.released && r.actual, open = now < t;
  if (done || !open) {
    const rows = mks.map(mk => {
      const tot = (done ? (r.crowd || {})[mk] : (CROWD.tally[key] || {})[mk]) || { up: 0, down: 0 }, n = tot.up + tot.down;
      const cdir = n >= 3 && tot.up !== tot.down ? (tot.up > tot.down ? 'up' : 'down') : null;
      const bot = done && r.bot && r.bot[mk] && !r.bot[mk].hidden ? r.bot[mk] : null, mine = CROWD.mine[cwId(key, mk)];
      return `<div class="cw-vs"><span class="cw-mk">${CW_NAME[mk]}</span>
        <span class="cw-side"><small>Readers · before the number</small>${cdir ? `<span class="pill ${cdir}">${cwDir(cdir)} ${cwPct(tot, cdir)}%</span> <span class="faint">${n} guesses</span>` : `<span class="faint">${n ? (tot.up === tot.down ? `Split ${tot.up}–${tot.down}` : `${n} call${n === 1 ? '' : 's'}, too few to count`) : 'No guesses'}</span>`}</span>
        <span class="cw-side"><small>The site · after the number</small>${bot ? `<span class="pill ${bot.dir}">${cwDir(bot.dir)}</span>${bot.how === 'react' ? ' <span class="faint">followed the first move</span>' : ''}` : `<span class="faint">${done ? 'No call for this market' : 'Waiting'}</span>`}</span>
        <span class="cw-side"><small>You</small>${mine ? `<span class="pill ${mine}">${cwDir(mine)}</span>` : '<span class="faint">No guess</span>'}</span></div>`;
    }).join('');
    return `<p class="cw-q"><b>Crowd vs the site</b>${done ? '' : ' <span class="faint">· guesses are locked, waiting for the number</span>'}</p>${rows}
      <p class="cw-fine">Everyone is graded on the same thing: where the market is an hour after the release, from the price at the release. The crowd needs 3+ guesses. ${plan.admin ? 'Results land on the <a href="/scorecard">Scorecard</a>.' : ''}</p>`;
  }
  const voted = mks.some(mk => CROWD.mine[cwId(key, mk)]);
  const rows = mks.map(mk => {
    const mine = CROWD.mine[cwId(key, mk)];
    return `<div class="cw-row"><span class="cw-mk">${CW_NAME[mk]}</span>
      <span class="cw-btns" role="group" aria-label="Your guess for ${CW_NAME[mk]}">${['up', 'down'].map(d => `<button type="button" class="cw-b ${d}${mine === d ? ' on' : ''}" data-cv="${d}" data-mk="${mk}" aria-pressed="${mine === d}">${cwDir(d)}</button>`).join('')}</span>
      ${mine ? cwSplit((CROWD.tally[key] || {})[mk]) : ''}</div>`;
  }).join('');
  const err = CROWD.err[key];
  return `<p class="cw-q"><b>Your guess</b> Where is ${mks.map(m => CW_NAME[m]).join(' / ')} an hour after the number?</p>${rows}
    <p class="cw-fine">${err ? `<span class="cw-err">${esc(err)}</span> ` : ''}${signedIn() ? (voted ? 'Locked in when the number comes out; you can change it until then. The site shows its own lean after the number, and you’re both graded an hour later.' : 'Make your guess to see what other readers think. The site shows its lean after the number. Can the crowd beat it?') : 'Sign in to make your guess.'}</p>`;
}
const cwRes = key => CROWD.res[key] || results.map[key] || null;
function crowdHTML(e, res) {
  if (!crowdOk(e)) return '';
  const key = relKey(e);
  if (res && res.released) CROWD.res[key] = res;
  const r = cwRes(key);
  return `<div class="cw" data-cw="${esc(key)}" data-t="${e.time}" data-title="${esc(e.name || e.title)}" data-cc="${esc(e.country)}">${crowdInner(key, e.time, r)}</div>`;
}
function crowdPaint(only) {
  document.querySelectorAll('[data-cw]').forEach(el => {
    const key = el.dataset.cw; if (only && key !== only) return;
    el.innerHTML = crowdInner(key, +el.dataset.t, cwRes(key));
  });
}
async function crowdTallies(keys) {
  if (!keys.length) return;
  try { const d = await api('crowdtally?keys=' + encodeURIComponent(keys.join('~')), 15e3); keys.forEach(k => { CROWD.tally[k] = d[k] || {}; }); } catch {}
}
async function crowdLoadMine() {
  if (CROWD.loaded || !signedIn()) return;
  CROWD.loaded = true;
  try {
    const { data } = await sbClient().from('open_crowd').select('event_key, market, dir').gte('released_at', new Date(Date.now() - 3 * 864e5).toISOString());
    (data || []).forEach(x => { CROWD.mine[cwId(x.event_key, x.market)] = x.dir; });
  } catch { CROWD.loaded = false; }
}
// New call boxes on the page: load your calls, then the totals for anything you've called or that's locked
let cwTimer = 0;
function crowdHydrate() {
  clearTimeout(cwTimer);
  cwTimer = setTimeout(async () => {
    const els = [...document.querySelectorAll('[data-cw]:not([data-cwd])')]; if (!els.length) return;
    els.forEach(el => { el.dataset.cwd = '1'; });
    await crowdLoadMine();
    const now = Date.now(), need = [...new Set(els.filter(el => { const k = el.dataset.cw; return !(cwRes(k) && cwRes(k).released) && (now >= +el.dataset.t || crowdMks().some(mk => CROWD.mine[cwId(k, mk)])); }).map(el => el.dataset.cw))];
    await crowdTallies(need.slice(0, 30));
    crowdPaint();
  }, 250);
}
new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-cw]') || n.querySelector?.('[data-cw]'))))) crowdHydrate(); }).observe(document.documentElement, { childList: true, subtree: true });
async function crowdVote(b) {
  const box = b.closest('[data-cw]'); if (!box) return;
  const key = box.dataset.cw, t = +box.dataset.t, mk = b.dataset.mk, dir = b.dataset.cv, id = cwId(key, mk);
  if (!signedIn()) { CROWD.err[key] = 'Sign in to make your guess.'; return crowdPaint(key); }
  if (Date.now() >= t) return crowdPaint(key);
  const prev = CROWD.mine[id]; if (prev === dir) return;
  CROWD.mine[id] = dir; delete CROWD.err[key]; crowdPaint(key);
  const sb = sbClient();
  // An update that matched no row (the call was never saved) counts as a miss, so insert instead
  const upd = async () => { const r = await sb.from('open_crowd').update({ dir }).eq('event_key', key).eq('market', mk).eq('user_id', me.user.id).select(); return { error: r.error, n: (r.data || []).length }; };
  const ins = () => sb.from('open_crowd').insert({ event_key: key, title: box.dataset.title.slice(0, 160), country: box.dataset.cc, released_at: new Date(t).toISOString(), market: mk, dir });
  let error;
  if (prev) { const u = await upd(); error = u.error; if (!error && !u.n) ({ error } = await ins()); }
  else {
    ({ error } = await ins());
    if (error && /duplicate|23505/i.test(error.message + (error.code || ''))) { const u = await upd(); error = u.error || (u.n ? null : new Error('not saved')); }
  }
  if (error) { if (prev) CROWD.mine[id] = prev; else delete CROWD.mine[id]; CROWD.err[key] = Date.now() >= t ? 'Too late, the number is out.' : 'Couldn’t save your call. Try again.'; }
  cache.delete('crowdtally?keys=' + encodeURIComponent(key));
  await crowdTallies([key]);
  crowdPaint(key);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-cv]'); if (b) { e.preventDefault(); crowdVote(b); } });
// Someone signed out or a different person signed in: forget the last person's calls
addEventListener('open:user', () => { CROWD.mine = {}; CROWD.tally = {}; CROWD.loaded = false; CROWD.err = {}; document.querySelectorAll('[data-cwd]').forEach(el => { delete el.dataset.cwd; }); crowdHydrate(); crowdPaint(); });
const relCallPill = e => `<span class="pill ${e.dir === 'up' ? 'up' : e.dir === 'down' ? 'down' : ''}"><b>${esc(e.label)}</b> ${e.dir === 'up' ? '↗ Leans higher' : e.dir === 'down' ? '↘ Leans lower' : '… Waiting for the first move'}${e.dir === 'up' || e.dir === 'down' ? riskTag(e.how === 'react' ? 'high' : e.risk || 'high') : ''}</span>`;
function releasedHTML() {
  const now = Date.now(), gone = store.get('relDismissed', []);
  const list = Object.values(results.map).filter(r => r.released && r.actual && now - r.time < 90 * 60e3 && !gone.includes(r.key) && r.impact !== 'Low' && (r.impact === 'High' || forYouEvent(r))).sort((a, b) => b.time - a.time).slice(0, 3);
  if (!list.length) return '';
  return list.map(r => {
    const v = relVerdict(r), rest = v.effs.slice(1);
    const cls = r.ccyDir === 'good' ? 'up' : r.ccyDir === 'bad' ? 'down' : '';
    return `<article class="rel" data-key="${esc(r.key)}">
      <button class="x rel-x" aria-label="Hide this result">×</button>
      <p class="rel-top"><span class="rel-live"></span>Just released · ${fmtTime(r.time)} ${tzAbbr(r.time)} · ${esc(r.country)}</p>
      <h2 class="rel-h">${esc(r.name || r.title)}</h2>
      <p class="rel-call ${v.cls}">${esc(v.head)}${riskTag(v.risk)}</p>
      <div class="rel-nums"><div><small>Actual</small><b class="${cls}">${esc(r.actual)}</b></div>${r.forecast ? `<div><small>Forecast</small><b>${esc(r.forecast)}</b></div>` : ''}${r.previous ? `<div><small>Previous</small><b>${esc(r.previous)}</b></div>` : ''}</div>
      <p class="rel-text"><b>Why:</b> ${esc(v.why)}</p>
      ${relLens(v)}
      ${meterHTML(r)}
      ${crowdHTML(r)}
      ${rest.length ? `<div class="rel-effs">${rest.map(e => `<div class="beff">${relCallPill(e)}<span class="br">${esc(e.how === 'react' ? `Following the first move after the release.` : e.reason || '')}</span></div>`).join('')}</div>` : ''}
      ${(r.since || []).length ? `<p class="rel-since"><span>Since the release:</span> ${r.since.map(x => reactTxt(x).replace(' since</span>', '</span>')).join(' · ')}</p>` : ''}
    </article>`;
  }).join('');
}
function renderReleased() {
  const el = $('#released'); if (!el) return;
  const html = releasedHTML();
  el.innerHTML = html; el.hidden = !html;
  el.querySelectorAll('.rel-x').forEach(b => b.onclick = () => { const k = b.closest('.rel').dataset.key; store.set('relDismissed', [...store.get('relDismissed', []), k].slice(-40)); renderReleased(); });
}
async function pollResults() {
  clearTimeout(results.timer);
  let fast = false;
  try {
    if (document.visibilityState === 'visible' || !results.loaded) {
      const r = await fetch('/api/data?fn=results', { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json(); let changed = false;
        const roomWas = LS.room ? JSON.stringify(results.map[LS.room.key] || null) : '';
        (j.events || []).forEach(ev => {
          const prev = results.map[ev.key];
          if (ev.released && ev.actual && !(prev && prev.released && prev.actual)) {
            changed = true;
            if (results.loaded && me.alerts.results !== false && Date.now() - ev.time < 20 * 60e3 && ev.impact !== 'Low' && (ev.impact === 'High' || forYouEvent(ev))) {
              const effs = relEffects(ev).filter(e => e.dir !== 'mixed').map(e => `${e.label} likely ${e.dir}`).join(', ');
              notify('rel:' + ev.key, `${ev.name || ev.title}: ${ev.actual}${ev.forecast ? ` vs ${ev.forecast} forecast` : ''}`, [ev.label, effs].filter(Boolean).join('. ') + '.');
            }
          }
          results.map[ev.key] = ev;
        });
        const now = Date.now();
        fast = (j.events || []).some(ev => !ev.actual && ev.time - now < 60e3 && now - ev.time < 30 * 60e3);
        if (LS.room) {
          // redraw the room only when its result changed; otherwise just move the countdown
          renderRoom(roomWas === JSON.stringify(results.map[LS.room.key] || null));
          // poll fast from 5 minutes before the release until 15 minutes after it, then go back to normal
          if (!(results.map[LS.room.key] || {}).actual && LS.room.ev.time - now < 5 * 60e3 && now - LS.room.ev.time < 15 * 60e3) fast = 'room';
        }
        results.loaded = true;
        renderReleased();
        if (changed && started && ['today', 'calendar', 'futures', 'forex'].includes(shownPage)) route(true);
      }
    }
  } catch {}
  results.timer = setTimeout(pollResults, fast === 'room' ? 2500 : fast ? 5000 : 60000);
}

// ---------- shared pieces ----------
function withRefs(text, refs) {
  return esc(text).replace(/\[(\d+)\]/g, (m, n) => { const r = refs[+n - 1]; return r ? `<a class="ref" href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener" title="${esc(r.title)}, ${esc(r.source)}">${n}</a>` : ''; });
}
function reactTxt(r) {
  if (!r) return '';
  const sign = r.change > 0 ? '+' : r.change < 0 ? '−' : '';
  const amt = Math.abs(r.change).toLocaleString('en-US', { maximumFractionDigits: r.unit === 'pts' ? 1 : 0 });
  const val = r.unit === '$' ? `${sign}$${amt}` : `${sign}${amt} ${r.unit}`;
  const cls = `react ${r.change > 0 ? 'up' : r.change < 0 ? 'down' : ''}`;
  if (r.k && r.t) return `<button type="button" class="${cls} rx-btn" data-rk="${esc(r.k)}" data-rt="${+r.t}" aria-haspopup="dialog" title="See the price path since the story broke">${esc(r.label)} ${val} since<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M1 9l3-3 2 2 5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  return `<span class="${cls}" title="Price when the story broke ${r.from}, now ${r.now}">${esc(r.label)} ${val} since</span>`;
}
const SECTION_NAMES = { economy: 'Economy', centralbanks: 'Central banks', world: 'World and politics', companies: 'Companies', tech: 'Tech and AI', commodities: 'Energy and commodities', currencies: 'Currencies', crypto: 'Crypto', markets: 'Markets' };
const rankStories = items => [...items].sort((a, b) => relevance(b) - relevance(a));
// note: 'all' shows every relevant note, a number caps how many notes one list shows, 0 shows none
// ---------- Dec 14 (Alex): a headline opens the story here on the site; the outlet's name under it is the link out ----------
const STORY = new Map();
function stOpen(i, cls) { STORY.set(String(i.id), i); return `<button type="button" class="${cls} st-open" data-story="${esc(i.id)}" aria-haspopup="dialog">${esc(i.title)}</button>`; }
const srcLink = i => i.link ? `<a class="src-l" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener" title="Read it on ${esc(i.source)}">${esc(i.source)}<span aria-hidden="true">↗</span></a>` : esc(i.source);
function storySheetHTML(i) {
  const fy = forYouHeadline(i), d = i.dirs || {}, r = i.reaction, n = i.outlets || i.count || 1;
  const others = [...new Set((i.sources || []).filter(x => x && x !== i.source))].slice(0, 6);
  const sum = i.summary && i.summary.length > 40 && !i.summary.toLowerCase().startsWith(i.title.toLowerCase().slice(0, 40)) ? i.summary : '';
  const mks = nrShown().filter(k => d[k]);
  return `<p class="th-kick">${[SECTION_NAMES[i.section] || i.themeLabel || 'News', i.impact === 'high' ? 'Big story' : i.impact === 'medium' ? 'Notable' : '', ago(i.time)].filter(Boolean).map(esc).join(' · ')}</p>
    <h2 class="lsr-h st-h">${esc(i.title)}</h2>
    ${sum ? `<p class="hist-cap">What happened</p><p class="st-p">${esc(sum)}</p>` : ''}
    ${i.why ? `<p class="hist-cap">Why it matters</p><p class="st-p">${esc(i.why)}</p>` : ''}
    ${fy ? `<p class="st-p st-fy"><b>For you</b> ${esc(fy)}</p>` : ''}
    <div class="rel-nums nr-stats st-stats">${mks.map(k => { const v = d[k]; return `<div><small>${esc(NR_MK[k])}</small><b class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '↑' : '↓'} ${nrWord(v)}</b>${riskTag(STORY_ON[k] ? 'low' : 'high')}</div>`; }).join('')}
      <div><small>Price since</small><b class="${r ? (r.change > 0 ? 'up' : r.change < 0 ? 'down' : '') : 'flat'}">${r ? esc(`${r.label} ${r.change > 0 ? '+' : r.change < 0 ? '−' : ''}${Math.abs(r.change).toLocaleString('en-US', { maximumFractionDigits: 1 })}${r.unit === '$' ? '' : ' ' + r.unit}`) : '—'}</b></div>
      <div><small>Reported by</small><b>${n} ${n === 1 ? 'outlet' : 'outlets'}</b></div></div>
    <p class="nr-meta st-acts"><button class="linkbtn wi-x" data-x="${esc(i.id)}" aria-expanded="false">Explain this</button>${rhymeOk(i) ? `<button class="linkbtn rh-x" data-rh="${esc(i.id)}" data-rhbox="strh-${esc(i.id)}" data-h="${esc(i.title)}" aria-expanded="false">What happened last time</button>` : ''}${airBtn(i.title, true)}${svBtn({ link: i.link, title: i.title, source: i.source, time: i.time })}</p>
    <div class="wi-explain" id="x-${esc(i.id)}" hidden></div>${rhymeOk(i) ? `<div class="rh-box" id="strh-${esc(i.id)}" hidden></div>` : ''}
    <div class="st-src">
      <p class="hist-cap">Source</p>
      ${i.link ? `<a class="btn-primary st-read" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener">Read the full story on ${esc(i.source)}<span aria-hidden="true">↗</span></a>` : `<p class="st-p">${esc(i.source)}</p>`}
      ${others.length ? `<p class="st-also">Also reported by ${others.map(esc).join(', ')}.</p>` : i.confirmed === false && i.impact === 'high' ? '<p class="st-also">Only one outlet has this so far.</p>' : ''}
    </div>`;
}
function openStory(id) {
  const i = STORY.get(String(id)); if (!i) return;
  let o = $('#stModal');
  if (!o) { o = document.createElement('div'); o.id = 'stModal'; o.className = 'lsr'; document.body.appendChild(o); }
  const from = document.activeElement;
  o.hidden = false; document.body.classList.add('room-open');
  o.innerHTML = `<div class="lsr-in th-box st-box" role="dialog" aria-modal="true" aria-label="${esc(i.title)}"><div class="lsr-top"><p class="lsr-k"><span class="ls-dot st-dot"></span>${i.breaking ? 'Breaking story' : 'Story'}</p><button type="button" class="lsr-x st-x" aria-label="Close">×</button></div>${storySheetHTML(i)}</div>`;
  bindExplain(o.querySelector('.st-box'), [i]);
  const close = () => { o.hidden = true; o.innerHTML = ''; document.body.classList.remove('room-open'); if (from && from.focus) from.focus({ preventScroll: true }); };
  o.querySelector('.st-x').onclick = close; o.onclick = ev => { if (ev.target === o) close(); };
  o.closeSheet = close; o.querySelector('.st-x').focus({ preventScroll: true });
  track('story-open');
}
document.addEventListener('click', ev => {
  const t = ev.target; if (!t.closest) return;
  const b = t.closest('[data-story]'); if (b) { ev.preventDefault(); openStory(b.dataset.story); return; }
  // anywhere on a story's card or row opens it, except its own links, buttons and opened boxes
  const c = t.closest('.st-card[data-sid]'); if (!c || t.closest('a, button, input, select, textarea, summary, label, [role=button], .wi-explain, .rh-box, .air-box, .sec-ai-out')) return;
  if (getSelection && String(getSelection()).length > 2) return; // selecting text isn't a click
  openStory(c.dataset.sid);
});
document.addEventListener('keydown', ev => { const o = $('#stModal'); if (ev.key === 'Escape' && o && !o.hidden && o.closeSheet) o.closeSheet(); });
function storyList(items, opts = {}) {
  let left = opts.notes === 'all' ? Infinity : opts.notes ?? 3;
  const seenWhy = new Set();
  return items.map(i => { const st = forYouStrength(i); const show = st >= 1 && left > 0; if (show) left--; const dup = i.why && seenWhy.has(i.why); if (i.why) seenWhy.add(i.why); return storyItem(dup ? { ...i, why: null } : i, { ...opts, fy: show, mark: st >= (opts.markAt || 1) }); }).join('');
}
function storyItem(i, { why = true, explain = false, fy: showFy = true, mark = null } = {}) {
  const fy = showFy ? forYouHeadline(i) : null;
  const isMine = mark ?? !!fy;
  const showWhy = why && i.why && (depth() !== 'quick' || !fy);
  return `<li class="st-card${isMine ? ' mine' : ''}" data-id="${esc(i.id)}" data-sid="${esc(i.id)}">
    ${stOpen(i, 't')}
    ${showWhy ? `<div class="why">${esc(i.why)}</div>` : ''}
    ${fy ? `<div class="fy"><b>For you</b>${esc(fy)}</div>` : ''}
    <div class="meta">${i.breaking ? '<span class="brk">Breaking</span>' : ''}<span class="imp ${esc(i.impact || 'low')}">${i.impact === 'high' ? 'Big story' : i.impact === 'medium' ? 'Notable' : 'Minor'}</span><span>${esc(SECTION_NAMES[i.section] || i.themeLabel || '')}</span><span>${srcLink(i)}${(i.outlets || i.count) > 1 ? ` and ${(i.outlets || i.count) - 1} more` : i.impact === 'high' && i.confirmed === false ? ' only <span class="unconf" title="Only one outlet has this so far">not yet confirmed</span>' : ''}</span><span>${ago(i.time)}</span>${reactTxt(i.reaction)}
      ${explain ? `<button class="linkbtn wi-x" data-x="${esc(i.id)}" aria-expanded="false">Explain this</button>` : ''}${rhymeBtn(i)}</div>
    ${explain ? `<div class="wi-explain" id="x-${esc(i.id)}" hidden></div>` : ''}${rhymeBox(i)}</li>`;
}
function eventRow(e, mini = false, showFy = true) {
  const past = e.time < Date.now() - 5 * 60e3, soon = !past && e.time - Date.now() < 60 * 60e3;
  const rel = releaseFor(e);
  const fp = [rel ? `Actual ${rel.actual}` : '', e.forecast && `Expected ${e.forecast}`, e.previous && `Last ${e.previous.split('|')[0]}`].filter(Boolean).join(', ');
  const fy = showFy ? forYouEvent(e) : null;
  const deep = depth() !== 'quick';
  const body = [(isBeginner() || depth() === 'deep') && e.what ? `<p>${esc(e.what)}</p>` : '', `<p>${esc(e.why)}</p>`, e.note && deep ? `<p class="note">${esc(e.note)}</p>` : '', mini && fp ? `<p class="small">${esc(fp)}</p>` : '', meterHTML(rel, mini), crowdHTML(e)].join('');
  return `<details class="ev${past ? ' past' : ''}${soon ? ' soon' : ''}${mini ? ' mini' : ''}"><summary>
      <span class="t">${e.allDay ? 'All day' : fmtTime(e.time)}</span><span class="dot ${e.impact}" title="${e.impact} impact"></span>
      ${mini ? '' : `<span class="cc">${esc(e.country)}</span>`}
      <span class="nm">${esc(e.name)}<small>${mini ? esc(e.country) + (e.name !== e.title ? ', ' + esc(e.title) : '') : (e.name !== e.title ? esc(e.title) : '')}</small></span>
      ${mini ? (rel ? `<span class="ev-res"><span class="act ${rel.dir || ''}">${esc(rel.actual)}</span>${meterChip(rel)}</span>` : '') : `<span class="fp">${rel ? `<b class="act ${rel.dir || ''}">${esc(rel.actual)}</b> ${meterChip(rel)}` : ''}${esc(fp.replace(/^Actual [^,]*, ?/, ''))}</span>`}
      ${fy ? `<span class="fy"><b>For you</b>${esc(fy)}</span>` : ''}</summary>
    <div class="body">${body}</div></details>`;
}
function qcell(r, label) { const lb = label || r.label || r.short || '', pair = /^[A-Z]{3}\/[A-Z]{3}$/.test(lb) ? 'FX:' + lb.replace('/', '') : ''; return `<div class="qcell"${pair ? ` data-tvgo="${pair}" data-tvname="${esc(lb)}" role="button" tabindex="0" title="Show ${esc(lb)} on the chart"` : ''}><span><b>${esc(label || r.label || r.short)}</b>${r.name && label ? `<small>${esc(r.name)}</small>` : ''}</span><span class="r">${r.unit === '%' ? num(r.price, 2) + '%' : num(r.price, r.dp)}<br>${chg(r.pct ?? r.changePct)}</span></div>`; }

// ---------- "This rhymes with…": the last times a headline like this showed up, and what price did next ----------
const RHYME_OF = { futures: 'NQ', stocks: 'NQ', options: 'NQ', crypto: 'BTC', memes: 'BTC', forex: 'EURUSD' };
const rhymeMks = () => { const k = [...new Set(myMarkets().map(m => RHYME_OF[m]).filter(Boolean))]; return (k.length ? k : ['NQ']).slice(0, 2); };
const rhymeOk = i => i && i.theme && (i.impact === 'high' || i.impact === 'medium') && !i.noise;
const rhymeBtn = i => rhymeOk(i) ? `<button class="linkbtn rh-x" data-rh="${esc(i.id)}" data-h="${esc(i.title)}" aria-expanded="false">What happened last time</button>` : '';
const rhymeBox = i => rhymeOk(i) ? `<div class="rh-box" id="rh-${esc(i.id)}" hidden></div>` : '';
const RH_NAME = { NQ: 'NQ', BTC: 'Bitcoin', EURUSD: 'EUR/USD' };
function rhymeMove(v, unit) { const sign = v > 0 ? '+' : v < 0 ? '−' : ''; const a = Math.abs(v); return unit === '$' ? `${sign}$${num(a, 0)}` : unit === 'pips' ? `${sign}${num(a, 0)} pips` : `${sign}${num(a, a >= 100 ? 0 : 1)} pts`; }
function rhymeHTML(d) {
  const mk = Object.entries(d.markets || {});
  const blocks = mk.map(([k, x]) => {
    if (x.n < 4) return `<div class="rh-m"><p class="rh-h">${esc(RH_NAME[k])}</p><p class="rh-thin">${x.n ? `Only ${x.n} similar headline${x.n === 1 ? '' : 's'} so far` : 'No similar headlines saved yet'}. This fills in as the site saves more history.</p></div>`;
    const lean = x.flat * 2 >= x.n ? '' : x.down >= 3 && x.down >= x.up * 2 ? 'down' : x.up >= 3 && x.up >= x.down * 2 ? 'up' : '';
    const head = x.flat * 2 >= x.n ? `${RH_NAME[k]} barely moved ${x.flat} of ${x.n} times` : lean ? `${RH_NAME[k]} ${lean === 'down' ? 'fell' : 'rose'} ${lean === 'down' ? x.down : x.up} of ${x.n} times` : `${RH_NAME[k]} went both ways: up ${x.up}, down ${x.down} of ${x.n}`;
    return `<div class="rh-m"><p class="rh-h ${lean}">${esc(head)} <span>in the next hour</span></p>
      <p class="rh-sub">Typical move ${esc(rhymeMove(x.median, x.unit))}${x.flat ? ` · ${x.flat} barely moved` : ''}</p>
      <ul class="rh-list">${x.examples.map(e => `<li><span class="rh-d">${new Date(e.time).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}</span><span class="rh-t">${esc(e.headline)} <small>${esc(e.source || '')}</small></span><span class="rh-v ${e.way === 'up' ? 'up' : e.way === 'down' ? 'down' : ''}">${esc(rhymeMove(e.move, x.unit))}</span></li>`).join('')}</ul></div>`;
  }).join('');
  return `<p class="hist-cap">This rhymes with…</p>${blocks}<p class="rh-foot">Past headlines on the same topic${d.theme ? ` (${esc(d.theme)})` : ''} read the same way, from the last ${d.days} days. What happened before, not a promise. Small samples can mislead.</p>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('.rh-x'); if (!b) return;
  ev.preventDefault();
  const box = document.getElementById(b.dataset.rhbox || 'rh-' + b.dataset.rh); if (!box) return;
  if (!box.hidden) { box.hidden = true; b.textContent = 'What happened last time'; b.setAttribute('aria-expanded', 'false'); return; }
  box.hidden = false; b.textContent = 'Hide'; b.setAttribute('aria-expanded', 'true');
  box.innerHTML = skel(2, 'Finding the last times…');
  api('rhyme?' + new URLSearchParams({ id: b.dataset.rh, h: b.dataset.h, mk: rhymeMks().join(',') }).toString(), 15 * 60e3).then(d => { box.innerHTML = rhymeHTML(d); }).catch(e => { box.innerHTML = errBox('past headlines', e.message); });
});

// Explain-this panels (written by AI when available)
const explainOpen = new Set();
function explainURL(i) {
  const r = i.reaction ? `${i.reaction.label} ${i.reaction.change > 0 ? '+' : ''}${i.reaction.change} ${i.reaction.unit} since it broke` : '';
  return 'explain?' + new URLSearchParams({ title: i.title, summary: (i.summary || '').slice(0, 400), source: i.source || '', reaction: r }).toString() + '&' + profileQuery();
}
function bindExplain(root, items) {
  // Start from what is actually open on screen, so one click opens Explain after the list is redrawn
  explainOpen.clear();
  root.querySelectorAll('.wi-x').forEach(b => { const box = root.querySelector('#x-' + CSS.escape(b.dataset.x)); if (box && !box.hidden) explainOpen.add(b.dataset.x); });
  root.querySelectorAll('.wi-x').forEach(b => b.onclick = () => {
    const id = b.dataset.x, item = items.find(x => x.id === id), box = root.querySelector('#x-' + CSS.escape(id));
    if (!item || !box) return;
    if (explainOpen.has(id) && !box.hidden) { explainOpen.delete(id); box.hidden = true; b.textContent = 'Explain this'; b.setAttribute('aria-expanded', 'false'); return; }
    explainOpen.add(id); box.hidden = false; b.textContent = 'Hide explanation'; b.setAttribute('aria-expanded', 'true');
    box.innerHTML = skel(2, 'Finding the last times…');
    api(explainURL(item), 864e5).then(x => {
      box.innerHTML = `<dl class="xp"><dt>What’s going on</dt><dd>${esc(x.what)}</dd><dt>How it hits markets</dt><dd>${esc(x.why)}</dd><dt>How markets reacted</dt><dd>${esc(x.reaction)}</dd>${x.for_you ? `<dt>For you</dt><dd><mark>${esc(x.for_you)}</mark></dd>` : ''}</dl>${srcHTML(x.sources)}<p class="aifoot">Source: ${esc(item.source || 'unknown')}${x.source === 'ai' ? ' · Written from the headline' + ((x.sources || []).length ? ' and the sources above' : '') + ', numbers fact-checked' : ''} · ${reportBtn(item.title, item.link, 'news')}</p>`;
    }).catch(e => { box.innerHTML = errBox('the explanation', e.message); });
  });
}

// ---------- personal prices ----------
async function personalData() {
  const mk = myMarkets(), as = myAssets();
  const jobs = { world: api('world', 120e3), cal: api('calendar', 10 * 60e3) };
  if (as.some(a => a.lv === 'fut') || levelTrader()) jobs.fut = api('markets?section=futures');
  if (as.some(a => a.lv === 'fx' || (a.ccy && !a.ysym))) jobs.fx = api('markets?section=forex');
  if (mk.includes('crypto') || as.some(a => a.lv === 'btc')) jobs.crypto = api('crypto');
  if (as.some(a => a.em)) jobs.opt = api('markets?section=options');
  if (mk.includes('memes')) jobs.memes = api('memes');
  if (as.some(a => a.sector)) jobs.movers = api('movers', 2 * 60e3);
  const keys = Object.keys(jobs), res = await Promise.allSettled(keys.map(k => jobs[k]));
  const out = {}; keys.forEach((k, i) => { out[k] = res[i].status === 'fulfilled' ? res[i].value : null; });
  return out;
}
function assetView(a, D) {
  const rows = D.world ? D.world.groups.flatMap(g => g.rows) : [];
  const find = (arr, s) => (arr || []).find(x => x.short === s);
  if (a.lv === 'fut' && D.fut) { const L = find(D.fut.leaders, a.short); if (L) return { a, price: L.price, dp: L.dp, pct: L.changePct, L, adr: L.levels && L.levels.adr }; }
  if (a.lv === 'fx' && D.fx) { const L = find(D.fx.leaders, a.short); if (L) return { a, price: L.price, dp: L.dp, pct: L.changePct, L, adr: L.levels && L.levels.adr }; }
  if (a.lv === 'btc' && D.crypto && D.crypto.btc) { const b = D.crypto.btc; return { a, price: b.price, dp: 0, pct: b.changePct, money: true, L: { ...b, name: 'Bitcoin', dp: 0 }, adr: b.levels && b.levels.adr }; }
  if (a.em && D.opt) { const e = (D.opt.expectedMove || []).find(x => x.short === a.em); if (e) { const r = rows.find(x => x.sym === a.ysym); return { a, price: e.price, dp: 0, pct: r ? r.pct : null, note: `Options price in a move of about ±${num(e.move, 0)} points today.` }; } }
  if (a.ysym) { const r = rows.find(x => x.sym === a.ysym); if (r) return { a, price: r.price, dp: r.dp, pct: r.pct, unit: r.unit, money: /BTC|ETH|SOL/.test(a.id) }; }
  if (a.ccy && D.fx) { const q = find(D.fx.quotes, a.short); if (q) return { a, price: q.price, dp: q.dp, pct: q.changePct }; }
  if (a.sector && D.movers) { const s = D.movers.sectors.find(x => x.sym === a.sector); if (s) return { a, price: null, pct: s.pct, sectorName: s.name }; }
  if (D.crypto && a.short) { const c = D.crypto.coins.find(x => x.symbol === a.short); if (c) return { a, price: c.price, dp: c.price > 100 ? 0 : c.price > 1 ? 2 : 4, pct: c.ch24, money: true }; }
  if (a.chain !== undefined && D.memes) { const hot = D.memes.hot.filter(t => !a.chain || t.chain === a.chain); return { a, meme: true, count: hot.length, top: hot.slice(0, 2) }; }
  return null;
}
const shortName = a => a.short && !/^(NQ|ES|Oil|Gold|10Y)$/.test(a.short) ? a.short : a.id === 'index' ? 'Index funds' : a.chain !== undefined ? a.label.replace(' memecoins', '') : a.id.length <= 6 ? a.id : a.label.split(' (')[0];

// ================= pages =================
const PAGES = {};
let refreshing = false, shownPage = null, started = false;
// state: what the page frame was drawn for (e.g. market open or closed); a refresh redraws the frame when it changes
let layoutState = '';
function layout(html, state = '') { if (refreshing && main.dataset.page === shownPage && main.innerHTML && state === layoutState) return false; layoutState = state; main.innerHTML = html; return true; }

// ---------- Today: the front page ----------
function leadHTML(d) {
  const effects = s => s.effects && s.effects.length ? `<p class="effects"><span class="lbl">Markets it touches</span>${s.effects.map(e => tvForLabel(e.market) ? `<button type="button" class="eff eff-b" data-qc="${esc(tvForLabel(e.market))}" data-qct="${esc(e.market)}" title="Open ${esc(e.market)} chart">${esc(e.market)}</button>` : `<span class="eff">${esc(e.market)}</span>`).join('')}</p>` : '';
  const used = [...new Set([...(d.stories || []).map(s => s.ref), ...((d.summary || '') + JSON.stringify(d.forYou || [])).match(/\[(\d+)\]/g)?.map(x => +x.slice(1, -1)) || []])].filter(n => d.refs[n - 1]).sort((a, b) => a - b);
  return `<p class="kicker"><span class="live" aria-hidden="true"></span>The main story · Updated ${fmtTime(d.updated)}${d.source === 'ai' ? ' · Written from live prices and news' : ''}</p>
    <h1 class="lead-h">${esc(d.headline)}</h1>
    <p class="lead-sum">${withRefs(d.summary || '', d.refs)}</p>
    <ol class="stories">${(d.stories || []).map(s => { const r = d.refs[s.ref - 1] || {}; return `<li>
      <h3><a href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener">${esc(s.headline)}</a></h3>
      ${s.why ? `<p>${esc(s.why)}</p>` : ''}${effects(s)}
      <p class="src">${esc(r.source || '')}${r.time ? ', ' + ago(r.time) : ''}${s.since ? ' ' + reactTxt(s.since) : ''}</p></li>`; }).join('')}</ol>
    ${(d.across || []).length ? `<dl class="across">${d.across.map(a => `<div><dt>${esc(a.area)}</dt><dd>${withRefs(a.text, d.refs)}</dd></div>`).join('')}</dl>` : ''}
    ${used.length ? `<details class="sources"><summary>Sources (${used.length})</summary><ol>${used.map(n => { const r = d.refs[n - 1]; return `<li value="${n}"><a href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener">${esc(r.title)}</a> <span class="faint">${esc(r.source)}, ${ago(r.time)}</span></li>`; }).join('')}</ol></details>` : ''}`;
}
function guideHTML() {
  if (store.get('guideDone', false)) return '';
  return `<section class="guide" id="guide"><button class="x" id="guideX" aria-label="Hide this guide">×</button>
    <div class="guide-t"><h2>How to use The Open One</h2>
    <p>What’s happening in the world, and what it will likely do to the market you trade.</p></div>
    <ol>
      <li><b>Read the briefing</b>The 3 stories that matter most for your markets.</li>
      <li><b>Watch the chart</b>Your market, live, right next to the news.</li>
      <li><b>See what’s next</b>What’s likely to happen, and a game plan for your strategy.</li>
      <li><b>Go deeper</b>Blue-dot tabs are your markets. Stuck on a word? <a href="/glossary">Glossary</a>.</li>
    </ol></section>`;
}
// Where a story came from, and whether more than one outlet has it
function srcLine(b) {
  const list = (b.sources && b.sources.length ? b.sources : [b.source]).filter(Boolean);
  if (list.length > 1) return `<span title="${esc(list.join(', '))}">${esc(list[0])} and ${list.length - 1} more</span>`;
  return `${esc(list[0] || '')}${b.confirmed === false ? ' <span class="unconf" title="Only one outlet has this so far. Calls on it count half in the overall summary.">Reported by one outlet so far</span>' : ''}`;
}
// ---------- report a mistake ----------
function reportBtn(headline, link, page) { return `<button class="linkbtn rep" type="button" data-rep="${esc(page)}" data-h="${esc(String(headline || '').slice(0, 300))}" data-l="${esc(String(link || '').slice(0, 1000))}">Report a mistake</button>`; }
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-rep]'); if (!b) return;
  const host = b.parentElement; if (host.querySelector('.repform')) { host.querySelector('.repform').remove(); return; }
  const f = document.createElement('form'); f.className = 'repform';
  f.innerHTML = `<label class="sr" for="rp-${host.dataset.k || ''}">What’s wrong?</label><textarea rows="2" maxlength="1000" placeholder="What’s wrong? For example: the price is off, the story is old, or the call makes no sense." required></textarea><div class="repbar"><button class="btn-primary sm" type="submit">Send</button><button class="linkbtn" type="button" data-cancel>Cancel</button><span class="repmsg" aria-live="polite"></span></div>`;
  host.appendChild(f); f.querySelector('textarea').focus();
  f.querySelector('[data-cancel]').onclick = () => f.remove();
  f.onsubmit = async ev => {
    ev.preventDefault();
    const msg = f.querySelector('.repmsg'), text = f.querySelector('textarea').value.trim();
    if (text.length < 3) { msg.textContent = 'Add a few words about what’s wrong.'; return; }
    f.querySelector('[type=submit]').disabled = true; msg.textContent = 'Sending…';
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/open_reports`, { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ headline: b.dataset.h, link: b.dataset.l, page: b.dataset.rep, problem: text }) });
      if (!r.ok) throw new Error(r.status);
      f.innerHTML = '<p class="repok">Thanks. We’ll check it and fix it.</p>'; setTimeout(() => f.remove(), 4000);
    } catch { msg.textContent = 'Couldn’t send right now. Try again in a minute.'; f.querySelector('[type=submit]').disabled = false; }
  };
});
function whenShort(t) {
  const d = new Date(t), today = d.toLocaleDateString('en-US', { timeZone: TZ }) === new Date().toLocaleDateString('en-US', { timeZone: TZ });
  return `${today ? 'Today' : d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' })} ${fmtTime(t)} ${tzAbbr(t)}`;
}
function whenPill(w) {
  if (w.kind === 'now') return `Now: within ~10 min`;
  if (w.kind === 'priced') return 'Already reacted';
  return whenShort(w.time);
}
function whenWhy(w, b) {
  const slot = w.step === 60 ? 'hour' : 'half hour';
  const mkt = (w.market || '').split(' (')[0].replace('Nasdaq futures', 'NQ') || 'Price';
  const size = w.typical ? ` ${mkt} usually moves about ${unitTxt(w.typical, w.unit)} in that ${slot}${w.rank === 1 ? ', the busiest of the day' : w.rank && w.rank <= 3 ? ', one of the busiest of the day' : ''}.` : '';
  const broke = b && b.time ? ` It broke at ${fmtTime(b.time)} ${tzAbbr(b.time)}.` : '';
  if (w.kind === 'now') return `Futures are trading, so fresh news like this usually hits price within 5–15 minutes.${broke} Watch the next few candles.`;
  if (w.kind === 'priced') return `Price usually reacts within minutes of a headline, so the first move has most likely happened. Check “Already moved” below.`;
  if (w.kind === 'reopen') return `The market is closed right now, so this hits price ${w.label}, often as a gap at the open.`;
  return `Most likely to hit price at ${w.label}.${size}`;
}
function testWhen(t) {
  const d = new Date(t), same = d.toLocaleDateString('en-US', { timeZone: TZ }) === new Date().toLocaleDateString('en-US', { timeZone: TZ });
  return `${same ? 'today' : d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' })} ${fmtTime(t)} ${tzAbbr(t)}`;
}
// ---------- when price usually moves ----------
const TIMING_KEY = { futures: 'NQ', stocks: 'NQ', options: 'NQ', forex: 'EURUSD', crypto: 'BTC', memes: 'BTC' };
const TIMING_NAME = { NQ: 'NQ', ES: 'ES', EURUSD: 'EUR/USD', BTC: 'Bitcoin' };
function timingKeys() {
  const ks = [...new Set(myMarkets().map(m => TIMING_KEY[m]).filter(Boolean))];
  if (ks.includes('NQ') && myAssets().some(a => a.id === 'ES') && !myAssets().some(a => a.id === 'NQ')) ks[ks.indexOf('NQ')] = 'ES';
  return ks.length ? ks : ['NQ'];
}
function unitTxt(v, u) { return u === '$' ? '$' + num(v, 0) : num(v, 0) + (u === 'pips' ? ' pips' : ' pts'); }
function timingHTML(d) {
  // the same release can be listed twice (e.g. CPI month and year figures share a name): show it once
  d = { ...d, slots: d.slots.map(x => ({ ...x, events: x.events.filter((e, i, a) => a.findIndex(o => o.name === e.name) === i) })) };
  d.best = d.best.map(b => d.slots.find(x => x.time === b.time) || b);
  const sl = d.slots.filter(x => x.typical != null);
  if (!sl.length) return '<p class="empty">Not enough price history yet.</p>';
  const mx = Math.max(...sl.map(x => x.typical)), now = Date.now();
  const span = t => `${fmtTime(t).replace(/ [AP]M$/, '')}–${fmtTime(t + d.step * 6e4)}`;
  const best = d.best.map(x => span(x.time));
  const evs = d.slots.flatMap(x => x.events.map(e => ({ ...e, slot: x })));
  const big = evs.filter(e => e.impact === 'High');
  const dayName = new Date(d.slots[0].time).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' });
  const lead = `<p class="tm-lead">${esc(TIMING_NAME[d.key] || d.name)} usually moves most <b>${best.slice(0, 2).join('</b> and <b>')}</b>${best[2] ? ` and <b>${best[2]}</b>` : ''} ${tzAbbr()}.${big.length ? ` ${dayName} also has <b>${big.map(e => `${esc(e.name)} at ${fmtTime(e.time)}`).join('</b> and <b>')}</b>, which can be bigger than any normal half hour.` : evs.length ? ` ${dayName}’s scheduled releases: ${evs.slice(0, 3).map(e => `${esc(e.name)} at ${fmtTime(e.time)}`).join(', ')}.` : ` No big scheduled releases ${dayName}.`}</p>`;
  // open on the slot happening now, else the next busy one, else the busiest
  const pick = d.slots.findIndex(x => now >= x.time && now < x.time + d.step * 6e4) >= 0 ? d.slots.findIndex(x => now >= x.time && now < x.time + d.step * 6e4)
    : Math.max(0, d.slots.findIndex(x => x.time > now && (x.level === 'big' || x.events.length)));
  const hourMark = (x, i) => new Date(x.time).getUTCMinutes() === 0 && i % (d.step === 60 ? 3 : 2) === 0;
  const bars = d.slots.map((x, i) => {
    const h = x.typical ? Math.max(6, x.typical / mx * 100) : 2, live = now >= x.time && now < x.time + d.step * 6e4, past = now >= x.time + d.step * 6e4;
    const tip = `${fmtTime(x.time)}–${fmtTime(x.time + d.step * 6e4)}: usually about ${x.typical != null ? unitTxt(x.typical, d.unit) : '—'} from high to low${x.tag ? '. ' + x.tag : ''}${x.events.length ? '. Today: ' + x.events.map(e => e.name).join(', ') : ''}`;
    return `<div class="tm-col${live ? ' now' : ''}${past ? ' past' : ''}${i === pick ? ' sel' : ''}" data-tmi="${i}" role="button" tabindex="0" aria-label="${esc(tip)}"><div class="tm-ev">${x.events.length ? `<i class="${x.events.some(e => e.impact === 'High') ? 'hi' : ''}"></i>` : ''}</div><div class="tm-bar"><span class="${x.level}" style="height:${h}%"></span></div><div class="tm-t${hourMark(x, i) && (i / (d.step === 60 ? 3 : 2)) % 2 ? ' odd' : ''}">${hourMark(x, i) ? esc(fmtTime(x.time).replace(':00', '')) : ''}</div></div>`;
  }).join('');
  const list = [...d.best.map(x => ({ x, why: 'One of the 3 busiest windows' })), ...evs.filter(e => !d.best.includes(e.slot)).map(e => ({ x: e.slot, why: 'Scheduled release' }))]
    .sort((a, b) => a.x.time - b.x.time)
    .map(({ x, why }) => `<li><span class="tm-when">${fmtTime(x.time)}</span><span><b>${x.events.length ? esc(x.events.map(e => e.name).join(', ')) : esc(x.tag || why)}</b> · usually ${unitTxt(x.typical || 0, d.unit)} high to low</span></li>`).join('');
  const key = 't' + Math.random().toString(36).slice(2, 8);
  TMC.set(key, d);
  return `${lead}<div class="tm-box" data-tmc="${key}"><div class="tm-chart" role="group" aria-label="Typical move size for each ${d.step === 60 ? 'hour' : 'half hour'} of the day. Choose a bar for details.">${bars}</div>
    <div class="tm-detail" aria-live="polite">${tmDetailHTML(d, pick)}</div></div>
    <div class="tm-key"><span><i class="big"></i>Busiest</span><span><i class="mid"></i>Normal</span><span><i class="low"></i>Quiet</span><span><i class="ev"></i>Scheduled release</span></div>
    ${list ? `<ul class="tm-list">${list}</ul>` : ''}
    <p class="tm-note">Bar height is the typical high-to-low range in that ${d.step === 60 ? 'hour' : 'half hour'} over the last ${d.days} trading days. It shows <i>when</i> price tends to move, not which way. The direction comes from the briefing above.</p>`;
}
// Click a bar: how big the move usually is then, and what's scheduled (with the briefing's expected reaction)
const TMC = new Map();
const TM_LEVEL = { big: 'One of the busiest times of the day', mid: 'A normal amount of movement', low: 'Usually quiet' };
function tmDetailHTML(d, i, outlook = null) {
  const x = d.slots[i]; if (!x) return '';
  const now = Date.now(), end = x.time + d.step * 6e4;
  const vals = d.slots.filter(s => s.typical != null).map(s => s.typical).sort((a, b) => a - b);
  const med = vals.length ? vals[Math.floor(vals.length / 2)] : 0;
  const ratio = med && x.typical ? x.typical / med : null;
  const name = TIMING_NAME[d.key] || d.name;
  const when = now >= x.time && now < end ? 'Happening now' : end <= now ? 'Earlier today' : `In ${hmLeft(x.time - now)}`;
  const ev = x.events.map(e => {
    const o = (outlook || []).find(o => o.title && e.name && (o.title.toLowerCase().includes(e.name.toLowerCase()) || e.name.toLowerCase().includes(o.title.toLowerCase())));
    return `<li class="${e.impact === 'High' ? 'hi' : ''}"><span class="tm-ev-h"><b>${esc(e.name)}</b> at ${fmtTime(e.time)}${e.impact === 'High' ? ' <span class="pill tiny">High impact</span>' : ''}</span>${o && o.likely ? `<span class="tm-ex"><b>Most likely:</b> ${esc(o.likely)}</span>` : ''}${o && o.if_up ? `<span class="tm-ex"><b>If it surprises high:</b> ${esc(o.if_up)}</span>` : ''}${o && o.if_down ? `<span class="tm-ex"><b>If it surprises low:</b> ${esc(o.if_down)}</span>` : ''}</li>`;
  }).join('');
  return `<div class="tm-d-head"><b>${fmtTime(x.time)}–${fmtTime(end)} ${tzAbbr()}</b><span>${esc(when)}</span></div>
    <p class="tm-d-move">${esc(name)} usually moves about <b>${x.typical != null ? unitTxt(x.typical, d.unit) : '—'}</b> from high to low in this ${d.step === 60 ? 'hour' : 'half hour'}${ratio ? `, <b>${ratio >= 1.15 ? ratio.toFixed(1) + '× ' : ''}${ratio >= 1.15 ? 'a normal' : ratio <= 0.85 ? 'less than a normal' : 'about the same as a normal'}</b> ${d.step === 60 ? 'hour' : 'half hour'}` : ''}.${ratio ? '' : ' ' + esc(TM_LEVEL[x.level] || '') + '.'}${x.tag ? ` ${esc(x.tag)}.` : ''}</p>
    ${ev ? `<p class="hist-cap">Scheduled then</p><ul class="tm-d-ev">${ev}</ul>` : `<p class="tm-d-none">Nothing big is scheduled then${x.level === 'big' ? '. This time is usually busy anyway, from the session open and regular order flow' : ''}.</p>`}
    <p class="tm-d-foot">Size, not direction: this shows how much price usually moves, not which way.</p>`;
}
function tmSelect(col) {
  const box = col.closest('.tm-box'); if (!box) return; track('timing-slot');
  const d = TMC.get(box.dataset.tmc); if (!d) return;
  const i = +col.dataset.tmi;
  box.querySelectorAll('.tm-col.sel').forEach(c => c.classList.remove('sel'));
  col.classList.add('sel');
  const det = box.querySelector('.tm-detail');
  det.innerHTML = tmDetailHTML(d, i);
  // add the briefing's expected reaction for anything scheduled (from the briefing already loaded)
  if (d.slots[i] && d.slots[i].events.length) api('desk?' + profileQuery(), 5 * 60e3, { free: true }).then(desk => { if (col.classList.contains('sel')) det.innerHTML = tmDetailHTML(d, i, desk.outlook); }).catch(() => {});
}
document.addEventListener('click', ev => { const col = ev.target.closest && ev.target.closest('.tm-col[data-tmi]'); if (col) tmSelect(col); });
document.addEventListener('keydown', ev => { if (ev.key !== 'Enter' && ev.key !== ' ') return; const col = ev.target.closest && ev.target.closest('.tm-col[data-tmi]'); if (col) { ev.preventDefault(); tmSelect(col); } });
const DIR_TXT = { up: '↗ Leans higher', down: '↘ Leans lower', mixed: '↕ No direction' };
const DIR_ARROW = { up: '↗', down: '↘', mixed: '↕' }, DIR_WORD = { up: 'Leans higher', down: 'Leans lower', mixed: 'No direction' };
// Dec 11 (Alex): every lean is one direction with a risk level. Low risk = that kind of lean has been right 60%+ of the time over 20+ graded
const RISK_TIP = { low: 'Low risk: this kind of lean has been right at least 60% of the time over 20+ graded, and price isn’t fighting it.', high: 'High risk: not proven yet, a weak signal, or price disagrees. Treat it as a slight lean.' };
const riskTag = r => r === 'low' || r === 'high' ? ` <em class="risk ${r}" title="${RISK_TIP[r]}">${r === 'low' ? 'Low risk' : 'High risk'}</em>` : '';
const dirPill = (label, dir, paused, risk) => `<span class="pill dir"><b>${esc(label)}</b> <i class="${dir}">${DIR_ARROW[dir] || '↕'}</i> ${DIR_WORD[dir] || 'No direction'}${dir === 'up' || dir === 'down' ? riskTag(risk || 'high') : ''}</span>`;
// The trading session the briefing is for: today until the 4 PM ET close, then the next weekday
const US_HOLIDAYS = new Set(['2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24']);
function sessionDay(t = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: MKT_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  let d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day, 12));
  const ok = x => x.getUTCDay() % 6 !== 0 && !US_HOLIDAYS.has(x.toISOString().slice(0, 10));
  if (!ok(d) || +p.hour >= 16) { do d = new Date(d.getTime() + 864e5); while (!ok(d)); }
  const today = new Date(Date.UTC(+p.year, +p.month - 1, +p.day, 12));
  return { isToday: d.getTime() === today.getTime(), long: d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' }), day: d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) };
}
// Overall summary: add up what the stories say for each market. The top story counts most.
// "Your day": the bias for the reader's own session, and when the move most likely comes
// boxes filled after the page draws (session timeline, recaps), kept so a refresh redraws them instantly
const KEEP = new Map();
const DAY_SESS = { futures: { from: 570, to: 690, label: 'the New York open' }, stocks: { from: 570, to: 690, label: 'the New York open' }, options: { from: 570, to: 690, label: 'the New York open' }, crypto: { from: 570, to: 960, label: 'the US session' }, memes: { from: 570, to: 960, label: 'the US session' }, forex: { from: 480, to: 720, label: 'the London–New York overlap' } };
const minsTxt = m => { const h = Math.floor(m / 60) % 24, mm = m % 60, ap = h >= 12 ? 'PM' : 'AM'; return `${(h % 12) || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${ap}`; };
function daySession(market) {
  const mine = (mySessionsC() || []).filter(x => x.from != null && x.to != null);
  if (mine.length) return { from: mine[0].from, to: mine[0].to, label: mine[0].phrase || mine[0].label.toLowerCase() };
  return DAY_SESS[market] || DAY_SESS.futures;
}
function ictWords(t, mk) {
  const c = followUps(mk || 'futures', 'ict');
  const entry = c.includes('ote') ? 'enter on the pullback into the 62–79% OTE zone' : c.includes('ob') && !c.includes('fvg') ? 'an order block to enter on the pullback' : 'a fair value gap to enter on the pullback';
  return t.replace('and a fair value gap to enter on the pullback', c.includes('ote') ? 'then ' + entry : 'and ' + entry);
}
// AI read on the daily bias: plain words on why, the levels that matter, what would flip it, what to watch
function dayAIHTML(x) {
  const dir = x.call === 'up' ? 'Leaning higher today' : x.call === 'down' ? 'Leaning lower today' : 'No clear direction today';
  return `<div class="air-head">${SPARK}<b>Breakdown</b><span>${x.used} of ${x.limit} used today</span></div>
    <div class="sai-top"><b>${esc(x.market)}</b><span class="pill ${x.call === 'up' ? 'up' : x.call === 'down' ? 'down' : ''}">${x.call === 'up' ? '↑ ' : x.call === 'down' ? '↓ ' : ''}${dir}</span><small>${esc(x.conf)} confidence</small></div>
    ${x.summary ? `<p class="sai-now">${esc(x.summary)}</p>` : ''}
    ${x.why.length ? `<p class="hist-cap">Why</p><ul class="sai-watch">${x.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${x.levels.length ? `<p class="hist-cap">Levels that matter today</p><ul class="dai-lv">${x.levels.map(l => `<li><b>${esc(l.price)}</b><span>${esc(l.what)}</span></li>`).join('')}</ul>` : ''}
    ${x.flip ? `<p class="sai-stage"><b>What would make it wrong:</b> ${esc(x.flip)}</p>` : ''}
    ${x.plan ? `<p class="sai-stage"><b>Your plan today:</b> ${esc(x.plan)}</p>` : ''}
    ${x.watch.length ? `<p class="hist-cap">What to watch</p><ul class="sai-watch">${x.watch.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <div class="air-foot"><span>For today’s session. A best guess from today’s news, prices and levels, not a promise or financial advice.</span></div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-dayai]'); if (!b) return;
  e.preventDefault();
  const out = b.parentElement.querySelector('.dai-out'); if (!out) return;
  if (out.classList.contains('air-box')) { out.className = 'dai-out'; out.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; }
  out.className = 'dai-out air-box'; b.setAttribute('aria-expanded', 'true');
  if (!signedIn()) { out.innerHTML = upsellHTML('signin'); return; }
  out.innerHTML = `<div class="air-head">${SPARK}<b>Breakdown</b><span class="ld-in">${LD_SPIN}Reading today’s setup…</span></div><div class="ld-bar" aria-hidden="true"><i></i></div>${skel(3, '')}`;
  b.disabled = true;
  try { const x = await postAI('dayai', { q: profileQuery(), market: b.dataset.dayai }); plan.used = x.used; out.innerHTML = dayAIHTML(x); }
  catch (err) { out.innerHTML = upsellHTML(err.why, /switched on/.test(err.message) ? 'Breakdowns aren’t switched on yet.' : err.message); }
  b.disabled = false;
});
function dayPlanHTML(plans) {
  if (!plans || !plans.length) return '';
  const arrow = { up: '↑', down: '↓', range: '↔' };
  setTimeout(fillDayWhen, 0);
  return `<li class="dayplan">${plans.map(p => { const ss = daySession(p.market);
    return `<div class="dp ${p.call}">
    <div class="dp-top"><span class="dp-mk">${esc(p.short)} · ${esc(ss.label)}, ${minsTxt(ss.from)}–${minsTxt(ss.to)} ET</span>${p.risk ? `<span class="pill dir">${riskTag(p.risk).trim()}</span>` : p.conf ? `<span class="pill ${p.call === 'up' ? 'up' : p.call === 'down' ? 'down' : ''}">${esc(p.conf)} confidence</span>` : ''}</div>
    <p class="dp-h"><i>${arrow[p.call]}</i>${esc(p.head)}${p.call !== 'range' ? `<span class="dp-sub">for your session</span>` : ''}</p>
    <div class="dp-when" data-tk="${esc(p.timing || 'NQ')}" data-from="${ss.from}" data-to="${ss.to}" data-call="${p.call}" data-ict="${p.plans.some(x => x.strategy === 'ict') ? 1 : 0}" data-st="${esc(p.plans.map(x => x.strategy).join(','))}" data-mk="${esc(p.market)}"><span class="dp-k">When price usually moves</span><span class="dp-wt">${p.event ? `${esc(p.event.time)}, when ${esc(p.event.name)} comes out` : 'Working it out…'}</span></div>
    <ul class="dp-why">${p.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
    ${p.plans.map(pl => `<div class="dp-plan"><p class="dp-k">Your plan · ${esc(pl.name)}</p><ol>${pl.steps.map(x => `<li>${esc(pl.strategy === 'ict' ? ictWords(x, p.market) : x)}</li>`).join('')}</ol></div>`).join('')}
    ${p.flip ? `<p class="dp-flip">${esc(p.flip)}</p>` : ''}
    ${!p.gated && (p.call !== 'range' || p.why.length) ? `<div class="dai"><button type="button" class="ai-btn" data-dayai="${esc(p.market)}">${SPARK}Breakdown of today’s bias</button><div class="dai-out"></div></div>` : ''}
    ${p.capped ? `<p class="pl-cap">${esc(p.capped)}${scLink()}</p>` : ''}
  </div>`; }).join('')}<p class="dp-note">From today’s news, price and the Live read, for the session you trade. A lean, not a promise, and not financial advice.</p></li>`;
}
// The reader's whole session, half hour by half hour: how much it usually moves and what to expect in each stretch
// Wording follows the ICT concepts the trader picked in setup (no Silver Bullet talk unless they use it)
function ictPhase(ph, call, mk) {
  const c = followUps(mk || 'futures', 'ict'), dir = call === 'up' ? ' up' : call === 'down' ? ' down' : '';
  const run = call === 'up' ? 'a quick run below to grab sell-side liquidity' : call === 'down' ? 'a quick run above to grab buy-side liquidity' : 'one side’s liquidity gets taken';
  const kz = c.includes('killzones') ? 'New York AM killzone · ' : '';
  if (ph[0] === 570) return kz + (c.includes('judas') ? `Judas swing: ${run}` : c.includes('po3') ? `Manipulation: ${run}` : `Opening run: ${run}`);
  if (ph[0] === 600) return kz + (c.includes('sb') ? `Silver Bullet (10–11 AM): the real move${dir} usually comes here` : c.includes('po3') ? `Distribution: the real move${dir}` : `The real move${dir} usually develops here`);
  return ph[2];
}
const ICT_PHASE = [[570, 600, ''], [600, 660, ''], [660, 720, 'Moves slow down into lunch'], [480, 510, 'Before the data: often a fake move'], [510, 540, 'Data reaction'], [540, 570, 'Pre-open positioning'], [720, 810, 'Lunch: usually quiet'], [810, 870, 'Afternoon session starts'], [870, 960, 'Into the close'], [120, 180, 'London open: Asia’s range often gets run'], [180, 300, 'London move']];
// Highlight the half hour you're in; once the session is over, show what happened and what the plan would have done
const nyNowMins = () => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date()); const g = k => (p.find(x => x.type === k) || {}).value; return { m: +g('hour') * 60 + +g('minute'), dow: g('weekday'), date: `${g('year')}-${g('month')}-${g('day')}` }; };
function dpNow(el) {
  if (!el || !el.isConnected) return;
  const from = +el.dataset.from, to = +el.dataset.to, { m, dow } = nyNowMins(), wk = dow === 'Sat' || dow === 'Sun';
  const crypto = el.dataset.mk === 'crypto' || el.dataset.mk === 'memes';
  const inSess = (!wk || crypto) && m >= from && m < to;
  el.querySelectorAll('.dp-tl li').forEach(li => { const a = +li.dataset.s, b = +li.dataset.e; li.classList.toggle('now', inSess && m >= a && m < b); li.classList.toggle('done', inSess && m >= b); });
  const st = el.querySelector('.dp-state'), cur = el.querySelector('.dp-tl li.now');
  const left = (a) => { const d = (a - m + 1440) % 1440; return d >= 60 ? `${Math.floor(d / 60)}h ${d % 60}m` : `${d} min`; };
  if (st) st.textContent = inSess ? `· Now: ${cur ? cur.querySelector('.dp-tt').childNodes[0].textContent : ''}` : (!wk || crypto) && m < from ? `· Starts in ${left(from)}` : '· Off market';
  el.classList.toggle('off', !inSess);
  const rc = el.querySelector('.dp-recap');
  if (!inSess && rc && !rc.dataset.done) { rc.dataset.done = 1; rc.hidden = false; loadRecap(el, rc, recapInstruments(el)[0]); }
}
// The instruments this reader trades in this market (their own pairs and contracts), main one first
const RECAP_IDS = ['NQ', 'MNQ', 'ES', 'MES', 'YM', 'RTY', 'CL', 'GC', 'XAUUSD', 'SI', 'NG', 'EURUSD', 'GBPUSD', 'USDJPY', 'BTC', 'ETH', 'SOL'];
function recapInstruments(el) {
  const mk = el.dataset.mk, main = el.dataset.tk;
  const own = myAssets().filter(a => RECAP_IDS.includes(a.id) && (mk === 'forex' ? !!a.ccy || /USD|JPY/.test(a.id) : mk === 'crypto' || mk === 'memes' ? ['BTC', 'ETH', 'SOL'].includes(a.id) : !['EURUSD', 'GBPUSD', 'USDJPY', 'BTC', 'ETH', 'SOL'].includes(a.id))).map(a => a.id);
  return [...new Set([...own, main])].filter(x => RECAP_IDS.includes(x)).slice(0, 4);
}
function loadRecap(el, rc, inst) {
  const list = recapInstruments(el), from = +el.dataset.from, to = +el.dataset.to;
  const fu = (el.dataset.st || '').split(',').filter(Boolean).map(sid => { const a = followUps(el.dataset.mk, sid); return a.length ? `${sid}:${a.join('.')}` : ''; }).filter(Boolean).join(';');
  // Dec 13: the recap drawn last time shows at once (no loading box on every refresh); it's redrawn only if it changed
  const kk = ['rc', inst, from, to, el.dataset.st, fu, el.dataset.mk].join('|'), had = KEEP.get(kk);
  const put = html => { KEEP.set(kk, html); if (rc._html === html) return; const first = !rc._html; rc.innerHTML = html; rc._html = html; rc.querySelectorAll('[data-rci]').forEach(b => b.onclick = () => loadRecap(el, rc, b.dataset.rci)); if (first && !had) fadeIn(rc); };
  if (had) put(had); else rc.innerHTML = skel(2, 'Replaying the last session…');
  api('recap?' + new URLSearchParams({ i: inst, from, to, st: el.dataset.st || '', fu }).toString(), 10 * 60e3).then(r => {
    if (!r.ready) { put(`<p class="muted small">${esc(r.why || 'No finished session yet.')}</p>`); return; }
    const day = r.today ? 'Today’s session' : new Date(r.date + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }) + '’s session';
    const tabs = list.length > 1 ? `<div class="chips tight rc-tabs">${list.map(x => `<button type="button" class="chip" data-rci="${esc(x)}" aria-pressed="${x === inst}">${esc(x === 'XAUUSD' ? 'Gold' : x.length === 6 ? x.slice(0, 3) + '/' + x.slice(3) : x)}</button>`).join('')}</div>` : '';
    put(`<p class="dp-k">Off market · ${esc(day)} recap</p>${tabs}
      <p class="rc-v ${r.result === 'right' ? 'up' : r.result === 'wrong' ? 'down' : ''}">${esc(r.verdict)}</p>
      <p class="rc-s">${esc(r.summary.join(' '))}</p>
      <p class="dp-k">Your plan, replayed</p>
      ${r.plans.map(x => `<div class="rc-p ${x.result || ''}"><b>${esc(x.name)}</b>${x.plan ? `<p class="rc-plan"><span>Your plan said:</span> ${esc(x.strategy === 'ict' ? ictWords(x.plan, el.dataset.mk) : x.plan)}</p>` : ''}<p><span class="rc-what">What the rules would have done:</span> ${esc(x.strategy === 'ict' ? ictWords(x.text, el.dataset.mk) : x.text)}</p></div>`).join('')}
      ${r.ai ? `<p class="rc-ai"><span class="pl-ai">Review</span>${esc(r.ai)}</p>` : ''}
      <p class="dp-tfoot">Each plan is replayed with the same levels it named before the session: entries where the plan says, stops past the extreme plus a buffer, walked forward candle by candle to the plan’s target, its exit rule or the session end. From 5-minute prices that can lag up to 15 minutes. For learning, not a promise about the next session.</p>`);
  }).catch(() => { if (had) return; rc.innerHTML = ''; rc.hidden = true; });
}
setInterval(() => document.querySelectorAll('.dp-when[data-done]').forEach(dpNow), 30e3);
// Weekend: the last session's recap for each market the reader trades (their own session window)
function weekendRecapHTML(only) {
  if (isLearning()) return '';
  const mks = (only || myMarkets()).filter(m => PULSE_KEY[m] && m !== 'stocks' && m !== 'memes').slice(0, 2);
  return mks.map(m => { const ss = daySession(m), st = stratsFor(m).join(',');
    return `<li class="dayplan wk-recap"><div class="dp"><div class="dp-top"><span class="dp-mk">${esc({ futures: 'Futures', options: 'Options', forex: 'Forex', crypto: 'Crypto', memes: 'Memecoins' }[m] || m)} · ${esc(ss.label)}, ${minsTxt(ss.from)}–${minsTxt(ss.to)} ET</span></div>
      <div class="dp-when off" data-wk="1" data-tk="${PULSE_KEY[m]}" data-from="${ss.from}" data-to="${ss.to}" data-st="${esc(st)}" data-ict="${st.split(',').includes('ict') ? 1 : 0}" data-mk="${m}"><div class="dp-recap"></div></div></div></li>`; }).join('');
}
function fillWeekendRecap() { document.querySelectorAll('.dp-when[data-wk]:not([data-done])').forEach(el => { el.dataset.done = 1; const rc = el.querySelector('.dp-recap'); loadRecap(el, rc, recapInstruments(el)[0]); }); }
function fillDayWhen() {
  document.querySelectorAll('.dp-when[data-tk]:not([data-done])').forEach(el => {
    el.dataset.done = '1';
    const from = +el.dataset.from, to = +el.dataset.to, call = el.dataset.call, ict = el.dataset.ict === '1';
    const kk = ['dw', el.dataset.tk, from, to, call, el.dataset.mk, el.dataset.st].join('|'), had = KEEP.get(kk);
    if (had) { el.innerHTML = had; el._html = had; dpNow(el); }
    api('timing?m=' + el.dataset.tk, 15 * 60e3).then(t => {
      const inS = (t.slots || []).filter(x => x.start >= from && x.start < to);
      if (!inS.length) return;
      const evSlot = inS.find(x => (x.events || []).some(e => e.impact === 'High'));
      const best = evSlot || inS.filter(x => x.typical).sort((a, b) => b.typical - a.typical)[0];
      const mx = Math.max(1, ...inS.map(x => x.typical || 0));
      const unit = t.unit === '$' ? '$' : '', u2 = t.unit === '$' ? '' : ' ' + t.unit;
      const dirWord = call === 'up' ? 'the push up' : call === 'down' ? 'the drop' : 'the move';
      const ranked = inS.filter(x => x.typical).sort((a, b) => b.typical - a.typical);
      const label = x => {
        const e = (x.events || []).find(y => y.impact === 'High');
        if (e) return `${e.name} at ${fmtTime(e.time)}: expect ${dirWord} right after it`;
        let ph = ict && ICT_PHASE.find(([a, b]) => x.start >= a && x.start < b);
        if (ph) ph = [ph[0], ph[1], ictPhase(ph, call, el.dataset.mk)];
        if (x === best) return `Most likely time for ${dirWord}${ph ? ` · ${ph[2]}` : ''}`;
        if (ph) return ph[2];
        const r = ranked.indexOf(x);
        return r <= 1 ? 'Still busy: follow-through or a pullback' : x.typical >= mx * 0.6 ? 'Moving, but less than the open' : 'Usually quiet';
      };
      const html = `<span class="dp-k">When to expect it · your session <b class="dp-state"></b></span>
        <ol class="dp-tl">${inS.map(x => `<li class="${x === best ? 'best' : ''}" data-s="${x.start}" data-e="${x.end}"><span class="dp-tt">${minsTxt(x.start)}–${minsTxt(x.end)}${x === best ? '<em class="dp-likely">Most likely</em>' : ''}</span><span class="dp-bar"><i style="width:${Math.round((x.typical || 0) / mx * 100)}%"></i></span><span class="dp-sz">${x.typical ? `~${unit}${num(x.typical, 0)}${u2}` : ''}</span><span class="dp-tx">${esc(label(x))}</span></li>`).join('')}</ol>
        <span class="dp-tfoot">Typical size of each half hour over the last month. Times are New York time.</span><div class="dp-recap" hidden></div>`;
      KEEP.set(kk, html);
      if (el._html === html) return;
      el.innerHTML = html; el._html = html;
      dpNow(el);
    }).catch(() => { const wt = el.querySelector('.dp-wt'); if (wt) wt.textContent = `The first hour of your session, ${minsTxt(from)}–${minsTxt(from + 60)} ET, is usually the most active.`; });
  });
}
function bottomLine(list, hasPlan = false) {
  const m = {};
  list.forEach((b, i) => {
    const w = ([3, 2, 1][i] || 1) * (b.confirmed === false ? 0.5 : 1), seen = new Set();
    (b.effects || []).forEach(e => {
      const k = e.label; if (!k || seen.has(k)) return; seen.add(k);
      const x = m[k] = m[k] || { label: k, score: 0, w: 0, up: 0, down: 0, mixed: 0 };
      x.w += w; if (e.risk === 'low') x.low = (x.low || 0) + 1; x.score += e.dir === 'up' ? w : e.dir === 'down' ? -w : 0; x[e.dir === 'up' ? 'up' : e.dir === 'down' ? 'down' : 'mixed']++;
    });
  });
  // Dec 12 (Alex: one lean, never "no direction"): a market the headlines don't push either way isn't listed
  const rows = Object.values(m).filter(x => x.score).sort((a, b) => b.w - a.w).slice(0, 4);
  if (!rows.length) return '';
  // With the Your day call above, this box only says what the headlines alone point to (the main call uses news AND price)
  const call = x => { const r = x.score / x.w; return hasPlan ? (r > 0 ? ['up', '↗ Headlines lean up', r >= 0.2 && x.low ? 'low' : 'high'] : r < 0 ? ['down', '↘ Headlines lean down', r <= -0.2 && x.low ? 'low' : 'high'] : ['', '↕ Headlines are evenly split']) : r >= 0.5 ? ['up', '↑ Most likely up'] : r >= 0.2 ? ['up', '↗ Leaning up'] : r <= -0.5 ? ['down', '↓ Most likely down'] : r <= -0.2 ? ['down', '↘ Leaning down'] : ['', '↕ No clear direction']; };
  const count = x => [x.up && `${x.up} up`, x.down && `${x.down} down`, x.mixed && `${x.mixed} unclear`].filter(Boolean).join(' · ');
  return `<li class="bsum"><p class="bsum-h">${hasPlan ? 'What the headlines say' : 'Overall summary'}</p>${rows.map(x => { const [c, t, rk] = call(x); return `<div class="bsum-r"><span class="pill dir"><b>${esc(x.label)}</b> <i class="${c}">${t.slice(0, 1)}</i> ${t.slice(2)}${riskTag(rk)}</span><span class="br">${count(x)} across the ${list.length > 1 ? list.length + ' stories' : 'story'} for ${esc(sessionDay().day)}’s session</span></div>`; }).join('')}${(() => { const ws = list.map(b => b.when).filter(w => w && w.kind !== 'priced').sort((a, b) => a.time - b.time); if (!ws.length) return ''; const w = ws[0]; const txt = w.kind === 'now' ? 'Fresh news is out while futures are trading, so expect the reaction in the next few minutes.' : w.kind === 'reopen' ? `Markets are closed, so these stories hit price ${w.label}.` : `Next likely move: ${w.label}${w.typical ? `, usually about ${unitTxt(w.typical, w.unit)} in that ${w.step === 60 ? 'hour' : 'half hour'}` : ''}.`; return `<div class="bsum-r"><span class="pill when">⏱ ${esc(whenPill(w))}</span><span class="br">${esc(txt)}</span></div>`; })()}<p class="bsum-n">Weighs each story’s usual market reaction, with the top story counting most and stories only one outlet has reported counting half. A lean, not a promise.</p></li>`;
}
// Track record from the Scorecard: how calls for this market did one hour later (last 30 days)
const REC_KEY = { futures: 'NQ', stocks: 'NQ', options: 'NQ', crypto: 'BTC', memes: 'BTC', forex: 'EURUSD' };
function recLine(effs, rec) {
  if (!rec || !rec.byMarket) return '';
  const seen = new Set(), out = [];
  (effs || []).forEach(e => {
    if (e.paused || e.dir === 'mixed') return;
    const k = REC_KEY[e.market]; if (!k || seen.has(k)) return; seen.add(k);
    const t = (rec.byMarket.find(x => x.market === k) || {}).close; if (!t) return;
    const n = t.right + t.wrong; if (n < 5) return;
    out.push(`${esc(CALL_NAME[k] || k)} calls were right ${Math.round(t.right / n * 100)}% of the time by the close (${n} graded)`);
  });
  return out.length ? `<p class="brec">Track record: ${out.join('; ')}.${scLink()}</p>` : '';
}
function briefingHTML(d, { empty = 'No major stories for this market right now.', rec = null, fresh = null } = {}) {
  const list = d.briefing || [];
  if (!list.length) return `<li class="empty">${esc(empty)}</li>`;
  const showWhy = isBeginner() || depth() === 'deep';
  const seenWhy = new Set();
  // only markets a story pushes one way get a lean (no "No direction" pills)
  const group = effs => { const g = []; (effs || []).filter(e => e.dir === 'up' || e.dir === 'down').forEach(e => { const k = e.dir + '|' + e.reason + '|' + (e.risk || ''); const f = g.find(x => x.k === k); if (f) f.label += ' · ' + e.label; else g.push({ ...e, k }); }); return g; };
  return dayPlanHTML(d.dayplan) + bottomLine(list, !!(d.dayplan && d.dayplan.length)) + list.map((b, i) => { const dupWhy = b.why && seenWhy.has(b.why); if (b.why) seenWhy.add(b.why); const raw = b.effects; b = { ...b, why: dupWhy ? '' : b.why, effects: group(b.effects) };
    const isNew = fresh && fresh.has(b.id || b.link);
    return `<li class="bc${isNew ? ' bc-new' : ''}">
    <span class="bn">${String(i + 1).padStart(2, '0')}</span>
    <div class="bb">
      <a class="bh" href="${esc(safeUrl(b.link))}" target="_blank" rel="noopener">${isNew ? '<span class="newtag">New</span>' : ''}${esc(b.headline)}</a>
      <p class="bm">${srcLine(b)}${b.time ? ' · ' + ago(b.time) : ''}${b.topic ? ' · ' + esc(b.topic) : ''}${b.since ? ` · <span class="bm-moved">${reactTxt(b.since)}</span>` : ''}${svBtn({ link: b.link, title: b.headline, source: b.source, time: b.time })}</p>
      ${showWhy && b.why ? `<p class="bwhy">${esc(b.why)}</p>` : ''}
      <div class="bfx" data-airh="${esc(b.headline)}">${b.effects && b.effects.length ? b.effects.map(e => `<div class="beff">${dirPill(e.label, e.dir, false, e.risk)}${qcBtn(e.label)}${b.when && e === b.effects[0] ? `<span class="pill when">⏱ ${esc(whenPill(b.when))}</span>` : ''}${e.by === 'ai' ? `<span class="pill by-ai" title="Read from the full story because the headline alone doesn’t say">Read from the full story${e.conf === 'high' ? ' · high confidence' : ''}</span>` : e.by === 'market' ? '<span class="pill by-mk" title="Based on how price has actually moved since the story">Market reaction</span>' : ''}<span class="br">${esc(e.reason)}</span></div>`).join('') : `<div class="beff">${b.when ? `<span class="pill when">⏱ ${esc(whenPill(b.when))}</span>` : ''}<span class="br">Little direct effect on your markets.</span></div>`}</div>
      ${(() => { const e = (b.effects || []).find(x => lensMarket(x.label)); return e ? lensHTML(e.label, !e.paused && (e.dir === 'up' || e.dir === 'down') ? e.dir : null, { compact: true, head: (b.effects || []).length > 1 }) : ''; })()}
      ${airBtn(b.headline)}
      ${recLine(raw, rec)}
      <details class="bmore"><summary>Timing and what to watch</summary>
        ${b.when ? `<div class="brow"><span class="bl">When</span><div><span class="br">${esc(whenWhy(b.when, b))}</span></div></div>` : ''}
        <div class="brow"><span class="bl">Watch next</span><div><span class="br">${esc(b.watch)}</span></div></div>
        <div class="bfoot">${reportBtn(b.headline, b.link, 'briefing')}</div>
      </details>
    </div></li>`; }).join('') + `<li class="bnote">“Likely” is the usual reaction to news like this, not a promise. The grey numbers after each source show what price has done since${plan.admin ? '; the <a href="/scorecard">scorecard</a> shows how past calls turned out' : ''}.</li>`;
}
const FIT_CLASS = { 'Lines up well': 'up', 'Big day for this': 'acc', 'Use caution': 'warn', 'Poor fit today': 'down' };
function nextHTML(d) {
  const all = [...(d.next || []), ...(d.outlook || []).filter(o => o.kind !== 'Base case')].slice(0, 6);
  return outlookHTML({ outlook: all });
}
function playbookHTML(d) {
  const list = d.playbook || [];
  if (!list.length) return '<p class="empty">Pick your strategies in your setup to get a game plan here.</p>';
  const multi = new Set(list.map(p => p.market)).size > 1;
  return `<div class="plays">${list.map(p => `<article class="play">
      <div class="play-top"><div><h3>${esc(p.name[0].toUpperCase() + p.name.slice(1))}</h3>${multi ? `<small>${esc(marketLabel(p.market))}</small>` : ''}</div><span class="pill ${FIT_CLASS[p.fit] || ''}">${esc(p.fit)}</span></div>
      <p class="play-why">${esc(p.fitWhy)}</p>
      <ol>${p.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    </article>`).join('')}</div><p class="disclaim">How traders using each strategy usually approach news like today’s. It’s education, not financial advice. Your own rules come first.</p>`;
}
// opts.alsoAsk: another written read on the same page that the one button also writes (Dec 12: one button per page)
function marketBriefing(id, focus, label, opts = {}) {
  const shut = !showWeekendNews() && marketShut(focus);
  const nextP = `<div class="tab-links"><a class="more" href="/calendar">Full calendar</a></div><div id="${id}Next"></div>`;
  if (shut) {
    const brief = `<section class="mbrief t-news"><div class="sec-row"><h2 class="sec">Briefing for ${esc(label)}</h2></div><ol class="bfeed" id="${id}"><li class="closed-li">${closedHTML(shut, `The ${label} market`)}</li>${weekendRecapHTML([focus === 'stocks' ? 'futures' : focus])}</ol></section>`;
    return { closed: true, brief, next: nextP, play: '', html: brief + `<section class="mbrief"><div id="${id}Next"></div></section>`,
      // the shared version (loaded before the site opened) shows at once; the written one only when the reader presses the button
      load: () => {
        const { first, ask: ask1 } = twoStep('desk?' + profileQuery() + '&focus=' + focus, 5 * 60e3);
        const ask = ask1 && opts.alsoAsk ? () => { try { opts.alsoAsk(); } catch {} return ask1(); } : ask1;
        fill(id + 'Next', 'what’s next', first, nextHTML); bindWeekend(); fillWeekendRecap();
        const box = document.getElementById(id), path = 'desk?' + profileQuery() + '&focus=' + focus;
        // a briefing the reader had written in the last 30 minutes shows instead of the closed note
        if (box && !box.querySelector('.bnote') && isPaid() && aiReady(path)) { aiReady(path).then(async d => { const c = await api('calls', 5 * 60e3).catch(() => null); if (box.isConnected) box.innerHTML = briefingHTML(d, { rec: c }); }); return; }
        if (box && ask && !box.querySelector('.ai-ask, .ai-run, .bnote')) {
          box.insertAdjacentHTML('afterbegin', aiAskHTML('briefing', WKND_FROM));
          bindAiAsk(box, 'briefing', ask, async d => {
            const c = await api('calls', 5 * 60e3).catch(() => null);
            box.innerHTML = briefingHTML(d, { rec: c });
            const nx = document.getElementById(id + 'Next'); if (nx) nx.innerHTML = nextHTML(d);
          });
        }
      } };
  }
  const brief = `<section class="mbrief t-news"><div class="sec-row"><h2 class="sec">Briefing for ${esc(label)}</h2><a href="/news">All news</a></div><ol class="bfeed" id="${id}">${'<li>' + skel(3, 'Loading the briefing…') + '</li>'}</ol></section>`;
  const play = `<div class="tab-links"><button class="linkbtn" type="button" data-edit>Change strategies</button></div><div id="${id}Play"></div>`;
  return { closed: false, brief, next: nextP, play, html: brief,
    load: () => {
      const { first: p, ask: ask1 } = twoStep('desk?' + profileQuery() + '&focus=' + focus, 5 * 60e3);
      const ask = ask1 && opts.alsoAsk ? () => { try { opts.alsoAsk(); } catch {} return ask1(); } : ask1;
      const callsP = api('calls', 5 * 60e3).catch(() => null);
      fill(id, 'the briefing', Promise.all([p, callsP]), ([d, c]) => (ask && d.source !== 'ai' ? aiAskHTML() : '') + briefingHTML(d, { rec: c }))
        .then(() => bindAiAsk(document.getElementById(id), 'briefing', ask, async d => {
          const c = await callsP;
          [[id, x => briefingHTML(x, { rec: c })], [id + 'Next', nextHTML], [id + 'Play', playbookHTML]].forEach(([k, f]) => { const el = document.getElementById(k); if (el) el.innerHTML = f(d); });
        }));
      fill(id + 'Next', 'what’s next', p, nextHTML); fill(id + 'Play', 'your game plan', p, playbookHTML);
      main.querySelectorAll('[data-edit]').forEach(b => b.onclick = editSetup);
    } };
}
// ---------- One page frame for every section: news on the left; chart, your session and the Live read on the right; the rest in tabs ----------
function tabset(name, tabs) {
  const list = tabs.filter(t => t && t[2]);
  return `<section class="more-tabs t-more tabset" data-set="${name}">
    <div class="chips tabbar" role="tablist">${list.map(([k, l]) => `<button class="chip" role="tab" data-tab="${k}" aria-selected="false" aria-pressed="false">${esc(l)}</button>`).join('')}</div>
    ${list.map(([k, , h]) => `<div class="tabp" data-panel="${k}">${h}</div>`).join('')}
  </section>`;
}
function bindTabSets() {
  main.querySelectorAll('.tabset').forEach(set => {
    const key = 'tab:' + set.dataset.set, btns = [...set.querySelectorAll('[data-tab]')];
    if (!btns.length) return;
    const show = k => { if (!btns.some(b => b.dataset.tab === k)) k = btns[0].dataset.tab; store.set(key, k); btns.forEach(b => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on); }); set.querySelectorAll('.tabp').forEach(p => p.classList.toggle('on', p.dataset.panel === k)); };
    btns.forEach(b => b.onclick = () => show(b.dataset.tab));
    show(store.get(key, btns[0].dataset.tab));
  });
}
const nowHTML = (sessKey, pulseKey) => `<div class="now t-now">
    <section class="now-sec" id="sessBlock"><div class="sec-row"><h2 class="sec">${sessKey ? 'Session' : 'Your sessions'}</h2><span class="faint small">${esc(tzAbbr())}</span></div><div id="sessions" class="ssc-list"${sessKey ? ` data-keys="${sessKey}"` : ''}></div><div class="cu" id="comingUp" hidden></div></section>
    <section class="now-sec pulse" id="pulseBlock"><div class="sec-row"><h2 class="sec">Live read</h2><span class="pl-timer" id="pulseNext" aria-live="off">…</span></div><div id="pulse"${pulseKey ? ` data-keys="${pulseKey}"` : ''}>${skel(2, 'Reading the markets…')}</div></section>
  </div>`;
function shellHTML({ left, chartId, sessKey, pulseKey, right = '', noChart = false }) {
  return `<div class="front3${noChart ? ' front3-news' : ''}">
    <div class="t-left">${left}</div>
    <div class="t-right">
      ${noChart ? '' : `<section class="hero-chart t-chart"><div class="chart-h"><h2 class="sec">Live chart</h2><div class="chips tight" id="${chartId}Pick"></div></div><div id="${chartId}" class="tvbox"></div></section>`}
      ${nowHTML(sessKey, pulseKey)}
      ${right}
    </div>
  </div>`;
}
function startNow() {
  loadPulse(); mountSessions();
  if (!pulseTimer) pulseTimer = setInterval(tickPulse, 1000); tickPulse();
  bindTabSets();
}
function pricesHTML(D) {
  const views = myAssets().map(a => assetView(a, D)).filter(Boolean).slice(0, 8);
  const today = nyParts().date;
  const evs = (D.cal ? D.cal.events : []).filter(e => nyParts(e.time).date === today && e.time > Date.now() && forYouEvent(e));
  const tip = isProp() && newsRestricted() && evs.some(e => e.impact === 'High') ? 'Your prop firm restricts trading around big news, and there is big news today.' : '';
  return `<h2 class="sec">Your markets</h2>
    ${views.length ? `<table class="mytable">${views.map(v => `<tr><td>${esc(shortName(v.a))}${v.sectorName ? `<small>${esc(v.sectorName)} sector</small>` : v.meme ? `<small>Top promoted token</small>` : ''}</td><td>${v.meme ? (v.top[0] ? esc(v.top[0].symbol) : '—') : v.price != null ? (v.money ? '$' : '') + (v.unit === '%' ? num(v.price, 2) + '%' : num(v.price, v.dp)) : ''}</td><td>${v.meme ? (v.top[0] ? chg(v.top[0].ch24) : '') : chg(v.pct)}</td></tr>`).join('')}</table>` : '<p class="empty">Add the assets you trade in your setup to see them here.</p>'}
    ${tip ? `<p class="tipline">${esc(tip)}</p>` : ''}
    <div class="brief-actions"><button type="button" id="briefEdit">Edit my setup</button><button type="button" id="briefAlerts">Alerts</button></div>`;
}
function glanceHTML(d) {
  const g = d.glance; if (!g) return '';
  return `<div><h2><i></i>What happened</h2><p>${esc(g.happened)}</p></div><div><h2><i></i>What it means</h2><p>${esc(g.means)}</p></div><div><h2><i></i>What’s likely next</h2><p>${esc(g.next)}</p></div>`;
}
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
function outlookHTML(d) {
  const mk = myMarkets();
  const list = (d.outlook || []).slice(0, 6);
  if (!list.length) return '<p class="empty">Nothing scheduled.</p>';
  return `<div class="outlook">${list.map(o => { const mine = (o.markets || []).some(m => mk.includes(m)); return `<article class="ol${mine ? ' mine' : ''}">
      <div class="ol-top"><span>${esc(o.when || '')}</span>${mine ? '<span class="pill acc">Your markets</span>' : o.kind ? `<span class="pill">${esc(o.kind)}</span>` : ''}</div>
      <h3>${esc(o.title)}</h3>
      <p>${esc(o.likely)}</p>
      <div class="sc">${o.if_up ? `<div class="a"><b>${esc((o.if_up.split(':')[0] || '').trim())}</b>${esc(cap(o.if_up.split(':').slice(1).join(':').trim() || o.if_up))}</div>` : ''}${o.if_down ? `<div class="b"><b>${esc((o.if_down.split(':')[0] || '').trim())}</b>${esc(cap(o.if_down.split(':').slice(1).join(':').trim() || o.if_down))}</div>` : ''}</div>
    </article>`; }).join('')}</div><p class="disclaim">These are the usual reactions, not promises. Markets often move before the news and can reverse after it.</p>`;
}
function todayChartOptions() {
  const mine = myAssets().filter(a => a.tv).map(a => ({ id: shortName(a), tv: a.tv }));
  return [...mine, { id: 'S&P 500', tv: 'OANDA:SPX500USD' }, { id: 'Nasdaq 100', tv: 'OANDA:NAS100USD' }, { id: 'EUR/USD', tv: 'FX:EURUSD' }, { id: 'Gold', tv: 'OANDA:XAUUSD' }, { id: 'Bitcoin', tv: 'BINANCE:BTCUSDT' }];
}
function briefHTML(desk, D) {
  const ws = windowStatus();
  const today = nyParts().date;
  const seen = new Set();
  const evs = (D.cal ? D.cal.events : []).filter(e => nyParts(e.time).date === today && e.time > Date.now() - 30 * 60e3 && forYouEvent(e)).filter(e => !seen.has(e.name) && seen.add(e.name)).slice(0, 4);
  const views = myAssets().map(a => assetView(a, D)).filter(Boolean).slice(0, 6);
  const fy = (desk && desk.forYou) || [];
  const tips = [];
  if (isProp() && newsRestricted() && evs.some(e => e.impact === 'High')) tips.push('Your prop firm restricts trading around big news, and there is big news today.');
  if (myStruggles().includes('overtrading') && !evs.length) tips.push('A quiet calendar is when overtrading creeps in. Pick your best setup and stop there.');
  if (myStruggles().includes('fomo')) tips.push('If a headline has already moved price a lot, the easy part of the move is often gone.');
  return `<h2 class="brief-h">${esc(greeting())}</h2>
    <p class="brief-sub">${isLearning() ? 'Here’s how today’s news connects to the markets you’re learning about.' : ws.text ? esc(ws.text) : 'Your briefing for today.'}</p>
    ${fy.map(f => `<div class="fy-m"><h3>${f.market === 'general' ? 'For you' : esc(marketLabel(f.market))}</h3><p>${withRefs(f.text, desk.refs)}</p></div>`).join('')}
    ${tips.length ? `<p class="small"><mark>${esc(tips[0])}</mark></p>` : ''}
    ${views.length ? `<h3>Your markets</h3><table class="mytable">${views.map(v => `<tr><td>${esc(shortName(v.a))}${v.sectorName ? `<small>${esc(v.sectorName)} sector</small>` : v.meme ? `<small>${v.count} of the most-promoted tokens</small>` : ''}</td><td>${v.meme ? (v.top[0] ? esc(v.top[0].symbol) : '—') : v.price != null ? (v.money ? '$' : '') + (v.unit === '%' ? num(v.price, 2) + '%' : num(v.price, v.dp)) : ''}</td><td>${v.meme ? (v.top[0] ? chg(v.top[0].ch24) : '') : chg(v.pct)}</td></tr>`).join('')}</table>` : ''}
    ${evs.length ? `<h3>Ahead today for you</h3><div>${evs.map(e => eventRow(e, true)).join('')}</div>` : ''}
    <div class="brief-actions"><button type="button" id="briefEdit">Edit my setup</button><button type="button" id="briefAlerts">Alerts</button>${isLearning() ? '<a href="/glossary" class="more">Learn the terms</a>' : ''}</div>`;
}
const TOPICS = [
  { id: 'econ', name: 'Economy and central banks', secs: ['economy', 'centralbanks'], mk: ['stocks', 'futures', 'forex', 'options'] },
  { id: 'world', name: 'World and politics', secs: ['world'], mk: ['forex', 'futures', 'stocks', 'crypto'] },
  { id: 'cos', name: 'Companies and tech', secs: ['companies', 'tech'], mk: ['stocks', 'options', 'futures'] },
  { id: 'cmd', name: 'Energy and commodities', secs: ['commodities'], mk: ['futures', 'forex'] },
  { id: 'fx', name: 'Currencies', secs: ['currencies'], mk: ['forex'] },
  { id: 'crypto', name: 'Crypto', secs: ['crypto'], mk: ['crypto', 'memes'] },
];
function topicsHTML(items) {
  const mk = myMarkets();
  const score = t => t.mk.filter(m => mk.includes(m)).length * 10 - TOPICS.indexOf(t);
  const used = new Set();
  return [...TOPICS].sort((a, b) => score(b) - score(a)).map(t => {
    const list = rankStories(items.filter(i => t.secs.includes(i.section) && !used.has(i.id))).slice(0, 4);
    list.forEach(i => used.add(i.id));
    if (!list.length) return '';
    return `<section class="topic${t.mk.some(m => mk.includes(m)) ? ' mine' : ''}"><h3>${esc(t.name)}</h3><ul class="slist small">${storyList(list, { why: false, notes: 0, markAt: 2 })}</ul></section>`;
  }).join('');
}
function worldHTML(d, { rowsPer = 99, sparks = true } = {}) {
  const mine = new Set(myAssets().map(a => a.ysym).filter(Boolean));
  d.groups.forEach(g => g.rows.forEach(r => WM_ROWS.set(r.sym, r)));
  return `<div class="wm">${d.groups.map(g => `<div class="wm-g"><h3>${esc(g.name)}</h3><table>${g.rows.slice(0, rowsPer).map(r => `<tr class="wm-r${mine.has(r.sym) ? ' mine' : ''}" data-wr="${esc(r.sym)}" tabindex="0" role="button" aria-expanded="false" aria-label="${esc(r.label)}: show today’s chart"><td class="n">${esc(r.label)}</td><td class="p">${priceOf(r)}</td><td class="c">${chg(r.pct)}</td>${sparks ? `<td class="s">${spark(r.spark)}</td>` : ''}</tr>`).join('')}</table></div>`).join('')}</div>`;
}


// ---------- Session countdowns: the sessions that matter for what this reader trades ----------
// Each session is defined in its own city's time, so daylight-saving changes in Tokyo, London and New York are handled.
const SESSIONS = {
  futures: { name: 'Index futures', shut: 'futures', weekdays: true, list: [
    { id: 'asia', name: 'Asia', tz: 'Asia/Tokyo', from: '09:00', to: '15:00' },
    { id: 'london', name: 'London', tz: 'Europe/London', from: '08:00', to: '16:30' },
    { id: 'ny', name: 'New York', tz: 'America/New_York', from: '09:30', to: '16:00' }] },
  forex: { name: 'Forex', shut: 'forex', weekdays: true, list: [
    { id: 'tokyo', name: 'Tokyo', tz: 'Asia/Tokyo', from: '09:00', to: '18:00' },
    { id: 'london', name: 'London', tz: 'Europe/London', from: '08:00', to: '17:00' },
    { id: 'ny', name: 'New York', tz: 'America/New_York', from: '08:00', to: '17:00' }] },
  stocks: { name: 'US stocks', weekdays: true, list: [
    { id: 'pre', name: 'Pre-market', tz: 'America/New_York', from: '04:00', to: '09:30' },
    { id: 'ny', name: 'Regular session', tz: 'America/New_York', from: '09:30', to: '16:00' },
    { id: 'after', name: 'After hours', tz: 'America/New_York', from: '16:00', to: '20:00' }] },
  crypto: { name: 'Crypto', weekdays: false, list: [
    { id: 'asia', name: 'Asia', tz: 'Asia/Tokyo', from: '09:00', to: '17:00' },
    { id: 'london', name: 'London', tz: 'Europe/London', from: '08:00', to: '16:00' },
    { id: 'us', name: 'US', tz: 'America/New_York', from: '09:30', to: '16:00' }] }
};
const SESS_OF = { futures: 'futures', stocks: 'stocks', options: 'stocks', forex: 'forex', crypto: 'crypto', memes: 'crypto' };
const sessFmt = {};
function tzOff(ms, tz) {
  const f = sessFmt[tz] || (sessFmt[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const o = {}; f.formatToParts(new Date(ms)).forEach(x => o[x.type] = x.value);
  return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second) - Math.floor(ms / 1e3) * 1e3;
}
function tzDate(ms, tz) { const t = ms + tzOff(ms, tz); return new Date(t).toISOString().slice(0, 10); }
function wallMs(date, hm, tz) {
  const [y, mo, d] = date.split('-').map(Number), [h, mi] = hm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - tzOff(guess, tz); t = guess - tzOff(t, tz);
  return t;
}
// Every real session window from yesterday to a week ahead, for one market
function sessWindows(key, now = Date.now()) {
  const S = SESSIONS[key], out = [];
  S.list.forEach(x => {
    const seen = new Set();
    for (let k = -1; k <= 8; k++) {
      const date = tzDate(now + k * 864e5, x.tz); if (seen.has(date)) continue; seen.add(date);
      const dow = new Date(date + 'T12:00:00Z').getUTCDay();
      if (S.weekdays && (dow === 0 || dow === 6)) continue;
      const start = wallMs(date, x.from, x.tz), end = wallMs(date, x.to, x.tz);
      if (S.shut && marketShut(S.shut, start + 6e4) != null) continue;
      out.push({ ...x, start, end });
    }
  });
  return out.sort((a, b) => a.start - b.start);
}
function cdText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1e3)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  const pad = n => String(n).padStart(2, '0');
  return d ? `${d}d ${h}:${pad(m)}:${pad(x)}` : h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
}
let sessTimer = null, sessState = {};
function sessionsHTML(only) {
  const keys = only ? only.split(',') : [...new Set(myMarkets().map(m => SESS_OF[m]).filter(Boolean))];
  // Dec 6: with several markets, only the first card shows its session hours; tap "Hours" on another to open it
  const list = keys.length ? keys : ['futures'], many = list.length > 1, open = store.get('sscOpen', [list[0]]);
  return list.map(k => `<article class="ssc${many && !open.includes(k) ? ' ssc-min' : ''}" data-sk="${k}">
      <p class="rel-top"><span class="ssc-dot"></span><span class="ssc-eye"></span>${many ? `<button type="button" class="ssc-tog" aria-expanded="${open.includes(k)}" data-sscfold="${k}">Hours</button>` : ''}</p>
      <div class="ssc-body"><div class="rel-nums ssc-nums"></div></div>
      <div class="ssc-bar" aria-hidden="true"><i></i></div>
      <div class="brow"><span class="bl">Sessions</span><div class="ssc-pills"></div></div>
    </article>`).join('');
}
const sessT = t => `${fmtTime(t)}${dayIn(t) !== dayIn(Date.now()) ? ' ' + new Date(t).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' }) : ''}`;
const sessR = w => `${fmtTime(w.start)}–${fmtTime(w.end)}`;
function tickSessions() {
  const cards = document.querySelectorAll('.ssc');
  if (!cards.length) { clearInterval(sessTimer); sessTimer = null; return; }
  const now = Date.now();
  cards.forEach(card => {
    const k = card.dataset.sk, S = SESSIONS[k], wins = sessWindows(k, now);
    const active = wins.filter(w => w.start <= now && now < w.end);
    const upcoming = wins.filter(w => w.start > now && !active.some(a => a.id === w.id));
    const next = upcoming[0], then = upcoming[1];
    const shutAt = S.shut ? marketShut(S.shut, now) : null;
    const key = active.map(a => a.id).join('+') || (shutAt ? 'shut' : 'gap:' + (next ? next.id : ''));
    const prev = sessState[k];
    const live = active.length > 0;
    const nowName = active.length > 1 ? `${active.map(a => a.name).join(' + ')} overlap` : live ? `${active[0].name} session` : shutAt ? 'Closed for the weekend' : 'Between sessions';
    // Eyebrow, numbers
    let nums;
    if (live) {
      const end = Math.min(...active.map(a => a.end));
      nums = [['Ends in', cdText(end - now), 'ssc-cd'], next ? [`Next · ${next.name}`, sessT(next.start)] : null, next ? ['Starts in', cdText(next.start - now)] : null];
    } else if (shutAt) {
      nums = [['Reopens in', cdText(shutAt - now), 'ssc-cd'], ['At', sessT(shutAt)], next ? [`First · ${next.name}`, sessT(next.start)] : null];
    } else {
      nums = [[next ? `${next.name} opens in` : 'Next session', next ? cdText(next.start - now) : '—', 'ssc-cd'], next ? ['At', sessT(next.start)] : null, then ? [`Then · ${then.name}`, sessT(then.start)] : null];
    }
    const numsHTML = nums.filter(Boolean).map(([l, v, c]) => `<div><small>${esc(l)}</small><b class="${c || ''}">${esc(v)}</b></div>`).join('');
    const soon = !live && next && next.start - now <= 60e3 && next.start > now;
    card.classList.toggle('ssc-live', live);
    card.classList.toggle('ssc-soon', !!soon);
    const eye = card.querySelector('.ssc-eye'), body = card.querySelector('.ssc-body'), numEl = card.querySelector('.ssc-nums');
    const justOpened = live && active.some(a => now - a.start < 60e3);
    card.classList.toggle('ssc-just', justOpened);
    const eyeText = `${S.name} · ${justOpened ? 'Just opened · ' + active.map(a => a.name).join(' + ') : nowName}`;
    if (prev !== undefined && prev !== key) {
      // The session changed: fade the old numbers out and the new ones in
      body.classList.add('out');
      setTimeout(() => { numEl.innerHTML = numsHTML; eye.textContent = eyeText; body.classList.remove('out'); }, 280);
    } else if (!body.classList.contains('out')) { numEl.innerHTML = numsHTML; eye.textContent = eyeText; }
    sessState[k] = key;
    // Progress through the current session
    const bar = card.querySelector('.ssc-bar i');
    if (live) { const a = active[0]; bar.style.width = Math.min(100, (now - a.start) / (a.end - a.start) * 100).toFixed(2) + '%'; }
    else bar.style.width = '0%';
    // One pill per session: the one happening now, or its next time
    const pills = S.list.map(x => wins.find(w => w.id === x.id && w.end > now)).filter(Boolean).sort((p, q) => p.start - q.start);
    const ph = pills.map(w => `<span class="pill${w.start <= now ? ' when' : ''}"><b>${esc(w.name)}</b> ${esc(sessR(w))}</span>`).join('');
    const pe = card.querySelector('.ssc-pills'); if (pe.dataset.h !== ph) { pe.innerHTML = ph; pe.dataset.h = ph; }
  });
}
function dayIn(t) { return new Date(t).toLocaleDateString('en-US', { timeZone: TZ }); }
// Dec 6: under the session card, the next big releases for the reader's markets with a live countdown. It fills the
// space beside the Live read, and each row opens that day on the calendar.
// Hide trailing items that would reach below the bottom of the box beside them (min stay shown), so two side-by-side
// boxes end level instead of one leaving a hole. Re-checked whenever the box beside it changes size.
function fitTo(items, target, min = 1) {
  items.forEach(x => { x.hidden = false; });
  if (!target || !target.isConnected || !target.offsetParent) return;
  const tb = target.getBoundingClientRect().bottom + 12;
  for (let i = items.length - 1; i >= min && items[i].getBoundingClientRect().bottom > tb; i--) items[i].hidden = true;
}
const fitWatch = new Map();
function keepFitted(key, run, target) {
  const old = fitWatch.get(key); if (old) old.disconnect();
  run();
  if (!target || !window.ResizeObserver) return;
  const ro = new ResizeObserver(() => requestAnimationFrame(run));
  ro.observe(target); fitWatch.set(key, ro);
}
function mountComingUp() {
  const box = document.getElementById('comingUp'); if (!box) return;
  api('calendar', 10 * 60e3).then(cal => {
    if (!box.isConnected) return;
    const list = tnUpcoming(cal.events || [], 8), now = Date.now();
    // nothing to show: no hole beside a long Live read, the two boxes stack instead (Dec 14 scan)
    box.classList.toggle('cu-none', !list.length);
    if (!list.length) { box.hidden = true; return; }
    const day = t => dayIn(t) === dayIn(now) ? 'Today' : new Date(t).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' });
    box.innerHTML = `<div class="cu-h"><span>Coming up</span><a href="/calendar">Calendar</a></div><ol class="cu-list">${list.map(e => `<li><a href="/calendar" data-cu-date="${nyParts(e.time).date}" title="Open ${esc(day(e.time))} on the calendar">
      <span class="cu-when"><b>${esc(day(e.time))}</b> ${fmtTime(e.time)}</span>
      <span class="cu-name"><i class="ccy">${esc(e.country)}</i>${esc(e.title)}${e.also && e.also.length ? `<small> +${e.also.length} more</small>` : ''}</span>
      <span class="cu-left" data-cu="${e.time}">${e.time <= now ? 'now' : 'in ' + leftTxt(e.time - now)}</span></a></li>`).join('')}</ol>`;
    box.hidden = false;
    // beside the Live read: only as many as fit next to it; stacked (phones, or no Live read): all of them
    const pulse = document.getElementById('pulseBlock'), sess = document.getElementById('sessBlock');
    const items = () => [...box.querySelectorAll('.cu-list li')];
    const beside = () => pulse && !pulse.hidden && sess && Math.abs(pulse.getBoundingClientRect().top - sess.getBoundingClientRect().top) < 4;
    const firstThree = () => { items().forEach((x, i) => { x.hidden = i >= 3; }); box.hidden = false; };
    keepFitted('cu', () => {
      box.classList.remove('cu-short'); // measure side by side first
      if (!beside()) return firstThree();
      box.hidden = false; fitTo(items(), pulse, 0);
      // every release already shows and the Live read still runs far below: stack the two boxes instead of leaving a tall hole (Dec 21 scan)
      const shown = items().filter(x => !x.hidden), last = shown[shown.length - 1];
      if (shown.length === items().length && last && pulse.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom >= 280) { box.classList.add('cu-short'); return firstThree(); }
      box.hidden = !shown.length;
    }, pulse);
    box.querySelectorAll('[data-cu-date]').forEach(a => a.onclick = ev => { ev.preventDefault(); CAL.sel = a.dataset.cuDate; CAL.month = monthKey(a.dataset.cuDate); go('/calendar'); });
  }).catch(() => { box.hidden = true; box.classList.add('cu-none'); });
}
function mountSessions() {
  mountComingUp();
  const el = document.getElementById('sessions'); if (!el) return;
  if (!el.querySelector('.ssc')) {
    el.innerHTML = sessionsHTML(el.dataset.keys); sessState = {};
    el.querySelectorAll('[data-sscfold]').forEach(b => b.onclick = () => {
      const card = b.closest('.ssc'), on = card.classList.toggle('ssc-min') === false;
      b.setAttribute('aria-expanded', on);
      const open = new Set(store.get('sscOpen', [])); on ? open.add(b.dataset.sscfold) : open.delete(b.dataset.sscfold); store.set('sscOpen', [...open]);
    });
  }
  tickSessions();
  if (!sessTimer) sessTimer = setInterval(() => { if (document.visibilityState === 'visible') tickSessions(); }, 1000);
}
// ---------- Live read + News bot: re-checked every 5 minutes ----------
const PULSE_KEY = { futures: 'NQ', stocks: 'NQ', options: 'NQ', crypto: 'BTC', memes: 'BTC', forex: 'EURUSD' };
const PULSE_DP = { NQ: 2, BTC: 0, EURUSD: 4 };
// Only the markets this reader trades (everything if they haven't picked any we cover yet)
const pulseMine = () => [...new Set(myMarkets().map(m => PULSE_KEY[m]).filter(Boolean))];
function pulseOrder(reads) {
  const only = (document.getElementById('pulse') || {}).dataset; const mine = only && only.keys ? only.keys.split(',') : pulseMine();
  return mine.length ? mine.map(k => reads.find(r => r.key === k)).filter(Boolean) : reads;
}
const unitAmt = (n, u) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${u === '$' ? '$' : ''}${num(Math.abs(n), u === 'pts' ? (Math.abs(n) >= 100 ? 0 : 1) : 0)}${u === 'pts' ? ' pts' : u === 'pips' ? ' pips' : ''}`;
function pulseCard(r) {
  const lean = r.lean === 'up' ? '<i class="up">↑</i> Leaning up' : r.lean === 'down' ? '<i class="down">↓</i> Leaning down' : r.closed ? 'Market closed' : r.gate ? 'Waiting for the release' : 'No clear lean';
  const conf = (r.lean === 'up' || r.lean === 'down') ? (plan.admin && r.risk === 'high' ? `<a class="pill dir" href="/scorecard#scGuard">${riskTag('high').trim()}</a>` : `<span class="pill dir">${riskTag(r.risk || 'high').trim()}</span>`) : '';
  const mv = r.move ? `<small class="${r.move.ch60 > 0 ? 'up' : r.move.ch60 < 0 ? 'down' : 'faint'}">${unitAmt(r.move.ch60, r.move.unit)} last hour</small>` : '';
  const why = r.closed && r.reopens ? `Reads restart when it reopens, ${new Date(r.reopens).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : r.why;
  return `<article class="pl-card pl-${r.lean}${r.closed ? ' pl-closed' : ''}">
    <div class="pl-top"><b>${esc(r.name)}</b><span class="pl-px">${r.price != null ? num(r.price, PULSE_DP[r.key]) : ''} ${mv}</span></div>
    <div class="pl-lean"><span>${lean}</span>${conf}</div>
    <p class="pl-why">${esc(why)}</p>
    ${r.closed ? '' : lensHTML(r.name, r.lean === 'up' || r.lean === 'down' ? r.lean : null, { compact: true, head: false })}
    ${r.capped ? `<p class="pl-cap">${esc(r.capped)}${scLink()}</p>` : ''}
    ${r.note ? `<p class="pl-note"><span class="pl-ai">Second check</span>${esc(r.note)}</p>` : ''}
    ${(r.reasons || []).length ? `<ul class="pl-rs">${r.reasons.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  </article>`;
}
// The 3 strongest briefing headlines the bot is reading for this reader's markets
function topThree(d) {
  const reads = pulseOrder(d.reads), seen = new Map();
  for (let i = 0; i < 3; i++) reads.forEach(r => {
    const st = (r.stories || [])[i]; if (!st) return;
    const k = st.link || st.headline;
    if (!seen.has(k)) seen.set(k, { ...st, reads: [] });
    const x = seen.get(k); if (!x.reads.some(y => y.market === r.name)) x.reads.push({ market: r.name, dir: st.dir, paused: st.paused });
  });
  return [...seen.values()].slice(0, 3);
}
function newsbotHTML(d) {
  const items = topThree(d);
  if (!items.length) return `<p class="faint small">The briefing has no strong headlines for your markets right now.</p>`;
  const chip = x => x.dir === 'up' ? `<span class="pill up">${esc(x.market)} ↑</span>` : x.dir === 'down' ? `<span class="pill down">${esc(x.market)} ↓</span>` : `<span class="pill">${esc(x.market)} unclear</span>`;
  return `<ol class="nb">${items.map((n, i) => `<li${Date.now() - n.time < 15 * 60e3 ? ' class="nb-new"' : ''}>
    <span class="nb-t"><b class="nb-rank">${i + 1}</b>${esc(ago(n.time))}</span>
    <span class="nb-h"><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.headline)}</a><small>${esc(n.source)}${n.outlets > 1 ? ` and ${n.outlets - 1} more` : ''}</small></span>
    <span class="nb-r">${n.reads.map(chip).join('')}</span></li>`).join('')}</ol>`;
}
function pulseHTML(d) {
  const reads = pulseOrder(d.reads);
  const tops = topThree(d);
  const ar = x => x.dir === 'up' ? '<i class="up">↑</i>' : x.dir === 'down' ? '<i class="down">↓</i>' : '<i>↕</i>';
  return `<div class="pl-grid n${reads.length}">${reads.map(pulseCard).join('')}</div>
    ${tops.length ? `<div class="pl-src"><span>Based on the ${tops.length} strongest headlines for your markets</span>${tops.map(n => `<a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener"><span class="pl-ar">${n.reads.map(ar).join('')}</span><span class="pl-hl">${esc(n.headline)}</span></a>`).join('')}</div>` : ''}
    <p class="pl-fine">A lean for the next hour, not a promise. Low risk means that market’s leans have been right at least 60% of the time lately; high risk means they haven’t proven themselves yet or the signals disagree.${plan.admin ? ' Every read is graded on the <a href="/scorecard">Scorecard</a>.' : ''}</p>`;
}
// Scan timer: a new read at every 5-minute bar close (:00, :05, :10…), the same moment the chart's 5m bar closes.
// The data is fetched a few seconds after the close so the finished bar is in.
const PULSE_MS = 60e3, PULSE_GRACE = 4e3;
const pulseSlot = () => Math.floor((Date.now() - PULSE_GRACE) / PULSE_MS);
let pulseShown = null, pulseTimer = null;
function loadPulse() {
  const slot = pulseSlot(); pulseShown = slot;
  pulseP = api('pulse?slot=' + slot, PULSE_MS).then(d => { pulseLast = d; return d; });
  return fill('pulse', 'the live read', pulseP, pulseHTML);
}
function tickPulse() {
  const el = document.getElementById('pulseNext');
  if (!el) { clearInterval(pulseTimer); pulseTimer = null; return; }
  const close = (pulseShown + 1) * PULSE_MS, left = close - Date.now();
  if (left <= 0) {
    el.innerHTML = `<i class="nb-live" aria-hidden="true"></i>Scanning…`;
    if (Date.now() >= close + PULSE_GRACE) loadPulse();
    return;
  }
  el.innerHTML = `Next scan <b>${fmtLeft(left)}</b>`; el.title = 'Scans when each 1-minute bar closes';
}
// "Since you last looked": new briefing stories, how far your markets moved, and calls that changed
function sinceStart(d) {
  const prev = store.get('lastSeen', null), now = Date.now();
  const ids = (d.briefing || []).map(b => b.id || b.link);
  const fresh = new Set();
  const el = document.getElementById('since');
  if (prev && now - prev.t > 10 * 60e3 && now - prev.t < 3 * 864e5) {
    ids.forEach(k => { if (!prev.ids.includes(k)) fresh.add(k); });
    const bits = [];
    if (fresh.size) bits.push(`<b>${fresh.size} new ${fresh.size === 1 ? 'story' : 'stories'}</b> in your briefing`);
    const leanNow = {}; try { (pulseLast && pulseLast.reads || []).forEach(r => leanNow[r.key] = r); } catch {}
    Object.entries(prev.px || {}).forEach(([k, p]) => { const r = leanNow[k]; if (!r || r.price == null || p == null) return; const dp = r.price - p; const u = k === 'EURUSD' ? Math.round(dp / 1e-4) + ' pips' : k === 'BTC' ? '$' + Math.round(Math.abs(dp)).toLocaleString('en-US') : Math.abs(dp).toFixed(1) + ' pts'; bits.push(`${esc(r.name)} <span class="${dp > 0 ? 'up' : dp < 0 ? 'down' : ''}">${dp > 0 ? '+' : dp < 0 ? '−' : ''}${k === 'EURUSD' ? u.replace('-', '') : u}</span>`); });
    Object.entries(prev.lean || {}).forEach(([k, l]) => { const r = leanNow[k]; if (r && r.lean !== l) bits.push(`${esc(r.name)} read went from ${LEAN_TXT[l]} to <b>${LEAN_TXT[r.lean]}</b>`); });
    if (el && bits.length) { el.innerHTML = `<span class="since-h">Since you were here at ${fmtTime(prev.t)}</span><span class="since-b">${bits.join('<i>·</i>')}</span><button class="since-x" type="button" aria-label="Dismiss">×</button>`; el.hidden = false; el.querySelector('.since-x').onclick = () => { el.hidden = true; }; }
  }
  clearTimeout(sinceSave); sinceSave = setTimeout(() => saveSeen(ids), 20e3);
  sinceIds = ids;
  return fresh;
}
const LEAN_TXT = { up: 'leaning up', down: 'leaning down', none: 'no clear lean' };
let sinceSave = null, sinceIds = [], pulseLast = null, pulseP = null;
function saveSeen(ids) {
  const px = {}, lean = {};
  (pulseLast && pulseLast.reads || []).forEach(r => { if (r.price != null) px[r.key] = r.price; lean[r.key] = r.lean; });
  store.set('lastSeen', { t: Date.now(), ids: ids || sinceIds, px, lean });
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && sinceIds.length && main.dataset.page === 'today') saveSeen(sinceIds); });
const TODAY_TABS = [['next', 'What’s next'], ['timing', 'When price moves'], ['play', 'Game plan'], ['topics', 'More news'], ['world', 'World markets']];
function bindTabs() {
  const bar = main.querySelector('.tabbar'); if (!bar) return;
  const vis = k => { const p = main.querySelector(`.tabp[data-panel="${k}"]`); return p && !p.classList.contains('wk-off'); };
  let cur = store.get('todayTab', 'next'); if (!vis(cur)) cur = 'next';
  const show = k => {
    cur = k; store.set('todayTab', k);
    bar.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', on); b.setAttribute('aria-pressed', on); b.hidden = !vis(b.dataset.tab); });
    main.querySelectorAll('.tabp').forEach(p => p.classList.toggle('on', p.dataset.panel === k));
  };
  bar.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
  show(cur);
}
// ---------- The command center (Jan 2, 2027: Alex asked for the whole site to be a trading command center like the
// videos he shared, "the trader needs to know the news and impact") ----------
// Your markets as tiles: big price, today's move, today's line and where the price sits in the day's range
const KPI_TV = { 'NQ=F': 'OANDA:NAS100USD', 'ES=F': 'OANDA:SPX500USD', 'YM=F': 'OANDA:US30USD', 'GC=F': 'OANDA:XAUUSD', 'SI=F': 'OANDA:XAGUSD', 'CL=F': 'TVC:USOIL', 'EURUSD=X': 'FX:EURUSD', 'GBPUSD=X': 'FX:GBPUSD', 'USDJPY=X': 'FX:USDJPY', 'BTC-USD': 'BINANCE:BTCUSDT', 'ETH-USD': 'BINANCE:ETHUSDT', 'SOL-USD': 'BINANCE:SOLUSDT', '^VIX': 'TVC:VIX', '^TNX': 'TVC:US10Y', 'DX-Y.NYB': 'TVC:DXY', '^GSPC': 'OANDA:SPX500USD' };
const KPI_NAME = { '^IXIC': 'Nasdaq', '^DJI': 'Dow', '^RUT': 'Russell 2000', 'USDCNY=X': 'USD/CNY', 'BZ=F': 'Brent crude', 'NG=F': 'Natural gas', 'HG=F': 'Copper', 'NQ=F': 'NQ · Nasdaq 100', 'ES=F': 'ES · S&P 500', 'YM=F': 'YM · Dow', 'GC=F': 'Gold', 'SI=F': 'Silver', 'CL=F': 'Crude oil', 'EURUSD=X': 'EUR/USD', 'GBPUSD=X': 'GBP/USD', 'USDJPY=X': 'USD/JPY', 'BTC-USD': 'Bitcoin', 'ETH-USD': 'Ethereum', 'SOL-USD': 'Solana', '^VIX': 'VIX · fear gauge', '^TNX': '10-year yield', 'DX-Y.NYB': 'Dollar index', '^GSPC': 'S&P 500' };
// each market page's own row of tiles (Jan 2, 2027: "everything like the video")
const KSYM = {
  futures: ['NQ=F', 'ES=F', 'YM=F', '^RUT', 'GC=F', 'CL=F', '^VIX', '^TNX'],
  forex: ['DX-Y.NYB', 'EURUSD=X', 'GBPUSD=X', 'USDJPY=X', 'USDCNY=X', '^TNX', 'GC=F', 'CL=F'],
  crypto: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'NQ=F', 'DX-Y.NYB', '^VIX'],
  memes: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'NQ=F', 'DX-Y.NYB', '^VIX'],
  options: ['^VIX', 'ES=F', 'NQ=F', '^GSPC', '^IXIC', '^TNX'],
  markets: ['^GSPC', '^IXIC', '^DJI', '^VIX', '^TNX', 'DX-Y.NYB', 'GC=F', 'BTC-USD'],
};
function kpiSyms() {
  const m = myMarkets(), out = [], ids = myAssets().map(a => a.id);
  if (m.includes('futures') || m.includes('options') || m.includes('stocks') || !m.length) out.push('NQ=F', 'ES=F');
  // Jan 2, 2027 (Alex): only the markets the reader trades; gold and oil only when they picked them (or picked no assets)
  if (m.includes('futures') && (!ids.length || ids.includes('GC'))) out.push('GC=F');
  if (m.includes('futures') && (!ids.length || ids.includes('CL'))) out.push('CL=F');
  if (m.includes('forex')) out.push('EURUSD=X', 'USDJPY=X');
  if (m.includes('crypto') || m.includes('memes')) out.push('BTC-USD', 'ETH-USD');
  out.push('^VIX', '^TNX', 'DX-Y.NYB');
  // an even number of tiles keeps every row full on phones and tablets
  const list = [...new Set(out)].slice(0, 8);
  if (list.length % 2) list.push(['^GSPC', '^IXIC', '^DJI'].find(x => !list.includes(x)));
  return list;
}
const kpiSkel = (syms = kpiSyms()) => syms.map(k => `<div class="kt"><span class="kn">${esc(KPI_NAME[k] || k)}</span><span class="kp"><b>—</b></span><svg viewBox="0 0 100 28" aria-hidden="true"></svg></div>`).join('');
function sparkSVG(pts, dir) {
  const v = (pts || []).filter(x => x != null && isFinite(x)); if (v.length < 2) return '<svg viewBox="0 0 100 28" aria-hidden="true"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1, xy = v.map((y, i) => [(i / (v.length - 1) * 100).toFixed(1), (26 - (y - lo) / sp * 24).toFixed(1)]);
  const col = dir > 0 ? 'var(--up)' : dir < 0 ? 'var(--down)' : 'var(--ink-3)', id = 'sg' + Math.random().toString(36).slice(2, 7);
  return `<svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="M${xy.map(p => p.join(',')).join('L')}L100,28L0,28Z" fill="url(#${id})"/><polyline points="${xy.map(p => p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="1.3" vector-effect="non-scaling-stroke"/></svg>`;
}
function kpiHTML(d, syms = kpiSyms()) {
  const rows = new Map(); (d.groups || []).forEach(g => (g.rows || []).forEach(r => rows.set(r.sym, r)));
  return syms.map(k => {
    const r = rows.get(k); if (!r) return '';
    const dir = r.pct > 0.005 ? 1 : r.pct < -0.005 ? -1 : 0, dp = r.dp ?? 2;
    const pos = r.hi > r.lo ? Math.max(0, Math.min(100, (r.price - r.lo) / (r.hi - r.lo) * 100)) : 50;
    const chg = `${dir > 0 ? '+' : dir < 0 ? '−' : ''}${Math.abs(r.pct).toFixed(2)}%`;
    const tv = KPI_TV[k];
    return `<button type="button" class="kt"${tv ? ` data-qc="${esc(tv)}" data-qct="${esc(KPI_NAME[k] || r.label)}"` : ''} title="Open the ${esc(KPI_NAME[k] || r.label)} chart"><span class="kn">${esc(KPI_NAME[k] || r.label)}</span><span class="ks${mktOpenFor(k) ? ' on' : ''}">${mktOpenFor(k) ? 'Live' : 'Closed'}</span>
      <span class="kp"><b>${esc(num(r.price, dp))}${r.unit === '%' ? '%' : ''}</b><i class="${dir > 0 ? 'up' : dir < 0 ? 'down' : 'flat'}">${chg}</i></span>${sparkSVG(r.spark, dir)}
      <span class="kr" aria-hidden="true"><i style="left:calc(${pos.toFixed(1)}% - 1px)"></i></span><span class="krl"><span>Low ${esc(num(r.lo, dp))}</span><span>High ${esc(num(r.hi, dp))}</span></span></button>`;
  }).join('');
}
// is this market trading right now? (futures and FX: Sunday 6 PM to Friday 5 PM New York, with the daily hour off; crypto: always)
function mktOpenFor(sym) {
  if (/-USD$/.test(sym)) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])), d = p.weekday, m = +p.hour * 60 + +p.minute;
  if (/^\^(GSPC|IXIC|DJI|RUT)$/.test(sym)) return !['Sat', 'Sun'].includes(d) && m >= 570 && m < 960;
  if (d === 'Sat' || (d === 'Sun' && m < 1080) || (d === 'Fri' && m >= 1020)) return false;
  return !(m >= 1020 && m < 1080);
}
// the globe: market hubs with today's move, the arc that follows the sun, and today's big stories as beams
const HUBS = [
  { name: 'New York', lat: 40.71, lon: -74.01, sym: '^GSPC', index: 'S&P 500', ex: 0 }, { name: 'Chicago', lat: 41.88, lon: -87.63, sym: 'NQ=F', index: 'Nasdaq futures', fut: true },
  { name: 'London', lat: 51.51, lon: -0.13, sym: '^FTSE', index: 'FTSE 100', ex: 1 }, { name: 'Frankfurt', lat: 50.11, lon: 8.68, sym: '^GDAXI', index: 'DAX', ex: 2 },
  { name: 'Tokyo', lat: 35.68, lon: 139.69, sym: '^N225', index: 'Nikkei 225', ex: 3 }, { name: 'Hong Kong', lat: 22.32, lon: 114.17, sym: '^HSI', index: 'Hang Seng', ex: 4 },
  { name: 'Shanghai', lat: 31.23, lon: 121.47, sym: '000001.SS', index: 'Shanghai', tz: 'Asia/Shanghai', open: 570, close: 900 },
];
let GLOBE = null, GLOBE_MOD = null, globeWorld = null, globeStories = [];
function globeHubs() {
  const rows = new Map(); ((globeWorld && globeWorld.groups) || []).forEach(g => (g.rows || []).forEach(r => rows.set(r.sym, r)));
  return HUBS.map(h => {
    const r = rows.get(h.sym), ex = h.ex != null ? EXCH[h.ex] : h.tz ? { name: h.name, tz: h.tz, open: h.open, close: h.close } : null;
    const open = h.fut ? mktOpenFor('NQ=F') : ex ? exchState(ex).open : false;
    return { ...h, row: r || null, pct: r ? r.pct : null, open, tz: h.tz || (ex && ex.tz) || 'America/Chicago', sub: r ? `${num(r.price, r.dp ?? 2)} · ${tPct(r.pct)} today · ${open ? 'open now' : 'closed'}` : open ? 'Open now' : 'Closed' };
  });
}
function globeArcs(hubs) {
  // from the market that opened most recently to the next one to open, following the sun
  const order = ['Tokyo', 'Hong Kong', 'Shanghai', 'Frankfurt', 'London', 'New York'], open = hubs.filter(h => h.open && order.includes(h.name));
  const lastOpen = open.length ? open.sort((a, b) => order.indexOf(b.name) - order.indexOf(a.name))[0] : null;
  const next = hubs.find(h => !h.open && order.includes(h.name) && (!lastOpen || order.indexOf(h.name) > order.indexOf(lastOpen.name))) || hubs.find(h => h.name === 'Tokyo');
  const from = lastOpen || hubs.find(h => h.name === 'New York');
  return from && next && from !== next ? [{ from, to: next }] : [];
}
function globePins() {
  const seen = new Set(), out = [];
  const add = (it, title, heat, onPick, sub) => { const pl = GLOBE_MOD && GLOBE_MOD.placeOf(title); if (!pl) return; const k = pl.name; if (seen.has(k)) return; seen.add(k); out.push({ lat: pl.lat, lon: pl.lon, heat, title, sub: sub || pl.name, place: pl.name, it, pick: onPick }); };
  (TH.list || []).slice(0, 8).forEach(t => add(t, t.title, t.status === 'hot' ? 1 : 0.6, () => openThread(t.id), `Developing story · ${t.count || 'several'} headlines`));
  globeStories.slice(0, 14).forEach(i => add(i, i.title || i.headline || '', i.impact === 'high' ? 0.9 : 0.5, i.id && STORY.has(String(i.id)) ? () => openStory(String(i.id)) : i.link ? () => window.open(i.link, '_blank', 'noopener') : null, `${i.source || ''}${i.time ? ' · ' + ago(+i.time) : ''}`));
  return out.slice(0, 14);
}
// the site's news sources, floating above the map, each with light falling to what it's reporting on
function globeSources(hubs, pins) {
  const M = GLOBE_MOD; if (!M) return [];
  const today = nyParts().date, evs = ((globeCal && globeCal.events) || []).filter(e => nyParts(+e.time).date === today && (e.impact === 'High' || e.impact === 'Medium'));
  const ccys = [...new Set(evs.map(e => e.country))].filter(c => M.CCY_AT[c]);
  const bankWords = /fed|fomc|powell|ecb|lagarde|boe|bank of england|boj|snb|pboc|rba|boc|central bank|rate decision|interest rate/i;
  const bankToday = M.BANKS.filter(b => evs.some(e => bankWords.test(e.title || e.name || '') && M.CCY_AT[e.country] && Math.abs(M.CCY_AT[e.country][0] - b.lat) < 6 && Math.abs(M.CCY_AT[e.country][1] - b.lon) < 10));
  return [
    { id: 'news', name: 'Headlines', kicker: 'SOURCE 01', color: '245,165,36', sub: `${pins.length} places in today’s big stories`, targets: pins.map(p => ({ lat: p.lat, lon: p.lon })) },
    { id: 'cal', name: 'Calendar', kicker: 'SOURCE 02', color: '91,140,255', sub: ccys.length ? `Releases today: ${ccys.join(', ')}` : 'No big releases today', targets: ccys.map(c => ({ lat: M.CCY_AT[c][0], lon: M.CCY_AT[c][1] })) },
    { id: 'banks', name: 'Central banks', kicker: 'SOURCE 03', color: '167,139,250', sub: bankToday.length ? `Speaking or deciding today: ${bankToday.map(b => b.k).join(', ')}` : 'Fed, ECB, BoE, BoJ and more', targets: (bankToday.length ? bankToday : M.BANKS.slice(0, 5)).map(b => ({ lat: b.lat, lon: b.lon })) },
    { id: 'prices', name: 'Prices', kicker: 'SOURCE 04', color: '45,212,191', sub: `${hubs.filter(h => h.open).length} of ${hubs.length} markets open now`, targets: hubs.map(h => ({ lat: h.lat, lon: h.lon })) },
  ];
}
let globeCal = null;
function drawGlobeData() {
  if (!GLOBE) return;
  const hubs = globeHubs(), pins = globePins(), top = pins.slice().sort((a, b) => (b.heat || 0) - (a.heat || 0))[0] || null;
  const data = { hubs, arcs: globeArcs(hubs), pins, sources: globeSources(hubs, pins), hot: top ? { lat: top.lat, lon: top.lon } : null };
  GLOBE.set(data); if (MAPFS.map) MAPFS.map.set(data);
  if (MAPFS.el) mapListDraw();
}
const mapHudHTML = () => `<div class="map-hud" aria-label="Map controls"><button type="button" class="mh-b" data-mz="in" aria-label="Zoom in" title="Zoom in">+</button><button type="button" class="mh-b" data-mz="out" aria-label="Zoom out" title="Zoom out">−</button><button type="button" class="mh-b mh-fs" data-mfs aria-label="Open the map full screen" title="Full screen"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/></svg></button></div><p class="map-read" aria-hidden="true"><span class="mr-z">zoom 1.0</span><span class="mr-p"></span></p><p class="gl-legend" aria-hidden="true"><span class="o"><i></i>Open</span><span class="c"><i></i>Closed</span><span class="n"><i></i>News</span><span class="s"><i></i>Source</span></p>`;
const fmtLL = (lat, lon) => { const f = (v, p, n) => { const a = Math.abs(v), d = Math.floor(a), m = ((a - d) * 60).toFixed(2).padStart(5, '0'); return `${d}°${m}′${v >= 0 ? p : n}`; }; return `${f(lat, 'N', 'S')} ${f(lon, 'E', 'W')}`; };
function bindMapHud(box, map) {
  if (!box) return;
  box.querySelectorAll('[data-mz]').forEach(b => b.onclick = () => map.zoomBy(b.dataset.mz === 'in' ? 1.5 : 1 / 1.5));
  const fs = box.querySelector('[data-mfs]'); if (fs) fs.onclick = () => (MAPFS.el ? mapFullClose() : mapFullOpen());
}
function mapReadout(box, v) { if (!box) return; const z = box.querySelector('.mr-z'), p = box.querySelector('.mr-p'); if (z) z.textContent = `zoom ${v.zoom.toFixed(1)}`; if (p && v.lat != null) p.textContent = fmtLL(v.lat, v.lon); }
function mapPick(h) {
  if (!h || h.kind === 'map') return;
  if (h.kind === 'story') { if (MAPFS.el) mapDetail({ kind: 'story', item: h.item }); else if (h.item.pick) h.item.pick(); return; }
  if (h.kind === 'hub' || h.kind === 'source') { if (!MAPFS.el) mapFullOpen(); setTimeout(() => mapDetail(h), 60); if (h.kind === 'hub' && MAPFS.map) MAPFS.map.flyTo(h.item.lon, h.item.lat, 2.6); }
}
function mountTodayGlobe() {
  const c = document.getElementById('todayGlobe'); if (!c) return;
  if (GLOBE) { GLOBE.destroy(); GLOBE = null; }
  const box = c.parentElement;
  // the map's code loads only where a map is shown (Jan 2, 2027)
  import('./globe.js').then(m => {
    GLOBE_MOD = m; if (!c.isConnected) return;
    const h = new Date().getUTCHours();
    GLOBE = m.mountGlobe(c, { lon: h < 7 ? 105 : h < 13 ? 20 : -55, lat: 30, zoom: 1.45, onPick: mapPick, onView: v => mapReadout(box, v) });
    bindMapHud(box, GLOBE);
    api('world', 120e3).then(d => { globeWorld = d; drawGlobeData(); }).catch(() => {});
    api('calendar', 10 * 60e3).then(d => { globeCal = d; drawGlobeData(); }).catch(() => {});
  }).catch(() => {});
}
function feedGlobe(deskP) {
  Promise.resolve(deskP).then(d => { globeStories = ((d && d.briefing) || []).map(b => ({ ...b, title: b.title || b.headline })); drawGlobeData(); }).catch(() => {});
  api('wire?section=all', 60e3).then(w => { const have = new Set(globeStories.map(x => x.title)); globeStories = [...globeStories, ...usefulOnly(w.items || [], myMarkets()).keep.filter(matters).filter(i => !have.has(i.title)).slice(0, 20)]; drawGlobeData(); }).catch(() => {});
  if (!TH.loaded) setTimeout(drawGlobeData, 4000);
}
// ---------- The map full screen (like the video's ship and jet maps): a list on the left, the map, the details on the right ----------
const MAPFS = { el: null, map: null, tab: 'markets', sel: null };
function mapFullOpen() {
  if (MAPFS.el || !GLOBE_MOD) return;
  const el = document.createElement('div'); el.className = 'map-full'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'World map');
  el.innerHTML = `<header class="mf-top"><span class="mf-brand">The Open One</span><b>World map</b><span class="mf-live"><i></i><span id="mfClock"></span></span><span class="mf-stat"><small>Markets open</small><b id="mfOpen">—</b></span><span class="mf-stat"><small>Stories on the map</small><b id="mfStories">—</b></span><span class="mf-stat"><small>Releases today</small><b id="mfRel">—</b></span><button type="button" class="mf-x" aria-label="Close the map (Esc)">Close <kbd>Esc</kbd></button></header>
    <aside class="mf-list pnl"><div class="mf-tabs" role="tablist"><button type="button" role="tab" data-mt="markets" aria-selected="true">Markets</button><button type="button" role="tab" data-mt="stories" aria-selected="false">Stories</button><button type="button" role="tab" data-mt="sources" aria-selected="false">Sources</button></div><div class="mf-lb" id="mfList"></div><p class="mf-fine">Prices from Yahoo Finance, delayed up to 15 minutes. Stories placed by the places they name. Open markets pulse; the dotted line follows the sun to the next market to open.</p></aside>
    <div class="mf-map"><canvas id="mfCanvas" role="img" aria-label="World map"></canvas>${mapHudHTML()}</div>
    <aside class="mf-detail pnl" id="mfDetail" hidden></aside>`;
  document.body.append(el); document.body.classList.add('room-open'); MAPFS.el = el;
  const v = GLOBE.view(), c = el.querySelector('#mfCanvas'), box = c.parentElement;
  MAPFS.map = GLOBE_MOD.mountGlobe(c, { lon: v.lon, lat: v.lat, zoom: Math.max(1, v.zoom), onPick: h => { if (!h || h.kind === 'map') return; mapDetail(h); if (h.kind === 'hub') MAPFS.map.flyTo(h.item.lon, h.item.lat, Math.max(2.6, MAPFS.map.view().zoom)); }, onView: vv => mapReadout(box, vv) });
  bindMapHud(box, MAPFS.map);
  const fsb = box.querySelector('[data-mfs]'); if (fsb) { fsb.setAttribute('aria-label', 'Leave full screen'); fsb.title = 'Leave full screen'; }
  el.querySelector('.mf-x').onclick = mapFullClose;
  el.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { MAPFS.tab = b.dataset.mt; el.querySelectorAll('[data-mt]').forEach(x => x.setAttribute('aria-selected', x === b)); mapListDraw(); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); if (!el.querySelector('#mfDetail').hidden) mapDetailClose(); else mapFullClose(); } });
  drawGlobeData(); mapListDraw(); c.focus();
  const ck = () => { const t = el.querySelector('#mfClock'); if (t) t.textContent = new Date().toLocaleTimeString('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) + ' UTC'; }; ck(); MAPFS.ck = setInterval(ck, 15e3);
}
function mapFullClose() { if (!MAPFS.el) return; if (MAPFS.map) MAPFS.map.destroy(); clearInterval(MAPFS.ck); MAPFS.el.remove(); MAPFS.el = null; MAPFS.map = null; document.body.classList.remove('room-open'); const b = document.querySelector('#mapWin [data-mfs]'); if (b) b.focus(); }
function mapListDraw() {
  const el = MAPFS.el; if (!el) return;
  const hubs = globeHubs(), pins = globePins(), srcs = globeSources(hubs, pins), L = el.querySelector('#mfList');
  const set = (id, v) => { const x = el.querySelector(id); if (x) x.textContent = v; };
  set('#mfOpen', `${hubs.filter(h => h.open).length} of ${hubs.length}`); set('#mfStories', String(pins.length)); set('#mfRel', String(((globeCal && globeCal.events) || []).filter(e => nyParts(+e.time).date === nyParts().date && (e.impact === 'High' || e.impact === 'Medium')).length));
  if (MAPFS.tab === 'markets') L.innerHTML = `<table class="tt tt-mf"><thead><tr><th>Market</th><th class="r">Today</th><th class="sp-h"></th></tr></thead><tbody>${hubs.map((h, i) => `<tr class="tt-go${MAPFS.sel === 'hub:' + h.name ? ' on' : ''}" data-mh="${i}" tabindex="0"><td class="tt-n"><span class="mf-dot${h.open ? ' on' : ''}"></span><b>${esc(h.name)}</b><small>${esc(h.index)}</small></td><td class="r num ${updn(h.pct)}">${tPct(h.pct)}</td><td class="sp">${sparkSVG(h.row && h.row.spark, h.pct)}</td></tr>`).join('')}</tbody></table>`;
  else if (MAPFS.tab === 'stories') L.innerHTML = pins.length ? `<table class="tt tt-mf"><tbody>${pins.map((p, i) => `<tr class="tt-go" data-mp="${i}" tabindex="0"><td><span class="mf-beam"></span></td><td class="tt-st"><b>${esc(p.title)}</b><small>${esc(p.place)} · ${esc(p.sub || '')}</small></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No stories with a place yet.</p>';
  else L.innerHTML = `<table class="tt tt-mf"><tbody>${srcs.map((s, i) => `<tr class="tt-go" data-ms="${i}" tabindex="0"><td><span class="mf-src" style="--c:rgb(${s.color})"></span></td><td class="tt-st"><b>${esc(s.name)}</b><small>${esc(s.sub)}</small></td></tr>`).join('')}</tbody></table>`;
  L.querySelectorAll('[data-mh]').forEach(r => r.onclick = r.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; const h = hubs[+r.dataset.mh]; MAPFS.map.flyTo(h.lon, h.lat, 2.8); mapDetail({ kind: 'hub', item: h }); });
  L.querySelectorAll('[data-mp]').forEach(r => r.onclick = r.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; const p = pins[+r.dataset.mp]; MAPFS.map.flyTo(p.lon, p.lat, 2.6); mapDetail({ kind: 'story', item: p }); });
  L.querySelectorAll('[data-ms]').forEach(r => r.onclick = r.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; mapDetail({ kind: 'source', item: srcs[+r.dataset.ms] }); });
}
function mapDetailClose() { const d = MAPFS.el && MAPFS.el.querySelector('#mfDetail'); if (d) d.hidden = true; MAPFS.sel = null; mapListDraw(); }
function mapDetail(h) {
  const d = MAPFS.el && MAPFS.el.querySelector('#mfDetail'); if (!d) return;
  const x = h.item, close = '<button type="button" class="mf-dx" aria-label="Close">×</button>';
  if (h.kind === 'hub') {
    MAPFS.sel = 'hub:' + x.name; const r = x.row, dp = r ? r.dp ?? 2 : 2, local = new Date().toLocaleTimeString('en-US', { timeZone: x.tz, hour: 'numeric', minute: '2-digit' });
    const region = globePins().filter(p => Math.abs(p.lat - x.lat) < 14 && Math.abs(wrapLon(p.lon - x.lon)) < 22);
    d.innerHTML = `${close}<p class="mf-k">Market</p><h3>${esc(x.name)}</h3><p class="mf-ll">${fmtLL(x.lat, x.lon)}</p>
      <div class="mf-big"><b class="${updn(x.pct)}">${tPct(x.pct)}</b><span>${esc(x.index)} today${r ? `, at ${esc(num(r.price, dp))}` : ''}</span></div>
      <dl class="mf-grid"><div><dt>Status</dt><dd class="${x.open ? 'up' : ''}">${x.open ? 'Open now' : 'Closed'}</dd></div><div><dt>Local time</dt><dd>${esc(local)}</dd></div><div><dt>Day high</dt><dd>${r ? esc(num(r.hi, dp)) : '—'}</dd></div><div><dt>Day low</dt><dd>${r ? esc(num(r.lo, dp)) : '—'}</dd></div></dl>
      ${r && r.spark ? `<p class="mf-k">Today’s line</p><div class="mf-chart">${sparkSVG(r.spark, x.pct)}</div>` : ''}
      <p class="mf-k">Stories from this part of the world</p>${region.length ? `<ul class="mf-st">${region.map(p => `<li><button type="button" data-mpk="${esc(p.title)}">${esc(p.title)}</button><small>${esc(p.sub || '')}</small></li>`).join('')}</ul>` : '<p class="mf-none">Nothing big here right now.</p>'}
      <p class="mf-fine">Prices from Yahoo Finance, delayed up to 15 minutes. Education, not financial advice.</p>`;
  } else if (h.kind === 'story') {
    MAPFS.sel = 'story:' + x.title; const it = x.it || {}, dirs = it.dirs || {}, mk = nrMarkets().filter(k => dirs[k]);
    d.innerHTML = `${close}<p class="mf-k">Story · ${esc(x.place || '')}</p><h3>${esc(x.title)}</h3><p class="mf-ll">${esc(x.sub || '')}</p>
      ${mk.length ? `<p class="mf-k">What it moves</p><div class="mf-moves">${mk.map(k => `<span class="tt-d ${dirs[k] > 0 ? 'up' : 'down'}">${esc(NR_MK[k])} ${dirs[k] > 0 ? '↑ higher' : '↓ lower'}</span>`).join('')}</div>` : ''}
      ${it.why ? `<p class="mf-why">${esc(it.why)}</p>` : ''}
      ${x.pick ? '<button type="button" class="btn-primary mf-open">Open the story</button>' : ''}`;
    const o = d.querySelector('.mf-open'); if (o) o.onclick = () => { mapFullClose(); x.pick(); };
  } else if (h.kind === 'source') {
    MAPFS.sel = 'source:' + x.id;
    d.innerHTML = `${close}<p class="mf-k">${esc(x.kicker || 'Source')}</p><h3>${esc(x.name)}</h3><p class="mf-ll">${esc(x.sub || '')}</p>
      <p class="mf-why">${esc({ news: 'Headlines from more than 30 news outlets, checked every minute. Each beam lands where a big story is happening.', cal: 'The economic calendar: jobs, inflation, rate decisions and more. Beams land on the countries with a release today.', banks: 'The central banks whose words move rates, currencies and stocks. Beams land on the ones speaking or deciding today.', prices: 'Live prices from the world’s main stock markets and futures. Beams land on each market; open ones pulse.' }[x.id] || '')}</p>
      <p class="mf-fine">${(x.targets || []).length} place${(x.targets || []).length === 1 ? '' : 's'} on the map right now.</p>`;
  }
  d.hidden = false;
  d.querySelector('.mf-dx').onclick = mapDetailClose;
  d.querySelectorAll('[data-mpk]').forEach(b => b.onclick = () => { const p = globePins().find(q => q.title === b.dataset.mpk); if (p) { MAPFS.map.flyTo(p.lon, p.lat, 2.6); mapDetail({ kind: 'story', item: p }); } });
  mapListDraw();
}
const wrapLon = dl => ((dl + 540) % 360) - 180;
// Your risk (the ad Alex shared: "they check exposure, position sizes and potential losses before putting capital at risk").
// The reader's account size, how much of it they're willing to lose on one trade, the market and their stop: the
// most they'd lose, and how many contracts or lots keep them inside it. A calculation for learning, not advice.
const RISK_SPEC = {
  NQ: { name: 'NQ (Nasdaq futures)', per: 20, unit: 'points', micro: ['MNQ', 2] }, ES: { name: 'ES (S&P futures)', per: 50, unit: 'points', micro: ['MES', 5] },
  GC: { name: 'Gold futures', per: 100, unit: 'dollars', micro: ['MGC', 10] }, CL: { name: 'Crude oil futures', per: 1000, unit: 'dollars', micro: ['MCL', 100] },
  EURUSD: { name: 'EUR/USD', per: 10, unit: 'pips', micro: ['mini lot', 1], lot: 'standard lot' }, USDJPY: { name: 'USD/JPY', per: 6.6, unit: 'pips', micro: ['mini lot', 0.66], lot: 'standard lot' },
  BTC: { name: 'Bitcoin', per: 1, unit: 'dollars', coin: true },
};
const riskGet = () => ({ acct: 50000, pct: 1, mk: 'NQ', stop: 20, day: 0, ...store.get('risk', {}) });
function riskHTML() {
  const r = riskGet();
  return `<div class="rk"><div class="rk-in">
      <label>Account size ($)<input type="number" inputmode="decimal" min="0" step="100" data-risk="acct" value="${esc(r.acct)}"></label>
      <label>Risk per trade (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-risk="pct" value="${esc(r.pct)}"></label>
      <label>Market<select data-risk="mk">${Object.entries(RISK_SPEC).map(([k, v]) => `<option value="${k}"${k === r.mk ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <label><span data-risk-unit>Stop (${esc(RISK_SPEC[r.mk] ? RISK_SPEC[r.mk].unit : 'points')})</span><input type="number" inputmode="decimal" min="0" step="0.25" data-risk="stop" value="${esc(r.stop)}"></label>
    </div><div id="rkOut">${riskOut(r)}</div></div>`;
}
function riskOut(r) {
  const sp = RISK_SPEC[r.mk] || RISK_SPEC.NQ, budget = Math.max(0, (+r.acct || 0) * (+r.pct || 0) / 100), stop = Math.max(0, +r.stop || 0);
  const money = v => '$' + Math.round(v).toLocaleString('en-US');
  if (!budget || !stop) return `<p class="rk-t">Enter your account size, how much of it you’d risk on one trade, and how far away your stop is.</p>`;
  let line, used;
  if (sp.coin) { const units = budget / stop; used = units * stop; line = `That’s <b>${units >= 1 ? units.toFixed(2) : units.toFixed(4)} bitcoin</b>: if price falls ${money(stop)} to your stop, you lose ${money(used)}.`; }
  else {
    const per1 = sp.per * stop, full = Math.floor(budget / per1), mic = sp.micro ? Math.floor(budget / (sp.micro[1] * stop)) : 0;
    used = full >= 1 ? full * per1 : mic * (sp.micro ? sp.micro[1] * stop : 0);
    line = full >= 1 ? `<b>${full} ${sp.lot || 'contract'}${full > 1 ? 's' : ''}</b> keeps you inside it (${money(full * per1)} if your ${stop}-${sp.unit.replace(/s$/, '')} stop is hit)${sp.micro && mic > full ? `, or <b>${mic} ${sp.micro[0]}</b> (${money(mic * sp.micro[1] * stop)})` : ''}.`
      : mic >= 1 ? `One full ${sp.lot || 'contract'} would risk ${money(per1)}, more than your limit. <b>${mic} ${sp.micro[0]}</b> keeps you inside it (${money(mic * sp.micro[1] * stop)}).`
      : `Even the smallest size would risk ${money((sp.micro ? sp.micro[1] : sp.per) * stop)} with this stop, more than your limit. A closer stop or a smaller risk fits better.`;
  }
  const share = budget ? Math.min(1, used / budget) : 0;
  return `<div class="rk-out"><span class="rk-big">${money(budget)}</span><small>The most you’d lose on this trade</small><span>${esc(String(+r.pct))}% of ${money(+r.acct)}</span></div>
    <div class="rk-g${share > 0.98 ? ' warn' : ''}" role="img" aria-label="${Math.round(share * 100)}% of your limit used"><i style="width:${(share * 100).toFixed(0)}%"></i></div>
    <p class="rk-t">${line}</p><p class="rk-fine">A size check for learning, not advice. Slippage around news can make a loss bigger than the stop.</p>`;
}
function bindRisk() {
  const box = document.getElementById('risk'); if (!box) return;
  box.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.risk; if (!k) return;
    const r = riskGet(); r[k] = k === 'mk' ? e.target.value : e.target.value; store.set('risk', r);
    if (k === 'mk') { const u = box.querySelector('[data-risk-unit]'); if (u) u.textContent = `Stop (${(RISK_SPEC[r.mk] || RISK_SPEC.NQ).unit})`; }
    const o = document.getElementById('rkOut'); if (o) o.innerHTML = riskOut(r);
  });
}
// ---------- The terminal's data windows (Jan 2, 2027: Alex, "more of a terminal, more like Bloomberg") ----------
const tPct = (v, dp = 2) => v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(dp)}%`;
const updn = v => v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'flat';
const tHM = t => new Date(+t).toLocaleTimeString('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// World markets: every market the site tracks, by region, with today's move, where it sits in the day's range and today's line
function monHTML(d) {
  const groups = (d.groups || []).filter(g => (g.rows || []).length);
  return `<table class="tt tt-mon"><thead><tr><th>Market</th><th class="r">Last</th><th class="r">Today</th><th class="rng-h">Day range</th><th class="sp-h"></th></tr></thead>${groups.map(g => `<tbody><tr class="tt-g"><th colspan="5">${esc(g.name || g.id)}</th></tr>${g.rows.map(r => {
    const pos = r.hi > r.lo ? Math.max(0, Math.min(100, (r.price - r.lo) / (r.hi - r.lo) * 100)) : 50, tv = KPI_TV[r.sym] || tvForLabel(r.label);
    return `<tr${tv ? ` class="tt-go" data-qc="${esc(tv)}" data-qct="${esc(r.label)}" tabindex="0"` : ''} data-y="${esc(r.sym)}"><td class="tt-n">${esc(r.label)}</td><td class="r num tt-p">${esc(num(r.price, r.dp ?? 2))}${r.unit === '%' ? '%' : ''}</td><td class="r num ${updn(r.pct)}">${tPct(r.pct)}</td><td class="rng"><span class="rng-b"><i style="left:${pos.toFixed(0)}%"></i></span></td><td class="sp">${sparkSVG(r.spark, r.pct)}</td></tr>`; }).join('')}</tbody>`).join('')}</table>`;
}
// Headlines: the newest market-moving stories, each with what it moves, which way, and how far price has gone since
function newsTableHTML(d) {
  const items = usefulOnly(d.items || [], myMarkets()).keep.filter(matters).sort((a, b) => b.time - a.time).slice(0, 60);
  if (!items.length) return '<p class="empty">No market-moving headlines in the last few hours.</p>';
  const mk = nrMarkets();
  return `<table class="tt tt-news"><tbody>${items.map(i => {
    const dirs = i.dirs || {}, chips = mk.filter(k => dirs[k]).map(k => `<span class="tt-d ${dirs[k] > 0 ? 'up' : 'down'}">${esc(NR_MK[k])}${dirs[k] > 0 ? '↑' : '↓'}</span>`).join('');
    const r = i.reaction, mv = r && r.from ? `<span class="tt-mv ${r.change > 0 ? 'up' : r.change < 0 ? 'down' : ''}">${esc(r.label)} ${r.change > 0 ? '+' : r.change < 0 ? '−' : ''}${Math.abs(r.change).toLocaleString('en-US', { maximumFractionDigits: r.unit === 'pts' ? 1 : 0 })}${r.unit === '$' ? '' : ' ' + esc(r.unit)}</span>` : '';
    return `<tr class="tt-im-${esc(i.impact || 'low')}${i.breaking ? ' tt-brk' : ''}"><td class="tt-t num">${tHM(i.time)}</td><td class="tt-i" title="${esc(i.impact === 'high' ? 'Big story' : i.impact === 'medium' ? 'Medium story' : 'Small story')}"><i></i></td><td class="tt-h">${stOpen(i, 'tt-hl')}<span class="tt-meta"><span class="tt-src">${esc(i.source || '')}${(i.outlets || 1) > 1 ? ` +${i.outlets - 1}` : ''}</span>${chips}${mv}</span></td></tr>`; }).join('')}</tbody></table>`;
}
// Economic calendar: today's releases with the actual number against the forecast, then what's coming
function ecoHTML([res, cal]) {
  const now = Date.now(), seen = new Set(), rows = [];
  (res || []).forEach(e => { seen.add(e.key || (e.country + '|' + e.title + '|' + e.time)); rows.push(e); });
  ((cal && cal.events) || []).filter(e => +e.time > now - 6 * 36e5 && +e.time < now + 36 * 36e5 && !e.allDay).forEach(e => { const k = e.country + '|' + (e.title || e.name) + '|' + e.time; if (!seen.has(k)) { seen.add(k); rows.push(e); } });
  const list = rows.filter(e => e.impact !== 'Holiday' && (e.impact === 'High' || e.impact === 'Medium' || rows.length < 18)).sort((a, b) => a.time - b.time).slice(0, 40);
  if (!list.length) return '<p class="empty">No releases in the next day and a half.</p>';
  let day = '';
  return `<table class="tt tt-eco"><thead><tr><th>Time</th><th></th><th>Release</th><th class="r">Actual</th><th class="r">Forecast</th><th class="r">Before</th></tr></thead><tbody>${list.map(e => {
    const d = fmtDay(+e.time, { weekday: 'short', month: 'short', day: 'numeric' }), head = d !== day ? `<tr class="tt-g"><th colspan="6">${esc(d)}</th></tr>` : ''; day = d;
    const next = !e.actual && +e.time > now && +e.time < now + 2 * 36e5, lv = e.impact === 'High' ? 3 : e.impact === 'Medium' ? 2 : 1;
    const act = e.actual ? `<b class="${e.ccyDir === 'good' ? 'up' : e.ccyDir === 'bad' ? 'down' : ''}">${esc(e.actual)}</b>` : next ? `<span class="tt-soon">${esc(fmtLeft(+e.time - now))}</span>` : '';
    return `${head}<tr class="${+e.time < now && !e.actual ? 'tt-past' : ''}${next ? ' tt-next' : ''}"><td class="tt-t num">${tHM(e.time)}</td><td class="tt-c"><span class="tt-lv lv-${lv}" title="${esc(e.impact)} impact"><i></i><i></i><i></i></span>${esc(e.country)}</td><td class="tt-e">${esc(e.title || e.name)}</td><td class="r num">${act}</td><td class="r num">${esc(e.forecast || '')}</td><td class="r num faint">${esc(e.previous || '')}</td></tr>`; }).join('')}</tbody></table>`;
}
// What's moving NQ: the biggest Nasdaq stocks, how much each has added to or taken from the index today
function deskGiantsHTML(d, n = 10) {
  const g = (d.giants || []).slice(0, n);
  if (!g.length) return '<p class="empty">No stock prices right now.</p>';
  const mx = Math.max(...g.map(x => Math.abs(x.nqPts || 0)), 1);
  return `<table class="tt tt-giants"><thead><tr><th>Stock</th><th class="r">Price</th><th class="r">Today</th><th>Points for NQ</th><th class="sp-h"></th></tr></thead><tbody>${g.map(x => `<tr class="tt-go" data-qc="${esc('NASDAQ:' + x.sym)}" data-qct="${esc(x.name)}" tabindex="0"><td class="tt-n"><b>${esc(x.sym)}</b> <span class="faint">${esc(x.name)}</span></td><td class="r num">${esc(num(x.price, 2))}</td><td class="r num ${updn(x.pct)}">${tPct(x.pct)}</td><td class="tt-bar"><span class="tt-b ${x.nqPts >= 0 ? 'up' : 'down'}" style="width:${(Math.abs(x.nqPts || 0) / mx * 100).toFixed(0)}%"></span><span class="num ${x.nqPts >= 0 ? 'up' : 'down'}">${x.nqPts >= 0 ? '+' : '−'}${Math.abs(x.nqPts || 0).toFixed(1)}</span></td><td class="sp">${sparkSVG(x.spark, x.pct)}</td></tr>`).join('')}</tbody></table>${(d.lines || [])[0] ? `<p class="tt-foot">${esc(d.lines[0])}</p>` : ''}`;
}
PAGES.today = () => {
  const ws = windowStatus();
  const deskHTML = () => `
    ${guideHTML()}
    <h1 class="sr-only">${esc(greeting())}</h1>
    <div class="since" id="since" hidden></div>
    <div class="ls-soon" id="liveSoon" hidden></div>
    <div class="desk desk-today term">
      <section class="pnl p-kpi" id="kpiRow" aria-label="Your markets">${kpiSkel()}</section>
      <section class="pnl p-news"><header class="ph"><h2>Headlines</h2><span class="pn" id="newsNote">Newest first · what each moves</span></header><div class="pb" id="deskNews">${skel(4, 'Loading the headlines…')}</div></section>
      <section class="pnl p-globe" id="mapWin"><header class="ph"><h2>World map</h2><span class="pn" id="globeNote">Drag to move · scroll to zoom · click anything</span></header>
        <div class="pb map-pb"><canvas id="todayGlobe" role="img" aria-label="A map of the world: which markets are open and how they moved, where today’s big stories are, and where the site’s news comes from"></canvas>${mapHudHTML()}</div></section>
      <section class="pnl p-mon"><header class="ph"><h2>World markets</h2><span class="pn"><a href="/markets">All markets</a></span></header><div class="pb" id="deskMon">${skel(4, 'Loading world markets…')}</div></section>
      <section class="pnl p-wire briefing t-news"><header class="ph"><h2>Your briefing</h2><span class="pn"><a href="/news">All news</a></span></header>
        <div class="pb"><p class="desk-intro" id="todayIntro">${isLearning() ? 'How today’s news connects to the markets you’re learning about.' : ws.text ? esc(ws.text) : esc(greeting()) + '. Here’s what’s moving your markets, and which way.'}</p><ol class="bfeed" id="bfeed">${'<li>' + skel(3, 'Loading today’s briefing…') + '</li>'}</ol></div></section>
      <section class="pnl p-chart hero-chart t-chart"><header class="ph chart-h"><h2>Live chart</h2><div class="chips tight" id="todayChartPick"></div></header><div class="pb"><div id="todayChart" class="tvbox"></div></div></section>
      <section class="pnl p-pulse now-sec pulse" id="pulseBlock"><header class="ph"><h2>Live read</h2><span class="pl-timer pn" id="pulseNext" aria-live="off">…</span></header><div class="pb" id="pulse">${skel(2, 'Reading the markets…')}</div></section>
      <section class="pnl p-eco"><header class="ph"><h2>Economic calendar</h2><span class="pn"><a href="/calendar">Full calendar</a></span></header><div class="pb" id="deskEco">${skel(4, 'Loading the calendar…')}</div></section>
      <section class="pnl p-th th-strip th-below" id="thStrip" hidden></section>
      <section class="pnl p-risk" id="riskBlock"><header class="ph"><h2>Your risk</h2><span class="pn">Check it before you enter</span></header><div class="pb" id="risk">${riskHTML()}</div></section>
      <section class="pnl p-giants"><header class="ph"><h2>What’s moving NQ</h2><span class="pn" id="giantsNote">The biggest Nasdaq stocks</span></header><div class="pb" id="deskGiants">${skel(3, 'Loading the biggest stocks…')}</div></section>
      <section class="pnl p-sess now-sec" id="sessBlock"><header class="ph"><h2>Your sessions</h2><span class="pn">${esc(tzAbbr())}</span></header><div class="pb"><div id="sessions" class="ssc-list"></div><div class="cu" id="comingUp" hidden></div></div></section>
      <section class="pnl p-wide tn tn-today t-expect" id="todayExpect" hidden></section>
      <section class="pnl p-wide t-prices card" id="myPrices" hidden></section>
      <section class="pnl p-wide mv-strip" id="mvStrip" hidden></section>
      <section class="pnl p-wide more-tabs t-more t-more-below">
        <div class="chips tabbar" role="tablist" aria-label="More for today">${TODAY_TABS.map(([k, l]) => `<button class="chip" role="tab" data-tab="${k}" aria-selected="false" aria-pressed="false">${l}</button>`).join('')}</div>
        <div class="tabp" data-panel="next"><div class="tab-links"><a class="more" href="/calendar">Full calendar</a></div><h2 class="sr-only" id="outlookH">What’s going to happen next</h2><div id="outlook"></div></div>
        <div class="tabp" data-panel="timing"><div class="tab-links"><div class="chips tight" id="tmPick"></div></div><div id="timing"></div></div>
        <div class="tabp wknd-hide" data-panel="play"><div class="tab-links"><button class="linkbtn" type="button" data-edit>Change strategies</button></div><div id="todayPlay"></div></div>
        <div class="tabp wknd-hide" data-panel="topics"><div class="tab-links"><a class="more" href="/news">All news</a></div><div class="topics" id="topics"></div></div>
        <div class="tabp" data-panel="world"><div class="tab-links"><a class="more" href="/markets">All markets</a></div><div id="worldMini"></div></div>
      </section>
    </div>
`;
  if (layout(deskHTML())) {
    chartPicker('todayChart', 'todayChartPick', todayChartOptions());
    mountTodayGlobe(); bindRisk();
    const gx = $('#guideX'); if (gx) gx.onclick = () => { store.set('guideDone', true); const g = $('#guide'); if (g) g.remove(); };
  }
  loadPulse();
  renderLiveSoon();
  if (!isLearning()) mountExpect('todayExpect');
  // Paid readers see the shared briefing; their AI-written one is written only when they press the button
  const { first: firstDeskP, ask: askDesk } = twoStep('desk?' + profileQuery(), 5 * 60e3);
  const wireP = api('wire?section=all', 60e3);
  const shut = !showWeekendNews() && !(isPaid() && aiReady('desk?' + profileQuery())) && allShut(myMarkets());
  main.querySelectorAll('.wknd-hide').forEach(x => x.classList.toggle('wk-off', !!shut));
  bindTabs();
  if (shut) {
    const bf = $('#bfeed');
    // drawn once; the 1-minute refresh leaves it alone unless something in it changed (the countdown ticks by itself)
    const wk = weekendRecapHTML(), ask = askDesk ? aiAskHTML('briefing', WKND_FROM) : '', key = shut + '|' + wk + '|' + ask;
    if (bf && !(refreshing && busy(bf)) && (bf._wk !== key || !bf.querySelector('.closed-li'))) {
      bf.innerHTML = `${ask}<li class="closed-li">${closedHTML(shut, myMarkets().length > 1 ? 'Every market you trade' : `The ${SHUT_NAME[myMarkets()[0]] || ''} market`)}</li>${wk}`;
      bf._wk = key; bf._html = null; bindWeekend(); fillWeekendRecap();
      bindAiAsk(bf, 'briefing', askDesk, async d => {
        const c = await api('calls', 5 * 60e3).catch(() => null);
        try { sessionStorage.setItem('weekendNews', '1'); } catch {}
        bf._wk = null; bf.innerHTML = briefingHTML(d, { rec: c, fresh: sinceStart(d) });
        const ol = $('#outlook'); if (ol) ol.innerHTML = nextHTML(d);
        const tp = $('#todayPlay'); if (tp) tp.innerHTML = playbookHTML(d);
        main.querySelectorAll('.wknd-hide').forEach(x => x.classList.remove('wk-off'));
      });
    }
    const oh = $('#outlookH'); if (oh) oh.textContent = 'What’s coming when it reopens';
    const ti = $('#todayIntro'); if (ti && !isLearning()) ti.textContent = 'Your markets are closed for the weekend. Here’s what’s coming when they reopen.';
  }
  else {
    const callsP = api('calls', 5 * 60e3).catch(() => null);
    fill('bfeed', 'today’s briefing', Promise.all([firstDeskP, callsP, (pulseP || Promise.resolve()).catch(() => null)]), ([d, c]) => { const seen = sinceStart(d); return (askDesk && d.source !== 'ai' ? aiAskHTML() : '') + briefingHTML(d, { rec: c, fresh: seen }); })
      .then(() => bindAiAsk($('#bfeed'), 'briefing', askDesk, async d => {
        const c = await callsP;
        const bf = $('#bfeed'); if (bf) bf.innerHTML = briefingHTML(d, { rec: c, fresh: sinceStart(d) });
        const ol = $('#outlook'); if (ol) ol.innerHTML = nextHTML(d);
        const tp = $('#todayPlay'); if (tp) tp.innerHTML = playbookHTML(d);
      }));
  }
  fill('outlook', 'what’s next', firstDeskP, nextHTML);
  mountSessions();
  if (!pulseTimer) pulseTimer = setInterval(tickPulse, 1000); tickPulse();
  {
    const ks = timingKeys(); let tk = store.get('timingKey', ks[0]); if (!ks.includes(tk)) tk = ks[0];
    const draw = () => {
      const pk = $('#tmPick'); if (pk) pk.innerHTML = ks.length > 1 ? ks.map(k => `<button class="chip" data-tk="${k}" aria-pressed="${k === tk}">${TIMING_NAME[k]}</button>`).join('') : '';
      main.querySelectorAll('#tmPick [data-tk]').forEach(b => b.onclick = () => { tk = b.dataset.tk; store.set('timingKey', tk); const el = $('#timing'); if (el) el.innerHTML = ''; draw(); });
      fill('timing', 'when price usually moves', api('timing?m=' + tk, 15 * 60e3), timingHTML);
    };
    draw();
  }
  if (!shut) fill('todayPlay', 'your game plan', firstDeskP, playbookHTML);
  main.querySelectorAll('[data-edit]').forEach(b => b.onclick = editSetup);
  fill('myPrices', 'your prices', personalData(), pricesHTML).then(() => {
    const e = $('#briefEdit'); if (e) e.onclick = editSetup; const al = $('#briefAlerts'); if (al) al.onclick = openAlerts;
  });
  if (!shut) fill('topics', 'news sections', Promise.all([wireP, firstDeskP.catch(() => null)]), ([d, desk]) => {
    const used = new Set(desk ? (desk.briefing || []).map(b => b.link) : []);
    return topicsHTML(usefulOnly(d.items, myMarkets()).keep.filter(i => !used.has(i.link)));
  });
  fill('worldMini', 'world markets', api('world', 120e3), d => worldHTML({ groups: d.groups.filter(g => g.id !== 'fut' && g.id !== 'vol') }, { rowsPer: 3, sparks: false }));
  fill('kpiRow', 'your markets', api('world', 120e3), kpiHTML);
  fill('deskMon', 'world markets', api('world', 120e3), monHTML);
  fill('deskNews', 'the headlines', wireP, newsTableHTML);
  fill('deskEco', 'the calendar', Promise.all([ffDayResults(nyParts().date), api('calendar', 10 * 60e3).catch(() => ({ events: [] }))]), ecoHTML);
  fill('deskGiants', 'the biggest stocks', api('movers', 3 * 60e3), deskGiantsHTML);
  feedGlobe(firstDeskP);
};

// Does a story matter for markets? Big stories, anything the headline reader can give a direction for, anything price clearly moved on,
// and notable stories about your markets. Personal finance, advice, listicles, opinion and small-company results never do.
function matters(i) {
  if (i.noise) return false;
  const d = i.dirs || {}, r = i.reaction;
  const moved = r && r.from ? Math.abs((r.now - r.from) / r.from * 100) : 0;
  return i.impact === 'high' || !!(d.NQ || d.BTC || d.EURUSD) || moved >= 0.2 || (i.impact === 'medium' && forYouStrength(i) >= 1);
}
const NR_MK = { NQ: 'NQ', BTC: 'Bitcoin', EURUSD: 'EUR/USD' };
function nrMarkets() { const k = [...new Set(myMarkets().map(m => PULSE_KEY[m]).filter(Boolean))]; return k.length ? k : ['NQ', 'BTC', 'EURUSD']; }
const nrArrow = d => d > 0 ? '<i class="up">↑</i>' : d < 0 ? '<i class="down">↓</i>' : '<i>↕</i>';
const nrWord = d => d > 0 ? 'Leans higher' : d < 0 ? 'Leans lower' : 'No effect';
// Headline arrows follow the same 60% rule as every other call: a market's arrows only show once its story calls have proven themselves
let STORY_ON = {};
function loadGuard() { api('guard', 5 * 60e3, { ahead: true }).then(g => { const next = {}; Object.entries((g && g.story) || {}).forEach(([k, v]) => { next[k] = !!(v && v.on); }); STORY_ON = next; }).catch(() => {}); }
// Dec 11: arrows always show; the 60% rule decides the risk tag instead (STORY_ON = proven)
const nrShown = () => nrMarkets();
function nrChips(i) { const d = i.dirs || {}; return nrShown().filter(k => d[k]).map(k => `<span class="nr-chip">${esc(NR_MK[k])} ${nrArrow(d[k])}</span>`).join(''); }
// ---------- News: a newsroom front page ----------
// Top stories first (one lead, two beside it), then everything else by time. Each row: time, headline, one quiet line.
function nrMeta(i, explain) {
  const src = `${srcLink(i)}${(i.outlets || i.count) > 1 ? ` +${(i.outlets || i.count) - 1}` : i.confirmed === false && i.impact === 'high' ? ' only' : ''}`;
  return `<p class="nr-meta">${i.breaking ? '<span class="nr-brk">Breaking</span>' : ''}${nrChips(i)}<span>${src}</span><span>${esc(SECTION_NAMES[i.section] || i.themeLabel || '')}</span>${reactTxt(i.reaction)}${explain ? `<button class="linkbtn wi-x" data-x="${esc(i.id)}" aria-expanded="false">Explain this</button>` : ''}${rhymeBtn(i)}${airBtn(i.title, true)}${i.noSave ? '' : svBtn({ link: i.link, title: i.title, source: i.source, time: i.time })}</p>${explain ? `<div class="wi-explain" id="x-${esc(i.id)}" hidden></div>` : ''}${rhymeBox(i)}`;
}
function newsroomHTML(items, ranked, mineFirst = true, cap = 10) {
  if (!items.length) return '<p class="empty">No stories match those filters right now.</p>';
  const mine = i => forYouStrength(i) >= 1;
  // Most influential first: how big the story is, how many outlets carry it, how far price has actually moved since, and whether it touches your markets
  const moved = i => { const r = i.reaction; return r && r.from ? Math.abs((r.now - r.from) / r.from * 100) : 0; };
  const influence = i => (i.score || 0) + 1.2 * Math.min(Math.max((i.outlets || i.count || 1) - 1, 0), 4) + 4 * Math.min(moved(i) / 0.5, 1) + (mine(i) ? 1.5 : 0) + (i.confirmed === false ? -1.5 : 0) + (now0 - i.time < 3 * 36e5 ? 1 : now0 - i.time < 12 * 36e5 ? 0.3 : 0);
  const now0 = Date.now();
  // "My markets first" on: stories that affect your markets lead (most influential of those first). Off: the biggest stories overall.
  const rank = i => influence(i) + (mineFirst ? 100 * Math.min(forYouStrength(i), 3) : 0);
  // The front cards must be stories that actually move a market: the headline reader gives a direction, two or more outlets carry it, or price moved on it
  const solid = i => { const d = i.dirs || {}; return !!(d.NQ || d.BTC || d.EURUSD) || (i.outlets || i.count || 1) >= 2 || moved(i) >= 0.2; };
  const sorted = [...items].sort((a, b) => rank(b) - rank(a)).filter(i => i.impact !== 'low' || (mineFirst && mine(i)));
  const pool = sorted.filter(solid).length >= 3 ? sorted.filter(solid) : sorted;
  // Three different stories up front: one per topic, so three oil headlines can't take every slot
  const top = [], topics = new Set();
  for (const i of (pool.length >= 3 ? pool : ranked)) { const k = i.theme || i.section || i.id; if (topics.has(k)) continue; topics.add(k); top.push(i); if (top.length === 3) break; }
  for (const i of (pool.length >= 3 ? pool : ranked)) { if (top.length >= 3) break; if (!top.includes(i)) top.push(i); }
  const topIds = new Set(top.map(i => i.id));
  const seenWhy = new Set();
  const why = i => { if (!i.why || seenWhy.has(i.why)) return ''; seenWhy.add(i.why); return esc(i.why); };
  const [lead, ...side] = top;
  const fy = lead ? forYouHeadline(lead) : null;
  const leadHTML = lead ? `<article class="nr-lead st-card${mine(lead) ? ' mine' : ''}" data-sid="${esc(lead.id)}">
      <p class="nr-eye nr-eye-sv"><span>${mineFirst && mine(lead) ? 'Top story for your markets' : 'Most influential right now'} · ${ago(lead.time)}</span>${svBtn({ link: lead.link, title: lead.title, source: lead.source, time: lead.time })}</p>
      ${stOpen(lead, 'nr-h1')}
      ${why(lead) ? `<p class="nr-why">${esc(lead.why)}</p>` : ''}
      ${fy ? `<p class="nr-fy"><b>For you</b> ${esc(fy)}</p>` : ''}
      <div class="rel-nums nr-stats">${nrShown().filter(k => (lead.dirs || {})[k]).map(k => { const d = (lead.dirs || {})[k] || 0; return `<div><small>${esc(NR_MK[k])}</small><b class="${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d > 0 ? '↑' : d < 0 ? '↓' : '↕'} ${nrWord(d)}</b>${d ? riskTag(STORY_ON[k] ? 'low' : 'high') : ''}</div>`; }).join('')}
        <div><small>Price since</small><b class="${lead.reaction ? (lead.reaction.change > 0 ? 'up' : lead.reaction.change < 0 ? 'down' : '') : 'flat'}">${lead.reaction ? esc(`${lead.reaction.label} ${lead.reaction.change > 0 ? '+' : lead.reaction.change < 0 ? '−' : ''}${Math.abs(lead.reaction.change).toLocaleString('en-US', { maximumFractionDigits: 1 })}${lead.reaction.unit === '$' ? '' : ' ' + lead.reaction.unit}`) : '—'}</b></div>
        <div><small>Reported by</small><b>${(lead.outlets || lead.count || 1)} ${(lead.outlets || lead.count || 1) === 1 ? 'outlet' : 'outlets'}</b></div>
      </div>
      ${nrMeta({ ...lead, reaction: null, dirs: {}, noSave: true }, true)}
    </article>` : '';
  const sideHTML = side.map(i => `<article class="nr-side st-card${mine(i) ? ' mine' : ''}" data-sid="${esc(i.id)}"><p class="nr-eye nr-eye-sv"><span>${ago(i.time)}</span>${svBtn({ link: i.link, title: i.title, source: i.source, time: i.time })}</p>${stOpen(i, 'nr-h2')}${why(i) ? `<p class="nr-why sm">${esc(i.why)}</p>` : ''}${nrMeta({ ...i, noSave: true }, true)}</article>`).join('');
  // At most 10 stories in all: the 3 up top plus the 7 most important of the rest, shown newest first
  const restAll = items.filter(i => !topIds.has(i.id));
  const rest = (cap ? [...restAll].sort((a, b) => rank(b) - rank(a)).slice(0, Math.max(cap - top.length, 0)) : restAll).sort((a, b) => (b.time || 0) - (a.time || 0));
  const now = Date.now();
  const groups = [['Last hour', i => now - i.time < 36e5], ['Earlier today', i => now - i.time < 12 * 36e5], ['Waiting for the open', () => true]];
  const used = new Set();
  const feed = groups.map(([name, test]) => {
    const g = rest.filter(i => !used.has(i.id) && i.time && test(i)); g.forEach(i => used.add(i.id));
    if (!g.length) return '';
    // Dec 14 (Alex): these rows show just the headline and its source; everything else is in the story panel
    return `<section class="nr-group"><h3 class="nr-gh">${name}</h3><ol class="nr-list">${g.map(i => `<li class="nr-row st-card${mine(i) ? ' mine' : ''}" data-id="${esc(i.id)}" data-sid="${esc(i.id)}"><time>${fmtTime(i.time)}</time><div>${stOpen(i, 'nr-t')}<p class="nr-meta nr-src-only"><span>${srcLink(i)}${(i.outlets || i.count) > 1 ? ` +${(i.outlets || i.count) - 1}` : ''}</span></p></div></li>`).join('')}</ol></section>`;
  }).join('');
  return `<div class="nr-top">${leadHTML}<div class="nr-sides">${sideHTML}</div></div>${feed}`;
}
// ---------- Trade the news? A day-by-day read of how much news risk each trading day carries ----------
const TN_MAJOR = /\bcpi\b|consumer price|non-farm|nonfarm|payroll|federal funds|fomc|fed chair|powell|\bpce\b|core pce/i;
const TN_KIND = [
  [/\bcpi\b|consumer price|\bppi\b|producer price|\bpce\b/i, 'inflation'],
  [/non-farm|nonfarm|payroll|unemployment|jobless|jolts|adp|employment/i, 'jobs'],
  [/federal funds|fomc|fed chair|powell|fed .*speaks|fomc member/i, 'fed'],
  [/gdp|retail sales|pmi|ism|consumer (confidence|sentiment)|durable/i, 'growth'],
  [/main refinancing|ecb|lagarde|boe|official bank rate|boj|policy rate|cash rate|overnight rate|snb|rba|boc/i, 'cb'],
];
const TN_NOTREL = /election|holiday|daylight|summit|bank holiday/i;
const tnKind = t => (TN_KIND.find(([re]) => re.test(t)) || [])[1] || 'other';
// What a surprise usually does: hotter/stronger/more hawkish than expected
const TN_SURPRISE = {
  inflation: { hot: 'inflation comes in hotter than forecast', soft: 'A cooler number', NQ: 'down', BTC: 'down', EURUSD: 'down', why: 'Hot inflation pushes rate cuts further out. Yields and the dollar rise, and stocks and crypto usually fall.' },
  jobs: { hot: 'hiring comes in stronger than forecast', soft: 'A weaker number', NQ: 'mixed', BTC: 'down', EURUSD: 'down', why: 'Strong hiring means the Fed can keep rates high. The dollar usually rises. Stocks can go either way: a strong economy helps profits, but higher rates hurt.' },
  fed: { hot: 'the Fed sounds tougher than expected', soft: 'A softer tone', NQ: 'down', BTC: 'down', EURUSD: 'down', why: 'A tougher-sounding Fed means higher rates for longer. The dollar rises and stocks and crypto usually fall. Moves can flip during the press conference.' },
  growth: { hot: 'the data comes in stronger than forecast', soft: 'A weaker number', NQ: 'mixed', BTC: 'mixed', EURUSD: 'down', why: 'Strong growth data lifts the dollar. For stocks it cuts both ways: good for profits, but it can keep rates high.' },
  cb: { hot: 'the central bank sounds tougher than expected', soft: 'A softer tone', NQ: 'mixed', BTC: 'mixed', EURUSD: 'up', why: 'A tougher central bank lifts its own currency.' },
  other: { hot: 'it surprises', soft: 'The opposite surprise', NQ: 'mixed', BTC: 'mixed', EURUSD: 'mixed', why: 'Big surprises cause fast moves. The direction depends on the details.' },
};
const TN_SYM = { futures: 'NQ', stocks: 'NQ', options: 'NQ', crypto: 'BTC', memes: 'BTC', forex: 'EURUSD' };
const TN_NAME = { NQ: 'NQ', BTC: 'Bitcoin', EURUSD: 'EUR/USD' };
const TN_ARROW = { up: '↑', down: '↓', mixed: '↕' };
function tnSyms() { const s = [...new Set(myMarkets().map(m => TN_SYM[m]).filter(Boolean))]; return s.length ? s : ['NQ']; }
function tnCcys() {
  const c = new Set(['USD']);
  myAssets().forEach(a => (a.ccy || []).forEach(x => c.add(x)));
  if (tnSyms().includes('EURUSD')) c.add('EUR');
  return c;
}
function tnDays(events) {
  const today = nyParts().date, out = [];
  for (let i = 0; out.length < 5 && i < 10; i++) { const d = addDay(today, i), w = ymd(d).getUTCDay(); if (w > 0 && w < 6) out.push(d); }
  const hi = events.length ? nyParts(events[events.length - 1].time).date : today;
  return out.map(d => ({ date: d, known: d <= hi }));
}
function tnRead(date, events, earn) {
  const ccy = tnCcys(), now = Date.now();
  const evs = events.filter(e => nyParts(e.time).date === date && ccy.has(e.country));
  const holiday = evs.find(e => e.impact === 'Holiday' && e.country === 'USD' && /holiday/i.test(e.title));
  const high = evs.filter(e => e.impact === 'High' && !e.allDay && !TN_NOTREL.test(e.title));
  const med = evs.filter(e => e.impact === 'Medium' && !e.allDay && !TN_NOTREL.test(e.title));
  const major = high.filter(e => TN_MAJOR.test(e.title + ' ' + (e.name || '')));
  const reps = ((earn && earn.days || []).find(d => d.date === date) || { rows: [] }).rows.filter(r => r.weight);
  let level, word, line;
  if (holiday && !high.length) { level = 0; word = 'Holiday'; line = 'US markets are closed or thin. Moves on low volume can be misleading.'; }
  else if (major.length) { level = 3; word = 'Big news day'; line = `${major.map(e => e.name || e.title).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join(' and ')} can swing everything. Many traders sit out the release and trade the reaction after.`; }
  else if (high.length || reps.length) { level = 2; word = 'Trade with care'; line = high.length ? `${high.length === 1 ? 'One release' : high.length + ' releases'} can move prices fast. Be flat or careful around ${high.length === 1 ? 'it' : 'them'}, then trade as normal.` : `No big data, but ${reps.map(r => coName(r.name)).slice(0, 2).join(' and ')} report${reps.length === 1 ? 's' : ''}. That can move NQ outside regular hours.`; }
  else { level = 1; word = 'Normal day'; line = med.length ? 'Only smaller releases. News probably won’t be the main driver, so price action and your levels matter more.' : 'Nothing big on the calendar. News probably won’t drive the day.'; }
  // Risk windows: 20 minutes before to 10 minutes after each big release, merged
  const wins = [];
  high.forEach(e => { const a = e.time - 20 * 60e3, b = e.time + 10 * 60e3, last = wins[wins.length - 1];
    if (last && a <= last.b) { last.b = Math.max(last.b, b); last.names.push(e.name || e.title); } else wins.push({ a, b, t: e.time, names: [e.name || e.title] }); });
  wins.forEach(w => { w.names = [...new Set(w.names)]; w.past = w.b < now; w.live = w.a <= now && now <= w.b; });
  const done = date === nyParts().date && wins.length && wins.every(w => w.past);
  // Impact per market from the biggest release that day
  const lead = (major[0] || high[0]);
  const kind = lead ? tnKind(lead.title + ' ' + (lead.name || '')) : null;
  const sx = kind ? TN_SURPRISE[kind] : null;
  const impact = tnSyms().map(sym => {
    if (!lead) return { sym, size: reps.length && sym === 'NQ' ? 'Evening' : 'Small', text: reps.length && sym === 'NQ' ? `Watch the evening session: ${reps.map(r => r.symbol).join(', ')} report.` : 'No scheduled release likely to move it much.' };
    const d = sx[sym];
    return { sym, size: level === 3 ? 'Large' : 'Medium', dir: d, text: d === 'mixed' ? `Can go either way at ${fmtTime(lead.time)}. Wait for the first reaction.` : `If ${sx.hot}, ${TN_NAME[sym]} usually ${d === 'up' ? 'rises' : 'falls'}. ${sx.soft} usually does the opposite.` };
  });
  return { date, evs, high, med, major, reps, holiday, level, word, line, wins, done, lead, kind, sx, impact };
}
function tnExplain(r) {
  const why = [];
  if (r.level === 3) why.push(`It’s rated a big news day because ${r.major.length === 1 ? (r.major[0].name || r.major[0].title) + ' is' : 'these are'} among the releases that move markets most each month.`);
  else if (r.level === 2) why.push(r.high.length ? `It’s rated “trade with care” because there ${r.high.length === 1 ? 'is a high-impact release' : `are ${r.high.length} high-impact releases`} in the currencies you trade, but none of the very biggest ones.` : 'There’s no big data, but large companies report results.');
  else if (r.level === 1) why.push(`Nothing high-impact in the currencies you trade${r.med.length ? `, only ${r.med.length} smaller release${r.med.length === 1 ? '' : 's'}` : ''}.`);
  if (r.sx) why.push(r.sx.why);
  if (r.wins.length) why.push('The risk windows run from 20 minutes before to 10 minutes after each release. Spreads widen and price can spike both ways before it picks a direction.');
  const rows = [...r.high, ...r.med].sort((a, b) => a.time - b.time).map(e => { const fy = forYouEvent(e);
    return `<li class="tn-ev"><span class="tn-et">${e.allDay ? 'All day' : fmtTime(e.time)}</span><div><p class="tn-en"><b>${esc(e.name || e.title)}</b> <span class="tn-imp ${e.impact === 'High' ? 'hi' : ''}">${e.impact === 'High' ? 'High impact' : 'Medium'}</span> <span class="faint">${esc(e.country)}</span></p>${e.what ? `<p>${esc(e.what)}</p>` : ''}${e.why ? `<p>${esc(e.why)}</p>` : ''}${e.forecast ? `<p class="faint">Forecast ${esc(e.forecast)}${e.previous ? `, last time ${esc(String(e.previous).split('|')[0])}` : ''}.</p>` : ''}${fy ? `<p class="tn-fy"><b>For you:</b> ${esc(fy)}</p>` : ''}</div></li>`; }).join('');
  const er = r.reps.map(x => `<li class="tn-ev"><span class="tn-et">${x.when === 'before' ? 'Pre-market' : x.when === 'after' ? 'After close' : 'TBA'}</span><div><p class="tn-en"><b>${esc(coName(x.name))} earnings</b> <span class="faint">${esc(x.symbol)}</span></p><p>About ${x.weight}% of the Nasdaq 100, so a big move in the stock shows up in NQ.</p></div></li>`).join('');
  return `<div class="tn-why">${why.map(w => `<p>${esc(w)}</p>`).join('')}</div>${rows || er ? `<ul class="tn-evs">${rows}${er}</ul>` : ''}<p class="tn-foot">This is context to help you plan, not financial advice.</p>`;
}
function tnHTML(cal, earn, sel) {
  const days = tnDays(cal.events);
  if (!sel || !days.some(d => d.date === sel)) sel = days[0].date;
  const reads = Object.fromEntries(days.filter(d => d.known).map(d => [d.date, tnRead(d.date, cal.events, earn)]));
  const r = reads[sel], today = nyParts().date;
  const lab = d => d === today ? 'Today' : d === addDay(today, 1) ? 'Tomorrow' : dayFmt(d, { weekday: 'short' });
  const strip = days.map(d => { const x = reads[d.date];
    return `<button type="button" class="tn-day lv${x ? x.level : 'u'}" data-tn="${d.date}" aria-pressed="${d.date === sel}"><span class="tn-dl">${esc(lab(d.date))}<small>${esc(dayFmt(d.date, { month: 'short', day: 'numeric' }))}</small></span><span class="tn-dw"><i></i>${x ? esc(x.word) : 'Not out yet'}</span>${x ? `<span class="tn-dv">${['Low', 'Low', 'Medium', 'High'][x.level]} volatility</span>` : ''}</button>`; }).join('');
  if (!r) return `<div class="tn-strip">${strip}</div><p class="tn-line">That day’s calendar isn’t out yet. It usually appears over the weekend.</p>`;
  const wins = r.wins.map(w => `<span class="tn-win${w.past ? ' past' : ''}${w.live ? ' tn-now' : ''}"><b>${fmtTime(w.a)} – ${fmtTime(w.b)}</b><small>${esc(w.names.slice(0, 2).join(', '))}</small></span>`).join('');
  return `<div class="tn-strip" role="group" aria-label="Pick a day">${strip}</div>
    <div class="tn-body lv${r.level}">
      <div class="tn-top"><p class="tn-verdict"><i></i>${esc(r.word)}<span class="tn-vol" title="Expected volatility from scheduled news"><span class="tn-vb">${[1, 2, 3].map(n => `<b class="${n <= Math.max(1, r.level) ? 'on' : ''}"></b>`).join('')}</span>${['Low', 'Low', 'Medium', 'High'][r.level]} volatility</span></p><button type="button" class="tn-x" id="tnX" aria-expanded="false">Explain</button></div>
      <p class="tn-line">${r.done ? `The big releases are done for today. The rest of the day is usually calmer, though the move can keep going.` : esc(r.line)}</p>
      ${wins ? `<div class="tn-wins"><span class="tn-k">Risk windows</span>${wins}</div>` : ''}
      <div class="tn-imps">${r.impact.map(m => `<div class="tn-imp-c"><p class="tn-k">${esc(TN_NAME[m.sym])}${m.dir ? ` <span class="tn-arr ${m.dir}">${TN_ARROW[m.dir]}</span>` : ''}</p><p class="tn-sz">${esc(m.size)} move expected</p><p>${esc(m.text)}</p></div>`).join('')}</div>
      <div class="tn-more" id="tnMore" hidden>${tnExplain(r)}</div>
    </div>`;
}
function mountTradeNews(id, opts = {}) {
  let sel = opts.sel || null, cal = null, earn = null;
  const draw = () => { const box = document.getElementById(id); if (!box || !cal) return;
    const open = !!(box.querySelector('#tnMore') && !box.querySelector('#tnMore').hidden);
    box.innerHTML = `<div class="tn-head"><h2 class="sec">Trade the news?</h2><span class="tn-sub">For ${esc(tnSyms().map(x => TN_NAME[x]).join(', '))}</span></div>` + tnHTML(cal, earn, sel);
    const on = box.querySelector('.tn-day[aria-pressed="true"]'), st = box.querySelector('.tn-strip'); if (on && st && st.scrollWidth > st.clientWidth) st.scrollLeft = on.offsetLeft - st.offsetLeft - 16;
    { const lv = ((box.querySelector('.tn-body') || {}).className || '').match(/lv\d/); box.classList.remove('lv0', 'lv1', 'lv2', 'lv3'); box.classList.add('tn-tint'); if (lv) box.classList.add(lv[0]); }
    box.querySelectorAll('[data-tn]').forEach(b => b.onclick = () => { sel = b.dataset.tn; draw(); if (opts.onPick) opts.onPick(sel); });
    const x = box.querySelector('#tnX'), more = box.querySelector('#tnMore');
    if (x && more) { const set = o => { more.hidden = !o; x.setAttribute('aria-expanded', o); x.textContent = o ? 'Hide' : 'Explain'; }; set(open); x.onclick = () => set(more.hidden); }
  };
  api('calendar', 10 * 60e3).then(d => { cal = d; draw(); api('earnings', 15 * 60e3).then(e => { earn = e; draw(); }).catch(() => {}); }).catch(() => { const box = document.getElementById(id); if (box) box.hidden = true; });
  return { setSel: d => { if (d === sel) return; sel = d; draw(); } };
}

// One line on the News page: today's (or the next trading day's) news risk, linking to the full read on the Calendar
function mountTradeSlim(id) {
  Promise.all([api('calendar', 10 * 60e3), api('earnings', 15 * 60e3).catch(() => null)]).then(([cal, earn]) => {
    const el = document.getElementById(id); if (!el) return;
    const d = tnDays(cal.events)[0]; if (!d || !d.known) return;
    const r = tnRead(d.date, cal.events, earn), today = nyParts().date;
    const when = d.date === today ? 'Today' : d.date === addDay(today, 1) ? 'Tomorrow' : dayFmt(d.date, { weekday: 'long' });
    const w = r.wins.find(x => !x.past);
    const tail = r.done ? 'Big releases are done for today' : w ? `Careful ${fmtTime(w.a)}–${fmtTime(w.b)} (${w.names[0]})` : r.reps.length ? `${r.reps.map(x => x.symbol).slice(0, 2).join(', ')} report${r.reps.length === 1 ? 's' : ''}` : 'No big releases';
    el.className = 'tn-slim lv' + r.level; el.hidden = false;
    el.innerHTML = `<i></i><span class="tn-s-w"><span class="faint">${esc(when)}:</span> <b>${esc(r.word)}</b></span><span class="tn-s-v">${['Low', 'Low', 'Medium', 'High'][r.level]} volatility</span><span class="tn-s-t">${esc(tail)}</span><span class="tn-s-go">See the week →</span>`;
    el.onclick = e => { e.preventDefault(); CAL.sel = d.date; CAL.month = monthKey(d.date); go('/calendar'); };
  }).catch(() => {});
}
// ---------- What to expect (Today page) ----------
// Releases the market has already reacted to drop off and the next big ones take their place.
const REACTED_MS = 10 * 60e3;
function tnUpcoming(events, n = 3) {
  const ccy = tnCcys(), now = Date.now();
  const list = events.filter(e => e.impact === 'High' && !e.allDay && !TN_NOTREL.test(e.title) && ccy.has(e.country) && e.time + REACTED_MS > now).sort((a, b) => a.time - b.time);
  // Releases at the same minute are one moment for the market: show them as one row, biggest first
  const groups = [];
  list.forEach(e => { const g = groups.find(x => x.time === e.time); if (g) g.all.push(e); else groups.push({ ...e, all: [e] }); });
  groups.forEach(g => { g.all.sort((a, b) => TN_MAJOR.test(b.title + ' ' + (b.name || '')) - TN_MAJOR.test(a.title + ' ' + (a.name || ''))); const lead = g.all[0]; Object.assign(g, { title: lead.title, name: lead.name, country: lead.country }); g.also = [...new Set(g.all.slice(1).map(x => x.name || x.title))].filter(n => n !== (lead.name || lead.title)); });
  return groups.slice(0, n);
}
const leftTxt = ms => { const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60; return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`; };
function expectHTML(cal, earn) {
  const now = Date.now(), today = nyParts().date, ny = nyNowMins();
  const days = tnDays(cal.events).filter(d => d.known);
  if (!days.length) return '';
  // Today, unless its big releases are all out or the US session is over (New York time); then the next trading day
  let day = days[0];
  if (day.date === today) { const r0 = tnRead(today, cal.events, earn); if ((r0.done && r0.level >= 2) || ny.date > today || (ny.date === today && ny.m >= 16 * 60 + 15)) day = days[1] || day; }
  const r = tnRead(day.date, cal.events, earn);
  const when = day.date === today ? 'Today' : day.date === addDay(today, 1) ? 'Tomorrow' : dayFmt(day.date, { weekday: 'long' });
  const done = cal.events.filter(e => e.impact === 'High' && !e.allDay && tnCcys().has(e.country) && nyParts(e.time).date === today && e.time + REACTED_MS <= now);
  const up = tnUpcoming(cal.events);
  const dLab = t => { const d = nyParts(t).date; return d === today ? 'Today' : d === addDay(today, 1) ? 'Tomorrow' : dayFmt(d, { weekday: 'short' }); };
  const upRows = up.map(e => { const k = tnKind(e.title + ' ' + (e.name || '')), sx = TN_SURPRISE[k], live = e.time - 20 * 60e3 <= now;
    return `<li class="tx-ev ${TN_MAJOR.test(e.title + ' ' + (e.name || '')) ? 'lv3' : 'lv2'}${live ? ' tx-now' : ''}"><div class="tx-when"><b>${esc(dLab(e.time))} ${fmtTime(e.time)}</b><small>${e.time > now ? 'in ' + leftTxt(e.time - now) : 'Reacting now'}</small></div>
      <div class="tx-what"><p class="tx-n">${esc(e.name || e.title)}${e.also && e.also.length ? `<span class="tx-also"> + ${esc(e.also.join(', '))}</span>` : ''} <span class="faint">${esc(e.country)}</span></p>
      ${whatIfHTML(e, k)}${rpBtn(e)}</div></li>`; }).join('');
  return `<div class="tn-head"><h2 class="sec">What to expect</h2><a class="more" href="/calendar">See the week</a></div>
    <div class="tn-body lv${r.level}">
      <div class="tn-top"><p class="tn-verdict"><i></i><span class="faint tx-day">${esc(when)}</span> ${esc(r.word)}<span class="tn-vol"><span class="tn-vb">${[1, 2, 3].map(n => `<b class="${n <= Math.max(1, r.level) ? 'on' : ''}"></b>`).join('')}</span>${['Low', 'Low', 'Medium', 'High'][r.level]} volatility</span></p><button type="button" class="tn-x" id="txX" aria-expanded="false">Explain</button></div>
      <p class="tn-line">${esc(r.line)}</p>
      ${up.length ? `<p class="tn-k tx-k">Next big releases</p><ul class="tx-list">${upRows}</ul>` : `<p class="tn-line faint">No more big releases on the calendar this week.</p>`}
      ${done.length ? `<p class="tx-done"><span class="tx-check">✓</span>Already out today and priced in: ${esc([...new Set(done.map(e => `${e.name || e.title} (${fmtTime(e.time)})`))].join(', '))}. The market has reacted, so these are off the list.</p>` : ''}
      <div class="tn-more" id="txMore" hidden>${tnExplain(r)}</div>
    </div>`;
}
let expectTimer = null;
function mountExpect(id) {
  let cal = null, earn = null;
  clearInterval(expectTimer);
  const draw = () => { const box = document.getElementById(id); if (!box) { clearInterval(expectTimer); return; } if (!cal) return;
    const open = !!(box.querySelector('#txMore') && !box.querySelector('#txMore').hidden);
    const html = expectHTML(cal, earn); box.hidden = !html; box.innerHTML = html;
    const lv = (box.querySelector('.tn-body') || {}).className || ''; box.className = (box.closest('.desk') ? 'pnl p-wide ' : '') + 'tn tn-today t-expect tn-tint ' + ((lv.match(/lv\d/) || [''])[0]);
    const x = box.querySelector('#txX'), more = box.querySelector('#txMore');
    if (x && more) { const set = o => { more.hidden = !o; x.setAttribute('aria-expanded', o); x.textContent = o ? 'Hide' : 'Explain'; }; set(open); x.onclick = () => set(more.hidden); }
  };
  api('calendar', 10 * 60e3).then(d => { cal = d; draw(); api('earnings', 15 * 60e3).then(e => { earn = e; draw(); }).catch(() => {}); }).catch(() => {});
  // Re-check every minute so releases drop off once the market has reacted
  expectTimer = setInterval(() => { if (document.visibilityState === 'visible') draw(); }, 60e3);
}

PAGES.news = () => {
  const f = store.get('newsFilter', { market: 'all', impact: 'matters', topic: '', mine: true });
  if (f.impact === 'medium' || (f.impact === 'all' && !f.v2)) { f.impact = 'matters'; f.v2 = 1; }
  const wasRefresh = refreshing;
  layout(`<h1 class="page-h">News</h1>
    <p class="page-intro">The stories moving markets right now, from <span id="srcCount">dozens of</span> sources. Stories that touch your markets have a blue line.</p>
    <div class="chips" role="group" aria-label="Market"><span class="chips-label">Market</span>${[['all', 'Everything'], ['futures', 'Stocks and futures'], ['forex', 'Forex'], ['crypto', 'Crypto'], ['memes', 'Memecoins']].map(([k, l]) => `<button class="chip" data-mk="${k}" aria-pressed="${f.market === k}">${l}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="Topic"><span class="chips-label">Topic</span><button class="chip" data-tp="" aria-pressed="${!f.topic}">All topics</button>${Object.entries(SECTION_NAMES).map(([k, l]) => `<button class="chip" data-tp="${k}" aria-pressed="${f.topic === k}">${l}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="Show"><span class="chips-label">Show</span>${[['matters', 'Market-moving'], ['high', 'Big stories only'], ['all', 'Everything']].map(([k, l]) => `<button class="chip" data-im="${k}" aria-pressed="${f.impact === k}">${l}</button>`).join('')}<button class="chip" id="mineFirst" aria-pressed="${f.mine}">My markets first</button><button class="chip sv-chip" id="savedChip" aria-pressed="${!!f.saved}">${SV_ICON}Saved<span class="sv-n" id="svN">${SAVED.list.length || ''}</span></button></div>
    ${shellHTML({ noChart: true, left: '<a class="tn-slim" id="tradeNews" href="/calendar" hidden></a><section class="sec-ai"><button type="button" class="ai-btn" data-secai="news" aria-expanded="false">' + SPARK + 'Breakdown of today’s news</button><div class="sec-ai-out"></div></section><div class="newbar" id="newBar" hidden></div><div class="newsroom" id="wireList"></div><p class="stale-note" id="staleNote" hidden></p><section class="th-strip th-below" id="thStrip" hidden></section><section class="mv-strip" id="mvStrip" hidden></section><section class="sp-sec" id="spSec" hidden></section>' })}`);
  startNow();
  mountTradeSlim('tradeNews');
  const rer = () => { store.set('newsFilter', f); refreshing = false; PAGES.news(); };
  main.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { f.market = b.dataset.mk; rer(); });
  main.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => { f.topic = b.dataset.tp; rer(); });
  main.querySelectorAll('[data-im]').forEach(b => b.onclick = () => { f.impact = b.dataset.im; rer(); });
  $('#mineFirst').onclick = () => { f.mine = !f.mine; rer(); };
  $('#savedChip').onclick = () => { f.saved = !f.saved; track('saved-view'); rer(); };
  if (f.saved) { const wl = $('#wireList'); if (wl) { wl.innerHTML = savedHTML(); svSync().then(() => { const w = $('#wireList'); if (w && f.saved) w.innerHTML = savedHTML(); }); } return; }
  const P = api('wire?section=' + f.market, 25e3);
  P.then(d => {
    const sc = $('#srcCount'); if (sc) sc.textContent = d.sources;
    const seen = store.get('newsSeen', []);
    const fresh = d.items.filter(i => !seen.includes(i.id)).length;
    if (wasRefresh && fresh && seen.length) { const nb = $('#newBar'); if (nb) { nb.hidden = false; nb.textContent = `${fresh} new ${fresh === 1 ? 'story' : 'stories'} added`; } }
    store.set('newsSeen', d.items.map(i => i.id).slice(0, 150));
  }).catch(() => {});
  const shut = !['crypto', 'memes'].includes(f.market) && allShut(f.market === 'all' ? myMarkets() : [f.market]);
  if (shut) {
    const who = f.market === 'all' ? (myMarkets().length > 1 ? 'Your markets are' : `The ${SHUT_NAME[myMarkets()[0]] || ''} market is`) : f.market === 'futures' ? 'The stock and futures market is' : 'The forex market is';
    const day = new Date(shut).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' });
    const nb = document.createElement('div'); nb.className = 'closed closed-note';
    nb.innerHTML = `<p class="closed-h"><span class="closed-dot"></span>${esc(who)} closed for the weekend.</p><p>Reopens ${esc(day)} at ${fmtTime(shut)} ${tzAbbr(shut)}. Prices won’t react to these stories until then, so anything big here can show up as a gap at the open.</p>`;
    const wl = $('#wireList'); if (wl && !main.querySelector('.closed-note')) wl.before(nb);
  }
  fill('wireList', 'the news', P, d => {
    const u = usefulOnly(d.items, f.market === 'all' ? myMarkets() : [f.market]), sn = $('#staleNote');
    if (sn) { sn.hidden = !u.hidden; sn.textContent = u.hidden ? `${u.hidden} older ${u.hidden === 1 ? 'story is' : 'stories are'} hidden: more than 12 hours old and your market has already traded through ${u.hidden === 1 ? 'it' : 'them'}.` : ''; }
    let items = u.keep.filter(i => f.impact === 'all' || (f.impact === 'high' ? i.impact === 'high' && !i.noise : matters(i))).filter(i => !f.topic || i.section === f.topic);
    const quiet = f.impact === 'all' ? 0 : u.keep.filter(i => !(f.impact === 'high' ? i.impact === 'high' && !i.noise : matters(i))).length;
    const staleTxt = sn ? sn.textContent : '';
    const ranked = f.mine ? rankStories(items) : [...items].sort((a, b) => (b.score || 0) - (a.score || 0));
    const capN = f.impact === 'all' ? 0 : 10;
    if (sn) {
      const bits = [];
      if (capN && items.length > capN) bits.push(`${items.length - capN} more market-moving`);
      if (quiet > 0) bits.push(`${quiet} that don’t move markets`);
      const txt = [capN && items.length > capN ? `Showing the ${capN} stories that matter most.` : '', bits.length ? `${bits.join(' and ')} are under “Everything”.` : '', staleTxt].filter(Boolean).join(' ');
      sn.hidden = !txt; sn.textContent = txt;
    }
    return newsroomHTML(items, ranked, f.mine, capN);
  }).then(() => P.then(d => bindExplain($('#wireList') || main, d.items)).catch(() => {}));
};

// ---------- Markets ----------
function giantsHTML(g, limit = 12) {
  if (!g || !g.length) return '<p class="empty">The biggest companies’ moves show here once US stocks are trading.</p>';
  const rows = g.slice(0, limit), mx = Math.max(1, ...rows.map(x => Math.abs(x.nqPts || 0)));
  return `<div class="gbar">${rows.map(x => { const w = Math.abs(x.nqPts || 0) / mx * 50, up = (x.nqPts || 0) >= 0; return `<div class="gb qc-row" data-qc="${esc(STOCK_TV[x.sym] || 'NASDAQ:' + x.sym)}" data-qct="${esc(x.name)}" role="button" tabindex="0" title="Open ${esc(x.name)} chart"><span><b>${esc(x.name)}</b><small>${chg(x.pct)}</small></span><span class="bar"><i class="${up ? 'up' : 'down'}" style="${up ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`}"></i></span><span class="v ${up ? 'up' : 'down'}">${up ? '+' : '−'}${Math.abs(x.nqPts || 0).toFixed(1)} pts</span></div>`; }).join('')}</div>`;
}
function sectorsHTML(s) {
  if (!s || !s.length) return '<p class="empty">Sector moves show here once US stocks are trading.</p>';
  const mx = Math.max(0.2, ...s.map(x => Math.abs(x.pct)));
  return `<div class="gbar">${s.map(x => { const w = Math.abs(x.pct) / mx * 50, up = x.pct >= 0; return `<div class="gb${x.sym ? ' qc-row' : ''}"${x.sym ? ` data-qc="AMEX:${esc(x.sym)}" data-qct="${esc(x.name)} (${esc(x.sym)})" role="button" tabindex="0" title="Open the ${esc(x.name)} fund chart"` : ''}><span>${esc(x.name)}</span><span class="bar"><i class="${up ? 'up' : 'down'}" style="${up ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`}"></i></span><span class="v ${up ? 'up' : 'down'}">${up ? '+' : '−'}${Math.abs(x.pct).toFixed(2)}%</span></div>`; }).join('')}</div>`;
}
PAGES.markets = () => {
  // Jan 2, 2027: the terminal look. Prices in two windows whose tables fill the same height, then what's driving US stocks and the sectors
  const A = ['us', 'fut', 'eu', 'asia', 'vol'], B = ['rates', 'fx', 'cmd', 'crypto'];
  const part = (d, ids) => ({ groups: ids.map(id => (d.groups || []).find(g => g.id === id)).filter(g => g && (g.rows || []).length) });
  layout(`<div class="today-head"><h1 class="page-h">Markets</h1>
    <p class="page-intro">Prices across the world’s main markets, what’s driving US stocks, and heatmaps. Your markets are highlighted.</p></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.markets)}</section>
    <div class="mk-desk">
      <section class="pnl mk-a"><header class="ph"><h2>Stock markets</h2><span class="pn">US, Europe and Asia</span></header><div class="pb" id="wmA">${skel(6, 'Loading prices…')}</div></section>
      <section class="pnl mk-b"><header class="ph"><h2>Rates, currencies and more</h2><span class="pn">Commodities and crypto</span></header><div class="pb" id="wmB">${skel(6, 'Loading prices…')}</div></section>
      <section class="pnl mk-c"><header class="ph"><h2>What’s driving US stocks</h2><span class="pn">The biggest Nasdaq stocks</span></header><div class="pb"><p class="mk-intro" id="mvIntro"></p><div class="t-scroll" id="giants"></div></div></section>
      <section class="pnl mk-d"><header class="ph"><h2>Sectors today</h2><span class="pn">US stock sectors</span></header><div class="pb" id="sectors"></div></section>
      <a class="pnl hm-link mk-e" href="/heatmaps"><span><b>Heatmaps</b><small>See the whole S&amp;P 500, Nasdaq 100, crypto, currencies and ETFs at a glance.</small></span><span aria-hidden="true">→</span></a>
    </div>`);
  const w = api('world', 120e3);
  fill('kpiRow', 'markets', w, d => kpiHTML(d, KSYM.markets));
  fill('wmA', 'stock markets', w, d => monHTML(part(d, A)));
  fill('wmB', 'rates, currencies and commodities', w, d => monHTML(part(d, B)) + stamp(d));
  const mv = api('movers', 2 * 60e3);
  fill('mvIntro', 'summary', mv, x => esc(x.lines.slice(0, 2).join(' ')));
  fill('giants', 'the biggest stocks', mv, x => deskGiantsHTML(x, 12));
  fill('sectors', 'sectors', mv, x => sectorsHTML(x.sectors) + sectorReadHTML(x.sectors));
};
// Dec 6: under the sector bars, what they add up to (facts from the bars, in plain words)
const SAFE_SECTORS = /health|utilit|real estate|everyday|staples/i, GROWTH_SECTORS = /tech|chip|semi|communication|consumer spending|discretionary/i;
function sectorReadHTML(s) {
  if (!s || s.length < 4) return '';
  const up = s.filter(x => x.pct > 0).length, avg = list => list.length ? list.reduce((a, x) => a + x.pct, 0) / list.length : null;
  const safe = avg(s.filter(x => SAFE_SECTORS.test(x.name))), growth = avg(s.filter(x => GROWTH_SECTORS.test(x.name)));
  const sorted = [...s].sort((a, b) => b.pct - a.pct), best = sorted[0], worst = sorted[sorted.length - 1];
  const pct = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}%`;
  let rot = 'No clear rotation: safer and growth sectors are moving about the same.', tone = '';
  if (safe != null && growth != null && Math.abs(safe - growth) >= 0.5) {
    rot = safe > growth ? `Safer sectors (${pct(safe)} on average) are beating growth sectors (${pct(growth)}). Money moving into safety like this often shows traders are nervous.` : `Growth sectors (${pct(growth)} on average) are beating safer sectors (${pct(safe)}). Traders are willing to take more risk today.`;
    tone = safe > growth ? 'down' : 'up';
  }
  const share = Math.round(up / s.length * 100);
  return `<div class="sr">
    <div class="sr-breadth"><span><b>${up} of ${s.length}</b> sectors are up</span><span class="sr-bar" role="img" aria-label="${share}% of sectors up"><i style="width:${share}%"></i></span></div>
    <p class="sr-rot ${tone}">${esc(rot)}</p>
    <p class="sr-gap">Widest gap: <b>${esc(best.name)}</b> <span class="${best.pct >= 0 ? 'up' : 'down'}">${pct(best.pct)}</span> against <b>${esc(worst.name)}</b> <span class="${worst.pct >= 0 ? 'up' : 'down'}">${pct(worst.pct)}</span>.</p>
    <a class="sr-go" href="/heatmaps">See every company on the heatmap</a>
  </div>`;
}

// ---------- Heatmaps ----------
const HM_TF = [['d', 'Today'], ['w', 'Week'], ['m', 'Month'], ['y', 'This year']];
const HM_COLOR = { d: 'change', w: 'Perf.W', m: 'Perf.1M', y: 'Perf.YTD' };
const HM_BASE = { exchanges: [], locale: 'en', hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, isMonoSize: false, width: '100%', height: '100%' };
const HEATMAPS = [
  { id: 'ndx', label: 'Nasdaq 100', kind: 'stock-heatmap', cfg: tf => ({ dataSource: 'NASDAQ100', grouping: 'sector', blockSize: 'market_cap_basic', blockColor: HM_COLOR[tf] }), about: 'The 100 biggest non-financial companies on the Nasdaq. This is what NQ and MNQ track, so the biggest boxes here move your chart the most.' },
  { id: 'spx', label: 'S&P 500', kind: 'stock-heatmap', cfg: tf => ({ dataSource: 'SPX500', grouping: 'sector', blockSize: 'market_cap_basic', blockColor: HM_COLOR[tf] }), about: 'The 500 biggest US companies, grouped by sector. This is what ES and MES track.' },
  { id: 'crypto', label: 'Crypto', kind: 'crypto-coins-heatmap', cfg: tf => ({ dataSource: 'Crypto', blockSize: 'market_cap_calc', blockColor: tf === 'd' ? '24h_close_change|5' : HM_COLOR[tf] }), about: 'The biggest coins sized by market value. When Bitcoin and Ethereum are the same color as almost everything else, the whole market is moving together.' },
  { id: 'fx', label: 'Currencies', kind: 'forex-heat-map', tfFixed: true, cfg: () => ({ currencies: ['EUR', 'USD', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'NZD'], isTransparent: true }), about: 'Each square is one currency against another for today. Read across a row: a row that is mostly green means that currency is strong against everything.' },
  { id: 'etf', label: 'ETFs', kind: 'etf-heatmap', cfg: tf => ({ dataSource: 'AllUSEtf', grouping: 'asset_class', blockSize: 'aum', blockColor: HM_COLOR[tf] }), about: 'US funds grouped by what they hold: stocks, bonds, commodities and currencies. Useful for seeing where money is going across the whole market.' },
];
function hmDefault() {
  const ids = myAssets().map(a => a.id), mk = myMarkets();
  if (ids.some(i => ['ES', 'MES', 'SPX', 'SPY'].includes(i)) && !ids.some(i => ['NQ', 'MNQ', 'NDX', 'QQQ'].includes(i))) return 'spx';
  if (mk.some(m => ['stocks', 'futures', 'options'].includes(m))) return mk.includes('stocks') && !mk.includes('futures') ? 'spx' : 'ndx';
  if (mk.includes('crypto') || mk.includes('memes')) return 'crypto';
  if (mk.includes('forex')) return 'fx';
  return 'spx';
}
PAGES.heatmaps = () => {
  const st = store.get('hm', {});
  const pickId = HEATMAPS.some(h => h.id === st.map) ? st.map : hmDefault();
  const tf = HM_COLOR[st.tf] ? st.tf : 'd';
  const h = HEATMAPS.find(x => x.id === pickId);
  const shut = h.id !== 'crypto' && marketShut(h.id === 'fx' ? 'forex' : 'stocks');
  if (!layout(`<div class="today-head"><h1 class="page-h">Heatmaps</h1>
    <p class="page-intro">The whole market on one screen. Each box is a company, coin or currency. Bigger boxes are bigger, green is up and red is down.</p></div>
    <section class="pnl hm-win"><header class="ph"><h2>${esc(h.label)} heatmap</h2><span class="pn">${shut && tf === 'd' ? 'Last session' : 'Live'}</span></header><div class="pb">
    <div class="hm-bar"><div class="chips" role="group" aria-label="Market"><span class="chips-label">Map</span>${HEATMAPS.map(x => `<button class="chip" data-map="${x.id}" aria-pressed="${x.id === pickId}">${x.label}</button>`).join('')}</div>
    ${h.tfFixed ? '' : `<div class="chips" role="group" aria-label="Time frame"><span class="chips-label">Change over</span>${HM_TF.map(([k, l]) => `<button class="chip" data-tf="${k}" aria-pressed="${k === tf}">${l}</button>`).join('')}</div>`}
    </div>
    <p class="hm-about">${esc(h.about)}${shut && tf === 'd' ? ' The market is closed, so this shows the last session.' : ''}</p>
    <div id="hmMap" class="tvbox hm-box"></div></div></section>
    <div class="grid2 block hm-read">
      <section class="pnl hm-say"><header class="ph"><h2>What the map is saying</h2></header><div class="pb"><div id="hmSay"></div></div></section>
      <section class="pnl hm-how"><header class="ph"><h2>How to read it</h2></header><div class="pb"><ul class="hm-tips">
        <li><b>Look at the biggest boxes first.</b> A handful of giant companies move the index more than hundreds of small ones.</li>
        <li><b>Index green, most boxes red?</b> Only a few giants are holding it up. Moves like that are fragile and can reverse.</li>
        <li><b>One sector a different color from the rest?</b> Money is rotating. Check the news for that sector.</li>
        <li><b>Everything the same color?</b> A big-picture driver like rates, the dollar or a headline is moving the whole market.</li>
      </ul>
      <div class="hm-try"><p class="hm-try-h">Try it</p>${[
        h.tfFixed || tf === 'w' ? null : ['tf', 'w', 'Switch to the week', 'Is today’s move part of a bigger trend, or a one-day blip?'],
        pickId === 'crypto' ? ['map', 'ndx', 'Open the Nasdaq 100', 'See which giant companies are moving the index.'] : ['map', 'crypto', 'Open the crypto map', 'Is the whole crypto market moving together?'],
        pickId === 'fx' ? ['map', 'spx', 'Open the S&P 500', 'See which sectors are leading.'] : ['map', 'fx', 'Open the currency map', 'Which currency is strongest right now?']
      ].filter(Boolean).map(([k, v, l, why]) => `<button type="button" class="hm-try-b" data-${k}="${v}"><b>${l}</b><span>${why}</span></button>`).join('')}</div></div></section>
    </div>`)) return;
  const save = (k, v) => { store.set('hm', { ...store.get('hm', {}), map: pickId, tf, [k]: v }); refreshing = false; PAGES.heatmaps(); };
  main.querySelectorAll('[data-map]').forEach(b => b.onclick = () => save('map', b.dataset.map));
  // "Try it" shows as many ideas as fit beside "What the map is saying"
  const say = document.getElementById('hmSay'), tries = () => [...main.querySelectorAll('.hm-try-b')];
  keepFitted('hm', () => { const tr = tries(), hb = main.querySelector('.hm-try'); if (hb) hb.hidden = false; if (!say || !tr.length || Math.abs(say.closest('section').getBoundingClientRect().top - tr[0].closest('section').getBoundingClientRect().top) > 4) { tr.forEach(x => { x.hidden = false; }); return; } fitTo(tr, say, 0); const h = main.querySelector('.hm-try'); if (h) h.hidden = !tr.some(x => !x.hidden); }, say);
  main.querySelectorAll('[data-tf]').forEach(b => b.onclick = () => save('tf', b.dataset.tf));
  const tall = Math.round((innerWidth < 640 ? 460 : 640) * remScale());
  tvWidget('hmMap', h.kind, { ...HM_BASE, ...h.cfg(tf), colorTheme: tvTheme() }, h.id === 'fx' ? Math.round((innerWidth < 640 ? 360 : 460) * remScale()) : tall);
  if (h.id === 'ndx' || h.id === 'spx' || h.id === 'etf') {
    const mv = api('movers', 2 * 60e3);
    fill('hmSay', 'the summary', mv, x => {
      const sec = [...(x.sectors || [])].sort((a, b) => b.pct - a.pct);
      const lead = sec.slice(0, 2).map(z => z.name).join(' and '), lag = sec.slice(-2).reverse().map(z => z.name).join(' and ');
      const up = sec.filter(z => z.pct > 0).length;
      return `<p class="muted">${esc(x.lines.slice(0, 2).join(' '))}</p>
        ${sec.length ? `<p class="muted">${up} of ${sec.length} sectors ${shut ? 'finished up in the last session' : `are up${tf !== 'd' ? ' today' : ''}`}. Leading: ${esc(lead)}. Lagging: ${esc(lag)}.</p>` : ''}
        ${h.id === 'ndx' && x.giants ? `<p class="small faint">Points each giant ${shut ? 'added to or took off the Nasdaq 100 in the last session' : 'is adding to or taking off the Nasdaq 100 today'}:</p>${giantsHTML(x.giants, 8)}` : ''}`;
    });
  } else if (h.id === 'crypto') {
    fill('hmSay', 'the summary', api('crypto', 2 * 60e3).catch(() => null), d => {
      const list = d && (d.coins || d.top || d.list) || [];
      const ch = c => c.ch24 ?? c.change24h ?? c.price_change_percentage_24h ?? c.pct;
      const valid = list.filter(c => ch(c) != null && !/^(usdt|usdc|dai|usde|fdusd)$/i.test(c.symbol || '') && !/wrapped|staked/i.test(c.name || ''));
      if (!valid.length) return '<p class="muted">Crypto trades around the clock, so this map is always live.</p>';
      const up = valid.filter(c => ch(c) > 0).length, btc = valid.find(c => /^btc$/i.test(c.symbol || ''));
      return `<p class="muted">${up} of the ${valid.length} biggest coins are up over the last 24 hours${btc ? `, and Bitcoin is ${ch(btc) >= 0 ? 'up' : 'down'} ${Math.abs(ch(btc)).toFixed(1)}%` : ''}. ${up > valid.length * 0.7 ? 'A broad move: most coins are rising together.' : up < valid.length * 0.3 ? 'A broad sell-off: most coins are falling together.' : 'A mixed market: coins are moving on their own stories.'}</p>`;
    });
  } else {
    fill('hmSay', 'the summary', api('world', 120e3), d => {
      const fx = (d.groups || []).find(g => /currenc/i.test(g.name));
      const dxy = fx && fx.rows.find(r => /dollar index/i.test(r.label));
      return `<p class="muted">${dxy && dxy.pct != null ? `The US dollar index is ${dxy.pct >= 0 ? 'up' : 'down'} ${Math.abs(dxy.pct).toFixed(2)}% today, so look for the USD row to be mostly ${dxy.pct >= 0 ? 'green' : 'red'}. ` : ''}Find the strongest row and the weakest row: pairing those two currencies is usually where the cleanest trend of the day is.</p>`;
    });
  }
};

// ---------- levels and session recaps (shown to traders who use them) ----------
function ladder(table, price, dp, fmt = v => num(v, dp), adr = null) {
  const near = adr ? adr * 0.08 : Math.abs(price) * 0.0008;
  let placed = false, h = '';
  for (const r of table) {
    if (!placed && price >= r.value) { h += `<div class="lrow price"><span>Price now</span><span>${fmt(price)}</span></div>`; placed = true; }
    h += `<div class="lrow${Math.abs(r.value - price) <= near ? ' near' : ''}" data-copy="${esc(fmt(r.value).replace(/,/g, ''))}" role="button" tabindex="0" title="Copy ${esc(fmt(r.value))}"><span>${esc(r.label)}<small>${esc(r.hint)}</small></span><span>${fmt(r.value)}</span></div>`;
  }
  if (!placed) h += `<div class="lrow price"><span>Price now</span><span>${fmt(price)}</span></div>`;
  return `<div class="ladder"><p>Levels traders are watching, highest first. Highlighted levels are close to the price.</p>${h}</div>`;
}
// Dec 6: where the price sits inside yesterday's and last week's range, drawn as a bar (from the same levels)
function rangeGauges(L) {
  const find = re => (L.table || []).find(r => re.test(r.label));
  const pairs = [['Yesterday’s range', find(/^yesterday.s low/i), find(/^yesterday.s high/i)], ['Last week’s range', find(/^last week.s low/i), find(/^last week.s high/i)]]
    .filter(([, lo, hi]) => lo && hi && hi.value > lo.value);
  if (!pairs.length) return '';
  return `<div class="rg">${pairs.map(([name, lo, hi]) => {
    const p = (L.price - lo.value) / (hi.value - lo.value), at = Math.max(0, Math.min(1, p)) * 100;
    const where = p > 1 ? 'above the top' : p < 0 ? 'below the bottom' : p >= 0.5 ? `${Math.round(p * 100)}% of the way up, the pricier half` : `${Math.round(p * 100)}% of the way up, the cheaper half`;
    return `<div class="rg-row"><div class="rg-h"><b>${name}</b><span>Price is ${where}</span></div><div class="rg-bar" role="img" aria-label="${esc(name)}: price is ${esc(where)}"><i style="left:${at.toFixed(1)}%"></i><span class="rg-mid"></span></div></div>`; }).join('')}</div>`;
}
function leaderBlock(L, fmt) {
  return `<article class="leader"><div><div class="leader-h"><h3>${esc(L.name)}</h3><span class="big">${fmt ? fmt(L.price) : num(L.price, L.dp)}</span>${chg(L.changePct)}</div>
    <ul class="notes">${L.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>${rangeGauges(L)}</div>${ladder(L.table, L.price, L.dp, fmt, L.levels && L.levels.adr)}</article>`;
}
const RECAP_NAMES = { NQ: 'Nasdaq futures', ES: 'S&P futures', EURUSD: 'EUR/USD', GBPUSD: 'GBP/USD', USDJPY: 'USD/JPY', GOLD: 'Gold', BTC: 'Bitcoin' };
function recapHTML(d) {
  const cards = d.sessions.map(s => `<div class="rc rc-${s.status}"><h4>${esc(s.label)}<span>${s.status === 'live' ? 'Now' : s.status === 'done' ? 'Done' : s.status === 'upcoming' ? 'Later' : 'No data'}</span></h4><p>${esc(s.text)}</p></div>`).join('');
  const tl = d.timeline.filter(t => t.kind !== 'session');
  return `<div class="rc-grid">${cards}</div>${tl.length ? `<ol class="tl">${tl.map(t => `<li><span class="tt">${fmtTime(t.t)}</span><div><b>${esc(t.text)}</b>${t.sub ? `<div class="tc">${esc(t.sub)}</div>` : ''}${t.cause ? `<div class="tc">${esc(t.cause)}</div>` : ''}${(t.news || []).map(n => `<a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.title)} <span class="faint">${esc(n.source)}</span></a>`).join('')}</div></li>`).join('')}</ol>` : ''}${stamp(d)}`;
}
function recapSection(boxId, pickId, keys) {
  const pick = document.getElementById(pickId), box = document.getElementById(boxId); if (!pick || !box) return;
  const cur = store.get('recap:' + boxId, keys[0]), first = keys.includes(cur) ? cur : keys[0];
  pick.innerHTML = keys.length > 1 ? keys.map(k => `<button class="chip" data-k="${k}" aria-pressed="${k === first}">${esc(RECAP_NAMES[k] || k)}</button>`).join('') : '';
  const load = k => { box.innerHTML = ''; fill(box, 'the session recap', api('recap?sym=' + k, 3 * 60e3), recapHTML); };
  pick.querySelectorAll('button').forEach(b => b.onclick = () => { pick.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); store.set('recap:' + boxId, b.dataset.k); load(b.dataset.k); });
  load(first);
}
const recapBlock = (id, title = 'How today has played out') => intraday() || levelTrader() ? `<section class="block"><div class="chart-h"><h2 class="sec">${title}</h2><div class="chips tight" id="${id}Pick"></div></div><div id="${id}"></div></section>` : '';
const chartBlock = id => `<section class="block"><div class="chart-h"><h2 class="sec">Live chart</h2><div class="chips tight" id="${id}Pick"></div></div><div id="${id}" class="tvbox"></div></section>`;
const newsBlock = (id, title) => `<section class="block"><div class="sec-row"><h2 class="sec">${title}</h2><a href="/news">All news</a></div><ul class="slist" id="${id}"></ul></section>`;
// Still useful? Under 12 hours old, or the reader's market hasn't traded since it broke (weekend news still waiting for the open)
const WEEKEND_H = { futures: 49, stocks: 49, options: 49, forex: 48 };
function stillUseful(i, mkts) {
  if (!i.time || Date.now() - i.time <= 12 * 36e5) return true;
  if (Date.now() - i.time > 3 * 864e5) return false;
  return (mkts.length ? mkts : ['futures']).some(m => { const r = marketShut(m); return r != null && i.time > r - (WEEKEND_H[m] || 49) * 36e5; });
}
function usefulOnly(items, mkts) { const keep = items.filter(i => stillUseful(i, mkts)); return { keep, hidden: items.length - keep.length }; }
function marketNews(id, section, n = 8) { fill(id, 'news', api('wire?section=' + section, 60e3), d => storyList(rankStories(usefulOnly(d.items, [section]).keep).slice(0, n), { notes: 3 }) || '<li class="empty">No fresh stories right now.</li>'); }

// ---------- Stocks & futures ----------
PAGES.futures = () => {
  const lv = levelTrader();
  const mkF = myMarkets();
  const fb = marketBriefing('futBrief', !mkF.includes('futures') && mkF.includes('stocks') ? 'stocks' : 'futures', 'stocks and futures');
  if (layout(`<div class="today-head"><h1 class="page-h">Stocks and futures</h1>
    <p class="page-intro" id="futIntro"></p></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.futures)}</section>
    ${shellHTML({ chartId: 'futChart', sessKey: 'futures', pulseKey: 'NQ', left: fb.brief + tabset('fut', [
      ['next', 'What’s next', fb.next], ['play', 'Your game plan', fb.play],
      ['prices', 'Prices', '<div id="futQuotes"></div>'],
      ['levels', 'Levels', lv || recapBlock('futRecap') ? `${lv ? '<div id="futLevels"></div>' : ''}${recapBlock('futRecap')}` : ''],
      ['movers', 'Movers and calendar', '<div class="grid2"><section><h2 class="sec">What’s driving the indexes</h2><div id="futGiants"></div></section><section><h2 class="sec">US news this week</h2><div id="futCal"></div></section></div>'],
      ['news', 'More news', '<div class="tab-links"><a class="more" href="/news">All news</a></div><ul class="slist" id="futNews"></ul>']]) })}
    <section class="th-strip th-below" id="thStrip" data-mk="NQ" hidden></section>`, fb.closed ? 'closed' : 'open')) {
    const mine = myAssets().filter(a => a.tv && !a.ccy && a.chain === undefined && !/^(BTC|ETH|SOL|XRP|BNB|DOGE|alts)$/.test(a.id));
    chartPicker('futChart', 'futChartPick', [...mine.map(a => ({ id: shortName(a), tv: a.tv })), { id: 'S&P 500', tv: 'OANDA:SPX500USD' }, { id: 'Nasdaq 100', tv: 'OANDA:NAS100USD' }, { id: 'Dow', tv: 'OANDA:US30USD' }, { id: 'Russell 2000', tv: 'OANDA:US2000USD' }]);
  }
  fb.load();
  fill('kpiRow', 'markets', api('world', 120e3), d => kpiHTML(d, KSYM.futures));
  startNow();
  if (intraday() || lv) recapSection('futRecap', 'futRecapPick', ['NQ', 'ES']);
  const d = api('markets?section=futures');
  fill('futIntro', 'summary', d, x => esc(x.macro.join(' ') || 'Here’s how US stocks and index futures are trading.'));
  fill('futQuotes', 'prices', api('world', 120e3), x => worldHTML({ groups: x.groups.filter(g => ['us', 'fut', 'rates', 'vol'].includes(g.id)) }) + stamp(x));
  if (lv) fill('futLevels', 'levels', d, x => x.leaders.map(L => leaderBlock(L)).join(''));
  fill('futGiants', 'the biggest stocks', api('movers', 2 * 60e3), x => `<p class="muted">${esc(x.lines.slice(0, 2).join(' '))}</p>` + giantsHTML(x.giants, 8));
  fill('futCal', 'the calendar', api('calendar', 10 * 60e3), x => {
    const ev = x.events.filter(e => e.country === 'USD' && e.impact !== 'Low' && e.time > Date.now() - 6 * 36e5).slice(0, 10);
    return ev.length ? ev.map(e => eventRow(e, true)).join('') : '<p class="empty">Nothing major coming up.</p>';
  });
  marketNews('futNews', 'futures');
};

// ---------- Forex ----------
PAGES.forex = () => {
  const lv = levelTrader();
  const fb = marketBriefing('fxBrief', 'forex', 'forex');
  if (layout(`<div class="today-head"><h1 class="page-h">Forex</h1>
    <p class="page-intro" id="fxIntro"></p></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.forex)}</section>
    ${shellHTML({ chartId: 'fxChart', sessKey: 'forex', pulseKey: 'EURUSD', left: fb.brief + tabset('fx', [
      ['next', 'What’s next', fb.next], ['play', 'Your game plan', fb.play],
      ['strength', 'Strongest to weakest', '<div class="grid2"><section><h2 class="sec">Strongest to weakest today</h2><div id="fxStrength"></div></section><section><h2 class="sec">Pairs</h2><div class="qgrid" id="fxQuotes"></div></section></div>'],
      ['levels', 'Levels', lv || recapBlock('fxRecap') ? `${lv ? '<div id="fxLevels"></div>' : ''}${recapBlock('fxRecap')}` : ''],
      ['cal', 'Central banks', '<div id="fxCal"></div>'],
      ['news', 'Currency stories', '<div class="tab-links"><a class="more" href="/news">All news</a></div><ul class="slist" id="fxNews"></ul>']]) })}`, fb.closed ? 'closed' : 'open')) {
    const mine = myAssets().filter(a => a.ccy);
    chartPicker('fxChart', 'fxChartPick', [...mine.map(a => ({ id: a.short, tv: a.tv })), { id: 'EUR/USD', tv: 'FX:EURUSD' }, { id: 'GBP/USD', tv: 'FX:GBPUSD' }, { id: 'USD/JPY', tv: 'FX:USDJPY' }, { id: 'Gold', tv: 'OANDA:XAUUSD' }]);
  }
  fb.load();
  fill('kpiRow', 'markets', api('world', 120e3), d => kpiHTML(d, KSYM.forex));
  startNow();
  if (intraday() || lv) recapSection('fxRecap', 'fxRecapPick', ['EURUSD', 'GBPUSD', 'USDJPY', 'GOLD']);
  const d = api('markets?section=forex');
  fill('fxIntro', 'summary', d, x => esc((x.strength && x.strength.length > 1 ? `The ${x.strength[0].ccy} is the strongest currency today and the ${x.strength[x.strength.length - 1].ccy} the weakest. ` : '') + x.macro.join(' ')));
  fill('fxStrength', 'currency strength', d, x => sectorsHTML((x.strength || []).map(s => ({ name: s.ccy, pct: s.score }))) + '<p class="small faint">The average move of each currency against the others today.</p>' + strongWeakBtn(x.strength || []));
  fill('fxQuotes', 'pairs', d, x => [...x.leaders, ...x.quotes].filter(q => /\//.test(q.short)).map(q => qcell({ ...q, pct: q.changePct }, q.short)).join(''));
  if (lv) fill('fxLevels', 'levels', d, x => x.leaders.map(L => leaderBlock(L)).join(''));
  fill('fxCal', 'the calendar', api('calendar', 10 * 60e3), x => {
    const ev = x.events.filter(e => e.impact === 'High' && e.time > Date.now() - 6 * 36e5).slice(0, 12);
    return ev.length ? ev.map(e => eventRow(e, true)).join('') : '<p class="empty">Nothing major coming up.</p>';
  });
  marketNews('fxNews', 'forex', 10);
};

// ---------- Crypto ----------
PAGES.crypto = () => {
  const fb = marketBriefing('cBrief', 'crypto', 'crypto');
  if (layout(`<div class="today-head"><h1 class="page-h">Crypto</h1>
    <div class="page-intro" id="cIntro"></div></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.crypto)}</section>
    ${shellHTML({ chartId: 'cChart', sessKey: 'crypto', pulseKey: 'BTC', right: '<section class="card t-prices"><h2 class="sec">Crypto mood</h2><div id="cMood"></div></section>', left: fb.brief + tabset('crypto', [
      ['next', 'What’s next', fb.next], ['play', 'Your game plan', fb.play],
      ['coins', 'Biggest coins', '<div id="cCoins"></div>'],
      ['trend', 'Trending', '<div id="cTrend"></div>'],
      ['levels', 'Bitcoin levels', levelTrader() || recapBlock('cRecap') ? `${levelTrader() ? '<div id="cBtc"></div>' : ''}${recapBlock('cRecap')}` : ''],
      ['news', 'More news', '<div class="tab-links"><a class="more" href="/news">All news</a></div><ul class="slist" id="cNews"></ul>']]) })}`)) {
    const mine = myAssets().filter(a => /^(BTC|ETH|SOL|XRP|BNB|DOGE|alts)$/.test(a.id));
    chartPicker('cChart', 'cChartPick', [...mine.map(a => ({ id: a.label, tv: a.tv })), { id: 'Bitcoin', tv: 'BINANCE:BTCUSDT' }, { id: 'Ethereum', tv: 'BINANCE:ETHUSDT' }, { id: 'Solana', tv: 'BINANCE:SOLUSDT' }]);
  }
  fb.load();
  fill('kpiRow', 'markets', api('world', 120e3), d => kpiHTML(d, KSYM.crypto));
  startNow();
  if (intraday() || levelTrader()) recapSection('cRecap', 'cRecapPick', ['BTC']);
  const d = api('crypto');
  fill('cIntro', 'summary', d, x => x.lines.map(l => esc(l)).join(' ') + (x.summary ? ` All crypto together is worth ${big(x.summary.mcap)}.` : ''));
  // Jan 2, 2027: the mood reads across its whole window, number, gauge and what it means side by side
  fill('cMood', 'mood', d, x => x.fear ? `<div class="cm"><p class="cm-n"><b class="num">${esc(String(x.fear.value))}</b><span>out of 100</span><em class="${x.fear.value >= 55 ? 'up' : x.fear.value <= 45 ? 'down' : ''}">${esc(x.fear.label)}</em></p>
    <div class="cm-g" role="img" aria-label="Crypto mood ${esc(String(x.fear.value))} out of 100"><div class="cm-bar"><i style="left:${Math.max(0, Math.min(100, +x.fear.value || 0))}%"></i></div><p class="cm-lab"><span>Extreme fear</span><span>Neutral</span><span>Extreme greed</span></p></div>
    <p class="cm-t">Readings near the extremes have often come near turning points.</p></div>` : '<p class="empty">Not available.</p>');
  if (levelTrader()) fill('cBtc', 'Bitcoin levels', d, x => x.btc ? leaderBlock({ ...x.btc, name: 'Bitcoin', dp: 0 }, v => '$' + num(v, 0)) : '');
  fill('cCoins', 'coins', d, x => `<table class="t"><thead><tr><th>Coin</th><th>Price</th><th>24h</th><th class="hide-sm">7 days</th></tr></thead><tbody>${x.coins.map(c => `<tr class="qc-row" data-qc="CRYPTO:${esc(String(c.symbol).toUpperCase())}USD" data-qct="${esc(c.name)}" role="button" tabindex="0" title="Open ${esc(c.name)} chart"><td>${c.image ? `<img class="coin" src="${esc(c.image)}" alt="" loading="lazy">` : ''}${esc(c.symbol)}<small>${esc(c.name)}</small></td><td>${usd(c.price)}</td><td>${chg(c.ch24)}</td><td class="hide-sm">${spark(c.spark, 72, 20)}</td></tr>`).join('')}</tbody></table>`);
  fill('cTrend', 'trending coins', d, x => x.trending.length ? `<table class="t"><thead><tr><th>Coin</th><th>Rank</th><th>24h</th></tr></thead><tbody>${x.trending.map(c => `<tr class="qc-row" data-qc="CRYPTO:${esc(String(c.symbol).toUpperCase())}USD" data-qct="${esc(c.name)}" role="button" tabindex="0" title="Open ${esc(c.name)} chart"><td>${c.image ? `<img class="coin" src="${esc(c.image)}" alt="" loading="lazy">` : ''}${esc(c.symbol)}<small>${esc(c.name)}</small></td><td>${c.rank ? '#' + c.rank : '—'}</td><td>${chg(c.ch24)}</td></tr>`).join('')}</tbody></table><p class="small faint">The most-searched coins on CoinGecko in the last day. Attention often comes before big moves in either direction.</p>` : '<p class="empty">Not available.</p>');
  marketNews('cNews', 'crypto');
};

// ---------- Memecoins ----------
const LINK_NAMES = { twitter: 'X', telegram: 'Telegram', website: 'Website', discord: 'Discord' };
const RISK_CLASS = { Extreme: 'down', 'Very high': 'warn', High: '' };
function thesisHTML(th, news) {
  if (!th) return '';
  const list = (arr, cls) => (arr || []).length ? `<ul class="${cls}">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  // one case much longer than the other: stack them instead of leaving a hole beside the short one
  const chars = arr => (arr || []).join(' ').length, lop = Math.abs(chars(th.bull) - chars(th.bear)) > 220;
  return `<div class="thesis">
    <div class="th-sec"><h4>What it is</h4><p>${esc(th.what)}</p></div>
    <div class="th-sec"><h4>The story it rides</h4><p>${esc(th.narrative)}</p></div>
    <div class="th-sec"><h4>How it’s doing</h4><p>${esc(th.doing)}</p></div>
    ${news && news.length ? `<div class="th-sec"><h4>Latest news</h4><ul class="tnews">${news.slice(0, 3).map(n => `<li><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.title)}</a><small>${esc(n.source)}, ${ago(n.time)}</small></li>`).join('')}</ul></div>` : ''}
    <div class="th-cases${lop ? ' th-stack' : ''}"><div class="th-sec bull"><h4>Bull case</h4>${list(th.bull, 'mt-list')}</div><div class="th-sec bear"><h4>Bear case</h4>${list(th.bear, 'mt-list')}</div></div>
    <div class="th-sec"><h4>What to watch</h4><p>${esc(th.watch)}</p></div>
  </div>`;
}
function tokenCard(t, news, mine, aiThesis) {
  const th = aiThesis || t.thesis;
  const icon = t.icon || t.image;
  const links = (t.links || []).filter(l => /^https?:/.test(l.url)).map(l => `<a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener nofollow">${esc(LINK_NAMES[l.type] || l.label || 'Link')}</a>`).join('');
  const open = store.get('thesisOpen', true);
  return `<article class="tok${mine ? ' mine' : ''}">
    <div class="nm">${icon ? `<img class="coin" src="${esc(icon)}" alt="" loading="lazy">` : `<span class="ph">${esc((t.symbol || '?').slice(0, 3))}</span>`}
      <div>${t.url ? `<a href="${esc(safeUrl(t.url))}" target="_blank" rel="noopener">${esc(t.name)}</a>` : `<b>${esc(t.name)}</b>`}<small>${esc(t.symbol)}${t.chain ? ' · ' + esc(t.chain) : ''}</small></div>
      <div class="r"><span class="pr">${usd(t.price)}</span>${chg(t.ch24)}</div></div>
    <div class="tok-acts">${t.url && /dexscreener\.com/.test(t.url) ? `<button type="button" class="mini-b" data-qcu="${esc(t.url)}" data-qct="${esc(t.name)} (${esc(t.symbol)})">Chart</button>` : `<button type="button" class="mini-b" data-qc="CRYPTO:${esc(String(t.symbol || '').toUpperCase())}USD" data-qct="${esc(t.name)}">Chart</button>`}${t.address ? `<button type="button" class="mini-b" data-copy="${esc(t.address)}" data-copyname="address">Copy address</button>` : ''}</div>
    ${th ? `<p class="th-head">${esc(th.headline)}</p><div class="th-tags"><span class="pill ${RISK_CLASS[th.risk] || ''}">Risk: ${esc(th.risk)}</span>${th.stage ? `<span class="pill">${esc(th.stage)}</span>` : ''}${th.source === 'ai' ? '<span class="pill acc">Written for you</span>' : ''}</div>` : ''}
    <div class="stats"><span>Value<b>${big(t.mcap)}</b></span>${t.liq != null ? `<span>Liquidity<b>${big(t.liq)}</b></span><span>Volume<b>${big(t.vol24)}</b></span>` : `<span>7 days<b>${t.ch7 != null ? (t.ch7 > 0 ? '+' : '') + t.ch7.toFixed(1) + '%' : '—'}</b></span>`}</div>
    ${th ? `<details class="th-wrap"${open ? ' open' : ''}><summary>Full thesis</summary>${thesisHTML(th, news)}</details>` : ''}
    ${t.notes && t.notes.length ? `<div class="flags">${t.notes.map(n => `<span class="flag ${n.tone}">${esc(n.text)}</span>`).join('')}</div>` : ''}
    ${links ? `<div class="links">${links}</div>` : ''}
  </article>`;
}
PAGES.memes = () => {
  // the briefing's one button also writes the memecoin read (mood, notes and theses), so there's a single button on the page
  const fb = marketBriefing('mBrief', 'memes', 'memecoins', { alsoAsk: () => { if (mdAskOnce) aiMeme(mdAskOnce()); } });
  if (layout(`<div class="today-head"><h1 class="page-h">Memecoins</h1>
    <p class="page-intro">What each coin is about, the news moving memecoins, and what it means for the market you trade. Most new tokens go to zero, so read the warnings on each card.</p></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.memes)}</section>
    <div class="mood" id="mMood"></div>
    ${shellHTML({ chartId: 'mChart', sessKey: 'crypto', pulseKey: 'BTC', left: fb.brief + tabset('memes', [
      ['next', 'What’s next', fb.next], ['play', 'Your game plan', fb.play],
      ['for', 'What it means for you', '<ul class="fyl" id="mFor"></ul><p class="small faint" id="mIntro" style="margin-top:14px"></p>'],
      ['majors', 'Established names', '<div class="tab-links"><button class="linkbtn" id="thToggle" type="button"></button></div><div class="mgrid" id="mMajors"></div>'],
      ['radar', 'Taking off now', '<div id="mRadar"><p class="empty">Loading the radar…</p></div>'],
      ['hot', 'Getting attention', '<p class="small faint" style="margin:0 0 14px">“Promoted” tokens are ones someone paid to put in front of buyers on DexScreener. That’s attention, not quality.</p><div class="mgrid" id="mHot"></div>']]) })}`)) chartPicker('mChart', 'mChartPick', [{ id: 'Bitcoin', tv: 'BINANCE:BTCUSDT' }, { id: 'Ethereum', tv: 'BINANCE:ETHUSDT' }, { id: 'Dogecoin', tv: 'BINANCE:DOGEUSDT' }, { id: 'Pepe', tv: 'BINANCE:PEPEUSDT' }, { id: 'Bonk', tv: 'BINANCE:BONKUSDT' }, { id: 'Dogwifhat', tv: 'BINANCE:WIFUSDT' }]); // Bitcoin leads: memecoins mostly follow it
  // The Live read only covers Bitcoin, NQ and EUR/USD, so it isn't shown on the memecoin page
  { const pb = $('#pulseBlock'); if (pb) pb.remove(); }
  const chains = myAssets().map(a => a.chain).filter(Boolean);
  const tg = $('#thToggle'); if (tg) { tg.textContent = store.get('thesisOpen', true) ? 'Collapse all theses' : 'Expand all theses'; tg.onclick = () => { const v = !store.get('thesisOpen', true); store.set('thesisOpen', v); main.querySelectorAll('.th-wrap').forEach(x => x.open = v); tg.textContent = v ? 'Collapse all theses' : 'Expand all theses'; }; }
  const d = api('memes');
  const { first: md, ask: mdAsk } = twoStep('memedesk?' + profileQuery(), 3 * 60e3);
  fill('mMood', 'the memecoin mood', md, x => `<span class="gauge ${esc(x.mood.word)}">${esc(x.mood.word)}</span><div><p>${esc(x.mood.text)}</p>${x.summary ? `<p>${esc(x.summary)}</p>` : ''}</div>`);
  let mdAskP = null; const mdAskOnce = mdAsk ? () => (mdAskP = mdAsk()) : null;
  fb.load();
  fill('kpiRow', 'markets', api('world', 120e3), d => kpiHTML(d, KSYM.memes));
  startNow();
  fill('mFor', 'your notes', md, x => x.forYou.length ? x.forYou.map(f => `<li><b>${esc(marketLabel(f.market))}</b>${esc(f.text)}</li>`).join('') : '<li class="empty">Add your markets in setup to see what memecoin news means for them.</li>');
  fill('mIntro', 'summary', d, x => esc(x.lines.join(' ')));
  const both = Promise.all([d, md.catch(() => ({ tokenNews: {} }))]);
  fill('mMajors', 'memecoins', both, ([x, m]) => x.majors.map(c => tokenCard(c, m.tokenNews[c.symbol], false, (m.theses || {})[c.symbol])).join('') || '<p class="empty">Not available.</p>');
  fill('mHot', 'tokens', both, ([x, m]) => { const hot = [...x.hot.filter(t => chains.includes(t.chain)), ...x.hot.filter(t => !chains.includes(t.chain))]; return hot.length ? hot.map(t => tokenCard(t, m.tokenNews[String(t.symbol).toUpperCase()], chains.includes(t.chain), (m.theses || {})[String(t.symbol).toUpperCase()])).join('') : '<p class="empty">Nothing to show right now.</p>'; });
  function aiMeme(mdFull) { const all = Promise.all([d, mdFull]);
    fill('mMood', 'the memecoin mood', mdFull, x => `<span class="gauge ${esc(x.mood.word)}">${esc(x.mood.word)}</span><div><p>${esc(x.mood.text)}</p>${x.summary ? `<p>${esc(x.summary)}</p>` : ''}</div>`);
    fill('mFor', 'your notes', mdFull, x => x.forYou.length ? x.forYou.map(f => `<li><b>${esc(marketLabel(f.market))}</b>${esc(f.text)}</li>`).join('') : '<li class="empty">Add your markets in setup to see what memecoin news means for them.</li>');
    fill('mMajors', 'memecoins', all, ([x, m]) => x.majors.map(c => tokenCard(c, m.tokenNews[c.symbol], false, (m.theses || {})[c.symbol])).join('') || '<p class="empty">Not available.</p>');
  }
};

// ---------- Options ----------
PAGES.options = () => {
  const fb = marketBriefing('oBrief', 'options', 'options');
  if (layout(`<div class="today-head"><h1 class="page-h">Options</h1>
    <p class="page-intro" id="oIntro"></p></div>
    <section class="pnl p-kpi" id="kpiRow" aria-label="Markets">${kpiSkel(KSYM.options)}</section>
    ${shellHTML({ chartId: 'oChart', sessKey: 'stocks', pulseKey: 'NQ', left: fb.brief + tabset('opt', [
      ['next', 'What’s next', fb.next], ['play', 'Your game plan', fb.play],
      ['em', 'Expected move', '<div id="oEM"></div>'],
      ['vol', 'Fear gauges', '<div class="grid2"><section><h2 class="sec">Fear gauges</h2><div class="qgrid" id="oVol"></div></section><section><h2 class="sec">Expiration dates</h2><div id="oOpex"></div></section></div>'],
      ['news', 'More news', '<div class="tab-links"><a class="more" href="/news">All news</a></div><ul class="slist" id="oNews"></ul>']]) })}`, fb.closed ? 'closed' : 'open')) chartPicker('oChart', 'oChartPick', [{ id: 'S&P 500', tv: 'OANDA:SPX500USD' }, { id: 'Nasdaq 100', tv: 'OANDA:NAS100USD' }]);
  fb.load();
  fill('kpiRow', 'markets', api('world', 120e3), d => kpiHTML(d, KSYM.options));
  startNow();
  const d = api('markets?section=options');
  fill('oIntro', 'summary', d, x => esc([...(x.structure || []), ...x.macro].join(' ')));
  fill('oEM', 'expected move', d, x => (x.expectedMove = (x.expectedMove || []).filter(e => Number.isFinite(+e.move) && +e.move > 0 && Number.isFinite(+e.pct) && +e.price > 0)).length ? `<div class="em">${x.expectedMove.map(e => `<div class="em-c"><h3 class="sec" style="border:none;padding:0;margin:0">${esc(e.name)}</h3><p class="rng">± ${num(e.move, 0)} points</p><p class="muted">About ${(e.move / e.price * 100).toFixed(2)}% either way: ${num(e.price - e.move, 0)} to ${num(e.price + e.move, 0)}.</p></div>`).join('')}</div><p class="muted small">Roughly two days in three stay inside this range. Days that break well past it are unusual, and that’s often when trends start.</p>` : '<p class="empty">Not available.</p>');
  fill('oVol', 'fear gauges', d, x => x.quotes.filter(q => /VIX|VXN/.test(q.short)).map(q => qcell({ ...q, pct: q.changePct }, q.short)).join('') + '<p class="small faint" style="grid-column:1/-1">Higher means traders are paying more for protection. Under 15 is calm, over 25 is nervous.</p>');
  fill('oOpex', 'expiration dates', d, x => { const o = x.opex; if (!o) return ''; const lab = dt => new Date(dt + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
    return `<p class="callout"><b>${o.daysTo === 0 ? 'Today is' : 'Next is'} monthly expiration${o.next.quarterly ? ', a big quarterly one' : ''}:</b> ${lab(o.next.date)}${o.daysTo > 0 ? `, ${o.daysTo} day${o.daysTo > 1 ? 's' : ''} away` : ''}. ${o.next.quarterly ? 'Quarterly expirations bring heavy volume at the open and close.' : 'Prices often get pulled toward big round-number strikes around expiration.'}</p>
      <table class="t">${o.upcoming.slice(1).map(u => `<tr><td>${lab(u.date)}</td><td>${u.quarterly ? 'Quarterly' : 'Monthly'}</td></tr>`).join('')}</table>`; });
  marketNews('oNews', 'options');
};

// ---------- Calendar: the whole week in one table, ForexFactory style ----------
const IMP = { High: ['red', 'High impact'], Medium: ['orange', 'Medium impact'], Low: ['yellow', 'Low impact'], Holiday: ['grey', 'Holiday or non-economic'] };
const impOf = e => IMP[e.impact] ? e.impact : 'Holiday';
const FF_CCY = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CNY'];
const weekStart = ds => { const d = new Date(ds + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
const addDay = (ds, n) => { const d = new Date(ds + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ffResults = {};
function ffDayResults(date) {
  const today = nyParts().date;
  if (date > today) return Promise.resolve([]);
  const hit = ffResults[date];
  if (hit && (date < today ? true : Date.now() - hit.at < 30e3)) return hit.p;
  const p = fetch('/api/data?fn=results&date=' + date).then(r => r.ok ? r.json() : { events: [] }).then(j => j.events || []).catch(() => []);
  ffResults[date] = { p, at: Date.now() };
  return p;
}
function ffIcon(imp) { const [c, t] = IMP[imp]; return `<span class="ffi ${c}" title="${t}" aria-label="${t}"><i></i><i></i><i></i></span>`; }
// Which day the calendar is showing, and how (kept while you move around the site)
const CAL = { sel: null, mode: 'week', month: null };
const monthKey = ds => ds.slice(0, 7);
const addMonth = (mk, n) => { const d = new Date(mk + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const ymd = ds => new Date(ds + 'T12:00:00Z');
const dayFmt = (ds, o) => ymd(ds).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const IMP_RANK = { High: 3, Medium: 2, Low: 1, Holiday: 0 };

// ---------- history chart: the last 12 official readings, this month's forecast, and last month's revision ----------
const HIST_RE = /CPI [my]\/[my]|PPI m\/m|Retail Sales m\/m|Non-Farm Employment Change|^Unemployment Rate|Average Hourly Earnings m\/m|Unemployment Claims|GDP q\/q|PCE Price Index|JOLTS Job Openings/i;
const histSlot = (e, r) => e.country === 'USD' && HIST_RE.test(e.title) ? `<div class="hist" data-hist="${esc(e.title)}" data-fc="${esc(e.forecast || (r && r.forecast) || '')}" data-act="${esc(r && r.actual || '')}"></div>` : '';
function revisionTxt(e, r) {
  if (!r || !r.actual || !e.previous || !r.previous) return '';
  const a = String(e.previous).split('|')[0].trim(), b = String(r.previous).trim();
  const na = parseFloat(a.replace(/[^\d.-]/g, '')), nb = parseFloat(b.replace(/[^\d.-]/g, ''));
  if (isNaN(na) || isNaN(nb) || na === nb) return '';
  return `Last month was revised ${nb > na ? 'up' : 'down'} from ${a} to ${b}.`;
}
function fillHist(root = document) {
  root.querySelectorAll('.hist[data-hist]:not([data-done])').forEach(el => {
    if (!el.parentElement || !el.parentElement.offsetParent) return; // only when it's on screen (an open row or the release room)
    el.dataset.done = 1; el.innerHTML = '<p class="hist-cap faint">Loading the last 12 releases…</p>';
    api('hist?k=' + encodeURIComponent(el.dataset.hist), 3 * 3600e3).then(d => { el.innerHTML = histHTML(d, el.dataset.fc, el.dataset.act); }).catch(() => { el.innerHTML = ''; });
  });
}
function histHTML(d, fc, act) {
  const pts = (d.points || []).slice(-12);
  if (pts.length < 3) return '';
  const num = v => { const n = parseFloat(String(v || '').replace(/[^\d.-]/g, '')); return isNaN(n) ? null : n; };
  const f = num(fc), a = num(act);
  // If today's number is already out and FRED doesn't have it yet, draw it as the newest bar
  const bars = pts.map(p => ({ v: p.v, t: p.txt, lab: histLab(p.d, d.kind, d.id) }));
  if (a != null && Math.abs(bars[bars.length - 1].v - a) > 1e-9 && bars.length) bars.push({ v: a, t: act, lab: 'Now', now: true });
  const all = bars.map(b => b.v).concat(f != null ? [f] : []);
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all), span = (hi - lo) || 1;
  // a value printed under a below-zero bar needs its own room, or it lands on the date labels (Dec 7)
  const negLab = bars[bars.length - 1].v < 0 || (f != null && f < 0);
  const n = bars.length + (f != null ? 1 : 0), W = 300, H = negLab ? 110 : 96, top = 14, bot = negLab ? 32 : 18, gap = 3;
  const bw = (W - gap * (n - 1)) / n, y = v => top + (hi - v) / span * (H - top - bot), y0 = y(0);
  let svg = '';
  bars.forEach((b, i) => {
    const x = i * (bw + gap), yv = y(b.v), last = i === bars.length - 1;
    svg += `<rect x="${x.toFixed(1)}" y="${Math.min(yv, y0).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y0 - yv)).toFixed(1)}" rx="1.5" class="${last ? 'hb-last' : 'hb'}${b.v < 0 ? ' neg' : ''}"><title>${esc(b.lab)}: ${esc(b.t)}</title></rect>`;
  });
  if (f != null) {
    const x = bars.length * (bw + gap), yv = y(f);
    svg += `<rect x="${(x + 0.5).toFixed(1)}" y="${Math.min(yv, y0).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${Math.max(1, Math.abs(y0 - yv)).toFixed(1)}" rx="1.5" class="hb-fc"><title>Forecast: ${esc(fc)}</title></rect>`;
  }
  svg += `<line x1="0" x2="${W}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" class="h0"/>`;
  const lb = bars[bars.length - 1], lx = (bars.length - 1) * (bw + gap) + bw / 2, vy = v => (v >= 0 ? y(v) - 3 : y(v) + 9).toFixed(1);
  svg += `<text x="0" y="${H - 4}" class="hl">${esc(bars[0].lab)}</text>`;
  svg += `<text x="${lx.toFixed(1)}" y="${vy(lb.v)}" text-anchor="middle" class="hv">${esc(lb.t)}</text>`;
  if (f != null) { const fx = bars.length * (bw + gap) + bw / 2; svg += `<text x="${fx.toFixed(1)}" y="${vy(f)}" text-anchor="middle" class="hv fc">${esc(fc)}</text><text x="${W}" y="${H - 4}" text-anchor="end" class="hl">${esc(lb.lab)} · Forecast</text>`; }
  else svg += `<text x="${W}" y="${H - 4}" text-anchor="end" class="hl">${esc(lb.lab)}</text>`;
  const vals = pts.map(p => p.v), avg = vals.reduce((x, y) => x + y, 0) / vals.length, last = pts[pts.length - 1];
  const unit = /%$/.test(last.txt) ? '%' : /K$/.test(last.txt) ? 'K' : /M$/.test(last.txt) ? 'M' : '';
  const fmtV = v => (d.kind === 'jobs' || d.kind === 'claims' ? Math.round(v) : d.kind === 'jolts' ? v.toFixed(2) : v.toFixed(1)) + unit;
  let line = `Average over the last ${pts.length}: ${fmtV(avg)}. Latest official: ${last.txt} (${histLab(last.d, d.kind, d.id)}).`;
  if (f != null) line += ` The forecast of ${fc} is ${Math.abs(f - avg) < Math.abs(avg) * 0.15 + 0.05 ? 'close to' : f > avg ? 'above' : 'below'} the recent average.`;
  return `<p class="hist-cap">Last ${pts.length} releases${f != null ? ' and this one’s forecast' : ''}</p><svg viewBox="0 0 ${W} ${H}" class="hist-svg" role="img" aria-label="Bar chart of the last ${pts.length} releases">${svg}</svg><p class="hist-note">${esc(line)} <a href="${esc(safeUrl(d.link))}" target="_blank" rel="noopener">Official data: FRED</a></p>`;
}
function histLab(dt, kind, id) {
  const d = new Date(dt + 'T12:00:00Z');
  if (kind === 'claims') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (id === 'A191RL1Q225SBEA') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ’${String(d.getUTCFullYear()).slice(2)}`;
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(' ', ' ’');
}
document.addEventListener('toggle', ev => { if (ev.target.matches && ev.target.matches('details.ff-row') && ev.target.open) fillHist(ev.target); }, true);
// Before the number: if it beats or misses, which way your markets likely go and why
function scenHTML(e, r) {
  const sc = e.scen; if (!sc || (r && r.actual)) return '';
  const num = /\d/.test(e.forecast || '');
  const speech = /speaks|testif|press conference|minutes|statement/i.test(e.title);
  const row = (d) => {
    const x = sc[d], effs = relEffects({ effects: x.effects }).map(f => relResolve(f, { since: [] }));
    const main = effs[0], rest = effs.slice(1).filter((f, i, a) => a.findIndex(g => g.label === f.label) === i);
    const lab = main ? (main.market === 'futures' ? 'NQ & ES' : main.label) : '';
    const call = !main ? '' : main.dir === 'up' ? `${lab} ↗ leans higher` : main.dir === 'down' ? `${lab} ↘ leans lower` : `${lab}: either way, watch the first move`;
    const cond = speech || !num ? x.label : `${d === 'up' ? 'Above' : 'Below'} ${e.forecast}: ${x.label.toLowerCase()}`;
    return `<div class="scen-r"><p class="scen-if">If ${esc(cond.charAt(0).toLowerCase() + cond.slice(1))}</p>${call ? `<p class="scen-call ${main.dir === 'up' || main.dir === 'down' ? main.dir : ''}">${esc(call)}</p>` : ''}<p class="scen-why">${esc(x.text)}${main && main.reason ? ' ' + esc(main.reason) : ''}</p>${main && main.record ? `<p class="scen-rec">${esc(main.record)}</p>` : ''}${rest.length ? `<div class="scen-more">${rest.map(f => `<span class="pill ${f.dir === 'up' ? 'up' : f.dir === 'down' ? 'down' : ''}"><b>${esc(f.label)}</b> ${f.dir === 'up' ? '↑' : f.dir === 'down' ? '↓' : '↕'}</span>`).join('')}</div>` : ''}</div>`;
  };
  return `<div class="scen"><p class="hist-cap">How this could move your markets</p><div class="scen-g">${row('up')}${row('down')}</div>${num ? '<p class="scen-note faint">Close to the forecast usually means a small move that fades. The bigger the surprise, the bigger the move.</p>' : ''}</div>`;
}
function ffRow(e, act, today, now, nextT, showT) {
  const imp = impOf(e), r = act[`${e.country}|${e.title}|${e.time}`];
  const past = e.time < now - 60e3 && !e.allDay, isNext = e.time === nextT;
  const fy = forYouEvent(e);
  const rev = revisionTxt(e, r);
  const body = [e.what ? `<p>${esc(e.what)}</p>` : '', e.why ? `<p>${esc(e.why)}</p>` : '', e.note ? `<p class="note">${esc(e.note)}</p>` : '', r && r.text ? `<p><b>${esc(r.label || '')}.</b> ${esc(r.text)}</p>` : '', rev ? `<p class="ff-rev">${esc(rev)}</p>` : '', meterHTML(r), crowdHTML(e, r), fy ? `<p class="ff-fy-b"><b>For you:</b> ${esc(fy)}</p>` : '', scenHTML(e, r), histSlot(e, r), rpBtn(e)].join('');
  return `<details class="ff-row${past ? ' past' : ''}${isNext ? ' next' : ''}${imp === 'High' ? ' hi' : ''}" data-k="${esc(`${e.country}|${e.title}|${e.time}`)}"><summary>
      <span class="ff-t">${showT ? (e.allDay ? 'All day' : fmtTime(e.time).replace(' ', '').toLowerCase()) : ''}</span>
      <span class="ff-c">${esc(e.country)}</span>
      <span class="ff-i">${ffIcon(imp)}</span>
      <span class="ff-e">${esc(e.title)}${e.name && e.name !== e.title ? `<small>${esc(e.name)}</small>` : ''}${fy ? '<span class="ff-fy">For you</span>' : ''}${meterChip(r)}</span>
      <span class="ff-vals"><span class="ff-v ff-a ${r && r.ccyDir ? r.ccyDir : ''}" data-l="Actual">${r ? esc(r.actual) : ''}</span>
      <span class="ff-v" data-l="Forecast">${esc(e.forecast || (r && r.forecast) || '')}</span>
      <span class="ff-v" data-l="Previous">${esc((e.previous || '').split('|')[0])}</span></span>
    </summary>${body || !past ? `<div class="ff-body">${body}${!past && !e.allDay ? evActs(e) : ''}</div>` : ''}</details>`;
}

// ---------- Earnings tracker (inside the Calendar, can be hidden) ----------
const coName = n => String(n || '').replace(/,? (Inc|Corp|Corporation|Incorporated|Co|Company|Ltd|plc|N\.V|S\.A)\.?$/i, '').replace(/ Platforms$/, '');
const pctTxt = (v, d = 1) => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
const upDn = v => v == null ? '' : v > 0.05 ? 'up' : v < -0.05 ? 'down' : '';
const whenTxtE = w => w === 'before' ? 'Before the open' : w === 'after' ? 'After the close' : 'Time not set';
const earnKeep = (r, all) => all || r.heavy;
function earnByDay(x, all) {
  const by = {};
  (x.days || []).forEach(d => d.rows.filter(r => earnKeep(r, all)).forEach(r => (by[d.date] = by[d.date] || []).push(r)));
  (x.reported || []).filter(r => earnKeep(r, all)).forEach(r => { by[r.date] = by[r.date] || []; if (!by[r.date].some(y => y.symbol === r.symbol)) by[r.date].push(r); });
  return by;
}
function earnRead(r) {
  if (r.eps == null) return 'The numbers aren’t in yet.';
  const s = r.surprise, m = r.move && r.move.pct;
  const res = s == null ? 'Reported' : s > 2 ? 'Beat estimates' : s < -2 ? 'Missed estimates' : 'Roughly in line';
  if (m == null) return res + '.';
  if (s != null && s > 2 && m < -1.5) return `${res}, but the stock fell. Investors often care more about the outlook than the last quarter.`;
  if (s != null && s < -2 && m > 1.5) return `${res}, yet the stock rose. The outlook or guidance likely mattered more.`;
  return `${res}, and the stock is ${m > 0.3 ? 'higher' : m < -0.3 ? 'lower' : 'little changed'} since.`;
}
function earnCard(r) {
  const day = dayFmt(r.date, { weekday: 'short' });
  return `<article class="ce-card">
    <p class="rel-top"><b class="ce-sym">${esc(r.symbol)}</b>${esc(coName(r.name))}<span class="ce-when">${esc(day)}, ${r.when === 'after' ? 'after close' : r.when === 'before' ? 'before open' : 'reported'}</span></p>
    <div class="rel-nums">
      <div><small>Per share</small><b>${r.eps != null ? esc(r.epsTxt) : '—'}</b></div>
      <div><small>Expected</small><b class="ce-dim">${r.fcTxt ? esc(r.fcTxt) : '—'}</b></div>
      <div><small>Stock</small><b class="${upDn(r.move && r.move.pct)}">${pctTxt(r.move && r.move.pct)}</b></div>
      <div><small>NQ</small><b class="${upDn(r.nq && r.nq.pct)}">${pctTxt(r.nq && r.nq.pct, 2)}</b></div>
    </div>
    <p class="ce-read">${r.surprise != null && r.eps != null ? `<span class="pill ${r.surprise > 2 ? 'up' : r.surprise < -2 ? 'down' : ''}">${r.surprise > 0 ? 'Beat' : r.surprise < 0 ? 'Missed' : 'Matched'} by ${Math.abs(r.surprise).toFixed(1)}%</span>` : ''}${esc(earnRead(r))}</p>
    ${r.weight ? `<p class="ce-w">About ${r.weight}% of the Nasdaq 100, so its move shows up in NQ.</p>` : ''}
  </article>`;
}
function earnTracker(x, all) {
  const rep = (x.reported || []).filter(r => earnKeep(r, all)).slice(0, 4);
  const up = (x.days || []).flatMap(d => d.rows.filter(r => earnKeep(r, all)).map(r => ({ ...r, date: d.date })));
  const today = nyParts().date;
  const dLab = ds => ds === today ? 'Today' : ds === addDay(today, 1) ? 'Tomorrow' : dayFmt(ds, { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="ff-top"><h2 class="sec">Earnings</h2><button type="button" class="linkbtn" id="ceHide">Hide earnings</button></div>
    <p class="ce-intro">${esc((x.lines || []).slice(0, 2).join(' '))}</p>
    ${rep.length ? `<h3 class="ce-h">Just reported <span class="ce-hs">· price moves since the close before each report</span></h3><div class="ce-cards">${rep.map(earnCard).join('')}</div>` : ''}
    <h3 class="ce-h">Coming up</h3>
    ${up.length ? `<div class="ce-up">${up.slice(0, all ? 14 : 8).map(r => `<div class="ce-row"><span class="ce-d">${esc(dLab(r.date))}</span><span class="ce-n"><b>${esc(r.symbol)}</b> ${esc(coName(r.name))}${r.weight ? `<span class="tag-heavy">~${r.weight}% of Nasdaq 100</span>` : r.heavy ? '<span class="tag-heavy">Moves the index</span>' : ''}</span><span class="ce-t">${esc(whenTxtE(r.when))}${r.eps ? `<small>Expected ${esc(r.eps)} a share</small>` : ''}</span></div>`).join('')}</div>` : `<p class="ff-none ce-none">${all ? 'No companies worth $20 billion or more report in the next five trading days.' : 'None of the companies that move the index report in the next five trading days. Switch to “All big companies” to see the rest.'}</p>`}
    ${stamp(x)}`;
}

PAGES.calendar = () => {
  const mine = [...new Set(['USD', ...myAssets().flatMap(a => a.ccy || [])])].filter(c => FF_CCY.includes(c));
  const f = store.get('ffFilter', { imp: ['High', 'Medium', 'Low', 'Holiday'], ccy: mine.length ? mine : ['USD'] });
  const today = nyParts().date;
  if (!CAL.sel) { CAL.sel = today; CAL.month = monthKey(today); }
  const ce = { on: store.get('calEarnings', true), all: store.get('calEarnAll', false), data: null };
  layout(`<div class="today-head"><h1 class="page-h">Calendar</h1>
    <p class="page-intro">Every economic release and central-bank event, with what it is, how markets usually react and what it means for your markets. Pick a day on the calendar, or see the whole week. Times are ${esc(tzCity())} time (${esc(tzAbbr())}); change it in your account menu.</p></div>
    <div class="cal-grid">
      <aside class="cal-side">
        <section class="pnl cal-w"><header class="ph"><h2>Pick a day</h2></header><div class="pb"><div class="mcal" id="mcal"></div></div></section>
        <section class="pnl cal-w"><header class="ph"><h2>Filters</h2></header><div class="pb"><div class="cal-filters">
          <div class="chips" role="group" aria-label="Impact"><span class="chips-label">Impact</span>${['High', 'Medium', 'Low', 'Holiday'].map(k => `<button class="chip ffchip" data-fi="${k}" aria-pressed="${f.imp.includes(k)}">${ffIcon(k)}${k === 'Holiday' ? 'Other' : k}</button>`).join('')}</div>
          <div class="chips" role="group" aria-label="Currency"><span class="chips-label">Currency</span>${FF_CCY.map(c => `<button class="chip" data-fc="${c}" aria-pressed="${f.ccy.includes(c)}">${c}</button>`).join('')}</div>
          <button type="button" class="linkbtn" id="ffMine">Just my currencies</button>
        </div></div></section>
        <section class="pnl cal-w"><header class="ph"><h2>Earnings</h2></header><div class="pb"><div class="ce-side">
          <div class="ce-sw-row"><div><b>Show earnings</b><small>Big company reports and how the stock reacted</small></div>
            <button type="button" class="sw" role="switch" id="ceSw" aria-checked="${ce.on}" aria-label="Show earnings in the calendar"><i></i></button></div>
          <div class="seg ce-scope" role="group" aria-label="Which companies"${ce.on ? '' : ' hidden'}><button type="button" data-ce="movers" aria-pressed="${!ce.all}">Index movers</button><button type="button" data-ce="all" aria-pressed="${ce.all}">All big companies</button></div>
        </div></div></section>
      </aside>
      <section class="cal-main"><section class="tn tn-cal" id="calTn"><p class="loading">Checking the week’s news…</p></section><div class="ce pnl" id="ce"${ce.on ? '' : ' hidden'}></div><div class="ff pnl" id="ff"><p class="loading">Loading the calendar…</p></div></section>
    </div>`);
  const rer = () => { store.set('ffFilter', f); draw(); };
  main.querySelectorAll('[data-fi]').forEach(b => b.onclick = () => { const k = b.dataset.fi; f.imp = f.imp.includes(k) ? f.imp.filter(x => x !== k) : [...f.imp, k]; b.setAttribute('aria-pressed', f.imp.includes(k)); rer(); });
  main.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => { const k = b.dataset.fc; f.ccy = f.ccy.includes(k) ? f.ccy.filter(x => x !== k) : [...f.ccy, k]; b.setAttribute('aria-pressed', f.ccy.includes(k)); rer(); });
  $('#ffMine').onclick = () => { f.ccy = mine.length ? mine.slice() : ['USD']; main.querySelectorAll('[data-fc]').forEach(b => b.setAttribute('aria-pressed', f.ccy.includes(b.dataset.fc))); rer(); };

  const ceDraw = () => { const box = $('#ce'); if (!box) return; box.hidden = !ce.on; if (ce.on) box.innerHTML = ce.data ? earnTracker(ce.data, ce.all) : '<p class="loading">Loading earnings…</p>'; const h = $('#ceHide'); if (h) h.onclick = () => setCe(false); };
  const ceLoad = () => { if (ce.data || ce.loading) return; ce.loading = true; api('earnings', 15 * 60e3).then(x => { ce.data = x; ceDraw(); if (data) list(); }).catch(() => { const box = $('#ce'); if (box) box.innerHTML = '<p class="empty">Couldn’t load earnings. Try again in a minute.</p>'; }); };
  function setCe(on) {
    ce.on = on; store.set('calEarnings', on);
    const sw = $('#ceSw'); if (sw) sw.setAttribute('aria-checked', on);
    const sc = main.querySelector('.ce-scope'); if (sc) sc.hidden = !on;
    if (on) ceLoad();
    ceDraw(); if (data) list();
  }
  $('#ceSw').onclick = () => setCe(!ce.on);
  main.querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { ce.all = b.dataset.ce === 'all'; store.set('calEarnAll', ce.all); main.querySelectorAll('[data-ce]').forEach(x => x.setAttribute('aria-pressed', x === b)); ceDraw(); if (data) list(); });
  if (ce.on) { ceLoad(); ceDraw(); }

  let data = null;
  const keep = e => f.imp.includes(impOf(e)) && (f.ccy.includes(e.country) || !FF_CCY.includes(e.country));
  function grid() {
    const all = data.events, have = new Set(all.map(e => nyParts(e.time).date));
    const dates = [...have].sort(), lo = dates[0], hi = dates[dates.length - 1];
    const byDay = {}; all.filter(keep).forEach(e => { const k = nyParts(e.time).date; (byDay[k] = byDay[k] || []).push(e); });
    const first = CAL.month + '-01', start = weekStart(first);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const k = addDay(start, i);
      if (i >= 35 && monthKey(k) !== CAL.month) break;
      const evs = byDay[k] || [], inMonth = monthKey(k) === CAL.month, avail = k >= lo && k <= hi;
      const lv = [...new Set(evs.map(impOf))].sort((a, b) => IMP_RANK[b] - IMP_RANK[a]).filter(x => x !== 'Holiday').slice(0, 3);
      const label = `${dayFmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}${avail ? `, ${evs.length} event${evs.length === 1 ? '' : 's'}` : ', no calendar data'}`;
      cells.push(`<button type="button" class="mc-d${inMonth ? '' : ' out'}${k === today ? ' today' : ''}${k === CAL.sel ? ' sel' : ''}${avail ? '' : ' na'}${CAL.mode === 'week' && weekStart(k) === weekStart(CAL.sel) ? ' inwk' : ''}" data-day="${k}" ${avail ? '' : 'disabled'} aria-label="${esc(label)}" aria-pressed="${k === CAL.sel}">
        <span class="mc-n">${+k.slice(8)}</span><span class="mc-dots">${lv.map(x => `<i class="${IMP[x][0]}"></i>`).join('')}</span></button>`);
    }
    $('#mcal').innerHTML = `<div class="mc-top"><button type="button" class="mc-nav" data-mon="-1" aria-label="Previous month">‹</button>
      <b>${dayFmt(first, { month: 'long', year: 'numeric' })}</b>
      <button type="button" class="mc-nav" data-mon="1" aria-label="Next month">›</button></div>
      <div class="mc-wk">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<span>${x}</span>`).join('')}</div>
      <div class="mc-days">${cells.join('')}</div>
      <div class="mc-foot"><div class="seg" role="group" aria-label="Show"><button type="button" data-mode="day" aria-pressed="${CAL.mode === 'day'}">Day</button><button type="button" data-mode="week" aria-pressed="${CAL.mode === 'week'}">Week</button></div>
        <button type="button" class="linkbtn" id="mcToday">Today</button></div>
      <p class="mc-note">Calendar data covers this week${hi > addDay(weekStart(today), 6) ? ' and next week' : ''}. Next week’s events usually appear over the weekend. CPI, jobs reports and Fed decisions show further ahead from the official schedules.</p>`;
    $('#mcal').querySelectorAll('[data-day]').forEach(b => b.onclick = () => { CAL.sel = b.dataset.day; CAL.mode = 'day'; if (monthKey(CAL.sel) !== CAL.month) CAL.month = monthKey(CAL.sel); draw(); });
    $('#mcal').querySelectorAll('[data-mon]').forEach(b => b.onclick = () => { CAL.month = addMonth(CAL.month, +b.dataset.mon); grid(); });
    $('#mcal').querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { CAL.mode = b.dataset.mode; draw(); });
    $('#mcToday').onclick = () => { CAL.sel = today; CAL.month = monthKey(today); draw(); };
  }
  async function list() {
    const box = $('#ff'); if (!box) return;
    const wk = weekStart(CAL.sel);
    const days = CAL.mode === 'day' ? [CAL.sel] : Array.from({ length: 7 }, (_, i) => addDay(wk, i));
    const res = await Promise.all(days.map(ffDayResults));
    if (!$('#ff')) return;
    const act = {}; res.flat().forEach(r => { if (r.actual) act[r.key] = r; });
    const all = data.events;
    const byDay = {}; all.filter(keep).forEach(e => { const k = nyParts(e.time).date; if (days.includes(k)) (byDay[k] = byDay[k] || []).push(e); });
    const shown = CAL.mode === 'day' ? days : days.filter(k => byDay[k] || k === today || k === CAL.sel || ![0, 6].includes(ymd(k).getUTCDay()));
    const now = Date.now(), nextT = (all.filter(keep).find(e => e.time > now && !e.allDay) || {}).time;
    const head = k => `<div class="ff-day${k === today ? ' today' : ''}${k === CAL.sel && CAL.mode === 'week' ? ' sel' : ''}" id="d-${k}"><b>${dayFmt(k, { weekday: 'short' })}</b> ${dayFmt(k, { month: 'short', day: 'numeric' })}${k === today ? ' <span class="pill acc">Today</span>' : ''}</div>`;
    const er = ce.on && ce.data ? earnByDay(ce.data, ce.all) : {};
    const eLine = k => er[k] ? `<div class="ff-earn"><span class="ff-earn-l">Earnings</span>${er[k].map(r => `<span class="ff-earn-i${r.weight ? ' big' : ''}" title="${esc(r.name)}"><b>${esc(r.symbol)}</b> ${r.when === 'before' ? 'before open' : r.when === 'after' ? 'after close' : ''}</span>`).join('')}</div>` : '';
    const rows = shown.map(k => {
      const evs = byDay[k];
      if (!evs) return head(k) + eLine(k) + `<div class="ff-none">${all.some(e => nyParts(e.time).date === k) ? 'Nothing for your filters on this day' : 'No events scheduled'}</div>`;
      let lastT = null;
      return head(k) + eLine(k) + evs.map(e => { const showT = e.time !== lastT; lastT = e.time; return ffRow(e, act, today, now, nextT, showT); }).join('');
    }).join('');
    const title = CAL.mode === 'day' ? dayFmt(CAL.sel, { weekday: 'long', month: 'long', day: 'numeric' }) : `Week of ${dayFmt(wk, { month: 'long', day: 'numeric' })}`;
    box.innerHTML = `<div class="ff-top"><h2 class="sec">${esc(title)}</h2>
        <div class="ff-step"><button type="button" class="mc-nav" data-step="-1" aria-label="Previous ${CAL.mode}">‹</button><button type="button" class="mc-nav" data-step="1" aria-label="Next ${CAL.mode}">›</button></div></div>
      <div class="ff-legend">${['High', 'Medium', 'Low', 'Holiday'].map(k => `<span>${ffIcon(k)}${IMP[k][1]}</span>`).join('')}<span><b class="ff-a good">Green</b> / <b class="ff-a bad">red</b> actual: better or worse than forecast for that currency</span></div>
      <div class="ff-table" role="table"><div class="ff-head" role="row"><span>Time</span><span>Cur.</span><span>Impact</span><span>Event</span><span>Actual</span><span>Forecast</span><span>Previous</span></div>${rows}</div>${stamp(data)}`;
    box.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { CAL.sel = addDay(CAL.sel, (CAL.mode === 'day' ? 1 : 7) * +b.dataset.step); CAL.month = monthKey(CAL.sel); draw(); });
    if (CAL.mode === 'week' && CAL.sel !== today && !refreshing) { const el = document.getElementById('d-' + CAL.sel); if (el) el.scrollIntoView({ block: 'nearest' }); }
  }
  const tnc = mountTradeNews('calTn', { sel: CAL.sel, onPick: d => { CAL.sel = d; CAL.month = monthKey(d); if (CAL.mode === 'day') draw(); else { grid(); list(); } } });
  function draw() { if (!data) return; grid(); list(); tnc.setSel(CAL.sel); }
  api('calendar', 10 * 60e3).then(d => { data = d; draw(); }).catch(() => { const box = $('#ff'); if (box) box.innerHTML = '<p class="empty">Couldn’t load the calendar. Try again in a minute.</p>'; });
};

// ---------- Glossary ----------
PAGES.glossary = () => {
  const cats = Object.keys(GLOSSARY);
  const total = cats.reduce((n, c) => n + GLOSSARY[c].length, 0);
  let q = '', cat = '';
  layout(`<h1 class="page-h">Market terms, explained</h1>
    <p class="page-intro">${total} words and phrases you’ll see in market news, from the basics to options, crypto and trading strategies, each explained in plain English.</p>
    <input class="search" id="glQ" type="search" placeholder="Search terms, for example “yield” or “liquidity”" aria-label="Search the glossary">
    <div class="chips" role="group" aria-label="Category"><button class="chip" data-c="" aria-pressed="true">All</button>${cats.map(c => `<button class="chip" data-c="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
    <div class="gl-tools"><button type="button" class="btn-ghost" id="glQuiz">Quiz me</button><button type="button" class="btn-ghost" id="glRand">Random term</button><span class="small faint" id="glScore"></span></div>
    <div id="glQuizBox" class="glq" hidden></div>
    <div id="glList"></div>`);
  // Dec 6: a quick quiz (read the meaning, pick the term) and a random term to learn
  let right = 0, asked = 0;
  const pool = () => cats.filter(c => !cat || c === cat).flatMap(c => GLOSSARY[c].map(([t, d]) => ({ t, d, c })));
  const ask = () => {
    const all = pool(); if (all.length < 4) return;
    const pick = all[Math.floor(Math.random() * all.length)];
    const same = all.filter(x => x.t !== pick.t && x.c === pick.c), others = (same.length >= 3 ? same : all.filter(x => x.t !== pick.t)).sort(() => Math.random() - 0.5).slice(0, 3);
    const opts = [pick, ...others].sort(() => Math.random() - 0.5);
    const box = $('#glQuizBox'); box.hidden = false;
    box.innerHTML = `<p class="glq-k">Which term means this?</p><p class="glq-d">${esc(pick.d.replace(new RegExp(pick.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '…'))}</p>
      <div class="glq-o">${opts.map(o => `<button type="button" class="glq-b" data-ok="${o.t === pick.t ? 1 : 0}">${esc(o.t)}</button>`).join('')}</div><p class="glq-r" aria-live="polite"></p>`;
    box.querySelectorAll('.glq-b').forEach(b => b.onclick = () => {
      if (box.dataset.done === '1') return; box.dataset.done = '1'; asked++;
      const ok = b.dataset.ok === '1'; if (ok) right++;
      box.querySelectorAll('.glq-b').forEach(x => { x.disabled = true; if (x.dataset.ok === '1') x.classList.add('ok'); });
      if (!ok) b.classList.add('bad');
      box.querySelector('.glq-r').innerHTML = `<span>${ok ? 'Right.' : `Not quite: it’s <b>${esc(pick.t)}</b>.`}</span><button type="button" class="btn-ghost" id="glNext">Next question</button>`;
      $('#glScore').textContent = `${right} of ${asked} right`;
      $('#glNext').onclick = () => { box.dataset.done = ''; ask(); }; $('#glNext').focus();
    });
    box.dataset.done = ''; box.querySelector('.glq-b').focus();
  };
  $('#glQuiz').onclick = () => { track('glossary-quiz'); ask(); };
  $('#glRand').onclick = () => {
    const all = pool(); if (!all.length) return;
    const pick = all[Math.floor(Math.random() * all.length)];
    if (q) { q = ''; $('#glQ').value = ''; draw(); }
    const t = document.getElementById('t-' + pick.t.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    if (t) { main.querySelectorAll('.gl-hit').forEach(x => x.classList.remove('gl-hit')); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('gl-hit'); }
  };
  // Split the plain text on matches, escape each piece, then wrap the matches (so "S&P" can't become "S&<mark>a</mark>mp;P")
  const hl = (s, needle) => { if (!needle) return esc(s); const re = new RegExp('(' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'); return String(s).split(re).map((x, i) => i % 2 ? `<mark>${esc(x)}</mark>` : esc(x)).join(''); };
  const draw = () => {
    const needle = q.trim();
    const html = cats.filter(c => !cat || c === cat).map(c => {
      const rows = GLOSSARY[c].filter(([t, d]) => !needle || (t + ' ' + d).toLowerCase().includes(needle.toLowerCase()));
      if (!rows.length) return '';
      return `<section class="gl-cat pnl"><h2 class="sec">${esc(c)}</h2><dl class="gl">${rows.map(([t, d]) => `<dt id="t-${esc(t.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${hl(t, needle)}</dt><dd>${hl(d, needle)}</dd>`).join('')}</dl></section>`;
    }).join('');
    $('#glList').innerHTML = html || `<p class="empty">No terms match “${esc(needle)}”. Try a shorter word.</p>`;
  };
  { const pq = new URLSearchParams(location.search).get('q'); if (pq) { q = pq; $('#glQ').value = pq; } }
  $('#glQ').addEventListener('input', e => { q = e.target.value; draw(); });
  main.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = b.dataset.c; main.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  draw();
  if (location.hash) setTimeout(() => { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('gl-hit'); } }, 80);
};

// ---------- Privacy policy and terms ----------
const LEGAL_UPDATED = 'November 2, 2026';
const CONTACT = 'sinlex46@gmail.com';
PAGES.privacy = () => {
  document.title = 'Privacy | The Open One';
  layout(`<article class="legal">
    <h1 class="page-h">Privacy policy</h1>
    <p class="page-intro">Last updated ${LEGAL_UPDATED}. This explains what The Open One stores about you, why, and how to have it removed.</p>
    <h2 class="sec">What we store</h2>
    <ul>
      <li><b>Your account:</b> your email address and the username you choose. If you sign in with Google, Google shares your name, email address and profile picture with us. We never see your Google password.</li>
      <li><b>Your setup:</b> the answers you give when you set up your briefing (markets, sessions, strategy, alerts), so the site can show what matters to you.</li>
      <li><b>Your profile:</b> the display name, bio and photo you add, and the badges you choose to show.</li>
      <li><b>Usage for badges and limits:</b> which days you visit and the earliest time you visit each day, and how many breakdowns you use each day.</li>
      <li><b>Your plan:</b> which plan you have and whether it came from a lifetime code or a subscription.</li>
      <li><b>Reports you send:</b> if you use “Report a mistake”, the message you write and the headline it’s about.</li>
    </ul>
    <h2 class="sec">What we don’t do</h2>
    <ul>
      <li>We don’t sell your information or share it with advertisers.</li>
      <li>We don’t use advertising or tracking cookies.</li>
      <li>We never see or store card numbers. Payments, if they’re switched on, are handled entirely by Stripe.</li>
    </ul>
    <h2 class="sec">Services we use</h2>
    <ul>
      <li><b>Supabase</b> stores your account and the information above.</li>
      <li><b>Vercel</b> hosts the website.</li>
      <li><b>Google</b> handles “Continue with Google” sign-in.</li>
      <li><b>Stripe</b> handles payments and billing.</li>
      <li><b>Anthropic</b> powers the breakdowns and written briefings. Only headlines and market names are sent to it, never your account details.</li>
      <li>Market prices, charts and the calendar come from public sources (Yahoo Finance, CoinGecko, DexScreener, TradingView, ForexFactory). Your browser may load content from them.</li>
    </ul>
    <h2 class="sec">On your device</h2>
    <p>The site keeps a few settings in your browser (your sign-in session, your chosen layout and alert preferences). Clearing your browser data removes them.</p>
    <h2 class="sec">Removing your data</h2>
    <p>To delete your account and everything linked to it, email <a href="mailto:${CONTACT}">${CONTACT}</a> from the address you signed up with. It’s removed within 30 days. You can change or clear your profile and setup at any time from your account menu.</p>
    <h2 class="sec">Changes</h2>
    <p>If this policy changes, the date at the top changes too. Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
  </article>`);
};
PAGES.terms = () => {
  document.title = 'Terms | The Open One';
  layout(`<article class="legal">
    <h1 class="page-h">Terms of use</h1>
    <p class="page-intro">Last updated ${LEGAL_UPDATED}. By using The Open One you agree to these terms.</p>
    <h2 class="sec">News and context, not advice</h2>
    <p>Everything on The Open One, including briefings, “Leans higher / lower” reads, the live read, breakdowns and the calendar, is general information and education. It isn’t financial, investment or trading advice, and it isn’t a recommendation to buy or sell anything. Trading is risky and you can lose money. Make your own decisions.</p>
    <h2 class="sec">Accuracy</h2>
    <p>Prices can be delayed, and reads can be wrong. Every call is checked afterwards, and anything right less than 60% of the time stops showing. Headlines belong to their publishers and link to them.</p>
    <h2 class="sec">Your account</h2>
    <p>Keep your sign-in details to yourself. Lifetime codes are for one person and can be cancelled if they’re shared or misused. Don’t try to break, overload or copy the site.</p>
    <h2 class="sec">Plans</h2>
    <p>Paid plans renew monthly until you cancel from the Plans page. Cancelling stops the next renewal; you keep your plan until the end of the period you paid for.</p>
    <h2 class="sec">Changes and contact</h2>
    <p>The site and these terms can change. Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>. See also the <a href="/privacy">privacy policy</a>.</p>
  </article>`);
};

// ---------- Scorecard: how the "Leans higher / lower" reads actually turned out ----------
const CALL_NAME = { NQ: 'Nasdaq futures (NQ)', BTC: 'Bitcoin', EURUSD: 'EUR/USD' };
const RES_TXT = { right: 'Right', wrong: 'Wrong', flat: 'Barely moved', pending: 'Waiting' };
function hitRate(t) { const n = t.right + t.wrong; return n ? Math.round(t.right / n * 100) : null; }
function scoreTile(label, t, sub) {
  const r = hitRate(t), n = t.right + t.wrong;
  return `<div class="sc-tile"><p class="sc-l">${esc(label)}</p><p class="sc-big">${r == null ? '—' : r + '%'}</p><p class="sc-sub">${n ? `${t.right} right, ${t.wrong} wrong` : 'Not enough graded calls yet'}${t.flat ? ` · ${t.flat} barely moved` : ''}${t.pending ? ` · ${t.pending} waiting` : ''}</p><div class="sc-bar" aria-hidden="true"><i class="up" style="width:${n ? t.right / (n + t.flat) * 100 : 0}%"></i><i class="down" style="width:${n ? t.wrong / (n + t.flat) * 100 : 0}%"></i></div>${sub ? `<p class="sc-note">${esc(sub)}</p>` : ''}</div>`;
}
function gradeCell(g) {
  if (!g || g.result === 'pending') return `<span class="gr pending">Waiting</span>`;
  const mv = g.moved != null ? `${g.moved > 0 ? '+' : g.moved < 0 ? '−' : ''}${g.unit === '$' ? '$' : ''}${num(Math.abs(g.moved), g.unit === 'pts' ? 2 : 0)}${g.unit === 'pts' ? ' pts' : g.unit === 'pips' ? ' pips' : ''}` : '';
  return `<span class="gr ${g.result}">${RES_TXT[g.result]}</span><small>${mv}</small>`;
}
PAGES.scorecard = () => {
  if (!plan.admin) { layout(plan.loaded ? `<h1 class="page-h">Page not found</h1><p class="page-intro">This page isn’t available. <a href="/">Go to Today</a></p>` : skel(3)); return; }
  layout(`<h1 class="page-h">Scorecard</h1>
    <p class="page-intro">Every “Leans higher” and “Leans lower” read in the briefing is saved the moment it’s made, with the price at that time, and checked against what price actually did an hour later. Nothing is deleted, so the misses stay here too.</p>
    <section class="block" id="scGuard"><div class="sec-row"><h2 class="sec">Accuracy check</h2></div><div id="scGuardB">${skel(2)}</div></section>
    <section class="block"><div class="sec-row"><h2 class="sec">What readers use</h2></div><div id="scUse">${skel(2)}</div></section>
    <div id="scBody">${skel(3)}</div><section class="block"><div class="sec-row"><h2 class="sec">Your day bias, by confidence</h2></div><div id="scDay">${skel(2)}</div></section><section class="block"><div class="sec-row"><h2 class="sec">Live read, every 5 minutes</h2></div><div id="scPulse">${skel(2)}</div></section><section class="block"><div class="sec-row"><h2 class="sec">Release calls</h2></div><div id="scRel">${skel(2)}</div></section><section class="block"><div class="sec-row"><h2 class="sec">Crowd vs the bot</h2></div><div id="scCrowd">${skel(2)}</div><div id="scMine"></div></section><section class="block"><div class="sec-row"><h2 class="sec">Automatic adjustments</h2></div><div id="scAdj">${skel(1)}</div></section>`);
  usageHTML().then(h => { const el = $('#scUse'); if (el) el.innerHTML = h; }).catch(() => { const el = $('#scUse'); if (el) el.innerHTML = '<p class="empty">Couldn’t load usage.</p>'; });
  fill('scRel', 'the release-call record', api('relscore', 5 * 60e3), d => {
    if (!d.ready) return `<div class="sc-empty"><p><b>Release-call tracking is being set up.</b></p></div>`;
    if (!d.total) return `<div class="sc-empty"><p><b>Tracking starts with the next big release.</b> When CPI, jobs, PPI, retail sales or a Fed decision comes out, the site’s call for NQ, Bitcoin and EUR/USD is saved with the price and graded 15 minutes later, an hour later and at the close.</p></div>`;
    const s = d.summary;
    return `<div class="sc-tiles sc3">${scoreTile('After 15 minutes', s.m15, 'The first move, often a fake-out')}${scoreTile('After 1 hour', s.hour, 'The main grade for release calls')}${scoreTile('By the close', s.close)}</div>
      <p class="sc-fine">Last ${d.days} days, ${d.total} calls. Every call is graded from the price when the site made it (the numbers often reach the site 10–20 minutes after the release), so it gets no credit for a move that happened before readers could see it. Calls before Dec 5 used the price at the release.</p>
      ${Object.keys(d.byRule).length ? `<h2 class="sec">By rule, after 1 hour</h2><div class="sc-mk">${Object.entries(d.byRule).map(([k, t]) => { const [kind, mk] = k.split('|'); return `<div class="sc-mrow"><b>${esc(kind)} → ${esc(CALL_NAME[mk] || mk)}</b><span>${hitRate(t) == null ? '—' : hitRate(t) + '%'} <small>(${t.right + t.wrong} graded)</small></span><span></span></div>`; }).join('')}</div>` : ''}
      <div class="sc-list" role="table" aria-label="Latest release calls">
        <div class="sc-row sc-rel sc-head" role="row"><span role="columnheader">Call</span><span role="columnheader">Release</span><span role="columnheader">15 min</span><span role="columnheader">1 hour</span><span role="columnheader">Close</span></div>
        ${d.calls.map(c => `<div class="sc-row sc-rel" role="row">
          <span role="cell"><span class="pill ${c.dir}"><b>${esc(c.market === 'EURUSD' ? 'EUR/USD' : c.market)}</b> ${c.dir === 'up' ? '↑ Up' : '↓ Down'}</span><small>${c.how === 'rule' ? 'Rule' : 'Followed first move'}</small></span>
          <span role="cell" class="sc-story"><b>${esc(c.title)}</b><small>${new Date(c.time).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}, ${fmtTime(c.time)} · ${esc(c.actual)}${c.forecast ? ` vs ${esc(c.forecast)}` : ''}</small></span>
          <span role="cell" class="sc-g">${gradeCell(c.m15)}</span><span role="cell" class="sc-g">${gradeCell(c.hour)}</span><span role="cell" class="sc-g">${gradeCell(c.close)}</span></div>`).join('')}
      </div>${stamp(d)}`;
  });
  fill('scCrowd', 'the crowd vs the bot record', api('crowd', 5 * 60e3), d => {
    if (!d.ready) return `<div class="sc-empty"><p><b>Crowd calls are being set up.</b></p></div>`;
    const intro = `<p class="sc-fine">Before each big US or euro-area release, readers call where NQ, Bitcoin or EUR/USD will be an hour after the number. The crowd’s call is the majority (${d.min}+ calls; a tie is no call). The site makes its call after the number is out, so it has more to go on. Everyone is graded the same way: from the price at the release to an hour later. The head-to-head only counts releases where both made a call.</p>`;
    if (!d.rows.length) return `<div class="sc-empty"><p><b>The first matchup is the next big release.</b> Open it in the calendar or the release room and make your call before the number comes out.</p></div>${intro}`;
    const cell = (dir, res, extra) => dir ? `<span class="pill ${dir}">${cwDir(dir)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}${res ? `<small><span class="gr ${res}">${RES_TXT[res]}</span></small>` : ''}` : '<span class="faint">No call</span>';
    return `<div class="sc-tiles sc3">${scoreTile('Readers (majority)', d.both.crowd, 'Called before the number')}${scoreTile('The site', d.both.site, 'Called after the number')}${scoreTile('Every reader call', d.votes, 'Each reader on their own')}</div>${intro}
      <div class="sc-list" role="table" aria-label="Latest matchups">
        <div class="sc-row sc-cw sc-head" role="row"><span role="columnheader">Release</span><span role="columnheader">Readers</span><span role="columnheader">The site</span><span role="columnheader">After 1 hour</span></div>
        ${d.rows.map(x => `<div class="sc-row sc-cw" role="row">
          <span role="cell" class="sc-story"><b>${esc(x.title)}</b><small>${esc(CW_NAME[x.market] || x.market)} · ${new Date(x.time).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}, ${fmtTime(x.time)}</small></span>
          <span role="cell">${x.crowd.dir ? cell(x.crowd.dir, x.crowdResult, `${x.crowd.share}% of ${x.crowd.n}`) : `<span class="faint">${x.crowd.why === 'tie' ? 'Split' : `${x.crowd.n} call${x.crowd.n === 1 ? '' : 's'}`}</span>`}</span>
          <span role="cell">${cell(x.bot && x.bot.dir, x.botResult)}</span>
          <span role="cell" class="sc-g">${x.result === 'pending' ? '<span class="gr pending">Waiting</span>' : x.moved != null ? `<small>${esc(CW_NAME[x.market])} ${rhymeMove(x.moved, x.unit)}</small>` : ''}</span></div>`).join('')}
      </div>${stamp(d)}`;
  });
  if (signedIn()) fill('scMine', 'your calls', postAI('crowdme', {}), d => {
    const t = d.tally, n = t.right + t.wrong;
    if (!d.rows.length) return `<p class="sc-fine"><b>Your calls:</b> none yet. Make one on the next big release.</p>`;
    return `<h2 class="sec">Your calls</h2><div class="sc-tiles sc3">${scoreTile('Your record', t, n ? '' : 'Graded an hour after each release')}</div>
      <div class="sc-mk">${d.rows.slice(0, 12).map(x => `<div class="sc-mrow"><b>${esc(x.title)}</b><span><span class="pill ${x.dir}">${esc(CW_NAME[x.market] || x.market)} ${cwDir(x.dir)}</span> <span class="gr ${x.result}">${RES_TXT[x.result]}</span></span><span class="faint small">${new Date(x.time).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}</span></div>`).join('')}</div>`;
  });
  fill('scAdj', 'the automatic adjustments', api('adjust', 5 * 60e3), d => {
    const items = d.list || [], watch = d.watching || [];
    return `<p class="sc-fine">The site changes its own calls when the record says so. A release rule that’s right under 40% of the time (6+ graded calls) is paused, and the site follows the market’s first real move instead. A market whose high or medium confidence is right under half the time (40+ graded Live reads, or 12+ day biases) has its confidence capped one level. Every change lifts by itself once the numbers recover, and paused rules keep being graded so they can come back.</p>
      ${items.length ? `<div class="adj-list">${items.map(x => `<div class="adj-i"><span class="adj-a">${esc(x.area)}</span><b>${esc(x.what)}</b><p>${esc(x.why)}</p></div>`).join('')}</div>` : `<div class="sc-empty"><p><b>No adjustments right now.</b> Nothing has enough graded results that are bad enough to change.</p></div>`}
      ${watch.length ? `<p class="sc-fine"><b>Being watched:</b> ${watch.slice(0, 6).map(x => `${esc(x.what)} (${esc(x.why)})`).join(' · ')}</p>` : ''}${stamp(d)}`;
  });
  fill('scDay', 'the session bias record', api('dayscore', 5 * 60e3), d => {
    if (!d.ready) return `<div class="sc-empty"><p><b>Session bias tracking is being set up.</b></p></div>`;
    const graded = d.summary.right + d.summary.wrong + d.summary.flat;
    const intro = `<p class="sc-fine">The day lean (“Leans higher / lower”) for NQ, Bitcoin and EUR/USD is saved once a day at 9:30 AM New York, with its confidence, and graded at the 4 PM close.${graded < 10 ? ' It needs a couple of weeks of trading days before these numbers mean much.' : ''}</p>`;
    if (!d.total) return `<div class="sc-empty"><p><b>Tracking starts at the next 9:30 AM New York open.</b> Each market’s session bias gets saved with its confidence and checked at the 4 PM close.</p></div>`;
    return `<div class="sc-tiles sc4">${scoreTile('All days', d.summary)}${scoreTile('High confidence', d.byConf.high)}${scoreTile('Medium confidence', d.byConf.medium)}${scoreTile('Low confidence', d.byConf.low)}</div>${intro}
      <div class="sc-list" role="table" aria-label="Recent session biases">
        <div class="sc-row sc-day sc-head" role="row"><span role="columnheader">Day</span><span role="columnheader">Bias</span><span role="columnheader">Confidence</span><span role="columnheader">At the close</span></div>
        ${d.days.map(x => `<div class="sc-row sc-day" role="row"><span role="cell">${new Date(x.day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })}</span><span role="cell"><span class="pill ${x.call}"><b>${esc(x.market === 'EURUSD' ? 'EUR/USD' : x.market)}</b> ${x.call === 'up' ? '↑ Up' : '↓ Down'}</span></span><span role="cell" class="sc-cf ${esc(x.conf)}">${esc(x.conf.charAt(0).toUpperCase() + x.conf.slice(1))}</span><span role="cell" class="sc-g">${gradeCell(x.close)}</span></div>`).join('')}
      </div>${stamp(d)}`;
  });
  fill('scPulse', 'the live read score', api('pulsescore', 5 * 60e3), d => {
    if (!d.ready || !d.total) return `<div class="sc-empty"><p><b>No live reads graded yet.</b> Each “Leaning up” or “Leaning down” read is checked one hour later.</p></div>`;
    return `<div class="sc-tiles sc4">${scoreTile('All leans', d.summary)}${scoreTile('High confidence', d.byConf.high, 'News and price strongly agree')}${scoreTile('Medium confidence', d.byConf.medium)}${scoreTile('Low confidence', d.byConf.low)}</div>
      <p class="sc-fine">Last ${d.days} days, ${d.total} leans readers saw, each checked one hour later. A lean that holds across back-to-back reads counts once. “No clear lean” and paused leans aren’t counted here. Confidence only means something if high beats medium and medium beats low.</p>
      ${Object.keys(d.byMarket).length ? `<div class="sc-mk">${Object.entries(d.byMarket).map(([k, t]) => `<div class="sc-mrow"><b>${esc(CALL_NAME[k] || k)}</b><span>1 hour: ${hitRate(t) == null ? '—' : hitRate(t) + '%'} <small>(${t.right + t.wrong} graded)</small></span><span></span></div>`).join('')}</div>` : ''}`;
  });
  fill('scGuardB', 'the accuracy check', api('guard', 5 * 60e3), d => {
    // one decimal near the 60% bar, so 59.7% never shows as "60%" next to "Paused"
    const pct = x => { const v = x.rate * 100; return `${Math.abs(v - 60) < 1 ? v.toFixed(1) : Math.round(v)}%`; };
    return `<p class="sc-fine">Every kind of call is checked against a ${Math.round(d.rule.rate * 100)}% bar over the last ${d.rule.days} days. Live read leans only show for a market once they’ve cleared it (${d.rule.min}+ graded). Below it they’re hidden but still tracked, and they come back on their own when the numbers do.</p>
      <div class="sc-mk">${d.checks.map(c => `<div class="sc-mrow"><b>${esc(String(c.area).replace(/\bcalls\b/i, 'leans'))} · ${esc(c.market)}</b><span>${c.n ? `${pct(c)} <small>(${c.right} of ${c.n})</small>` : '<small>Nothing graded yet</small>'}</span>${c.ok ? `<span class="up">${c.area === 'Live read' ? 'Shown' : 'OK'}</span>` : c.n < d.rule.min ? `<span class="faint">${c.area === 'Live read' ? 'Hidden' : 'Off'}: needs ${d.rule.min} graded</span>` : `<span class="down">${c.area === 'Live read' ? 'Paused' : 'Under 60%'}</span>`}</div>`).join('')}</div>${stamp(d)}`;
  });
  fill('scBody', 'the scorecard', api('calls', 5 * 60e3), d => {
    if (!d.ready) return `<div class="sc-empty"><p><b>The scorecard is being set up.</b> Calls will start showing here once tracking is switched on.</p></div>`;
    if (!d.total) return `<div class="sc-empty"><p><b>New record started November 2.</b> The call rules were improved: no calls against the last hour of price, fresh stories only, graded at the close. Earlier calls came from the old rules and no longer count. New calls show up here as they are graded.</p></div>`;
    const s = d.summary;
    return `<div class="sc-tiles sc3">${scoreTile('Right after 1 hour', s.hour, 'How the story calls are graded')}</div>
      <p class="sc-fine">Last ${d.days} days, ${d.total} calls. “Barely moved” means price moved less than a normal hourly wiggle (0.1% for NQ, 0.3% for Bitcoin, 0.05% for EUR/USD), so it isn’t counted either way. Calls made while a market is closed are checked from when it reopens.</p>
      ${d.byMarket.length > 1 ? `<h2 class="sec">By market</h2><div class="sc-mk">${d.byMarket.map(b => `<div class="sc-mrow"><b>${esc(CALL_NAME[b.market] || b.market)}</b><span>1 hour: ${hitRate(b.hour) == null ? '—' : hitRate(b.hour) + '%'} <small>(${b.hour.right + b.hour.wrong} graded)</small></span><span></span></div>`).join('')}</div>` : ''}
      <h2 class="sec">Latest calls</h2>
      <div class="sc-list" role="table" aria-label="Latest calls">
        <div class="sc-row sc-head" role="row"><span role="columnheader">Call</span><span role="columnheader">Story</span><span role="columnheader">After 1 hour</span></div>
        ${d.calls.map(c => `<div class="sc-row" role="row">
          <span role="cell"><span class="pill ${c.dir}"><b>${esc(c.market === 'EURUSD' ? 'EUR/USD' : c.market)}</b> ${c.dir === 'up' ? '↗ Leans higher' : '↘ Leans lower'}</span><small>${new Date(c.time).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}, ${fmtTime(c.time)}${c.price != null ? ` · at ${num(c.price, c.market === 'EURUSD' ? 4 : c.market === 'BTC' ? 0 : 2)}` : ''}</small></span>
          <span role="cell" class="sc-story"><a href="${esc(safeUrl(c.link))}" target="_blank" rel="noopener">${esc(c.headline)}</a><small>${esc(c.source || '')}${c.outlets > 1 ? ` and ${c.outlets - 1} more` : ' · one outlet'}</small></span>
          <span role="cell" class="sc-g">${gradeCell(c.hour)}</span></div>`).join('')}
      </div>${stamp(d)}`;
  });
};

// ---------- AI read (one click per story) and the Plans page ----------
const AIR_KEYS = { futures: 'NQ', stocks: 'ES', options: 'ES', crypto: 'BTC', memes: 'SOL', forex: 'EURUSD' };
const airMarkets = () => { const k = [...new Set(myMarkets().map(m => AIR_KEYS[m]).filter(Boolean))]; return (k.length ? k : ['NQ']).slice(0, 3); };
const SPARK = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 0l1.6 5.1L15 6.6l-4.4 2.9L11.9 15 8 11.6 4.1 15l1.3-5.5L1 6.6l5.4-1.5z"/></svg>';
function airBtn(headline, inline = false) {
  return `${inline ? '' : '<div class="air-row">'}<button type="button" class="ai-btn" data-air="${esc(headline)}" aria-expanded="false">${SPARK}Breakdown</button>${inline ? '' : '</div>'}`;
}
const PLAN_NAME = { free: 'Free', plus: 'Plus', pro: 'Pro' };
// Flip to true when Plus and Pro go on sale (the server checks this too)
const PAYMENTS_OPEN = false;
function upsellHTML(why, msg) {
  if (why === 'signin') return `<p class="air-up">Sign in to use breakdowns. Everyone gets 3 free a day. <a href="/plans">See plans</a></p>`;
  if (why === 'limit') return `<p class="air-up">${esc(msg)} ${plan.tier === 'pro' || !PAYMENTS_OPEN ? '' : `<a href="/plans">Upgrade for more</a>`}</p>`;
  if (why === 'tier') return `<p class="air-up">${esc(msg)} <a href="/plans">See plans</a></p>`;
  return `<p class="air-up">${esc(msg || 'Something went wrong. Try again in a minute.')}</p>`;
}
async function postAI(fn, body) {
  const tok = await authToken();
  const r = await fetch('/api/data?fn=' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.why = j.why || (r.status === 401 ? 'signin' : ''); throw e; }
  return j;
}
// ---------- AI chat ("Ask the market"): Pro and admins. Answers come only from what the site knows right now ----------
const canChat = () => plan.tier === 'pro' || !!plan.admin;
const CHATS = (() => { try { return JSON.parse(sessionStorage.getItem('chats') || '{}'); } catch { return {}; } })();
const saveChats = () => { try { sessionStorage.setItem('chats', JSON.stringify(CHATS)); } catch {} };
const CHAT_START = {
  general: ['What’s moving my markets today?', 'What’s the biggest risk today?', 'Explain today’s bias in simple words'],
  news: ['What matters most in today’s news?', 'Which headline could move my market next?', 'What can I ignore today?'],
  stories: ['Which story is moving markets most?', 'Which stories are fading?', 'What should I watch next?'],
  story: ['What’s the latest in this story?', 'How has the market reacted so far?', 'What would make this bigger?'],
  headline: ['Why does this matter?', 'Which markets does this hit?', 'Has news like this moved markets before?']
};
function chatMsgHTML(m) {
  if (m.role === 'user') return `<div class="cm me"><p>${esc(m.content)}</p></div>`;
  const lines = String(m.content).split('\n'); let html = '', list = [];
  const flush = () => { if (list.length) { html += `<ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; list = []; } };
  lines.forEach(l => { if (/^- /.test(l)) list.push(l.slice(2)); else { flush(); if (l.trim()) html += `<p>${esc(l)}</p>`; } });
  flush();
  return `<div class="cm ai">${html}${srcHTML(m.sources)}</div>`;
}
function chatInner(key, kind) {
  if (!signedIn()) return `<p class="air-up">Sign in to ask questions. <a href="/plans">See plans</a></p>`;
  if (!canChat()) return `<p class="air-up">Ask follow-up questions in plain English with Pro. <a href="/plans">See plans</a></p>`;
  const msgs = CHATS[key] || [];
  return `<div class="chat-log" aria-live="polite">${msgs.map(chatMsgHTML).join('') || `<div class="chat-start">${(CHAT_START[kind] || CHAT_START.general).map(q => `<button type="button" class="chip" data-chatq="${esc(q)}">${esc(q)}</button>`).join('')}</div>`}</div>
    <form class="chat-f"><label class="sr-only" for="ci-${esc(key)}">Your question</label><input id="ci-${esc(key)}" name="q" autocomplete="off" maxlength="500" placeholder="Ask about ${kind === 'story' ? 'this story' : kind === 'headline' ? 'this headline' : kind === 'news' ? 'today’s news' : kind === 'stories' ? 'these stories' : 'the markets today'}…"><button class="btn-primary" type="submit">Ask</button></form>
    <p class="chat-fine">Answers use the site’s live prices and headlines, plus major news outlets for the background. Not financial advice.${msgs.length ? ' <button type="button" class="linkbtn" data-chatclear>Start over</button>' : ''}</p>`;
}
function chatHTML(key, kind, opts = {}) {
  return `<div class="chat" data-chat="${esc(key)}" data-kind="${kind}" data-id="${esc(opts.id || '')}" data-head="${esc(opts.headline || '')}">${chatInner(key, kind)}</div>`;
}
function chatPaint(box) { box.innerHTML = chatInner(box.dataset.chat, box.dataset.kind); const log = box.querySelector('.chat-log'); if (log) log.scrollTop = log.scrollHeight; }
async function chatSend(box, text) {
  text = String(text || '').trim(); if (!text || box.dataset.busy) return;
  const key = box.dataset.chat, msgs = CHATS[key] = CHATS[key] || [];
  msgs.push({ role: 'user', content: text.slice(0, 500) }); box.dataset.busy = 1; chatPaint(box);
  const log = box.querySelector('.chat-log'); if (log) { log.insertAdjacentHTML('beforeend', '<div class="cm ai typing"><p>Thinking…</p></div>'); log.scrollTop = log.scrollHeight; }
  try {
    const x = await postAI('chat', { kind: box.dataset.kind, id: box.dataset.id, headline: box.dataset.head, q: profileQuery(), messages: msgs.slice(-10).map(m => ({ role: m.role, content: m.content })) });
    msgs.push({ role: 'assistant', content: x.reply, sources: (x.sources || []).slice(0, 3) }); if (x.tier !== 'admin') plan.used = x.used;
  } catch (err) { msgs.pop(); delete box.dataset.busy; chatPaint(box); box.querySelector('.chat-fine')?.insertAdjacentHTML('afterbegin', `<span class="cw-err">${esc(err.message)}</span> `); return; }
  delete box.dataset.busy; saveChats(); chatPaint(box); box.querySelector('input')?.focus();
}
document.addEventListener('submit', e => { const f = e.target.closest && e.target.closest('.chat-f'); if (!f) return; e.preventDefault(); const box = f.closest('[data-chat]'); chatSend(box, f.q.value); });
document.addEventListener('click', e => {
  const q = e.target.closest && e.target.closest('[data-chatq]'); if (q) { chatSend(q.closest('[data-chat]'), q.dataset.chatq); return; }
  const c = e.target.closest && e.target.closest('[data-chatclear]'); if (c) { const box = c.closest('[data-chat]'); delete CHATS[box.dataset.chat]; saveChats(); chatPaint(box); }
});
// The "Ask the market" button, bottom right on every page
function mountChatFab() {
  if (document.getElementById('chatFab')) return;
  const fab = document.createElement('button'); fab.id = 'chatFab'; fab.type = 'button'; fab.className = 'chat-fab'; fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-controls', 'chatPanel');
  fab.innerHTML = `${SPARK}<span>Ask the market</span>`; fab.title = 'Ask the market';
  const panel = document.createElement('section'); panel.id = 'chatPanel'; panel.className = 'chat-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Ask the market');
  const tools = document.querySelector('.mast-tools');
  if (tools) tools.insertBefore(fab, tools.firstChild); else document.body.append(fab);
  document.body.append(panel);
  // the panel drops down from the header, under the button
  const place = () => { const r = fab.getBoundingClientRect(); panel.style.top = Math.round(r.bottom + 8) + 'px'; panel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px'; };
  window.addEventListener('resize', () => { if (!panel.hidden) place(); });
  const open = (on) => { panel.hidden = !on; fab.setAttribute('aria-expanded', String(on)); if (on) { place(); panel.innerHTML = `<div class="chat-ph"><b>${SPARK}Ask the market</b><button type="button" class="linkbtn" data-chatclose aria-label="Close">✕</button></div>${chatHTML('general', 'general')}`; panel.querySelector('input')?.focus(); } };
  fab.onclick = () => { if (panel.hidden) track('ask'); open(panel.hidden); };
  panel.addEventListener('click', e => { if (e.target.closest('[data-chatclose]')) open(false); });
  document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && !fab.contains(e.target) && e.target.isConnected) open(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) open(false); });
  const show = () => { fab.hidden = !signedIn(); if (fab.hidden) open(false); };
  show(); window.addEventListener('open:plan', show); window.addEventListener('open:user', show);
}
// AI read on the whole News section, or on all the developing stories, plus a chat about them
const STAGE_TXT = { 'just starting': 'Just starting', building: 'Building', peaking: 'At its peak', fading: 'Fading', over: 'Mostly over' };
const thByTitle = t => { const n = String(t || '').toLowerCase().trim(); return (TH.list || []).find(x => x.title.toLowerCase().trim() === n) || (TH.list || []).find(x => n && (x.title.toLowerCase().includes(n) || n.includes(x.title.toLowerCase()))) || null; };
function sectionAIHTML(x) {
  const items = x.kind === 'news'
    ? (x.top || []).map(t => `<li>${t.link ? `<a class="sai-st" href="${esc(safeUrl(t.link))}" target="_blank" rel="noopener">${esc(t.headline)}</a>` : `<b>${esc(t.headline)}</b>`}${t.source ? `<small class="sai-src">${esc(t.source)}</small>` : ''}<span>${esc(t.why)}</span></li>`).join('')
    : (x.stories || []).map(t => { const th = thByTitle(t.title), lt = th && th.latest, stage = t.stage ? STAGE_TXT[t.stage] || t.stage : '';
      // Dec 13: the story is the link (its latest article); the outlet sits under it
      const head = lt && lt.link ? `<a class="sai-st" href="${esc(safeUrl(lt.link))}" target="_blank" rel="noopener">${esc(t.title)}</a>` : th ? `<button type="button" class="sai-st" data-th="${esc(th.id)}">${esc(t.title)}</button>` : `<b>${esc(t.title)}</b>`;
      const under = [lt && (lt.linkSource || lt.source) ? esc(lt.linkSource || lt.source) : '', stage ? esc(stage) : ''].filter(Boolean).join(' · ');
      const src = under || th ? `<small class="sai-src">${under}${th && lt && lt.link ? `${under ? ' · ' : ''}<button type="button" class="linkbtn" data-th="${esc(th.id)}">Full story</button>` : ''}</small>` : '';
      return `<li>${head}${src}<span>${esc(t.why)}</span></li>`; }).join('');
  return `<div class="air-head">${SPARK}<b>Breakdown</b><span>${x.tier === 'admin' ? 'Admin' : `${x.used} of ${x.limit} used today`}</span></div>
    ${x.summary ? `<p class="sai-now">${esc(x.summary)}</p>` : ''}
    ${items ? `<p class="hist-cap">${x.kind === 'news' ? 'What matters most' : 'The stories'}</p><ul class="sec-ai-l">${items}</ul>` : ''}
    ${x.ignore ? `<p class="sai-stage"><b>Probably safe to ignore:</b> ${esc(x.ignore)}</p>` : ''}
    ${x.watch && x.watch.length ? `<p class="hist-cap">What to watch next</p><ul class="sai-watch">${x.watch.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <p class="hist-cap">Ask about ${x.kind === 'news' ? 'the news' : 'these stories'}</p>${chatHTML('sec:' + x.kind, x.kind)}`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-secai]'); if (!b) return;
  e.preventDefault();
  const out = (b.closest('section') || b.parentElement).querySelector('.sec-ai-out'); if (!out) return;
  if (out.classList.contains('air-box')) { out.className = 'sec-ai-out'; out.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; }
  out.className = 'sec-ai-out air-box'; b.setAttribute('aria-expanded', 'true');
  if (!signedIn()) { out.innerHTML = upsellHTML('signin'); return; }
  out.innerHTML = `<div class="air-head">${SPARK}<b>Breakdown</b><span class="ld-in">${LD_SPIN}Reading ${b.dataset.secai === 'news' ? 'today’s news' : 'the stories'}…</span></div><div class="ld-bar" aria-hidden="true"><i></i></div>${skel(3, '')}`;
  b.disabled = true;
  try { const x = await postAI('sectionai', { kind: b.dataset.secai, q: profileQuery() }); if (x.tier !== 'admin') plan.used = x.used; out.innerHTML = sectionAIHTML(x); }
  catch (err) { out.innerHTML = upsellHTML(err.why, err.message); }
  b.disabled = false;
});
// where the AI looked things up (shown under any read that searched the web)
function srcHTML(list) {
  const l = (list || []).filter(x => x && /^https?:\/\//.test(x.url)).slice(0, 4);
  if (!l.length) return '';
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  // Dec 13: each source is its story: the headline is the link, the outlet sits under it
  return `<p class="hist-cap air-src-h">Sources</p><ul class="air-srcs">${l.map(x => `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.title || host(x.url))}</a><small>${esc(host(x.url))}</small></li>`).join('')}</ul>`;
}
function airResultHTML(x, headline) {
  const rows = x.reads.map(r => `<div class="air-r"><span class="pill ${r.dir === 'up' ? 'up' : r.dir === 'down' ? 'down' : ''}"><b>${esc(r.label)}</b> ${DIR_TXT[r.dir] || '↕ No direction'}${r.dir === 'up' || r.dir === 'down' ? riskTag(r.conf === 'high' ? 'low' : 'high') : ''}</span><p>${esc(r.why)}</p></div>`).join('');
  const deep = plan.tier === 'pro' ? `<button type="button" class="linkbtn air-deep" data-deep="${esc(headline)}">Deep dive</button>` : `<a class="linkbtn air-deep-up" href="/plans">Deep dive is part of Pro${PAYMENTS_OPEN ? '' : ' (coming soon)'}</a>`;
  return `<div class="air-head">${SPARK}<b>Breakdown</b><span>${x.used} of ${x.limit} used today</span></div>${x.what ? `<p class="hist-cap">What’s going on</p><p class="sai-now">${esc(x.what)}</p><p class="hist-cap">What it means for your markets</p>` : ''}${rows}${x.take ? `<p class="air-take">${esc(x.take)}</p>` : ''}${srcHTML(x.sources)}<p class="hist-cap">Ask a follow-up</p>${chatHTML('h:' + headline.slice(0, 120), 'headline', { headline })}<div class="air-foot">${deep}<span>A lean, not a promise. Not financial advice.</span></div><div class="air-deepbox" hidden></div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-air]');
  if (b) {
    e.preventDefault(); track('ai-read');
    const host = b.closest('.air-row') || b.closest('.nr-meta') || b.parentElement;
    let box = host.nextElementSibling && host.nextElementSibling.classList.contains('air-box') ? host.nextElementSibling : null;
    if (box) { box.remove(); b.setAttribute('aria-expanded', 'false'); return; }
    box = document.createElement('div'); box.className = 'air-box'; host.after(box); b.setAttribute('aria-expanded', 'true');
    if (!signedIn()) { box.innerHTML = upsellHTML('signin'); return; }
    box.innerHTML = `<div class="air-head">${SPARK}<b>Breakdown</b><span class="ld-in">${LD_SPIN}Reading the story…</span></div><div class="ld-bar" aria-hidden="true"><i></i></div>${skel(2, '')}`;
    try { const x = await postAI('airead', { headline: b.dataset.air, markets: airMarkets() }); plan.used = x.used; box.innerHTML = airResultHTML(x, b.dataset.air); }
    catch (err) { box.innerHTML = upsellHTML(err.why, err.message); }
    return;
  }
  const d = e.target.closest && e.target.closest('[data-deep]');
  if (d) {
    const dbox = d.closest('.air-box').querySelector('.air-deepbox'); if (!dbox) return;
    if (!dbox.hidden) { dbox.hidden = true; return; }
    dbox.hidden = false; dbox.innerHTML = skel(3, 'Writing the deep dive…');
    try {
      const x = await postAI('aideep', { headline: d.dataset.deep, markets: airMarkets(), p: (profileQuery().match(/(?:^|&)p=([^&]*)/) || [])[1] ? decodeURIComponent(profileQuery().match(/(?:^|&)p=([^&]*)/)[1]) : '' });
      dbox.innerHTML = `<dl class="air-dl">${x.what ? `<dt>What’s going on</dt><dd>${esc(x.what)}</dd>` : ''}<dt>If it plays out bullish</dt><dd>${esc(x.bull)}</dd><dt>If it plays out bearish</dt><dd>${esc(x.bear)}</dd><dt>What would change the read</dt><dd>${esc(x.flip)}</dd>${x.watch.length ? `<dt>Watch next</dt><dd><ul>${x.watch.map(w => `<li>${esc(w)}</li>`).join('')}</ul></dd>` : ''}${x.fit ? `<dt>For your strategies</dt><dd>${esc(x.fit)}</dd>` : ''}</dl>${srcHTML(x.sources)}`;
    } catch (err) { dbox.innerHTML = upsellHTML(err.why, err.message); }
  }
});

const TIERS = [
  { id: 'free', name: 'Free', price: '$0', per: '', tag: 'Everything you use today', feats: ['All news, the Calendar, earnings and “Trade the news?”', 'Briefing calls from the site’s own rules, plus market reactions', 'Live read every minute', '3 breakdowns a day when you’re signed in'] },
  { id: 'plus', name: 'Plus', price: '$10', per: '/ month', tag: 'Breakdowns on the stories that matter', feats: ['Everything in Free', 'A breakdown of any story: 40 a day', 'Your briefing’s “Unclear” calls filled in automatically', 'A written morning brief and “Explain this” on every story'] },
  { id: 'pro', name: 'Pro', price: '$30', per: '/ month', tag: 'The full desk', feats: ['Everything in Plus', '250 breakdowns a day', 'Deep dive on any story: both scenarios, what would flip it, what to watch, how it fits your strategies', 'A written “What’s next” outlook and game plan for your strategies', 'Full theses on memecoins'] }
];
PAGES.plans = () => {
  const paid = new URLSearchParams(location.search).get('paid');
  layout(`<div class="today-head"><h1 class="page-h">Plans</h1>
    <p class="page-intro">The news, calendar and rule-based reads stay free. Plus and Pro add a breakdown of each story that tells you how your markets most likely react.${PAYMENTS_OPEN ? '' : ' Plus and Pro open soon. If you have a code, enter it below.'}</p></div>
    ${!PAYMENTS_OPEN && plan.admin ? '<p class="callout plans-ok">Sales are closed to the public. Only admins see the buy buttons, and payments are in Stripe test mode (fake cards only).</p>' : ''}
    ${paid ? '<p class="callout plans-ok">Thanks! Your payment went through. Your plan updates within a minute.</p>' : ''}
    <div id="plansNow"></div>
    <div class="plans">${TIERS.map(t => `<article class="plan-c ${t.id}" data-tier="${t.id}">
      <p class="plan-n">${t.name}${t.id === 'pro' ? '<span class="pill acc">Best value per read</span>' : ''}</p>
      <p class="plan-p"><b>${t.price}</b><span>${t.per}</span></p>
      <p class="plan-t">${esc(t.tag)}</p>
      <ul>${t.feats.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <div class="plan-cta" data-cta="${t.id}"></div></article>`).join('')}</div>
    <section class="plan-code"><h2 class="sec">Have a code?</h2><p class="small faint">Lifetime codes give Pro for good. Each code works once.</p>
      <form id="codeForm" class="code-f"><input id="codeIn" class="search" placeholder="OPEN-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" aria-label="Your code"><button class="btn-ghost" type="submit">Redeem</button></form><p class="small" id="codeMsg" role="status"></p></section>
    <section class="plan-admin" id="planAdmin" hidden></section>
    <p class="disclaim">Prices in US dollars. Cancel anytime from “Manage billing”; you keep your plan until the end of the period you paid for. Breakdowns are a lean, not a promise, and not financial advice.</p>`);
  const draw = () => {
    const now = $('#plansNow');
    if (now) now.innerHTML = signedIn() ? `<p class="plans-now">You’re on <b class="plan-badge ${plan.tier}">${PLAN_NAME[plan.tier]}${plan.lifetime ? ' · lifetime' : ''}</b>${plan.period_end && !plan.lifetime ? ` · renews ${new Date(plan.period_end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''} · ${plan.used || 0} of ${plan.limit || 3} breakdowns used today${plan.has_billing ? ' · <button class="linkbtn" id="billBtn" type="button">Manage billing</button>' : ''}</p>` : '<p class="plans-now">Sign in to pick a plan or use a code.</p>';
    main.querySelectorAll('[data-cta]').forEach(el => { const t = el.dataset.cta;
      el.innerHTML = plan.tier === t ? '<span class="plan-cur">Your plan</span>' : t === 'free' ? '' : plan.lifetime ? '<span class="plan-cur">Included in your lifetime plan</span>' : !PAYMENTS_OPEN && !plan.admin ? '<span class="plan-cur">Coming soon</span>' : `<button class="${t === 'pro' ? 'btn-primary' : 'btn-ghost'}" type="button" data-buy="${t}">${TIER_RANK_C[t] > TIER_RANK_C[plan.tier] ? 'Get ' + PLAN_NAME[t] : 'Switch to ' + PLAN_NAME[t]}</button>`; });
    main.querySelectorAll('.plan-c').forEach(c => c.classList.toggle('cur', c.dataset.tier === plan.tier));
    main.querySelectorAll('[data-buy]').forEach(btn => btn.onclick = async () => {
      if (!signedIn()) { $('#codeMsg').textContent = ''; btn.textContent = 'Sign in first'; return; }
      btn.disabled = true; btn.textContent = 'Opening checkout…';
      try { const x = await postAI('checkout', { tier: btn.dataset.buy }); location.href = x.url; } catch (e) { btn.disabled = false; btn.textContent = e.message; }
    });
    const bb = $('#billBtn'); if (bb) bb.onclick = async () => { bb.textContent = 'Opening…'; try { location.href = (await postAI('portal', {})).url; } catch (e) { bb.textContent = e.message; } };
    drawAdmin();
  };
  $('#codeForm').onsubmit = async ev => { ev.preventDefault(); const msg = $('#codeMsg'), v = $('#codeIn').value.trim(); if (!v) return;
    if (!signedIn()) { msg.textContent = 'Sign in first, then enter your code.'; return; }
    msg.textContent = 'Checking…';
    try { const r = await rpc('open_redeem', { code: v }); if (r.ok) { msg.className = 'small ok'; msg.textContent = `Done. You now have ${PLAN_NAME[r.tier]} for life.`; $('#codeIn').value = ''; cache.clear(); await loadPlan(); draw(); } else { msg.className = 'small bad'; msg.textContent = r.why; } }
    catch (e) { msg.className = 'small bad'; msg.textContent = e.message; } };
  async function drawAdmin() {
    const box = $('#planAdmin'); if (!box) return;
    if (!plan.admin) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<h2 class="sec">Lifetime codes <span class="faint small">Only you see this</span></h2>
      <form class="code-f" id="mkForm"><input class="search" id="mkNote" placeholder="Who is it for? (only you see this)" maxlength="80"><select id="mkTier" class="search"><option value="pro">Pro</option><option value="plus">Plus</option></select><button class="btn-primary" type="submit">Make a code</button></form>
      <div id="mkOut"></div><div id="codeList">${skel(2)}</div>`;
    $('#mkForm').onsubmit = async ev => { ev.preventDefault(); const out = $('#mkOut');
      try { const code = await rpc('open_make_code', { p_tier: $('#mkTier').value, p_note: $('#mkNote').value });
        out.innerHTML = `<div class="code-new"><p class="small faint">Copy it now. For safety it’s only shown once.</p><code>${esc(code)}</code><button class="btn-ghost" type="button" id="cpCode">Copy</button></div>`;
        $('#cpCode').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(code); $('#cpCode').textContent = 'Copied'; };
        $('#mkNote').value = ''; listCodes(); } catch (e) { out.innerHTML = `<p class="small bad">${esc(e.message)}</p>`; } };
    listCodes();
  }
  async function listCodes() {
    const el = $('#codeList'); if (!el) return;
    try { const rows = await rpc('open_list_codes');
      el.innerHTML = rows.length ? `<table class="t codes"><tr><th>Code</th><th>For</th><th>Plan</th><th>Status</th><th></th></tr>${rows.map(r => `<tr><td><code>…${esc(r.hint)}</code></td><td>${esc(r.note || '—')}</td><td>${PLAN_NAME[r.tier]}</td><td>${r.revoked ? '<span class="faint">Cancelled</span>' : r.used ? `Used ${new Date(r.used_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Not used yet'}</td><td>${r.revoked ? '' : `<button class="linkbtn danger" type="button" data-revoke="${r.id}">Cancel</button>`}</td></tr>`).join('')}</table>` : '<p class="small faint">No codes yet.</p>';
      el.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure? Click again'; return; } await rpc('open_revoke_code', { p_id: +b.dataset.revoke }); listCodes(); });
    } catch (e) { el.innerHTML = `<p class="small bad">${esc(e.message)}</p>`; }
  }
  draw();
  if (signedIn()) loadPlan().then(draw);
};
const TIER_RANK_C = { free: 0, plus: 1, pro: 2 };
// The plan arrives a moment after the page starts. Only redraw if it changes what's shown (a paid plan or an admin),
// and only throw away loaded data if the plan itself changed: redrawing everything made Today load twice.
let shownPlan = 'free:false';
const planKey = () => `${plan.tier}:${!!plan.admin}`;
addEventListener('open:plan', () => {
  if (!started) return;
  orderTabs();
  if (planKey() === shownPlan) return;
  // only the plan's own data (AI desks, replays) is thrown away: news, prices and the calendar are the same for
  // every plan, and clearing them made every tab load again right after the loading screen
  if (plan.tier !== shownPlan.split(':')[0]) { [...cache.keys()].filter(k => /^(desk|brief|explain|memedesk|recap)\b/.test(k)).forEach(k => cache.delete(k)); route(); preloadEverything(); return; }
  route();
});

// Today: keep the right column in view while the (longer) left column scrolls
// Dec 6: both columns are sticky, so whichever is shorter follows the page instead of leaving an empty stretch
function stickRight() {
  const cols = document.querySelectorAll('.front3>.t-right, .front3>.t-left');
  if (!cols.length) return;
  const head = (document.querySelector('.mast') || { offsetHeight: 0 }).offsetHeight || 0;
  cols.forEach(c => { c.style.top = innerWidth < 981 ? '' : Math.min(head + 16, innerHeight - c.offsetHeight - 16) + 'px'; });
}
addEventListener('resize', stickRight);
setInterval(() => { if (document.visibilityState === 'visible') stickRight(); }, 1500);
// ---------- Profile & badges ----------
const ICO = {
  star: '<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/>',
  flame: '<path d="M12 2c1 3.5 5 5.6 5 10.5A5 5 0 0 1 12 22a5 5 0 0 1-5-5c0-2.7 1.6-4 2.6-5.6.3 1.6 1.1 2.6 2.4 3.1C11.4 11 10.9 6 12 2z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  crown: '<path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z"/>',
  cal: '<path d="M7 2v3M17 2v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" fill="none" stroke="currentColor" stroke-width="2"/>',
  check: '<path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  spark: '<path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/>',
  target: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.5"/>',
  shield: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">${ICO[k] || ICO.star}</svg>`;
// Each badge: how it's earned, and progress toward it
const BADGES = [
  { id: 'founder', name: 'Founder', ico: 'crown', how: 'Runs The Open One', test: s => s.admin },
  { id: 'lifetime', name: 'Lifetime member', ico: 'shield', how: 'Has a lifetime code', test: s => s.lifetime },
  { id: 'pro', name: 'Pro', ico: 'spark', how: 'On the Pro plan', test: s => s.tier === 'pro' },
  { id: 'plus', name: 'Plus', ico: 'spark', how: 'On the Plus plan', test: s => s.tier === 'plus' },
  { id: 'early', name: 'Early member', ico: 'star', how: 'Joined in 2026, before the crowd', test: s => s.joined && Date.parse(s.joined) < Date.parse('2027-01-01') },
  { id: 'setup', name: 'All set up', ico: 'check', how: 'Picked markets and strategy in setup', test: () => hasProfile() },
  { id: 'alerts', name: 'Never miss it', ico: 'bell', how: 'Turned on alerts and notifications', test: () => { try { return 'Notification' in window && Notification.permission === 'granted'; } catch { return false; } } },
  { id: 'ai1', name: 'First breakdown', ico: 'bolt', how: 'Use a breakdown once', goal: 1, val: s => s.ai_reads },
  { id: 'ai25', name: 'Breakdown regular', ico: 'bolt', how: 'Use 25 breakdowns', goal: 25, val: s => s.ai_reads },
  { id: 'ai100', name: 'Power reader', ico: 'bolt', how: 'Use 100 breakdowns', goal: 100, val: s => s.ai_reads },
  { id: 'streak3', name: 'On a roll', ico: 'flame', how: 'Open the site 3 days in a row', goal: 3, val: s => s.best_streak },
  { id: 'streak7', name: 'Full week', ico: 'flame', how: '7 days in a row', goal: 7, val: s => s.best_streak },
  { id: 'streak30', name: 'Every session', ico: 'flame', how: '30 days in a row', goal: 30, val: s => s.best_streak },
  { id: 'days10', name: 'Regular', ico: 'cal', how: 'Active on 10 different days', goal: 10, val: s => s.days_active },
  { id: 'days50', name: 'Veteran', ico: 'cal', how: 'Active on 50 different days', goal: 50, val: s => s.days_active },
  { id: 'days100', name: 'Centurion', ico: 'cal', how: 'Active on 100 different days', goal: 100, val: s => s.days_active },
];
// Personal badges, built from the answers each person gave in setup: who they are as a trader, and goals tied to their own session
const STRAT_BADGE = { ict: ['Smart money', 'Trades ICT concepts'], pa: ['Price action purist', 'Reads price, support and resistance'], sd: ['Zone trader', 'Trades supply and demand zones'], orderflow: ['Tape reader', 'Reads order flow and volume'], ind: ['Indicator tuner', 'Trades with indicators'], news: ['Headline hunter', 'Trades the news'], trend: ['Trend rider', 'Follows the trend'], momentum: ['Momentum chaser', 'Trades momentum and breakouts'], fundamentals: ['Macro mind', 'Trades central banks and fundamentals'], value: ['Value hunter', 'Buys good companies cheap'], growth: ['Growth investor', 'Backs fast-growing companies'], index: ['Index investor', 'Buys and holds index funds'], dividends: ['Dividend collector', 'Invests for dividends'], earnings: ['Earnings player', 'Trades earnings'], buy: ['Options buyer', 'Buys calls and puts'], sell: ['Premium seller', 'Sells options premium'], spreads: ['Spread builder', 'Trades option spreads'], zero: ['0DTE', 'Trades same-day options'], perps: ['Leverage pilot', 'Trades perpetual futures'], narratives: ['Sector rotator', 'Rotates between crypto sectors'], onchain: ['On-chain sleuth', 'Reads on-chain data'], launches: ['Launch sniper', 'Catches new launches early'], trending: ['Trend surfer', 'Rides trending coins'], wallets: ['Wallet tracker', 'Copies smart wallets'], hold: ['Diamond hands', 'Holds for the long run'], swing: ['Chart swinger', 'Swing trades the charts'] };
const HOLD_BADGE = { scalp: ['Scalper', 'In and out in minutes'], minutes: ['Quick flipper', 'Flips in minutes'], day: ['Day trader', 'Flat by the close'], swing: ['Swing trader', 'Holds for days to weeks'], position: ['Position trader', 'Holds for weeks to months'], invest: ['Long game', 'Invests for years'], hold: ['Long game', 'Holds for months or longer'] };
const SESS_BADGE = { premarket: ['Early riser', 'Watches the hours before the US open'], nyopen: ['Opening bell', 'Trades the New York open'], midday: ['Midday trader', 'Trades the middle of the day'], nyclose: ['Closing bell', 'Trades into the close'], evening: ['After hours', 'Watches the evening'], asia: ['Night owl', 'Trades the Asia session'], london: ['London early bird', 'Trades the London open'], weekend: ['Weekend warrior', 'Watches the weekends'] };
function personalBadges() {
  const a = me.answers || {}, out = [], seen = new Set();
  const add = (id, name, how, ico) => { if (seen.has(name)) return; seen.add(name); out.push({ id, name, how, ico, test: () => true, personal: true }); };
  const mk = (a.markets || []).filter(m => m !== 'learning');
  mk.forEach(m => (a[`${m}.strategy`] || []).forEach(st => { const b = STRAT_BADGE[st]; if (b) add('st-' + st, b[0], b[1], 'target'); }));
  mk.forEach(m => (a[`${m}.hold`] || []).forEach(h => { const b = HOLD_BADGE[h]; if (b) add('hd-' + h, b[0], b[1], 'bolt'); }));
  const acct = mk.flatMap(m => a[`${m}.account`] || []);
  if (acct.includes('funded')) add('ac-funded', 'Funded trader', 'Trades a funded prop account', 'shield');
  else if (acct.includes('eval')) add('ac-eval', 'Prop challenger', 'Working on a prop firm evaluation', 'shield');
  else if (acct.includes('prop')) add('ac-prop', 'Prop trader', 'Trades a prop firm account', 'shield');
  if (mk.length >= 3) add('mk-multi', 'Multi-market', `Follows ${mk.length} markets`, 'star');
  (a.sessions || []).forEach(id => { const b = SESS_BADGE[id]; if (b) add('ss-' + id, b[0], b[1], 'cal'); });
  if ((a.markets || []).includes('learning')) add('lv-learn', 'Learning the ropes', 'Here to learn the markets', 'star');
  // Goals tied to their own trading time: on the site before their session starts
  const ss = (a.sessions || []).map(id => ({ id, ...(SESSIONS_C[id] || {}) })).find(x => x.from != null);
  if (ss) [[5, 'Ready'], [20, 'Prepared'], [50, 'Never unprepared']].forEach(([g, n]) => out.push({ id: `prep${g}-${ss.id}`, name: `${n} · ${ss.label}`, ico: 'flame', how: `On the site before ${ss.phrase || ss.label} starts, on ${g} days`, goal: g, val: s => (s.first_mins || []).filter(x => x <= ss.from && x >= ss.from - 180).length, personal: true }));
  return out;
}
const earned = (b, s) => b.test ? !!b.test(s) : (b.val(s) || 0) >= b.goal;
function badgeHTML(b, s, opts = {}) {
  const ok = earned(b, s), v = b.val ? Math.min(b.val(s) || 0, b.goal) : null;
  return `<button type="button" class="bdg${ok ? ' on' : ''}${opts.picked ? ' picked' : ''}" data-bdg="${b.id}" ${ok ? '' : 'disabled'} title="${esc(b.how)}">
    <span class="bdg-i">${ico(b.ico)}</span><span class="bdg-t"><b>${esc(b.name)}</b><small>${ok ? esc(b.how) : b.goal ? `${v} / ${b.goal} · ${esc(b.how)}` : esc(b.how)}</small>${!ok && b.goal ? `<span class="bdg-p"><i style="width:${Math.round(v / b.goal * 100)}%"></i></span>` : ''}</span>
    ${opts.picked ? '<span class="bdg-pin">Shown</span>' : ''}</button>`;
}
const chip = (b) => `<span class="bdg-chip">${ico(b.ico)}${esc(b.name)}</span>`;
const PROF = {
  async get() { const sb = sbClient(); const { data } = await sb.from('open_user_profile').select('display_name, bio, avatar_url, showcase').eq('user_id', me.user.id).maybeSingle(); return data || {}; },
  async save(p) { const sb = sbClient(); const { error } = await sb.from('open_user_profile').upsert({ user_id: me.user.id, ...p, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }); if (error) throw new Error(error.message); },
  stats: () => rpc('open_my_stats'),
  async upload(blob) { const sb = sbClient(); const path = `${me.user.id}/avatar-${Date.now()}.webp`; const { error } = await sb.storage.from('open-avatars').upload(path, blob, { contentType: 'image/webp', upsert: true }); if (error) throw new Error(error.message); return sb.storage.from('open-avatars').getPublicUrl(path).data.publicUrl; }
};
// Square-crop and shrink a photo to 256px WebP in the browser (also strips location data from phone photos)
function shrinkPhoto(file) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(file.type)) return rej(new Error('Pick an image file (PNG, JPG, WebP or GIF).'));
    if (file.size > 8 * 1024 * 1024) return rej(new Error('That image is over 8 MB. Pick a smaller one.'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256); URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('Couldn’t read that image.')), 'image/webp', 0.88); };
    img.onerror = () => rej(new Error('Couldn’t read that image.'));
    img.src = url;
  });
}
PAGES.profile = () => {
  const P = window.__PROF || PROF;
  if (!signedIn()) { layout(`<h1 class="page-h">Profile</h1><p class="page-intro">Sign in to set your photo, name and bio, and to start earning badges.</p>`); return; }
  layout(`<h1 class="page-h">Profile</h1>
    <section class="prof-card" id="profCard">${skel(3)}</section>
    <section class="prof-edit" id="profEdit" hidden></section>
    <h2 class="sec">Your stats</h2><div class="prof-stats" id="profStats">${skel(1)}</div>
    <div class="sec-row"><h2 class="sec">Badges</h2><span class="small faint">Pick up to 3 to show next to your name</span></div>
    <div class="bdg-grid" id="bdgGrid">${skel(3)}</div>`);
  let prof = {}, st = {};
  const draw = () => {
    const all = [...personalBadges(), ...BADGES];
    const show = (prof.showcase || []).map(id => all.find(b => b.id === id)).filter(b => b && earned(b, st));
    const name = prof.display_name || me.name || 'You';
    $('#profCard').innerHTML = `<div class="prof-av">${prof.avatar_url ? `<img src="${esc(prof.avatar_url)}" alt="">` : `<span>${esc(name.charAt(0).toUpperCase())}</span>`}</div>
      <div class="prof-main"><p class="prof-name">${esc(name)}${plan.tier !== 'free' ? ` <span class="plan-badge ${plan.tier}">${PLAN_NAME[plan.tier]}</span>` : ''}</p>
        <p class="prof-bio">${prof.bio ? esc(prof.bio) : '<span class="faint">No bio yet.</span>'}</p>
        <div class="prof-show">${show.map(chip).join('') || '<span class="small faint">No badges shown yet. Pick some below.</span>'}</div></div>
      <button type="button" class="btn-ghost" id="profEditBtn">Edit profile</button>`;
    $('#profEditBtn').onclick = openEdit;
    const since = st.joined ? new Date(st.joined).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—';
    $('#profStats').innerHTML = [['Day streak', st.streak || 0], ['Best streak', st.best_streak || 0], ['Days active', st.days_active || 0], ['Breakdowns', st.ai_reads || 0], ['Member since', since]].map(([l, v]) => `<div><small>${l}</small><b>${esc(String(v))}</b></div>`).join('');
    const pick = new Set(prof.showcase || []);
    const list = [...personalBadges(), ...BADGES].filter(b => !['plus', 'pro', 'founder', 'lifetime'].includes(b.id) || earned(b, st));
    const on = list.filter(b => earned(b, st)), off = list.filter(b => !earned(b, st));
    const pers = on.filter(b => b.personal && !b.goal), rest = on.filter(b => !(b.personal && !b.goal));
    $('#bdgGrid').innerHTML = `<p class="small faint bdg-count">${on.length} of ${list.length} earned</p>`
      + (pers.length ? `<p class="bdg-sub">Your trader identity <span class="faint">· from your setup answers</span></p>` + pers.map(b => badgeHTML(b, st, { picked: pick.has(b.id) })).join('') : '')
      + `<p class="bdg-sub">Earned</p>` + rest.map(b => badgeHTML(b, st, { picked: pick.has(b.id) })).join('')
      + (off.length ? `<p class="bdg-sub">Still to earn</p>` + off.map(b => badgeHTML(b, st)).join('') : '');
    $('#bdgGrid').querySelectorAll('.bdg.on').forEach(el => el.onclick = async () => {
      const id = el.dataset.bdg; const cur = new Set(prof.showcase || []);
      if (cur.has(id)) cur.delete(id); else { if (cur.size >= 3) { const first = [...cur][0]; cur.delete(first); } cur.add(id); }
      prof.showcase = [...cur]; draw();
      try { await P.save({ showcase: prof.showcase }); setProfileLocal({ showcase: prof.showcase }); } catch (e) { toastMsg(e.message); }
    });
  };
  const toastMsg = m => { const t = $('#profMsg'); if (t) t.textContent = m; };
  function openEdit() {
    const box = $('#profEdit'); box.hidden = false;
    box.innerHTML = `<form id="profForm" class="prof-form">
      <div class="prof-photo"><div class="prof-av" id="pfAv">${prof.avatar_url ? `<img src="${esc(prof.avatar_url)}" alt="">` : `<span>${esc((prof.display_name || me.name || 'Y').charAt(0).toUpperCase())}</span>`}</div>
        <label class="btn-ghost"><input type="file" id="pfFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden>Change photo</label>
        ${prof.avatar_url ? '<button type="button" class="linkbtn" id="pfDel">Remove photo</button>' : ''}</div>
      <label class="pf-l">Display name<input class="search" id="pfName" maxlength="40" value="${esc(prof.display_name || me.name || '')}"></label>
      <label class="pf-l">Bio <small class="faint" id="pfCnt"></small><textarea class="search" id="pfBio" maxlength="280" rows="3" placeholder="What you trade, your style, your goals…">${esc(prof.bio || '')}</textarea></label>
      <div class="pf-btns"><button class="btn-primary" type="submit">Save</button><button class="btn-ghost" type="button" id="pfCancel">Cancel</button><span class="small" id="profMsg" role="status"></span></div></form>`;
    let newPhoto = undefined;
    const cnt = () => { $('#pfCnt').textContent = `${$('#pfBio').value.length}/280`; }; cnt(); $('#pfBio').oninput = cnt;
    $('#pfFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { newPhoto = await shrinkPhoto(f); $('#pfAv').innerHTML = `<img src="${URL.createObjectURL(newPhoto)}" alt="">`; toastMsg(''); } catch (err) { toastMsg(err.message); } };
    if ($('#pfDel')) $('#pfDel').onclick = () => { newPhoto = null; $('#pfAv').innerHTML = `<span>${esc(($('#pfName').value || 'Y').charAt(0).toUpperCase())}</span>`; };
    $('#pfCancel').onclick = () => { box.hidden = true; };
    $('#profForm').onsubmit = async ev => { ev.preventDefault(); toastMsg('Saving…');
      try {
        const upd = { display_name: $('#pfName').value.trim().slice(0, 40) || null, bio: $('#pfBio').value.trim().slice(0, 280) || null };
        if (newPhoto) upd.avatar_url = await P.upload(newPhoto); else if (newPhoto === null) upd.avatar_url = null;
        await P.save(upd); prof = { ...prof, ...upd }; setProfileLocal({ display_name: upd.display_name || me.name, avatar_url: 'avatar_url' in upd ? upd.avatar_url : prof.avatar_url });
        box.hidden = true; draw();
      } catch (e) { toastMsg('Couldn’t save: ' + e.message); } };
  }
  Promise.all([P.get().catch(() => ({})), P.stats().catch(() => ({}))]).then(([p, s]) => { prof = p || {}; st = s || {}; if (!$('#profCard')) return; draw(); });
};

// ---------- Alerts page: Telegram now, email and SMS coming soon ----------
const TG_BOT = 'TheOpenOneBot';
const AL_MKTS = [['NQ', 'NQ'], ['ES', 'ES'], ['GC', 'Gold'], ['CL', 'Oil'], ['EURUSD', 'EUR/USD'], ['USDJPY', 'USD/JPY'], ['BTC', 'Bitcoin'], ['ETH', 'Ethereum']];
const AL_TYPES = [
  ['moves', '⚡', 'Sudden moves', 'When a market moves far more than normal in 5 minutes, with the news behind it.'],
  ['releases', '📅', 'Big economic releases', 'CPI, jobs, Fed decisions and more.'],
  ['speeches', '🏛', 'Fed &amp; central bank speeches', 'Only the lines that could move markets, and whether they lean to higher rates or cuts.'],
  ['memes', '🚀', 'Memecoins taking off <span class="al-tag">Pro</span> <span class="al-tag warn">High risk</span>', 'Coins jumping with real trading behind them, always with their warning signs.']
];
const AL_FREQ = [['big', 'Only the big ones', 'A few a week. Shocks, Fed days, huge moves.'], ['normal', 'Normal', 'About 1 to 4 on a busy day.'], ['all', 'Everything', 'Every alert for your markets.']];
const AL_LIMIT = { free: 3, plus: 20, pro: 'unlimited' };
const hhmm = m => { const h = Math.floor(m / 60), mm = m % 60; return `${(h % 12) || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
// sensible first settings from the reader's setup
function alertDefaults() {
  const ids = myAssets().map(a => String(a.id).toUpperCase()), out = [];
  const add = k => { if (!out.includes(k)) out.push(k); };
  ids.forEach(id => { if (/^M?NQ$|BIGTECH|CHIPS/.test(id)) add('NQ'); if (/^M?ES$|INDEX/.test(id)) add('ES'); if (/^GC|GOLD/.test(id)) add('GC'); if (/^CL|OIL/.test(id)) add('CL'); if (/EUR/.test(id)) add('EURUSD'); if (/JPY/.test(id)) add('USDJPY'); if (/BTC|BITCOIN/.test(id)) add('BTC'); if (/ETH/.test(id)) add('ETH'); });
  return { types: { moves: true, releases: true, speeches: true, memes: false }, release_opts: { pre: true, result: true }, markets: out.length ? out : ['NQ', 'ES'], freq: 'normal', quiet_from: 1380, quiet_to: 420, tz: userTZ() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York', weekend_crypto: true, summary: true };
}
PAGES.alerts = () => {
  layout(`<div class="al-page"><h1 class="page-h">Alerts</h1>
    <p class="page-intro">Get a message the moment something moves your markets, with what happened and why. Set up in a minute; change anything any time.</p>
    <div id="alBody">${skel(4)}</div></div>`);
  if (!signedIn()) { $('#alBody').innerHTML = `<div class="al-card">${upsellHTML('signin', 'Sign in (it’s free) to get alerts for your markets on Telegram.')}</div>`; return; }
  const sb = sbClient(), uid = me.user && me.user.id;
  let P = null, link = null, sent = 0, poll = null, saveT = null;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(async () => { const { error } = await sb.from('open_alert_prefs').upsert({ user_id: uid, ...P, updated_at: new Date().toISOString() }); if (error) toast('Couldn’t save', error.message); }, 400); };
  const draw = () => {
    const el = $('#alBody'); if (!el) return;
    const tier = plan.admin ? 'pro' : plan.tier, lim = AL_LIMIT[tier];
    el.innerHTML = `
    <section class="al-card"><h2>Where to send alerts</h2><p class="al-sub">Pick where you want them. More options are on the way.</p>
      <div class="al-row ch"><span class="al-lg tg"><svg viewBox="0 0 24 24" fill="#fff"><path d="M21.5 4.2 2.9 11.4c-1.3.5-1.3 1.2-.2 1.6l4.8 1.5 1.8 5.6c.2.6.1.9.8.9.5 0 .7-.2 1-.5l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.4-1.6zM8.6 14l9.6-6c.5-.3.9-.1.5.2l-8.2 7.4-.3 3.4L8.6 14z"/></svg></span>
        <div class="al-tx"><b>Telegram</b>${link ? `<p><i class="al-dot"></i>Connected as ${esc(link.tg_name || 'you')} · <button class="linkbtn" id="alTest">Send a test</button> · <button class="linkbtn" id="alOff">Disconnect</button></p>` : `<p>Free app, instant on your phone. Tap Connect, then <b>Start</b> in Telegram.</p>`}</div>
        ${link ? '' : `<button class="btn-primary al-btn" id="alConnect">Connect Telegram</button>`}</div>
      <div class="al-row ch soon"><span class="al-lg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span><div class="al-tx"><b>Email</b><p>Morning summary and the biggest alerts in your inbox.</p></div><span class="al-soon">Coming soon</span></div>
      <div class="al-row ch soon"><span class="al-lg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg></span><div class="al-tx"><b>Text message (SMS) <span class="al-tag">Pro</span></b><p>Alerts as texts to your phone.</p></div><span class="al-soon">Coming soon</span></div>
      <p class="al-sub" style="margin:10px 0 0">Want pop-ups while the site is open in a tab? <button class="linkbtn" id="alSite">On-site alerts</button></p>
    </section>
    <section class="al-card"><h2>What to alert me about</h2><p class="al-sub">Only for your markets. Every alert says what happened and why, in plain words.</p>
      ${AL_TYPES.map(([k, ic, t, d]) => `<div class="al-row"><span class="al-ic">${ic}</span><div class="al-tx"><b>${t}</b><p>${d}</p>
        ${k === 'releases' && P.types.releases ? `<div class="al-opts"><button class="chip ${P.release_opts.pre ? 'on' : ''}" data-ro="pre" aria-pressed="${!!P.release_opts.pre}">10 min heads-up</button><button class="chip ${P.release_opts.result ? 'on' : ''}" data-ro="result" aria-pressed="${!!P.release_opts.result}">The result + what it means</button></div>` : ''}
        ${k === 'memes' && tier !== 'pro' ? '<p class="al-note">Part of Pro. <a href="/plans">See plans</a></p>' : ''}</div>
        <button class="al-sw ${P.types[k] ? 'on' : ''}" role="switch" aria-checked="${!!P.types[k]}" aria-label="${t.replace(/<[^>]+>/g, '')}" data-ty="${k}" ${k === 'memes' && tier !== 'pro' ? 'disabled' : ''}></button></div>`).join('')}
      <div class="al-row"><span class="al-ic">☀️</span><div class="al-tx"><b>Morning summary</b><p>At 8 AM on weekdays: today’s big events and the stories moving markets. Doesn’t count toward your daily limit.</p></div><button class="al-sw ${P.summary ? 'on' : ''}" role="switch" aria-checked="${!!P.summary}" aria-label="Morning summary" data-sum></button></div>
    </section>
    <section class="al-card"><h2>Your markets</h2><p class="al-sub">From your setup. Tap to add or remove.</p>
      <div class="al-chips">${AL_MKTS.map(([k, l]) => `<button class="chip ${P.markets.includes(k) ? 'on' : ''}" data-mk="${k}" aria-pressed="${P.markets.includes(k)}">${l}</button>`).join('')}</div></section>
    <section class="al-card"><h2>How often</h2><p class="al-sub">You can always mute a market for the day straight from an alert.</p>
      <div class="al-seg">${AL_FREQ.map(([k, t, d]) => `<button class="${P.freq === k ? 'on' : ''}" data-fq="${k}" aria-pressed="${P.freq === k}"><b>${t}</b><span>${d}</span></button>`).join('')}</div></section>
    <section class="al-card"><h2>Quiet hours</h2><p class="al-sub">No alerts while you sleep, in your own time zone.</p>
      <div class="al-two"><label class="al-field"><small>From</small><select id="alQf">${Array.from({ length: 48 }, (_, i) => i * 30).map(m => `<option value="${m}" ${m === P.quiet_from ? 'selected' : ''}>${hhmm(m)}</option>`).join('')}</select></label>
        <label class="al-field"><small>Until</small><select id="alQt">${Array.from({ length: 48 }, (_, i) => i * 30).map(m => `<option value="${m}" ${m === P.quiet_to ? 'selected' : ''}>${hhmm(m)}</option>`).join('')}</select></label></div>
      <div class="al-row" style="margin-top:6px"><div class="al-tx"><b>Weekends: crypto only</b><p>Stocks, futures and forex are closed, so only crypto alerts on Saturday and Sunday.</p></div><button class="al-sw ${P.weekend_crypto ? 'on' : ''}" role="switch" aria-checked="${!!P.weekend_crypto}" aria-label="Weekends crypto only" data-wk></button></div>
      <p class="al-sub" style="margin:8px 0 0">Time zone: ${esc(P.tz.replace(/_/g, ' '))}</p></section>
    <section class="al-card"><div class="al-plan"><span><b>${PLAN_NAME[tier] || tier}</b> · ${lim === 'unlimited' ? 'no daily limit' : `up to ${lim} alerts a day`}</span><span>${sent} in the last 24 hours</span></div>
      ${lim === 'unlimited' ? '' : `<div class="al-meter"><i style="width:${Math.min(100, sent / lim * 100)}%"></i></div>`}
      <p class="al-sub" style="margin:8px 0 0">Free: 3 a day and the morning summary · Plus: 20 a day · Pro: no limit, plus memecoin alerts. ${tier === 'pro' ? '' : '<a href="/plans">See plans</a>'}</p></section>`;
    el.querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { P.types[b.dataset.ty] = !P.types[b.dataset.ty]; save(); draw(); });
    el.querySelectorAll('[data-ro]').forEach(b => b.onclick = () => { P.release_opts[b.dataset.ro] = !P.release_opts[b.dataset.ro]; save(); draw(); });
    el.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { const k = b.dataset.mk; P.markets = P.markets.includes(k) ? P.markets.filter(x => x !== k) : [...P.markets, k]; if (!P.markets.length) { P.markets = [k]; toast('Keep at least one market', 'Alerts need at least one market to watch.'); } save(); draw(); });
    el.querySelectorAll('[data-fq]').forEach(b => b.onclick = () => { P.freq = b.dataset.fq; save(); draw(); });
    const sumB = el.querySelector('[data-sum]'); if (sumB) sumB.onclick = () => { P.summary = !P.summary; save(); draw(); };
    const wk = el.querySelector('[data-wk]'); if (wk) wk.onclick = () => { P.weekend_crypto = !P.weekend_crypto; save(); draw(); };
    $('#alQf').onchange = e => { P.quiet_from = +e.target.value; save(); };
    $('#alQt').onchange = e => { P.quiet_to = +e.target.value; save(); };
    $('#alSite').onclick = openAlerts;
    const c = $('#alConnect'); if (c) c.onclick = connect;
    const t = $('#alTest'); if (t) t.onclick = async () => { t.disabled = true; const { error } = await sb.from('open_alert_prefs').upsert({ user_id: uid, ...P, test_at: new Date().toISOString() }); toast(error ? 'Couldn’t send' : 'Test on its way', error ? error.message : 'Check Telegram in the next 30 seconds.'); };
    const o = $('#alOff'); if (o) o.onclick = async () => { const { error } = await sb.from('open_alert_links').delete().eq('user_id', uid); if (!error) { link = null; draw(); toast('Disconnected', 'You won’t get Telegram alerts any more.'); } };
  };
  // Connect: save settings, get a one-time code, open Telegram, then watch for the link
  async function connect() {
    const b = $('#alConnect'); if (b) { b.disabled = true; b.textContent = 'Opening Telegram…'; }
    try {
      await sb.from('open_alert_prefs').upsert({ user_id: uid, ...P });
      const code = await rpc('open_alert_code');
      window.open(`https://t.me/${TG_BOT}?start=${encodeURIComponent(code)}`, '_blank', 'noopener');
      if (b) b.textContent = 'Waiting for you to tap Start…';
      let n = 0; clearInterval(poll);
      poll = setInterval(async () => {
        if (!$('#alBody') || ++n > 60) { clearInterval(poll); if ($('#alConnect')) { $('#alConnect').disabled = false; $('#alConnect').textContent = 'Connect Telegram'; } return; }
        const { data } = await sb.from('open_alert_links').select('tg_name,linked_at').eq('user_id', uid).maybeSingle();
        if (data) { clearInterval(poll); link = data; draw(); toast('Telegram connected', 'You’ll get alerts for your markets there.'); }
      }, 3000);
    } catch (e) { toast('Couldn’t connect', e.message); if (b) { b.disabled = false; b.textContent = 'Connect Telegram'; } }
  }
  (async () => {
    const [pr, lk, st] = await Promise.all([
      sb.from('open_alert_prefs').select('*').eq('user_id', uid).maybeSingle(),
      sb.from('open_alert_links').select('tg_name,linked_at').eq('user_id', uid).maybeSingle(),
      sb.from('open_alert_sent').select('kind').eq('user_id', uid).gte('t', new Date(Date.now() - 864e5).toISOString())]);
    if (pr.error && /relation|does not exist|schema cache/i.test(pr.error.message)) { $('#alBody').innerHTML = '<p class="empty">Alerts are being switched on. Check back soon.</p>'; return; }
    const d = alertDefaults();
    P = pr.data ? { ...d, ...pr.data, types: { ...d.types, ...(pr.data.types || {}) }, release_opts: { ...d.release_opts, ...(pr.data.release_opts || {}) } } : d;
    ['user_id', 'updated_at', 'test_at'].forEach(k => delete P[k]);
    link = lk.data || null; sent = (st.data || []).filter(r => r.kind !== 'test' && r.kind !== 'summary').length;
    draw();
  })().catch(e => { const b = $('#alBody'); if (b) b.innerHTML = errBox('your alerts', e.message); });
};

// ---------- router ----------
const ALIASES = { movers: 'markets', memecoins: 'memes', economy: 'calendar', earnings: 'calendar' };
const SLUG = { memes: 'memecoins' };
const pagePath = key => key === 'today' ? '/' : '/' + (SLUG[key] || key);
function currentPage() {
  // Old links used #news style addresses: move them to /news (but leave sign-in tokens alone)
  const h = location.hash.slice(1).split('?')[0];
  if (h && (PAGES[h] || ALIASES[h])) history.replaceState(null, '', pagePath(ALIASES[h] || h));
  const p = location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || 'today';
  const key = ALIASES[p] || p;
  if (p === 'earnings') store.set('calEarnings', true);
  if (ALIASES[p] && PAGES[key]) history.replaceState(null, '', pagePath(key) + location.search);
  // Keep one address per page, e.g. /memes becomes /memecoins
  if (PAGES[key] && SLUG[key] && p !== SLUG[key]) history.replaceState(null, '', pagePath(key) + location.search);
  return key;
}
function route(isRefresh = false) {
  const page = currentPage();
  const key = PAGES[page] ? page : 'today';
  if (!PAGES[page] && location.pathname !== '/') history.replaceState(null, '', '/');
  if (isRefresh && key === 'glossary') return;
  refreshing = isRefresh && shownPage === key;
  document.querySelectorAll('#tabs a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === pagePath(key) ? 'page' : 'false'));
  const cur = document.querySelector('#tabs a[aria-current="page"]');
  if (cur && !isRefresh) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.title = key === 'today' ? 'The Open One' : (cur ? cur.textContent : '') + ' | The Open One';
  if (!isRefresh && shownPage !== key) { pageIn(); pageKeys.clear(); }
  if (!isRefresh && shownPage !== key) track('page-' + key.replace(/[^a-z0-9-]/g, ''));
  shownPage = key; main.dataset.page = key; shownPlan = planKey();
  PAGES[key]();
  refreshing = false;
}
function go(path) {
  if (!started) { if (path !== location.pathname) location.assign(path); return; }
  const same = path === location.pathname;
  if (!same) history.pushState(null, '', path);
  leavePage(() => { exitFs(); route(); main.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }, same);
}
// Dec 13 (Alex: smooth and flowing): the page on screen fades out first, then the new one rises in
let leaveT = 0;
function leavePage(next, same) {
  clearTimeout(leaveT);
  // "reduce motion" (e.g. Windows with Animation effects off) still gets this: the CSS makes it a plain fade, nothing moves
  if (same) { main.classList.remove('pg-out'); next(); return; }
  main.classList.remove('pg-in'); main.classList.add('pg-out'); clearTimeout(pageIn.t);
  const my = ++leavePage.n;
  leaveT = setTimeout(async () => {
    pageIn.wait = false; next(); await settle();
    if (my !== leavePage.n) return; // another tab was picked meanwhile
    main.classList.remove('pg-out'); if (pageIn.wait) { pageIn.wait = false; riseIn(); }
  }, 190);
}
leavePage.n = 0;
document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest('a[href^="/"]');
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const p = url.pathname.replace(/^\/+|\/+$/g, '') || 'today';
  if (!PAGES[ALIASES[p] || p]) return;
  e.preventDefault();
  go(url.pathname);
});
addEventListener('popstate', () => { if (!started) return; leavePage(() => { exitFs(); route(); }); });
function orderTabs() {
  const nav = $('#tabs'), mk = myMarkets();
  const links = [...nav.querySelectorAll('a')];
  const fixed = ['/', '/news', '/markets', '/heatmaps'].map(h => links.find(a => a.getAttribute('href') === h));
  const mine = links.filter(a => a.dataset.m && a.dataset.m.split(' ').some(m => mk.includes(m)));
  const rest = links.filter(a => !fixed.includes(a) && !mine.includes(a));
  links.forEach(a => a.classList.toggle('mine', mine.includes(a)));
  // Jan 2, 2027 (Alex): a market page only shows for readers who trade that market. Someone who trades only Nasdaq futures
  // sees Stocks & futures, not Forex, Crypto, Memecoins or Options. Readers who haven't picked their markets see them all.
  links.forEach(a => { if (a.dataset.m) a.hidden = !!mk.length && !mine.includes(a); });
  links.forEach(a => { if (a.hasAttribute('data-admin')) a.hidden = !plan.admin; });
  [...fixed, ...mine, ...rest].forEach(a => nav.appendChild(a));
}
async function levelRows() {
  const D = await personalData();
  return myAssets().map(a => assetView(a, D)).filter(v => v && v.L).map(v => ({ id: shortName(v.a), L: v.L.levels, fmt: x => (v.money ? '$' : '') + num(x, v.dp) }));
}


// ---------- Live from the Fed: the transcript as it's spoken, with the market-moving lines flagged ----------
const FL_DIR = { hawkish: ['Hawkish', 'Leans to higher rates for longer'], dovish: ['Dovish', 'Leans to rate cuts'], neutral: ['Neutral', 'No clear lean on rates'] };
let flPoll = null;
PAGES['fed-live'] = () => {
  layout(`<div class="fl-page"><h1 class="page-h">Live from the Fed</h1>
    <p class="page-intro">When the Fed goes live (rate decisions and the chair’s press conference), the transcript shows up here as it’s spoken. Lines that could move markets are flagged and explained in plain English.</p>
    <div id="flBody">${skel(5)}</div></div>`);
  clearInterval(flPoll);
  const draw = async (force) => {
    const el = $('#flBody'); if (!el) { clearInterval(flPoll); return; }
    let d; try { d = await api('fedlive', force ? 0 : 8e3); } catch { el.innerHTML = '<p class="muted">Couldn’t load the transcript. It will try again in a moment.</p>'; return; }
    const S = d.session || (plan.admin ? d.practice : null);
    if (!S) { el.innerHTML = `<div class="fl-empty"><p><b>Nothing live right now.</b> The next Fed press conference is on the <a href="/calendar">calendar</a>. Turn on speech alerts in <a href="/alerts">Alerts</a> to get the big lines on Telegram the moment they’re said.</p></div>`; return; }
    const flags = new Map(S.flags.map(f => [f.seq, f]));
    const atBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 160;
    const when = S.ended ? `Ended ${fmtTime(Date.parse(S.ended))}` : S.live ? 'Live now' : `Started ${fmtTime(Date.parse(S.started))}`;
    el.innerHTML = `
      <div class="fl-head">${S.live ? '<span class="ls-dot"></span>' : ''}<div><b>${esc(S.title)}</b><span>${S.test ? 'Practice run on a recording (only admins see this) · ' : ''}${when} · ${S.lines.length} lines</span></div></div>
      <section class="fl-keys"><h2 class="sec">Key lines</h2>${S.flags.length ? `<ol class="fl-klist">${S.flags.slice().reverse().map(f => `<li class="fl-k ${f.dir}"><a href="#fl${f.seq}"><q>${esc(f.quote)}</q></a><span><b>${FL_DIR[f.dir][0]}${f.level === 'big' ? ' · Big' : ''}.</b> ${esc(f.means)}</span></li>`).join('')}</ol>` : `<p class="muted">${S.live ? 'Nothing market-moving yet. Most of a press conference isn’t.' : 'Nothing was flagged as market-moving.'}</p>`}</section>
      <section class="fl-tx"><h2 class="sec">Transcript</h2><div class="fl-lines">${S.lines.map(l => { const f = flags.get(l.seq); return `<p id="fl${l.seq}" class="${f ? 'fl-hit ' + f.dir : ''}"><time>${fmtTime(Date.parse(l.t))}</time>${esc(l.text)}</p>`; }).join('')}</div>
      <p class="sc-fine">Transcribed automatically as it’s spoken, so a word can be off. Flagged quotes are checked word for word against the transcript. Education, not advice.</p></section>`;
    if (S.live && atBottom && !force) window.scrollTo({ top: document.body.scrollHeight });
    if (!S.live) clearInterval(flPoll);
  };
  draw(true);
  flPoll = setInterval(() => draw(false), 10e3);
};
// The live bar on every page while the Fed is live
async function fedLiveBar() {
  let d; try { d = await api('fedlive', 20e3); } catch { return; }
  const S = d && d.session, on = S && S.live;
  let bar = $('#flBar');
  if (!on) { if (bar) bar.parentNode.remove(); return; }
  if (!bar) { const w = document.createElement('div'); w.className = 'wrap fl-wrap'; w.innerHTML = '<a id="flBar" class="fl-bar" href="/fed-live"></a>'; const at = $('#released') || main; at.parentNode.insertBefore(w, at); bar = $('#flBar'); }
  const big = S.flags.filter(f => f.level === 'big').length;
  bar.innerHTML = `<span class="ls-dot"></span><span class="fl-bar-tx"><b>Live: ${esc(S.title)}</b> ${S.flags.length ? `· ${S.flags.length} key line${S.flags.length === 1 ? '' : 's'} so far${big ? `, ${big} big` : ''}` : '· transcript as it’s spoken'}</span><span class="fl-bar-go">Read along</span>`;
}

// ---------- Live: livestreams, the floating player and the release room ----------
// Only red (high-impact) events for the user's currencies get a stream or a release room.
const LS = { ch: {}, cal: [], room: null, tick: null, loaded: false };
const LS_STREAM = [
  { re: /election/i, ccy: 'USD', src: 'cspan', what: 'Election night coverage' },
  { re: /fomc press conference|press conference.*(fed|fomc)|powell/i, ccy: 'USD', src: 'fed', what: 'Fed press conference' },
  { re: /fomc statement|federal funds rate|fed interest rate|fomc economic projections/i, ccy: 'USD', src: 'fed', what: 'Fed decision' },
  { re: /president trump|trump speaks|white house|address to the nation/i, ccy: 'USD', src: 'wh', what: 'White House' },
  { re: /fomc member|fed chair|fed governor|speaks|testif/i, ccy: 'USD', src: 'bloomberg', what: 'Fed speaker coverage' },
  { re: /ecb press conference|lagarde|main refinancing rate|monetary policy statement|deposit facility/i, ccy: 'EUR', src: 'bloomberg', what: 'ECB coverage' },
  { re: /official bank rate|boe|bailey|mpc/i, ccy: 'GBP', src: 'boe', what: 'Bank of England' },
  { re: /boj|policy rate|ueda/i, ccy: 'JPY', src: 'bloomberg', what: 'Bank of Japan coverage' }
];
const LS_CHANNEL_FALLBACK = { fed: 'UCAzhpt9DmG6PnHXjmJTvRGQ', wh: 'UCYxRlFDqcWM4y7FfpiAN3KQ', bloomberg: 'UCIALMKvObZNtJ6AmdCLP7Lg', yahoo: 'UCEAZeUIeJs0IjQiqTCdVSIg', cspan: 'UCb--64Gl51jIEVE-GLDAVTg', boe: 'UCZ25rmSDSnjIWZxjd2-04Rg' };
const LS_NAMES = { fed: 'Federal Reserve', wh: 'The White House', bloomberg: 'Bloomberg Television', yahoo: 'Yahoo Finance', cspan: 'C-SPAN', boe: 'Bank of England', cnbc: 'CNBC Television' };
// Big live moments outside the calendar: a White House or C-SPAN stream about something that moves markets
const LS_MOVER = /election|tariff|trade deal|china|iran|israel|russia|ukraine|strike|military|war|sanction|oil|economy|inflation|fed\b|interest rate|jobs|crypto|bitcoin|stablecoin|executive order|address to the nation|press conference|announcement|deal/i;
const lsKey = e => `${e.country}|${e.title}|${e.time}`;
function lsFor(e) {
  if (!e) return null;
  const elec = /election/i.test(e.title) && e.country === 'USD';
  if ( e.impact !== 'High' || (e.allDay && !elec) || (TN_NOTREL.test(e.title) && !elec) || !tnCcys().has(e.country)) return null;
  const t = `${e.title} ${e.name || ''}`;
  const s = LS_STREAM.find(x => x.ccy === e.country && x.re.test(t));
  if (s) {
    // Calendar times for speeches and events can be placeholders. When the channel has posted the stream,
    // its own scheduled start (or the fact it's live) wins, as long as it's the same day's event.
    const ch = LS.ch[s.src], near = t2 => Math.abs(t2 - e.time) < 14 * 3600e3;
    let ev = e;
    if (ch && ch.start && (ch.state === 'upcoming' || ch.state === 'live') && near(ch.start)) ev = { ...e, time: ch.start, calTime: e.time };
    else if (ch && ch.state === 'live' && near(Date.now())) ev = { ...e, time: Math.min(e.time, Date.now()), calTime: e.time };
    return { kind: 'stream', src: s.src, what: s.what, key: lsKey(e), ev, live: !!ch && ch.state === 'live' };
  }
  return { kind: 'release', src: e.country === 'USD' ? 'yahoo' : 'bloomberg', what: 'Release room', key: lsKey(e), ev: e };
}
const lsChan = k => LS.ch[k] || { key: k, name: LS_NAMES[k] || k, channel: LS_CHANNEL_FALLBACK[k], state: 'unknown' };
async function loadLive(force) {
  try { const d = await api('streams', force ? 0 : 45e3); (d.channels || []).forEach(c => { LS.ch[c.key] = c; }); } catch {}
  try { const c = await api('calendar', 10 * 60e3); LS.cal = c.events || []; } catch {}
  LS.loaded = true; renderLiveSoon(); lsMarkCalendar();
}
function lsNext(now = Date.now()) {
  // Everything big left today (or in the next 12 hours), plus what's live or just out. Same-time releases are one card.
  const day = nyDay(now), seen = new Set();
  const list = LS.cal.map(lsFor).filter(Boolean).filter(x => {
    const t = x.ev.time;
    if (t > now) return nyDay(t) === day || t - now < 12 * 3600e3;
    return x.kind === 'stream' ? (x.live || now - t < 90 * 60e3) : now - t < 20 * 60e3;
  }).filter(x => { const k = x.kind + x.ev.time; if (seen.has(k)) return false; seen.add(k); return true; });
  const names = x => [...new Set(LS.cal.filter(e => e.time === (x.ev.calTime ?? x.ev.time) && lsFor(e) && lsFor(e).kind === x.kind).map(e => e.name || e.title))];
  list.forEach(x => { x.names = names(x); });
  const soon = list.filter(x => x.ev.time > now).sort((a, b) => a.ev.time - b.ev.time);
  const on = list.filter(x => x.ev.time <= now).sort((a, b) => b.ev.time - a.ev.time);
  return [...on.slice(0, 1), ...soon].slice(0, 3);
}
const nyDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
function lsMover() {
  return ['wh', 'cspan'].map(lsChan).find(c => c.state === 'live' && c.embed !== false && LS_MOVER.test(c.title || '')) || null;
}
function lsWhen(t, now = Date.now()) {
  const s = Math.round((t - now) / 1e3);
  if (s <= 0) return null;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  return m < 10 ? `${m}m ${String(r).padStart(2, '0')}s` : `${m} min`;
}
function renderLiveSoon() {
  const el = $('#liveSoon'); if (!el) return;
  const now = Date.now(), xs = lsNext(now), mv = lsMover();
  if (!xs.length && !mv) { el.hidden = true; el.innerHTML = ''; return; }
  let html = '';
  for (const x of xs) {
    const ch = lsChan(x.src), until = lsWhen(x.ev.time, now), live = x.kind === 'stream' && ch.state === 'live';
    const head = x.kind === 'stream' ? (live ? 'Live now' : until ? `Livestream in <b data-cd="${x.ev.time}">${until}</b>` : 'Starting now') : (until ? `News drop in <b data-cd="${x.ev.time}">${until}</b>` : 'Just dropped');
    const far = x.ev.time - now > 60 * 60e3;
    html += `<div class="ls-card ${x.kind}${live ? ' on' : ''}${far ? ' far' : ''}"><span class="ls-dot"></span><div class="ls-txt"><p class="ls-head">${head}</p><p class="ls-name">${esc((x.names || [x.ev.name || x.ev.title]).slice(0, 2).join(' + '))} <span class="faint">· ${live ? esc(ch.title || 'On air') : `${fmtTime(x.ev.time)} ${tzAbbr(x.ev.time)}`} · ${esc(x.kind === 'stream' ? ch.name : 'High volatility')}</span></p></div>
      <div class="ls-acts">${x.kind === 'stream' ? `<button class="btn-primary sm" data-ls="${esc(x.key)}">${live ? 'Watch live' : 'Join early'}</button>` : `<button class="btn-primary sm" data-ls="${esc(x.key)}">${far ? 'Release room' : 'Open release room'}</button>${far ? '' : `<button class="btn-ghost sm" data-ls-src="${x.src}">Watch coverage</button>`}`}</div></div>`;
  }
  if (mv && !xs.some(x => x.kind === 'stream' && x.src === mv.key && lsChan(x.src).state === 'live')) html += `<div class="ls-card mover on"><span class="ls-dot"></span><div class="ls-txt"><p class="ls-head">Live now · ${esc(mv.name)}</p><p class="ls-name">${esc(mv.title)}</p></div><div class="ls-acts"><button class="btn-primary sm" data-ls-src="${mv.key}">Watch live</button></div></div>`;
  el.innerHTML = html; el.hidden = false;
}
// Countdown text updates every second without re-rendering
function lsTick() {
  const now = Date.now();
  document.querySelectorAll('[data-cd]').forEach(b => { const w = lsWhen(+b.dataset.cd, now); if (w) b.textContent = w; else { renderLiveSoon(); } });
  if (LS.room) renderRoom(true);
}
function lsMarkCalendar() {
  document.querySelectorAll('.ff-row[data-k]').forEach(row => {
    if (row.querySelector('.ls-btn')) return;
    const e = LS.cal.find(x => lsKey(x) === row.dataset.k); const x = lsFor(e);
    if (!x) return;
    const ch = lsChan(x.src), live = x.kind === 'stream' && ch.state === 'live';
    const b = document.createElement('button'); b.type = 'button'; b.className = `ls-btn ${x.kind}${live ? ' on' : ''}`; b.dataset.ls = x.key;
    b.innerHTML = x.kind === 'stream' ? `<span class="ls-dot"></span>${live ? 'Live now' : 'Livestream'}` : '<span class="ls-dot"></span>Release room';
    b.title = x.kind === 'stream' ? `Watch on ${ch.name}` : 'Countdown, the actual number the moment it lands, and a live 1-minute chart';
    const host = row.querySelector('.ff-e'); if (host) host.appendChild(b);
  });
}
// ---- floating player: drag the bar to move it, drag the corner to resize, keeps playing while you browse ----
function openPlayer(src, opt = {}) {
  const ch = lsChan(src);
  const vid = opt.vid || ch.vid;
  const url = vid ? `https://www.youtube.com/embed/${vid}?autoplay=1&playsinline=1&rel=0` : `https://www.youtube.com/embed/live_stream?channel=${ch.channel}&autoplay=1&playsinline=1`;
  let p = $('#lsPlayer');
  if (!p) {
    p = document.createElement('div'); p.id = 'lsPlayer'; p.className = 'lsp'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Livestream player');
    p.innerHTML = `<div class="lsp-bar"><span class="ls-dot"></span><span class="lsp-t"></span><div class="lsp-b"><button type="button" data-sz="s" title="Small">S</button><button type="button" data-sz="m" title="Medium">M</button><button type="button" data-sz="l" title="Large">L</button><button type="button" class="lsp-min" title="Minimize" aria-label="Minimize">–</button><button type="button" class="lsp-x" title="Close" aria-label="Close">×</button></div></div><div class="lsp-v"><iframe allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="lsp-shield"></div></div><span class="lsp-grip" aria-hidden="true"></span>`;
    document.body.appendChild(p);
    const box = store.get('lsBox', null);
    const place = (b) => { const w = Math.min(Math.max(b.w, 280), innerWidth - 16), h = Math.min(Math.max(b.h, 158), innerHeight - 16); p.style.width = w + 'px'; p.style.height = h + 'px'; p.style.left = Math.min(Math.max(8, b.x), innerWidth - w - 8) + 'px'; p.style.top = Math.min(Math.max(8, b.y), innerHeight - h - 8) + 'px'; };
    const save = () => { const r = p.getBoundingClientRect(); store.set('lsBox', { x: r.left, y: r.top, w: r.width, h: r.height }); };
    const def = () => { const w = Math.min(480, innerWidth - 24), h = Math.round(w * 9 / 16) + 36; return { w, h, x: innerWidth - w - 16, y: innerHeight - h - 16 }; };
    place(box || def());
    const drag = (el, fn) => el.addEventListener('pointerdown', ev => { if (ev.button !== 0 || ev.target.closest('button')) return; ev.preventDefault(); const r = p.getBoundingClientRect(), sx = ev.clientX, sy = ev.clientY; p.classList.add('moving'); el.setPointerCapture(ev.pointerId);
      const mv = e2 => fn(r, e2.clientX - sx, e2.clientY - sy); const up = () => { p.classList.remove('moving'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); save(); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); });
    drag(p.querySelector('.lsp-bar'), (r, dx, dy) => place({ x: r.left + dx, y: r.top + dy, w: r.width, h: r.height }));
    drag(p.querySelector('.lsp-grip'), (r, dx, dy) => place({ x: r.left, y: r.top, w: r.width + dx, h: r.height + dy }));
    const SZ = { s: 320, m: 480, l: Math.min(860, innerWidth - 32) };
    p.querySelectorAll('[data-sz]').forEach(b => b.onclick = () => { const r = p.getBoundingClientRect(), w = Math.min(SZ[b.dataset.sz], innerWidth - 16), h = Math.round(w * 9 / 16) + 36; p.classList.remove('min'); place({ x: r.right - w, y: r.bottom - h, w, h }); save(); });
    p.querySelector('.lsp-min').onclick = () => p.classList.toggle('min');
    p.querySelector('.lsp-x').onclick = () => { p.querySelector('iframe').src = 'about:blank'; p.remove(); };
    addEventListener('resize', () => { if (document.body.contains(p)) { const r = p.getBoundingClientRect(); place({ x: r.left, y: r.top, w: r.width, h: r.height }); } });
  }
  p.classList.remove('min');
  p.querySelector('.lsp-t').textContent = opt.title || (ch.title ? `${ch.name} · ${ch.title}` : ch.name);
  p.classList.toggle('on', ch.state === 'live');
  const f = p.querySelector('iframe'); if (f.src !== url) f.src = url;
}
// ---- release room: countdown, then actual vs forecast the moment it lands, with a live 1-minute chart ----
function openRoom(x) {
  LS.room = x;
  let o = $('#lsRoom');
  if (!o) { o = document.createElement('div'); o.id = 'lsRoom'; o.className = 'lsr'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); document.body.appendChild(o); }
  const sym = (myAssets().find(a => a.tv) || {}).tv || 'OANDA:NAS100USD';
  o.innerHTML = `<div class="lsr-in"><div class="lsr-top"><p class="lsr-k"><span class="ls-dot"></span>Release room · ${esc(x.ev.country)} · High volatility</p><button type="button" class="lsr-x" aria-label="Close release room">×</button></div>
    <h2 class="lsr-h">${esc(x.ev.name || x.ev.title)}</h2>
    <div class="lsr-grid"><div class="lsr-main"><div id="lsrBody"></div><div class="lsr-acts"><button type="button" class="btn-ghost sm" data-ls-src="${x.src}">Watch market coverage</button></div></div>
    <div class="lsr-chart"><div class="lsr-ch-h"><span>Live 1-minute chart</span><span class="faint small">${esc((myAssets().find(a => a.tv) || {}).name || 'Nasdaq 100')}</span></div><div id="lsrChart" class="lsr-tv"></div></div></div></div>`;
  o.hidden = false; document.body.classList.add('room-open');
  o.querySelector('.lsr-x').onclick = closeRoom;
  o.onclick = ev => { if (ev.target === o) closeRoom(); };
  try { tvWidget($('#lsrChart'), 'advanced-chart', { autosize: true, symbol: sym, interval: '1', timezone: 'America/New_York', theme: tvTheme(), style: '1', locale: 'en', hide_volume: true, allow_symbol_change: true, save_image: false, calendar: false, hide_side_toolbar: true }); } catch {}
  renderRoom();
  pollResults();
}
function closeRoom() { LS.room = null; const o = $('#lsRoom'); if (o) { o.hidden = true; o.innerHTML = ''; } document.body.classList.remove('room-open'); }
function renderRoom(tickOnly) {
  const x = LS.room, el = $('#lsrBody'); if (!x || !el) return;
  const r = results.map[x.key] || null, now = Date.now(), t = x.ev.time;
  const done = r && r.released && r.actual;
  if (tickOnly && el.dataset.state === (done ? 'done' : 'wait') && !done) { const c = el.querySelector('.lsr-cd'); if (c) c.innerHTML = lsClock(t - now); return; }
  if (tickOnly && done && el.dataset.state === 'done') return;
  el.dataset.state = done ? 'done' : 'wait';
  const fc = (r && r.forecast) || x.ev.forecast || '', pv = ((r && r.previous) || x.ev.previous || '').split('|')[0];
  if (!done) {
    el.innerHTML = `<div class="lsr-cd">${lsClock(t - now)}</div><p class="lsr-sub">${t > now ? `Out at ${fmtTime(t)} ${tzAbbr(t)}. The number appears here the moment it lands.` : 'Waiting for the number. It usually appears within seconds.'}</p>
      <div class="lsr-nums"><div><small>Forecast</small><b>${esc(fc || '—')}</b></div><div><small>Previous</small><b>${esc(pv || '—')}</b></div><div class="lsr-act"><small>Actual</small><b class="faint">…</b></div></div>
      ${scenHTML(x.ev, r)}
      ${crowdHTML(x.ev)}
      <p class="lsr-note">The first minute after big data is often a fake-out. The site waits 10 minutes before its Live read leans again.</p>${histSlot(x.ev, r)}${rpBtn(x.ev)}`;
    fillHist(el);
    return;
  }
  const v = relVerdict(r), rest = v.effs.slice(1);
  el.innerHTML = `<p class="lsr-call ${v.cls}">${esc(v.head)}${riskTag(v.risk)}</p>
    <div class="lsr-nums big"><div class="lsr-act"><small>Actual</small><b class="${r.ccyDir === 'good' ? 'up' : r.ccyDir === 'bad' ? 'down' : ''}">${esc(r.actual)}</b></div><div><small>Forecast</small><b>${esc(fc || '—')}</b></div><div><small>Previous</small><b>${esc(pv || '—')}</b></div></div>
    <p class="lsr-text"><b>Why:</b> ${esc(v.why)}</p>
    ${relLens(v)}
    ${meterHTML(r)}
    ${crowdHTML(x.ev)}
    ${rest.length ? `<p class="lsr-k2">Your other markets</p><div class="rel-effs">${rest.map(e => `<div class="beff">${relCallPill(e)}<small>${esc(e.how === 'react' ? 'Following the first move after the release.' : e.reason || '')}</small></div>`).join('')}</div>` : ''}
    ${(r.since || []).length ? `<p class="rel-since"><span>Since the release:</span> ${r.since.map(s => reactTxt(s).replace(' since</span>', '</span>')).join(' · ')}</p>` : ''}
    ${revisionTxt(x.ev, r) ? `<p class="ff-rev">${esc(revisionTxt(x.ev, r))}</p>` : ''}${r.src === 'FRED' ? '<p class="faint small">Number from FRED (backup source).</p>' : ''}${histSlot(x.ev, r)}`;
  fillHist(el);
}
function lsClock(ms) {
  if (ms <= 0) return '<span class="lsr-now">Releasing…</span>';
  const s = Math.ceil(ms / 1e3), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(sec).padStart(2, '0')}`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-ls],[data-ls-src]'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  if (b.dataset.lsSrc) { openPlayer(b.dataset.lsSrc); return; }
  const e = LS.cal.find(x => lsKey(x) === b.dataset.ls); const x = lsFor(e); if (!x) return;
  if (x.kind === 'stream') { const ch = lsChan(x.src); openPlayer(x.src, { title: `${x.ev.name || x.ev.title} · ${ch.name}` }); }
  else openRoom(x);
}, true);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && LS.room) closeRoom(); });
function startLive() {
  loadLive();
  clearInterval(LS.tick); LS.tick = setInterval(lsTick, 1000);
  setInterval(() => { if (document.visibilityState === 'visible') loadLive(); }, 60e3);
}


// ---------- Story threads: ongoing stories as a timeline of headlines, with price alongside ----------
const TH = { list: [], byStory: {}, loaded: false };
const thFollow = () => store.get('thFollow', []);
const thFollowing = id => thFollow().some(x => x.id === id);
function thToggle(id) {
  const f = thFollow(), t = TH.list.find(x => x.id === id);
  store.set('thFollow', f.some(x => x.id === id) ? f.filter(x => x.id !== id) : [...f, { id, title: t ? t.title : id, last: t ? t.last : Date.now() }].slice(-12));
  document.querySelectorAll(`[data-thf="${CSS.escape(id)}"]`).forEach(b => { const on = thFollowing(id); b.classList.toggle('on', on); b.textContent = on ? '★ Following' : '☆ Follow'; b.setAttribute('aria-pressed', on); });
}
const thMoveTxt = x => x ? `${x.mk === 'EURUSD' ? 'EUR/USD' : x.mk === 'BTC' ? 'Bitcoin' : 'NQ'} ${rhymeMove(x.change, x.unit)} since this round began` : '';
// ---------- Live watch: sudden moves, memecoin radar and central bank speeches, from the always-on watcher ----------
const WATCH = { d: null };
const wHM = t => new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const wDay = t => new Date(t).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
const wUsd = v => v == null ? '–' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);
const wPct = v => v == null ? '–' : (v > 0 ? '+' : '') + (Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(1)) + '%';
function moveHTML(m) {
  const up = m.pct > 0, today = new Date(m.t).toDateString() === new Date().toDateString();
  const cause = m.cause_kind === 'release' ? `<b>Behind it:</b> ${esc(m.cause)}` : m.cause_kind === 'headline' || m.cause_kind === 'maybe' ? `<b>${m.cause_kind === 'maybe' ? 'Possibly linked:' : 'Behind it:'}</b> ${esc(m.cause)}${m.cause_source ? ` <span class="faint">· ${esc(m.cause_source)}</span>` : ''}${m.why ? `<br><span class="faint">${esc(m.why)}</span>` : ''}` : `<span class="faint">${esc(m.cause)}</span>`;
  return `<li class="mv-row"><span class="mv-t">${today ? '' : esc(wDay(m.t)) + ' · '}${esc(wHM(m.t))} ET</span>
    <p class="mv-h"><b>${esc(m.name)}</b> <span class="${up ? 'up' : 'down'}">${up ? 'jumped' : 'dropped'} ${Math.abs(m.pct).toFixed(2)}%</span> in 5 minutes <span class="mv-x">${m.ratio}× a normal 5 minutes</span></p>
    <p class="mv-c">${cause}</p></li>`;
}
// Sudden moves: a slim one-line bar, only for the reader's markets in the last 6 hours (weekends: only big ones),
// plus a ⚡ on that market's price in the top bar for an hour. Nothing shows when nothing happened.
const MV_SYMS = { NQ: ['NQ=F', 'MNQ=F'], ES: ['ES=F', 'MES=F', '^GSPC'], GC: ['GC=F', 'MGC=F'], CL: ['CL=F', 'MCL=F'], EURUSD: ['EURUSD=X'], USDJPY: ['JPY=X', 'USDJPY=X'], BTC: ['BTC-USD'], ETH: ['ETH-USD'] };
function myMoves() {
  if (!WATCH.d) return [];
  const mine = new Set(alertDefaults().markets), now = Date.now();
  const wd = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short' });
  const weekend = wd === 'Sat' || wd === 'Sun';
  return WATCH.d.moves.filter(m => mine.has(m.mkt) && now - m.t < 6 * 36e5 && (!weekend || m.ratio >= 8));
}
function renderMoves() {
  const el = $('#mvStrip'); if (!el || !WATCH.d) return;
  const list = myMoves();
  if (!list.length) { el.hidden = true; el.innerHTML = ''; return; }
  const m = list[0], open = el.dataset.open === '1';
  el.innerHTML = `<button type="button" class="mvb" aria-expanded="${open}" aria-controls="mvList"><span class="mvb-ic">⚡</span>
      <span class="mvb-tx"><b>${list.length} sudden move${list.length > 1 ? 's' : ''}</b> in your markets · latest: <b>${esc(m.name.replace(/ futures$/, ''))} <span class="${m.pct > 0 ? 'up' : 'down'}">${m.pct > 0 ? '+' : '−'}${Math.abs(m.pct).toFixed(2)}%</span></b> at ${esc(wHM(m.t))}</span>
      <span class="mvb-more">${open ? 'Hide' : 'Show'}</span></button>
    <ul class="mv-list" id="mvList" ${open ? '' : 'hidden'}>${list.slice(0, 6).map(moveHTML).join('')}</ul>`;
  el.querySelector('.mvb').onclick = () => { el.dataset.open = open ? '0' : '1'; renderMoves(); };
  el.hidden = false;
}
function markTape() {
  if (!WATCH.d) return;
  const now = Date.now(), recent = WATCH.d.moves.filter(m => now - m.t < 36e5);
  document.querySelectorAll('#strip .tk-mv').forEach(x => x.remove());
  recent.forEach(m => {
    const t = tape.items.find(i => (MV_SYMS[m.mkt] || []).includes(i.y || i.cb));
    if (!t) return;
    document.querySelectorAll(`#strip .tk[data-k="${CSS.escape(t.k)}"]`).forEach(n => {
      if (n.querySelector('.tk-mv')) return;
      const b = document.createElement('span');
      b.className = 'tk-mv ' + (m.pct > 0 ? 'up' : 'down');
      b.textContent = '⚡';
      b.title = `${m.name} ${m.pct > 0 ? 'jumped' : 'dropped'} ${Math.abs(m.pct).toFixed(2)}% in 5 minutes at ${wHM(m.t)} ET`;
      n.querySelector('b').after(b);
    });
  });
}
const TONE_TXT = { hawkish: 'Leans to higher rates', dovish: 'Leans to rate cuts', neutral: 'No clear lean' };
function renderSpeeches() {
  const el = $('#spSec'); if (!el || !WATCH.d) return;
  const list = WATCH.d.speeches.slice(0, 4);
  if (!list.length) { el.hidden = true; return; }
  el.innerHTML = `<div class="sec-row"><h2 class="sec">Central bank speeches</h2><span class="faint small">Read the moment they’re posted</span></div>
    <div class="sp-list">${list.map(x => `<article class="sp-card"><div class="sp-top"><span class="sp-k">${esc(x.bank)} · ${esc(wDay(x.t))} ${esc(wHM(x.t))} ET</span><span class="sp-tone ${esc(x.tone)}">${esc(TONE_TXT[x.tone] || x.tone)}</span></div>
      <b class="sp-title">${esc(x.speaker ? x.speaker + ': ' : '')}${esc(x.title)}</b>
      ${x.summary ? `<p class="sp-sum">${esc(x.summary)}</p>` : ''}
      ${(x.lines || []).length ? `<ul class="sp-lines">${x.lines.map(l => `<li><q>${esc(l.quote)}</q><span>${esc(l.means)}${(l.markets || []).length ? ` <em class="faint">· ${esc(l.markets.join(', '))}</em>` : ''}</span></li>`).join('')}</ul>` : '<p class="small faint">Nothing in it that should move markets.</p>'}
      <a class="sp-link" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">Read the full text</a></article>`).join('')}</div>`;
  el.hidden = false;
}
function renderRadar() {
  const el = $('#mRadar'); if (!el || !WATCH.d) return;
  const list = WATCH.d.radar;
  el.innerHTML = `<p class="small faint" style="margin:0 0 14px">Coins jumping right now with real trading behind them, found by our watcher every 3 minutes. Most runs like this reverse, often fast. Every coin shows its warning signs.${WATCH.d.on ? '' : ' <b>The watcher is offline right now.</b>'}</p>
    ${list.length ? `<div class="rd-list">${list.map(r => `<article class="rd-card"><div class="rd-top"><b>${esc(r.symbol)}</b><span class="faint">${esc(r.name)} · ${esc(r.chain)}</span><span class="rd-up ${r.chg_h1 >= 0 ? 'up' : 'down'}">${wPct(r.chg_h1)} <small>1h</small></span></div>
      <div class="rd-stats"><span>${wPct(r.chg_h24)} <small>24h</small></span><span>${wUsd(r.vol_h1)} <small>traded this hour</small></span><span>${wUsd(r.liq)} <small>liquidity</small></span><span>${wUsd(r.mcap)} <small>value</small></span>${r.age_h != null ? `<span>${r.age_h < 24 ? Math.max(1, Math.round(r.age_h)) + 'h' : Math.round(r.age_h / 24) + 'd'} <small>old</small></span>` : ''}</div>
      ${(r.flags || []).length ? `<ul class="rd-flags">${r.flags.map(f => `<li class="${esc(f.tone)}">${esc(f.text)}</li>`).join('')}</ul>` : ''}
      <div class="rd-foot"><span class="faint">Spotted ${esc(ago(r.t))}</span><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">Chart on DexScreener</a></div></article>`).join('')}</div>`
      : '<p class="empty">Nothing is taking off right now. Coins show up here when they’re up 20%+ in an hour with real money trading.</p>'}`;
}
function renderWatch() { renderMoves(); renderSpeeches(); renderRadar(); markTape(); }
async function loadWatch() { try { WATCH.d = await api('watch', 30e3); renderWatch(); } catch {} }
async function loadThreads() {
  try { const d = await api('threads', 5 * 60e3); TH.list = d.threads || []; TH.byStory = {}; TH.list.forEach(t => (t.live || []).forEach(id => { if (!TH.byStory[id]) TH.byStory[id] = t; })); TH.loaded = true; } catch {}
  renderThreadStrip(); markThreads();
}
function renderThreadStrip() {
  const el = $('#thStrip'); if (!el) return;
  // Dec 13: a section page shows only the stories that move its market (Stocks & futures: the ones tracked on NQ)
  const pool = el.dataset.mk ? TH.list.filter(t => t.mk === el.dataset.mk) : TH.list;
  const list = pool.slice(0, shownPage === 'news' ? 8 : 6);
  if (!list.length) { el.hidden = true; return; }
  const open = el.querySelector('.sec-ai-out.air-box');
  const html = `<div class="sec-row th-head"><h2 class="sec">Developing stories</h2><button type="button" class="ai-btn sm" data-secai="stories" aria-expanded="false">${SPARK}<span>Breakdown<span class="th-ai-x"> of all of them</span></span></button></div>
    <div class="sec-ai-out"></div>
    <div class="th-list">${list.map(t => `<button type="button" class="th-item ${esc(t.status)}" data-th="${esc(t.id)}" aria-label="Open the story: ${esc(t.title)}">
      <i class="th-dot" aria-hidden="true"></i>
      <span class="th-main"><b>${esc(t.title)}${thFollowing(t.id) ? ' ★' : ''}</b><span class="th-l">${esc(t.latest.title)}</span></span>
      <span class="th-side"><span class="th-st">${esc(t.statusTxt.split('. ')[0].replace(/^Heating up: /, '').replace(/ new headlines? in the last 3 hours/, ' new in 3h'))}</span>${t.since ? `<span class="th-mv ${t.since.change > 0 ? 'up' : t.since.change < 0 ? 'down' : ''}">${esc(thMoveTxt(t.since).replace(/ since this round began/, ''))}</span>` : ''}</span>
      <span class="th-go" aria-hidden="true">›</span></button>`).join('')}</div>`;
  if (el._html === html && !el.hidden) return;
  el.innerHTML = html; el._html = html;
  if (open) el.querySelector('.sec-ai-out').replaceWith(open);
  el.hidden = false;
}
function markThreads() {
  if (!TH.loaded) return;
  main.querySelectorAll('[data-id]:not([data-thd])').forEach(li => {
    li.dataset.thd = 1;
    const t = TH.byStory[li.dataset.id]; if (!t) return;
    const host = li.querySelector('.meta, .nr-meta') || li; if (host.querySelector('.th-chip')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'th-chip'; b.dataset.th = t.id;
    b.innerHTML = `Part of: <b>${esc(t.title)}</b> · ${t.count} updates`; host.appendChild(b);
  });
}
async function openThread(id) {
  let o = $('#thModal');
  if (!o) { o = document.createElement('div'); o.id = 'thModal'; o.className = 'lsr'; document.body.appendChild(o); }
  o.hidden = false; document.body.classList.add('room-open');
  o.innerHTML = `<div class="lsr-in th-box" role="dialog" aria-modal="true" aria-label="Story thread"><div class="lsr-top"><p class="lsr-k"><span class="ls-dot"></span>Developing story</p><button type="button" class="lsr-x th-x" aria-label="Close">×</button></div><div id="thBody">${skel(4, 'Loading the story…')}</div></div>`;
  const close = () => { o.hidden = true; o.innerHTML = ''; document.body.classList.remove('room-open'); };
  o.querySelector('.th-x').onclick = close; o.onclick = ev => { if (ev.target === o) close(); };
  try {
    const d = await api('thread?id=' + encodeURIComponent(id), 3 * 60e3);
    const b = $('#thBody'); if (!b) return;
    if (d.missing) { b.innerHTML = '<p class="empty">This story has gone quiet and isn’t tracked any more.</p>'; return; }
    const on = thFollowing(id);
    b.innerHTML = `<p class="th-kick">${esc(d.kicker)}</p>
      <div class="th-head"><h2 class="lsr-h">${esc(d.title)}</h2><button type="button" class="btn-ghost sm th-fol${on ? ' on' : ''}" data-thf="${esc(id)}" aria-pressed="${on}">${on ? '★ Following' : '☆ Follow'}</button></div>
      <p class="th-sum">${esc(d.summary)}</p>
      ${thLeanHTML(d)}
      <div class="th-ai"><button type="button" class="ai-btn" id="thAiBtn">${SPARK}Breakdown of this story</button><div id="thAiOut"></div></div>
      ${thChart(d)}
      <p class="hist-cap">Timeline</p>
      <ol class="th-tl">${d.items.map((x, ii) => `<li id="tht${ii}"><span class="th-when">${new Date(x.t).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' })}<small>${fmtTime(x.t)}</small></span><span class="th-it">${x.link ? `<a href="${esc(safeUrl(x.link))}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}<small>${esc(x.source || '')}</small></span><span class="th-mv ${x.next ? (x.next.way === 'up' ? 'up' : x.next.way === 'down' ? 'down' : '') : ''}">${x.next ? esc(rhymeMove(x.next.move, x.next.unit)) : x.closed ? '<small class="faint">Market closed</small>' : ''}</span></li>`).join('')}</ol>
      <p class="rh-foot">Grouped automatically from the headlines the site has saved. The number on the right is how ${esc(d.name)} moved in the hour after each headline (none when the market was closed). Follow a story to get an alert when a new headline lands.</p>`;
    const ab = $('#thAiBtn'); if (ab) ab.onclick = async () => {
      const out = $('#thAiOut'); ab.disabled = true; out.innerHTML = skel(2, 'Reading the story…');
      try { const x = await postAI('threadai', { id, markets: airMarkets() }); plan.used = x.used; x.id = id; out.innerHTML = x.v === 2 ? storyAIHTML(x, d.title) : airResultHTML(x, d.title); ab.hidden = true; }
      catch (e) { out.innerHTML = upsellHTML(e.why, /switched on/.test(e.message) ? 'Breakdowns aren’t switched on yet. The story read above is from the site’s rules.' : e.message); }
      ab.disabled = false;
    };
    // remember that the reader has seen the latest chapter
    const f = thFollow(); const me2 = f.find(x => x.id === id); if (me2 && d.items[0]) { me2.last = Math.max(me2.last || 0, d.items[0].t); store.set('thFollow', f); }
  } catch (e) { const b = $('#thBody'); if (b) b.innerHTML = errBox('this story', e.message); }
}
// The AI read on a story, answering: what's going on, where is my market likely headed, what would change that, what to watch
const SAI_DIR = { up: 'Leans higher over the next day', down: 'Leans lower over the next day', unclear: 'Doesn’t touch this market' };
const SAI_STAGE = { 'just starting': 'Just starting', building: 'Building', peaking: 'At its peak', fading: 'Fading', over: 'Mostly over' };
function storyAIHTML(x, title) {
  const deep = plan.tier === 'pro' ? `<button type="button" class="linkbtn air-deep" data-deep="${esc(title)}">Deep dive</button>` : '';
  const reads = x.reads.map(r => `<div class="sai-m">
      <div class="sai-top"><b>${esc(r.label)}</b><span class="pill ${r.dir === 'up' ? 'up' : r.dir === 'down' ? 'down' : ''}">${r.dir === 'up' ? '↑ ' : r.dir === 'down' ? '↓ ' : ''}${SAI_DIR[r.dir]}${r.dir === 'up' || r.dir === 'down' ? riskTag(r.conf === 'high' ? 'low' : 'high') : ''}</span></div>
      <p>${esc(r.why)}</p>
      ${r.up_if || r.down_if ? `<ul class="sai-if">${r.up_if ? `<li class="up"><b>↑ Higher if</b> ${esc(r.up_if.replace(/^(it |if )/i, ''))}</li>` : ''}${r.down_if ? `<li class="down"><b>↓ Lower if</b> ${esc(r.down_if.replace(/^(it |if )/i, ''))}</li>` : ''}</ul>` : ''}
    </div>`).join('');
  return `<div class="air-head">${SPARK}<b>Breakdown</b><span>${x.used} of ${x.limit} used today</span></div>
    ${x.now ? `<p class="hist-cap">What’s going on</p><p class="sai-now">${esc(x.now)}</p><p class="hist-cap">What it means for your markets</p>` : ''}
    ${reads}
    ${x.stage ? `<p class="sai-stage"><b>Where the story is: ${esc(SAI_STAGE[x.stage] || x.stage)}.</b> ${esc(x.stage_why || '')}</p>` : ''}
    ${x.watch && x.watch.length ? `<p class="hist-cap">What to watch next</p><ul class="sai-watch">${x.watch.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${srcHTML(x.sources)}<p class="hist-cap">Ask about this story</p>${chatHTML('story:' + (x.id || title), 'story', { id: x.id })}
    <div class="air-foot">${deep}<span>For the next day. A best guess from the headlines and prices, not a promise or financial advice.</span></div><div class="air-deepbox" hidden></div>`;
}
function thLeanHTML(d) {
  const L = d.lean || {}, mks = [...new Set([d.mk, ...rhymeMks()])].slice(0, 2);
  const rows = mks.map(k => { let x = L[k]; if (!x) return ''; const nm = RH_NAME[k];
    // Dec 13: one direction, never "mixed"; a market the headlines don't point either way isn't listed
    const dir = x.dir === 'up' || x.dir === 'down' ? x.dir : x.up > x.down ? 'up' : x.down > x.up ? 'down' : null;
    if (!dir) return '';
    x = { ...x, dir };
    const head = dir === 'up' ? `${nm}: headlines point higher` : `${nm}: headlines point lower`;
    const rest = x.n - x.up - x.down;
    return `<div class="th-lean-r"><span class="pill ${x.dir || ''}"><b>${esc(head)}</b></span><span class="br">Of the last ${x.n} headlines, ${x.up} point to ${esc(nm)} going up, ${x.down} to it going down${rest > 0 ? `, and ${rest} don’t point either way` : ''}.</span></div>`; }).join('');
  return rows ? `<div class="th-lean"><p class="hist-cap">What the headlines say</p>${rows}<p class="rh-foot">The site’s headline reader counts which way each headline points, newest counting most. For the full picture, tap Breakdown.</p></div>` : '';
}
// The story chart: price through the story, a dot for each headline. Point at it to read the price and the
// headline at that moment; tap a dot to jump to that headline in the timeline below.
const THC = new Map();
function thChart(d) {
  const pts = d.series || []; if (pts.length < 5) return '';
  const W = 600, H = 150, pad = 6, n = pts.length;
  const vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), sp = (hi - lo) || 1;
  // x by position in trading time, so nights and weekends the market was closed aren't drawn as flat lines
  const xi = i => pad + i / ((n - 1) || 1) * (W - pad * 2), y = v => pad + (hi - v) / sp * (H - pad * 2 - 14);
  const idx = t => { let i = pts.findIndex(p => p[0] >= t); return i < 0 ? n - 1 : i; };
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${xi(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const area = `${path}L${xi(n - 1).toFixed(1)},${H - 16}L${xi(0).toFixed(1)},${H - 16}Z`;
  const brk = (d.breaks || []).filter(t => t > pts[0][0]).map(t => { const i = idx(t), xx = (xi(Math.max(0, i - 0.5))).toFixed(1); return `<line x1="${xx}" x2="${xx}" y1="${pad}" y2="${H - 16}" class="th-brk"/>`; }).join('');
  const marks = d.items.map((it, ii) => ({ it, ii })).filter(({ it }) => it.t >= pts[0][0] - 6 * 36e5 && it.t <= pts[n - 1][0]).map(({ it, ii }) => ({ it, ii, k: idx(it.t) }));
  const dots = marks.map(({ it, ii, k }) => `<circle cx="${xi(k).toFixed(1)}" cy="${y(pts[k][1]).toFixed(1)}" r="3.4" class="th-pt ${it.next ? it.next.way : 'closed'}" data-ii="${ii}"/>`).join('');
  const lab = t => new Date(t).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
  const key = 'c' + Math.random().toString(36).slice(2, 8);
  THC.set(key, { d, pts, marks, W, H, xi, y });
  return `<p class="hist-cap">${esc(d.name)} through the story · each dot is a headline${(d.breaks || []).length ? ' · dashed line = market closed' : ''}</p>
    <div class="th-chart" data-thc="${key}"><svg viewBox="0 0 ${W} ${H}" class="th-svg" role="img" aria-label="${esc(d.name)} price with headline markers"><defs><linearGradient id="g${key}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--acc)" stop-opacity=".18"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#g${key})" class="th-area"/>${brk}<path d="${path}" class="th-line"/><line class="th-cross" x1="0" x2="0" y1="${pad}" y2="${H - 16}" visibility="hidden"/><circle class="th-cur" r="4" visibility="hidden"/>${dots}<text x="${pad}" y="${H - 2}" class="hl">${lab(pts[0][0])}</text><text x="${W - pad}" y="${H - 2}" text-anchor="end" class="hl">${lab(pts[n - 1][0])}</text></svg>
    <div class="th-tip" hidden></div></div>
    <p class="th-hint">Point at the chart to see the price and the headline at that moment. Tap a dot to jump to it in the timeline.</p>`;
}
function thChartMove(box, ev) {
  const C = THC.get(box.dataset.thc); if (!C) return;
  const svg = box.querySelector('svg'), r = svg.getBoundingClientRect();
  const sx = (ev.clientX - r.left) / r.width * C.W;
  const n = C.pts.length, i = Math.max(0, Math.min(n - 1, Math.round((sx - 6) / (C.W - 12) * (n - 1))));
  // a headline within ~10px wins
  let near = null, best = 1e9;
  C.marks.forEach(m => { const dx = Math.abs(C.xi(m.k) - sx); if (dx < best) { best = dx; near = m; } });
  const m = near && best < 10 ? near : null, k = m ? m.k : i, p = C.pts[k];
  const cx = C.xi(k), cy = C.y(p[1]);
  const cross = svg.querySelector('.th-cross'), cur = svg.querySelector('.th-cur');
  cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
  cur.setAttribute('cx', cx); cur.setAttribute('cy', cy); cur.setAttribute('visibility', 'visible');
  svg.querySelectorAll('.th-pt.on').forEach(x => x.classList.remove('on'));
  if (m) { const dot = svg.querySelector(`.th-pt[data-ii="${m.ii}"]`); if (dot) dot.classList.add('on'); }
  const first = C.pts[0][1], chg = p[1] - first, unit = C.d.unit || '';
  const when = new Date(p[0]).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtP = v => v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 4 : 2 });
  const tip = box.querySelector('.th-tip');
  tip.innerHTML = `<span class="th-tip-t">${esc(when)}</span><b>${esc(C.d.name)} ${fmtP(p[1])}</b><span class="${chg >= 0 ? 'up' : 'down'}">${chg >= 0 ? '+' : ''}${fmtP(chg)}${unit === 'pts' ? ' pts' : ''} since the story began</span>${m ? `<span class="th-tip-h">“${esc(m.it.title)}”${m.it.source ? ` <small>${esc(m.it.source)}</small>` : ''}</span>${m.it.next ? `<span class="${m.it.next.way === 'up' ? 'up' : m.it.next.way === 'down' ? 'down' : ''}">Next hour: ${esc(rhymeMove(m.it.next.move, m.it.next.unit))}</span>` : m.it.closed ? '<span class="faint">Market closed when it came out</span>' : ''}` : ''}`;
  tip.hidden = false;
  const bw = box.clientWidth, tw = tip.offsetWidth, px = cx / C.W * bw;
  tip.style.left = Math.max(0, Math.min(bw - tw, px - tw / 2)) + 'px';
}
function thChartLeave(box) {
  const svg = box.querySelector('svg'); if (!svg) return;
  svg.querySelectorAll('.th-cross, .th-cur').forEach(x => x.setAttribute('visibility', 'hidden'));
  svg.querySelectorAll('.th-pt.on').forEach(x => x.classList.remove('on'));
  const tip = box.querySelector('.th-tip'); if (tip) tip.hidden = true;
}
document.addEventListener('pointermove', ev => { const box = ev.target.closest && ev.target.closest('.th-chart'); if (box) thChartMove(box, ev); });
document.addEventListener('pointerleave', ev => { if (ev.target.classList && ev.target.classList.contains('th-chart')) thChartLeave(ev.target); }, true);
document.addEventListener('click', ev => {
  const box = ev.target.closest && ev.target.closest('.th-chart'); if (!box) return;
  const on = box.querySelector('.th-pt.on'); if (!on) return;
  const li = document.getElementById('tht' + on.dataset.ii); if (!li) return; track('story-chart');
  li.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash');
});
document.addEventListener('click', ev => {
  const f = ev.target.closest('[data-thf]'); if (f) { ev.preventDefault(); ev.stopPropagation(); thToggle(f.dataset.thf); return; }
  const b = ev.target.closest('[data-th]'); if (!b) return;
  ev.preventDefault(); openThread(b.dataset.th);
});
document.addEventListener('keydown', ev => { const o = $('#thModal'); if (ev.key === 'Escape' && o && !o.hidden) { o.hidden = true; o.innerHTML = ''; document.body.classList.remove('room-open'); } });

// ---------- Rows that scroll sideways (top menu, timeframes, story cards) show a fade on the side that has more ----------
const HSCROLL = '.nav, .tfbar, .tn-strip, .th-row';
function markScrollers(root = document) {
  root.querySelectorAll(HSCROLL).forEach(el => {
    const upd = () => { const more = el.scrollWidth - el.clientWidth > 2; el.classList.toggle('more-r', more && el.scrollLeft + el.clientWidth < el.scrollWidth - 2); el.classList.toggle('more-l', more && el.scrollLeft > 2); };
    if (!el.dataset.hs) { el.dataset.hs = 1; el.addEventListener('scroll', upd, { passive: true }); }
    upd();
  });
  // keep the current page's menu item in view on small screens
  // Dec 13 (Alex couldn't scroll the menu to the end on his phone): only when the page changes, never on the page's own
  // updates (prices tick every second, which kept snapping the menu back to the current page)
  const on = document.querySelector('.nav [aria-current="page"], .nav .on'); if (on && window.innerWidth < 700) { const nav = on.closest('.nav'), key = on.getAttribute('href') || on.textContent; if (nav && nav.dataset.centered !== key) { nav.dataset.centered = key; nav.scrollLeft = Math.max(0, on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2); } }
}
addEventListener('resize', () => markScrollers());
new MutationObserver(() => { clearTimeout(markScrollers.t); markScrollers.t = setTimeout(markScrollers, 150); }).observe(document.documentElement, { childList: true, subtree: true });

// ---------- Load every tab's data in the background once the first page is up, so switching tabs is instant ----------
let prefetchAt = 0;
// Everything any page asks for when it opens (checked by recording each page's requests)
function everyRoute() {
  const q = profileQuery(), free = isPaid() ? { free: true } : {};
  const timing = [...new Set([...timingKeys(), store.get('timingKey', ''), 'BTC'].filter(k => TIMING_NAME[k]))];
  const recap = [...new Set([store.get('recap:futRecap', 'NQ'), store.get('recap:fxRecap', 'EURUSD'), store.get('recap:cRecap', 'BTC')])];
  return [['wire?section=all', 60e3], ['movers', 180e3], ['world', 120e3], ['crypto', 120e3], ['memes', 120e3], ['calendar', 10 * 60e3], ['earnings', 30 * 60e3], ['threads', 5 * 60e3],
    ['markets?section=futures', 120e3], ['markets?section=forex', 120e3], ['markets?section=options', 120e3],
    ['wire?section=futures', 60e3], ['wire?section=forex', 60e3], ['wire?section=crypto', 60e3], ['wire?section=options', 60e3],
    ['desk?' + q, 5 * 60e3, free], ...['futures', 'stocks', 'forex', 'crypto', 'memes', 'options'].map(f => ['desk?' + q + '&focus=' + f, 5 * 60e3, free]), ['memedesk?' + q, 3 * 60e3, free],
    ['calls', 5 * 60e3], ['guard', 5 * 60e3], ...timing.map(k => ['timing?m=' + k, 15 * 60e3]), ...recap.map(k => ['recap?sym=' + k, 3 * 60e3])];
}
// At start-up: everything at once (the loading screen waits for it), plus the calendar's results for this week
function preloadEverything() {
  if (!started) return [];
  loadGuard();
  const today = nyParts().date, ws = weekStart(today);
  const days = Array.from({ length: 7 }, (_, k) => addDay(ws, k)).filter(d => d <= today);
  // "your plan, replayed" for each market the reader trades (same settings the page's card uses)
  // (a card with no plan of the reader's own asks with no strategies, so both versions are loaded)
  const plans = myMarkets().filter(m => PULSE_KEY[m] && m !== 'stocks').flatMap(m => [stratsFor(m).join(','), '']).map((st, i, arr) => [myMarkets().filter(m => PULSE_KEY[m] && m !== 'stocks')[Math.floor(i / 2)], st]).map(([m, st]) => {
    const ss = daySession(m), el = { dataset: { mk: m, tk: PULSE_KEY[m], from: ss.from, to: ss.to, st } };
    const fu = st.split(',').filter(Boolean).map(sid => { const f = followUps(m, sid); return f.length ? `${sid}:${f.join('.')}` : ''; }).filter(Boolean).join(';');
    const inst = recapInstruments(el)[0];
    return inst ? 'recap?' + new URLSearchParams({ i: inst, from: ss.from, to: ss.to, st, fu }).toString() : null;
  }).filter((k, i, a) => k && a.indexOf(k) === i);
  // the briefing's own day plans name their strategies, and its "your plan, replayed" card asks with exactly those,
  // so once each briefing arrives its replays are loaded too (the loading screen waits for them as well)
  const dayplanReplays = d => Promise.all((d && d.dayplan || []).map(p => {
    const ss = daySession(p.market), st = (p.plans || []).map(x => x.strategy).join(',');
    const el = { dataset: { mk: p.market, tk: p.timing || 'NQ', from: ss.from, to: ss.to, st } };
    const fu = st.split(',').filter(Boolean).map(sid => { const f = followUps(p.market, sid); return f.length ? `${sid}:${f.join('.')}` : ''; }).filter(Boolean).join(';');
    const inst = recapInstruments(el)[0];
    return inst ? api('recap?' + new URLSearchParams({ i: inst, from: ss.from, to: ss.to, st, fu }).toString(), 10 * 60e3, { ahead: true }).catch(() => {}) : null;
  }));
  return [...everyRoute().map(([path, ttl, opt]) => api(path, ttl, { ...(opt || {}), ahead: true }).then(d => /^desk\?/.test(path) ? dayplanReplays(d) : null).then(() => {}, () => {})),
    ...plans.map(k => api(k, 10 * 60e3, { ahead: true }).then(() => {}, () => {})), ...days.map(d => ffDayResults(d).then(() => {}, () => {}))];
}
// After that, every 2 minutes in the background, one at a time when the browser is idle
function prefetchAll(force) {
  if (!started || (!force && Date.now() - prefetchAt < 2 * 60e3)) return;
  prefetchAt = Date.now();
  loadGuard();
  const list = everyRoute();
  let i = 0;
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2000 }) : (f) => setTimeout(f, 200);
  const next = () => {
    if (i >= list.length || document.visibilityState !== 'visible') return;
    const [path, ttl, opt] = list[i++];
    api(path, ttl, { ...(opt || {}), ahead: true }).catch(() => {}).finally(() => idle(next));
  };
  idle(next);
}
// a short fade when switching pages
function pageIn() {
  // mid page change (the old page has faded out): the rise starts once the new page has finished drawing, see leavePage
  if (main.classList.contains('pg-out')) { pageIn.wait = true; return; }
  riseIn();
}
function riseIn() {
  if (main.classList.contains('pg-in')) { main.classList.remove('pg-in'); void main.offsetWidth; } // only a restart needs a re-layout
  main.classList.add('pg-in');
  clearTimeout(pageIn.t); pageIn.t = setTimeout(() => main.classList.remove('pg-in'), 1300);
}
// Dec 14 (Alex: transitions weren't smooth on his computer, perfect on his iPhone): building a page takes a slower computer
// a few hundred milliseconds. The new page is built while the screen is faded out, and only rises in once the computer is
// free, so the rise itself never stutters.
const settle = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 180 }) : setTimeout(r, 60)))));

// ---------- Feature use counts: how often each interactive piece is used (a count per feature per day, nothing about who) ----------
const trackLast = new Map();
function track(f) {
  const now = Date.now(); if (now - (trackLast.get(f) || 0) < 8e3) return; trackLast.set(f, now);
  try { const sb = sbClient(); if (sb) sb.rpc('open_click', { f }).then(() => {}, () => {}); } catch {}
}

// ---------- A small popover anchored to a button (price path behind a headline) ----------
let pxPop = null, pxFor = null;
function pxClose() { if (pxPop) { pxPop.hidden = true; pxPop.innerHTML = ''; } if (pxFor) { pxFor.setAttribute('aria-expanded', 'false'); pxFor = null; } }
function pxPlace(b) {
  const r = b.getBoundingClientRect(), pw = Math.min(360, innerWidth - 32);
  pxPop.style.width = pw + 'px';
  pxPop.style.left = Math.round(Math.min(Math.max(16, r.left), innerWidth - pw - 16)) + 'px';
  const h = pxPop.offsetHeight, below = r.bottom + 8 + h < innerHeight || r.top < h + 16;
  pxPop.style.top = Math.round(below ? r.bottom + 8 : r.top - 8 - h) + 'px';
}
async function pxOpen(b) {
  if (pxFor === b) { pxClose(); return; }
  pxClose();
  if (!pxPop) { pxPop = document.createElement('div'); pxPop.className = 'px-pop'; pxPop.setAttribute('role', 'dialog'); pxPop.setAttribute('aria-label', 'Price since the story broke'); document.body.append(pxPop); }
  pxFor = b; b.setAttribute('aria-expanded', 'true'); track('since-chart');
  const k = b.dataset.rk, t = +b.dataset.rt;
  pxPop.innerHTML = `<p class="px-h">Price since the story broke</p>${skel(2, 'Loading the price path…')}`; pxPop.hidden = false; pxPlace(b);
  let d;
  try { d = await api(`since?k=${encodeURIComponent(k)}&t=${t}`, 60e3, { ahead: true }); } catch { d = null; }
  if (pxFor !== b) return;
  if (!d || !d.pts || d.pts.length < 3) { pxPop.innerHTML = `<p class="px-h">Price since the story broke</p><p class="faint small">Not enough trading since this story to draw a chart yet.</p>`; pxPlace(b); return; }
  const last = d.pts[d.pts.length - 1][1], ch = last - d.from;
  const amt = v => d.pip ? `${Math.round(v / d.pip)} pips` : d.unit === '$' ? '$' + num(Math.abs(v), d.dp) : `${num(Math.abs(v), d.dp)} ${d.unit}`;
  const sign = v => v > 0 ? '+' : v < 0 ? '−' : '';
  const chTxt = d.pip ? `${sign(ch)}${Math.abs(Math.round(ch / d.pip))} pips` : `${sign(ch)}${amt(ch)}`;
  const hiUp = d.hi - d.from, loDn = d.from - d.lo;
  pxPop.innerHTML = `<div class="px-top"><p class="px-h">${esc(d.label)} since the story broke</p><button type="button" class="linkbtn px-x" aria-label="Close">✕</button></div>
    <p class="px-big ${ch > 0 ? 'up' : ch < 0 ? 'down' : 'flat'}">${esc(chTxt)}<small>${fmtTime(t)} → now</small></p>
    ${hoverChartHTML(d.pts.map(p => p[1]), d.pts.map(p => p[0]), { dp: d.dp, h: 80, since: 'since the story', baseVal: d.from, chUnit: d.unit, pip: d.pip })}
    <dl class="wm-st px-st"><div><dt>At the story</dt><dd>${num(d.from, d.dp)}</dd></div><div><dt>Now</dt><dd>${num(last, d.dp)}</dd></div><div><dt>Highest since</dt><dd>${num(d.hi, d.dp)}</dd></div><div><dt>Lowest since</dt><dd>${num(d.lo, d.dp)}</dd></div></dl>
    <p class="px-note">${Math.abs(ch) < Math.max(hiUp, loDn) * 0.35 && Math.max(hiUp, loDn) > 0 ? `It moved ${amt(Math.max(hiUp, loDn))} at most, then gave most of it back.` : hiUp > loDn * 2 ? 'Mostly a move up since the story.' : loDn > hiUp * 2 ? 'Mostly a move down since the story.' : 'Price has swung both ways since the story.'} Other news can move price too, so this isn’t all down to one headline.</p>`;
  pxPlace(b);
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.rx-btn');
  if (b) { ev.preventDefault(); ev.stopPropagation(); pxOpen(b); return; }
  if (ev.target.closest && ev.target.closest('.px-x')) { pxClose(); return; }
  if (pxPop && !pxPop.hidden && !(ev.target.closest && ev.target.closest('.px-pop'))) pxClose();
});
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && pxPop && !pxPop.hidden) { const b = pxFor; pxClose(); if (b) b.focus(); } });
addEventListener('scroll', () => { if (pxPop && !pxPop.hidden && pxFor) { const r = pxFor.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) pxClose(); else pxPlace(pxFor); } }, { passive: true });

// ---------- Saved stories: kept in this browser, and on the reader's account when signed in so they follow them to every device ----------
const SV_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 3.5h12a.5.5 0 01.5.5v16.3a.4.4 0 01-.65.3L12 16.5l-5.85 4.1a.4.4 0 01-.65-.3V4a.5.5 0 01.5-.5z" fill="var(--sv-fill,none)" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const SAVED = { list: store.get('saved', []), synced: false };
const svHas = link => SAVED.list.some(x => x.link === link);
function svBtn(x) {
  if (!x || !x.link || !/^https?:/i.test(x.link)) return '';
  const on = svHas(x.link);
  return `<button type="button" class="sv-btn" data-sv="${esc(x.link)}" data-svt="${esc(x.title || '')}" data-svs="${esc(x.source || '')}" data-svtime="${+x.time || ''}" aria-pressed="${on}" aria-label="${on ? 'Remove from saved' : 'Save this story'}" title="${on ? 'Saved' : 'Save for later'}">${SV_ICON}</button>`;
}
function svStore() { store.set('saved', SAVED.list.slice(0, 200)); const n = $('#svN'); if (n) n.textContent = SAVED.list.length || ''; }
async function svSync() {
  if (SAVED.synced || !me.user) return;
  try {
    const sb = sbClient(); if (!sb) return;
    const { data, error } = await sb.from('open_saved').select('link, title, source, story_time, saved_at').order('saved_at', { ascending: false }).limit(200);
    if (error) return;
    const remote = (data || []).map(r => ({ link: r.link, title: r.title, source: r.source, time: r.story_time ? Date.parse(r.story_time) : null, at: Date.parse(r.saved_at) }));
    const missing = SAVED.list.filter(x => !remote.some(r => r.link === x.link));
    if (missing.length) await sb.from('open_saved').insert(missing.map(x => ({ user_id: me.user.id, link: x.link, title: x.title.slice(0, 300), source: x.source, story_time: x.time ? new Date(x.time).toISOString() : null })));
    SAVED.list = [...remote, ...missing].sort((a, b) => (b.at || 0) - (a.at || 0)); SAVED.synced = true; svStore();
  } catch {}
}
function svToggle(b) {
  const link = b.dataset.sv, on = svHas(link);
  if (on) SAVED.list = SAVED.list.filter(x => x.link !== link);
  else SAVED.list.unshift({ link, title: b.dataset.svt, source: b.dataset.svs, time: +b.dataset.svtime || null, at: Date.now() });
  svStore(); track(on ? 'unsave' : 'save');
  document.querySelectorAll('.sv-btn').forEach(x => { if (x.dataset.sv === link) { x.setAttribute('aria-pressed', String(!on)); x.setAttribute('aria-label', on ? 'Save this story' : 'Remove from saved'); x.title = on ? 'Save for later' : 'Saved'; } });
  if (!on) toast('Saved', me.user ? 'Find it under News → Saved, on any device.' : 'Find it under News → Saved. Sign in to keep it on every device.');
  if (me.user) { const sb = sbClient(); if (sb) (on ? sb.from('open_saved').delete().eq('user_id', me.user.id).eq('link', link) : sb.from('open_saved').insert({ user_id: me.user.id, link, title: b.dataset.svt.slice(0, 300), source: b.dataset.svs, story_time: +b.dataset.svtime ? new Date(+b.dataset.svtime).toISOString() : null })).then(() => {}, () => {}); }
  if (main.dataset.page === 'news' && store.get('newsFilter', {}).saved) { const w = $('#wireList'); if (w) w.innerHTML = savedHTML(); }
}
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('.sv-btn'); if (b) { ev.preventDefault(); svToggle(b); } });
function savedHTML() {
  if (!SAVED.list.length) return `<div class="sv-empty"><p><b>No saved stories yet.</b></p><p>Tap the bookmark next to any headline to keep it here for later.${me.user ? '' : ' Sign in and your saved stories follow you to every device.'}</p></div>`;
  return `<ol class="nr-list sv-list">${SAVED.list.map(x => `<li class="nr-row"><time>${x.time ? esc(ago(x.time)) : ''}</time><div><a class="nr-t" href="${esc(safeUrl(x.link))}" target="_blank" rel="noopener">${esc(x.title)}</a><p class="nr-meta"><span>${esc(x.source || '')}</span>${x.at ? `<span>Saved ${esc(ago(x.at))}</span>` : ''}${svBtn(x)}</p></div></li>`).join('')}</ol>`;
}

// ---------- Usage (admins only, on the scorecard page) ----------
async function usageHTML() {
  const sb = sbClient(); if (!sb) return '<p class="empty">Sign in to see usage.</p>';
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const { data, error } = await sb.from('open_clicks').select('day, feature, n').gte('day', since);
  if (error) return `<p class="empty">Usage counting isn’t set up yet. It starts once the usage SQL has been run in Supabase.</p>`;
  if (!data || !data.length) return '<p class="empty">No uses counted yet. Counts start with the next visit.</p>';
  const tot = {}, today = nyParts().date, tdy = {};
  data.forEach(r => { tot[r.feature] = (tot[r.feature] || 0) + Number(r.n); if (r.day === today) tdy[r.feature] = (tdy[r.feature] || 0) + Number(r.n); });
  const rows = Object.entries(tot).sort((a, b) => b[1] - a[1]), mx = rows[0][1];
  const nameOf = f => USAGE_NAME[f] || (f.startsWith('page-') ? ((QS_PAGES.find(([, h]) => h.slice(1) === f.slice(5) || (h === '/' && f === 'page-today')) || [])[0] || f.slice(5).replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())) + ' page' : f);
  return `<div class="us-list">${rows.map(([f, n]) => `<div class="us-row"><span>${esc(nameOf(f))}</span><span class="us-bar"><i style="width:${(n / mx * 100).toFixed(1)}%"></i></span><b>${n.toLocaleString()}</b><small>${(tdy[f] || 0).toLocaleString()} today</small></div>`).join('')}</div><p class="sc-fine">Last 7 days. Each feature counts at most once every 8 seconds per visitor, and nothing about who used it is stored.</p>`;
}
const USAGE_NAME = { 'story-open': 'Story opened on the site', 'quick-chart': 'Chart pop-up (any)', 'btn-chart-story': 'Chart button on a story', 'btn-chart-lead': 'Main story market chip', 'btn-chart-stock': 'Stock or sector chart (Markets)', 'btn-chart-coin': 'Coin chart (Crypto)', 'btn-chart-dex': 'Memecoin chart', 'btn-chart-other': 'Other chart button', 'btn-strong-weak': 'Strongest vs weakest pair', 'btn-copy-address': 'Copied a memecoin address', 'btn-copy-level': 'Copied a level', 'btn-remind': 'Release reminder', 'btn-gcal': 'Add to Google Calendar', 'btn-hours': 'Session Hours toggle', 'btn-coming-up': 'Coming up release', 'btn-random-term': 'Random term', 'glossary-quiz': 'Glossary quiz', 'btn-top': 'Back to top', 'btn-heatmap-try': 'Heatmap Try it', 'btn-sector-heatmap': 'Sectors to heatmap link', 'btn-pair-chart': 'Pair price to chart', 'key-help': 'Keyboard shortcut list', 'key-number': 'Number key to switch section', 'since-chart': 'Price chart behind a headline', save: 'Saved a story', unsave: 'Removed a saved story', 'saved-view': 'Opened saved stories', 'what-if': 'What-if switch', term: 'Market term opened', 'world-row': 'World market row opened', search: 'Quick search opened', 'search-go': 'Quick search result picked', 'timing-slot': 'Timing chart slot picked', 'story-chart': 'Developing story chart dot', 'ai-read': 'Breakdown', ask: 'Ask the market', replay: 'Release replay opened' };

// ---------- Release replay: how markets moved the last several times this release came out (history, never a call) ----------
const REPLAY_RE = [/\bcore pce\b|\bpce\b|personal (income|spending)/i, /\bcore cpi\b|\bcpi\b|consumer price/i, /\bcore ppi\b|\bppi\b|producer price/i, /non-?farm|payroll|unemployment rate|average hourly earnings|employment change/i, /unemployment claims|jobless claims|initial claims/i, /\bretail sales\b/i, /\bgdp\b|gross domestic/i, /jolts|job openings/i, /federal funds rate|fomc statement|fed interest rate|rate decision/i];
const replayable = e => e && (e.country || 'USD') === 'USD' && REPLAY_RE.some(re => re.test(e.title || ''));
const rpBtn = e => replayable(e) ? `<button type="button" class="linkbtn rp-btn" data-rp="${esc(e.title)}" data-rpm="${e.time ? nyMins(e.time) : ''}"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2 12l3.5-4 3 2.5L14 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 14h12" stroke="currentColor" stroke-width="1.2" opacity=".5"/></svg>How markets moved the last times</button>` : '';
function nyMins(t) { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)); const g = Object.fromEntries(p.map(x => [x.type, x.value])); return +g.hour * 60 + +g.minute; }
const RP_COL = { above: 'var(--warn)', below: 'var(--acc)', same: 'var(--ink-3)' };
const RP_WORD = { above: 'Above forecast', below: 'Below forecast', same: 'As forecast' };
let rpEl = null, rpData = null, rpMk = 'NQ', rpBack = null;
function rpDefaultMk() { const ms = myMarkets() || []; return ms.includes('futures') || ms.includes('stocks') || ms.includes('options') ? 'NQ' : ms.includes('crypto') || ms.includes('memes') ? 'BTC' : ms.includes('forex') ? 'EURUSD' : 'NQ'; }
async function openReplay(title, usualMins, from) {
  rpBack = from || document.activeElement; track('replay');
  if (!rpEl) {
    rpEl = document.createElement('div'); rpEl.className = 'qs rp'; rpEl.hidden = true;
    rpEl.innerHTML = `<div class="qs-box rp-box" role="dialog" aria-modal="true" aria-labelledby="rpH"><div class="rp-top"><div><h2 id="rpH" class="rp-h"></h2><p class="rp-sub faint small"></p></div><button type="button" class="icon-btn rp-x" aria-label="Close">✕</button></div><div class="rp-body"></div></div>`;
    document.body.append(rpEl);
    rpEl.addEventListener('click', ev => { if (ev.target === rpEl || ev.target.closest('.rp-x')) rpClose(); const c = ev.target.closest('[data-rpk]'); if (c) { rpMk = c.dataset.rpk; rpDraw(); } });
    rpEl.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); rpClose(); } });
    rpEl.addEventListener('pointermove', ev => { const r = ev.target.closest('[data-rpi]'); rpHi(r ? r.dataset.rpi : null); });
    rpEl.addEventListener('pointerleave', () => rpHi(null), true);
  }
  rpMk = rpDefaultMk(); rpData = null;
  rpEl.querySelector('.rp-h').textContent = title; rpEl.querySelector('.rp-sub').textContent = 'How markets moved the last times it came out';
  rpEl.querySelector('.rp-body').innerHTML = skel(4, 'Loading past reports…');
  rpEl.hidden = false; document.body.classList.add('room-open'); rpEl.querySelector('.rp-x').focus();
  try { rpData = await api(`replay?title=${encodeURIComponent(title)}&c=USD${usualMins ? '&m=' + usualMins : ''}`, 30 * 60e3, { ahead: true }); } catch { rpData = null; }
  if (rpEl.hidden) return;
  rpDraw();
}
function rpClose() { if (!rpEl || rpEl.hidden) return; rpEl.hidden = true; document.body.classList.remove('room-open'); if (rpBack && rpBack.focus) rpBack.focus(); }
function rpHi(i) { if (!rpEl) return; rpEl.querySelectorAll('[data-rpi]').forEach(x => x.classList.toggle('on', i != null && x.dataset.rpi === i)); rpEl.querySelector('.rp-svg') && rpEl.querySelector('.rp-svg').classList.toggle('dim', i != null); }
function rpDraw() {
  const d = rpData, body = rpEl.querySelector('.rp-body'), h = rpEl.querySelector('.rp-h');
  if (!d || !d.supported || !d.releases || !d.releases.length) { h.textContent = 'No past reports to show yet'; body.innerHTML = `<p class="empty">The site couldn’t find earlier reports for this release. Try again later.</p>`; return; }
  const mk = d.markets.find(m => m.key === rpMk) || d.markets[0], rel = d.releases.filter(r => r.mk[mk.key]);
  h.textContent = `${d.name}: how markets moved the last ${d.releases.length} times`;
  rpEl.querySelector('.rp-sub').textContent = 'What actually happened after each report. History, not a forecast.';
  const fine = rel.filter(r => r.res === '5m'), coarse = !fine.length;
  const show = coarse ? rel : fine, x0 = coarse ? -120 : -30, x1 = coarse ? 360 : 120;
  const all = show.flatMap(r => r.mk[mk.key].pts.filter(p => p[0] >= x0 && p[0] <= x1).map(p => p[1]));
  const mx = Math.max(0.05, ...all.map(Math.abs)) * 1.12, W = 640, H = 220, X = m => (m - x0) / (x1 - x0) * W, Y = v => H / 2 - v / mx * (H / 2 - 10);
  const ticks = coarse ? [-120, 0, 120, 240, 360] : [-30, 0, 30, 60, 90, 120];
  const tLab = m => m === 0 ? 'Release' : coarse ? `${m > 0 ? '+' : '−'}${Math.abs(m / 60)}h` : `${m > 0 ? '+' : '−'}${Math.abs(m)}m`;
  const svg = `<svg class="rp-svg" viewBox="0 0 ${W} ${H + 22}" preserveAspectRatio="none" role="img" aria-label="${esc(mk.label)} after each ${esc(d.name)} report">
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="rp-zero"/>
    ${ticks.map(m => `<line x1="${X(m)}" x2="${X(m)}" y1="0" y2="${H}" class="${m === 0 ? 'rp-rel' : 'rp-grid'}"/><text x="${X(m)}" y="${H + 16}" text-anchor="middle" class="rp-tx">${tLab(m)}</text>`).join('')}
    <text x="4" y="12" class="rp-tx">+${mx.toFixed(2)}%</text><text x="4" y="${H - 4}" class="rp-tx">−${mx.toFixed(2)}%</text>
    ${show.map(r => { const i = d.releases.indexOf(r); const pts = r.mk[mk.key].pts.filter(p => p[0] >= x0 && p[0] <= x1); return `<polyline data-rpi="${i}" class="rp-line" points="${pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" style="stroke:${RP_COL[r.vs] || 'var(--ink-2)'}" vector-effect="non-scaling-stroke"/>`; }).join('')}
  </svg>`;
  const pct = v => v == null ? '—' : `<span class="${v > 0 ? 'up' : v < 0 ? 'down' : 'flat'}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%</span>`;
  const rows = [...d.releases].reverse().filter(r => r.mk[mk.key]).map(r => { const i = d.releases.indexOf(r), p = r.mk[mk.key];
    return `<tr data-rpi="${i}"><td><span class="rp-dot" style="background:${RP_COL[r.vs] || 'var(--ink-2)'}"></span>${esc(new Date(r.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }))}</td>
      <td>${r.actual ? `<b>${esc(r.actual)}</b>${r.consensus ? ` <small>vs ${esc(r.consensus)} expected</small>` : ''}` : '<small class="faint">Number not found</small>'}${r.vs ? `<small class="rp-s">${esc(RP_WORD[r.vs])}</small>` : ''}</td>
      <td>${r.res === '5m' ? pct(p.m15) : '<small class="faint">—</small>'}</td><td>${pct(p.m60)}</td><td><small>${pct(p.up)} / ${pct(p.down)}</small></td></tr>`; }).join('');
  body.innerHTML = `<div class="chips rp-mk" role="group" aria-label="Market">${d.markets.map(m => `<button type="button" class="chip" data-rpk="${m.key}" aria-pressed="${m.key === mk.key}">${esc(m.label)}</button>`).join('')}</div>
    ${d.summary && d.summary[mk.key] ? `<p class="rp-sum">${esc(d.summary[mk.key])}</p>` : ''}
    <div class="rp-legend"><span><i style="background:var(--warn)"></i>Above forecast</span><span><i style="background:var(--acc)"></i>Below forecast</span><span><i style="background:var(--ink-3)"></i>As forecast</span><span class="faint">${coarse ? 'Hourly prices (older reports)' : `Every 5 minutes, the ${fine.length} most recent reports`}</span></div>
    ${svg}
    <div class="rp-tw"><table class="rp-t"><thead><tr><th>Report</th><th>Number</th><th>15 min</th><th>1 hour</th><th>Biggest up / down in the hour</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="faint small rp-fine">Prices from Yahoo Finance; release dates from FRED and the Fed; numbers from Nasdaq’s economic calendar. Reports older than about two months only have hourly prices, so their moves are rougher. Past reactions don’t say what will happen next time.</p>`;
}
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('.rp-btn'); if (b) { ev.preventDefault(); openReplay(b.dataset.rp, +b.dataset.rpm || null, b); } });

// ---------- What if? Pick how a release comes in and see the usual reaction for each of your markets ----------
const WI_WORDS = { inflation: ['Cooler', 'Hotter'], jobs: ['Weaker', 'Stronger'], fed: ['Softer', 'Tougher'], growth: ['Weaker', 'Stronger'], cb: ['Softer', 'Tougher'], other: ['Lower', 'Higher'] };
const WI_SOFT = {
  inflation: 'Cooler inflation brings rate cuts closer. Yields and the dollar usually fall, and stocks and crypto usually rise.',
  jobs: 'Weak hiring gives the Fed room to cut. The dollar usually falls. Stocks can go either way: lower rates help, but a weak economy hurts profits.',
  fed: 'A softer-sounding Fed means cuts could come sooner. The dollar usually falls, and stocks and crypto usually rise.',
  growth: 'Weak growth data usually weighs on the dollar. For stocks it cuts both ways: rate cuts get closer, but profits may suffer.',
  cb: 'A softer central bank usually weakens its own currency.',
  other: 'Big surprises cause fast moves. The direction depends on the details.'
};
const WI_FLIP = { up: 'down', down: 'up', mixed: 'mixed' };
const wiPick = new Map(); // remembers each release's choice while the page redraws every minute
function whatIfHTML(e, kind) {
  const key = (e.name || e.title) + '|' + e.time, pick = wiPick.get(key) || 'hot', sx = TN_SURPRISE[kind], [lo, hi] = WI_WORDS[kind] || WI_WORDS.other;
  const dirOf = sym => pick === 'hot' ? sx[sym] : pick === 'soft' ? WI_FLIP[sx[sym]] : 'flat';
  const word = { soft: lo, exp: ['fed', 'cb', 'other'].includes(kind) ? 'As expected' : 'As forecast', hot: hi };
  const why = pick === 'hot' ? sx.why : pick === 'soft' ? WI_SOFT[kind] : 'Close to what traders expect means most of it is already priced in. Price often spikes both ways for a few minutes, then goes back to what it was doing.';
  return `<div class="wi" data-wik="${esc(key)}" data-wkind="${kind}">
    <div class="wi-seg" role="radiogroup" aria-label="If it comes in">${['soft', 'exp', 'hot'].map(k => `<button type="button" role="radio" data-wi="${k}" aria-checked="${k === pick}">${esc(word[k])}</button>`).join('')}</div>
    <p class="wi-arrs">${tnSyms().map(sym => { const d = dirOf(sym); return `<span>${esc(TN_NAME[sym])} <b class="tn-arr ${d}">${d === 'flat' ? '→' : TN_ARROW[d]}</b><small>${d === 'up' ? 'Usually up' : d === 'down' ? 'Usually down' : d === 'flat' ? 'Small move' : 'Either way'}</small></span>`; }).join('')}</p>
    <p class="wi-why">${esc(why)}</p></div>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.wi [data-wi]'); if (!b) return;
  const box = b.closest('.wi'), key = box.dataset.wik;
  wiPick.set(key, b.dataset.wi); track('what-if');
  const [name, t] = [key.slice(0, key.lastIndexOf('|')), +key.slice(key.lastIndexOf('|') + 1)];
  const tmp = document.createElement('div'); tmp.innerHTML = whatIfHTML({ name, time: t }, box.dataset.wkind);
  const nb = tmp.firstElementChild; box.replaceWith(nb); nb.querySelector(`[data-wi="${b.dataset.wi}"]`).focus();
});
document.addEventListener('keydown', ev => {
  const b = ev.target.closest && ev.target.closest('.wi [data-wi]'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
  const all = [...b.parentNode.querySelectorAll('[data-wi]')], i = all.indexOf(b), n = all[(i + (ev.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  ev.preventDefault(); n.click();
});

// ---------- World markets: tap a row for today's chart ----------
const WM_ROWS = new Map();
function hoverChartHTML(vals, ts, { w = 600, h = 96, dp = 2, unit = '', since = 'since the start of the day', baseVal = null, chUnit = null, pip = null } = {}) {
  const pts = vals.map((v, i) => [v, ts && ts[i]]).filter(([v]) => v != null && isFinite(v));
  if (pts.length < 3) return '<p class="faint small">Not enough trading today to draw a chart.</p>';
  const ys = pts.map(p => p[0]), mn = Math.min(...ys), mx = Math.max(...ys), r = mx - mn || 1;
  const X = i => i / (pts.length - 1) * w, Y = v => h - 6 - (v - mn) / r * (h - 12);
  const line = pts.map((p, i) => `${X(i).toFixed(1)},${Y(p[0]).toFixed(1)}`).join(' ');
  const col = ys[ys.length - 1] >= ys[0] ? 'var(--up)' : 'var(--down)';
  const base = baseVal != null ? baseVal : ys[0];
  const data = esc(JSON.stringify({ v: ys, t: pts.map(p => p[1] || null), dp, unit, w, h, mn, r, since, base, chUnit, pip }));
  return `<div class="hc" data-hc="${data}"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="${w}" y1="${Y(Math.min(mx, Math.max(mn, ys[0]))).toFixed(1)}" y2="${Y(Math.min(mx, Math.max(mn, ys[0]))).toFixed(1)}" class="hc-base"/>
    <polyline points="0,${h} ${line} ${w},${h}" class="hc-area" style="fill:${col}"/>
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
    <i class="hc-x" hidden></i><i class="hc-dot" hidden style="background:${col}"></i><div class="hc-tip" hidden></div></div>`;
}
function hcMove(el, clientX) {
  const D = JSON.parse(el.dataset.hc), box = el.getBoundingClientRect();
  const f = Math.min(1, Math.max(0, (clientX - box.left) / box.width)), i = Math.round(f * (D.v.length - 1)), v = D.v[i];
  const x = i / (D.v.length - 1) * box.width, y = (D.h - 6 - (v - D.mn) / D.r * (D.h - 12)) / D.h * box.height;
  const cx = el.querySelector('.hc-x'), dot = el.querySelector('.hc-dot'), tip = el.querySelector('.hc-tip');
  cx.hidden = dot.hidden = tip.hidden = false;
  cx.style.left = x + 'px'; dot.style.left = x + 'px'; dot.style.top = y + 'px';
  const b0 = D.base != null ? D.base : D.v[0], ch = v - b0, pc = b0 ? ch / b0 * 100 : 0;
  tip.innerHTML = `${D.t[i] ? `<small>${fmtTime(D.t[i] > 1e11 ? D.t[i] : D.t[i] * 6e4)}</small>` : ''}<b>${D.unit === '%' ? num(v, D.dp) + '%' : num(v, D.dp)}</b><span class="${ch > 0 ? 'up' : ch < 0 ? 'down' : 'flat'}">${ch >= 0 ? '+' : '−'}${D.pip ? Math.round(Math.abs(ch) / D.pip) + ' pips' : D.chUnit === '$' ? '$' + num(Math.abs(ch), D.dp) : D.chUnit ? num(Math.abs(ch), D.dp) + ' ' + D.chUnit : Math.abs(pc).toFixed(2) + '%'} ${esc(D.since || '')}</span>`;
  tip.style.left = Math.min(Math.max(x, 70), box.width - 70) + 'px';
}
document.addEventListener('pointermove', ev => { const el = ev.target.closest && ev.target.closest('.hc'); if (el) hcMove(el, ev.clientX); });
document.addEventListener('pointerleave', ev => { const el = ev.target.closest && ev.target.closest('.hc'); if (el) el.querySelectorAll('.hc-x,.hc-dot,.hc-tip').forEach(x => x.hidden = true); }, true);
function wmToggle(tr) {
  const open = tr.getAttribute('aria-expanded') === 'true';
  document.querySelectorAll('.wm-r[aria-expanded="true"]').forEach(x => { x.setAttribute('aria-expanded', 'false'); const n = x.nextElementSibling; if (n && n.classList.contains('wm-x')) n.remove(); });
  if (open) return;
  const r = WM_ROWS.get(tr.dataset.wr); if (!r) return;
  const f = v => v == null || !isFinite(v) ? '—' : r.unit === '%' ? num(v, r.dp) + '%' : num(v, r.dp);
  const rng = r.hi != null && r.lo != null && isFinite(r.hi) && isFinite(r.lo) && r.hi > r.lo ? (r.price - r.lo) / (r.hi - r.lo) : null;
  const x = document.createElement('tr'); x.className = 'wm-x';
  x.innerHTML = `<td colspan="${tr.children.length}"><div class="wm-xin">
    ${hoverChartHTML(r.spark || [], r.ts, { dp: r.dp, unit: r.unit })}
    <dl class="wm-st"><div><dt>Open</dt><dd>${f(r.open)}</dd></div><div><dt>High</dt><dd>${f(r.hi)}</dd></div><div><dt>Low</dt><dd>${f(r.lo)}</dd></div><div><dt>Now</dt><dd>${f(r.price)}</dd></div></dl>
    ${rng != null ? `<div class="wm-rng" title="Where the price sits between today’s low and high"><span>Low</span><div><i style="left:${(rng * 100).toFixed(1)}%"></i></div><span>High</span></div><p class="faint small wm-rt">${rng > 0.8 ? 'Trading near the top of today’s range.' : rng < 0.2 ? 'Trading near the bottom of today’s range.' : 'Trading in the middle of today’s range.'}</p>` : ''}
  </div></td>`;
  tr.after(x); tr.setAttribute('aria-expanded', 'true'); track('world-row');
}
document.addEventListener('click', ev => { const tr = ev.target.closest && ev.target.closest('.wm-r[data-wr]'); if (tr) wmToggle(tr); });
document.addEventListener('keydown', ev => { if (ev.key !== 'Enter' && ev.key !== ' ') return; const tr = ev.target.closest && ev.target.closest('.wm-r[data-wr]'); if (tr) { ev.preventDefault(); wmToggle(tr); } });

// ---------- Market terms: hover or tap an underlined word for its plain-English meaning ----------
const GL_SKIP = new Set(['asset', 'volume', 'long', 'short', 'margin', 'portfolio', 'index', 'sector', 'range', 'trend', 'session', 'tick', 'lot', 'call', 'put', 'premium', 'option', 'expiration', 'wallet', 'exchange', 'bond', 'earnings', 'forecast', 'support', 'resistance', 'beat', 'miss', 'timeframe', 'smart money', 'pullback', 'displacement', 'hedging', 'majors', 'crosses', 'interest rate', 'stock', 'share', 'dividend', 'news trading', 'liquidity', 'cl', 'gc', 'es', 'dev', 'iv', 'kol', 'bp', 'bos', 'ote', 'amd', 'cex', 'fx', 'spread', 'usd', 'xau']);
let GL_IDX = null;
function glIndex() {
  if (GL_IDX) return GL_IDX;
  const map = new Map();
  Object.values(GLOSSARY).forEach(list => list.forEach(([t, d]) => {
    const forms = [];
    const base = t.replace(/\s*\(.*?\)\s*/g, ' ').trim(), par = (t.match(/\(([^)]*)\)/) || [])[1];
    base.split(/\s*[\/,]\s*/).forEach(x => forms.push(x.trim()));
    if (par && !/^(options|ict|wyckoff|elliott|defi|consensus|graduation|challenge|stop run|jobs report|share)$/i.test(par)) par.split(/\s*,\s*/).forEach(x => forms.push(x.trim()));
    forms.filter(f => (f.length >= 3 || /^[A-Z]{2}$/.test(f)) && !GL_SKIP.has(f.toLowerCase())).forEach(f => {
      const k = f.toLowerCase(); if (map.has(k)) return;
      map.set(k, { term: t, def: d, cs: /^[A-Z0-9&/]{2,}$/.test(f) || /^[A-Z][a-z]?[A-Z]/.test(f), form: f });
    });
  }));
  const keys = [...map.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  GL_IDX = { map, re: new RegExp(`(?<![\\w/&-])(${keys.join('|')})(?![\\w/&-])`, 'gi') };
  return GL_IDX;
}
const GL_SEL = '.bwhy, .br, .ol > p, .sc > div, .nr-why, .tn-line, .tn-why p, .wi-why, .play-why, .tm-d-ev li, .fy-m p, .mb-sum, .th-sum, .hist-p';
let glTimer = null;
function glScan() {
  const m = document.getElementById('main'); if (!m) return;
  const boxes = [...m.querySelectorAll(GL_SEL)].filter(b => !b.dataset.glDone); if (!boxes.length) return;
  const { map, re } = glIndex();
  const seen = new Set([...m.querySelectorAll('.gl-t')].map(x => x.dataset.gl));
  boxes.forEach(box => {
    box.dataset.glDone = '1';
    let n = 0;
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement.closest('a,button,.gl-t,mark,code') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    for (let ni = 0; ni < nodes.length; ni++) {
      const node = nodes[ni];
      if (n >= 2) break;
      const txt = node.nodeValue; re.lastIndex = 0; let mt;
      while ((mt = re.exec(txt))) {
        const e = map.get(mt[1].toLowerCase());
        if (!e || (e.cs && mt[1] !== e.form) || seen.has(e.term)) continue;
        seen.add(e.term); n++;
        const after = node.splitText(mt.index); after.nodeValue = after.nodeValue.slice(mt[1].length);
        const b = document.createElement('button'); b.type = 'button'; b.className = 'gl-t'; b.dataset.gl = e.term; b.textContent = mt[1];
        b.setAttribute('aria-label', `${mt[1]}: what it means`);
        node.after(b);
        nodes.splice(ni + 1, 0, after); // check the rest of this text next
        break;
      }
    }
  });
}
function glQueue() { clearTimeout(glTimer); glTimer = setTimeout(() => (window.requestIdleCallback || setTimeout)(glScan), 150); }
new MutationObserver(glQueue).observe(document.getElementById('main'), { childList: true, subtree: true });
let glPop = null, glHide = null;
function glShow(b, pin) {
  const { map } = glIndex(), term = b.dataset.gl;
  const e = [...map.values()].find(x => x.term === term); if (!e) return;
  clearTimeout(glHide);
  if (!glPop) { glPop = document.createElement('div'); glPop.className = 'gl-pop'; glPop.setAttribute('role', 'tooltip'); glPop.id = 'glPop'; document.body.append(glPop);
    glPop.addEventListener('pointerenter', () => clearTimeout(glHide)); glPop.addEventListener('pointerleave', () => { if (!glPop.dataset.pin) glHide = setTimeout(glClose, 200); }); }
  const slug = term.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  glPop.innerHTML = `<b>${esc(term)}</b><p>${esc(e.def)}</p><a href="/glossary#t-${esc(slug)}">More market terms</a>`;
  glPop.hidden = false; if (pin) glPop.dataset.pin = '1'; else delete glPop.dataset.pin; track('term');
  b.setAttribute('aria-describedby', 'glPop');
  const r = b.getBoundingClientRect(), pw = Math.min(320, innerWidth - 32);
  glPop.style.width = pw + 'px';
  glPop.style.left = Math.round(Math.min(Math.max(16, r.left + r.width / 2 - pw / 2), innerWidth - pw - 16)) + 'px';
  const below = r.bottom + 8 + glPop.offsetHeight < innerHeight;
  glPop.style.top = Math.round(below ? r.bottom + 8 : r.top - 8 - glPop.offsetHeight) + 'px';
}
function glClose() { if (glPop) { glPop.hidden = true; delete glPop.dataset.pin; } }
document.addEventListener('pointerover', ev => { if (ev.pointerType !== 'mouse') return; const b = ev.target.closest && ev.target.closest('.gl-t'); if (b) { clearTimeout(glHide); glHide = setTimeout(() => glShow(b), 220); } });
document.addEventListener('pointerout', ev => { if (ev.pointerType !== 'mouse') return; const b = ev.target.closest && ev.target.closest('.gl-t'); if (b && glPop && !glPop.dataset.pin) { clearTimeout(glHide); glHide = setTimeout(glClose, 200); } });
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.gl-t');
  if (b) { ev.preventDefault(); glShow(b, true); return; }
  if (glPop && !glPop.hidden && !ev.target.closest('.gl-pop')) glClose();
});
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') glClose(); });
addEventListener('scroll', () => { if (glPop && !glPop.hidden) glClose(); }, { passive: true });

// ---------- Quick search: jump to any page, market term or headline (press / or Ctrl+K) ----------
const QS_PAGES = [
  ['Today', '/', 'Your briefing, live read and what’s next'], ['News', '/news', 'Every story that matters, ranked'], ['Markets', '/markets', 'World prices, sectors and the biggest stocks'],
  ['Heatmaps', '/heatmaps', 'The whole market at a glance'], ['Stocks & futures', '/futures', 'NQ, ES and US stocks'], ['Forex', '/forex', 'Currencies and the dollar'],
  ['Crypto', '/crypto', 'Bitcoin, Ethereum and the rest'], ['Memecoins', '/memecoins', 'What’s being promoted and what’s moving'], ['Options', '/options', 'Expected moves and volatility'],
  ['Calendar', '/calendar', 'Releases, earnings and news risk by day'], ['Market terms', '/glossary', 'Plain-English glossary'], ['Live from the Fed', '/fed-live', 'Live transcript during Fed broadcasts'],
  ['Alerts', '/alerts', 'Get told when something big happens'], ['Plans', '/plans', 'Free and paid plans']
];
let qsEl = null, qsSel = 0, qsItems = [], qsNews = [];
function qsOpen() {
  if (!started) return;
  if (!qsEl) {
    qsEl = document.createElement('div'); qsEl.className = 'qs'; qsEl.hidden = true;
    qsEl.innerHTML = `<div class="qs-box" role="dialog" aria-modal="true" aria-label="Search the site"><div class="qs-in"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="qsQ" type="search" placeholder="Search pages, market terms and headlines" aria-label="Search" autocomplete="off" aria-controls="qsList"><kbd>Esc</kbd></div><ul class="qs-list" id="qsList" role="listbox"></ul></div>`;
    document.body.append(qsEl);
    qsEl.addEventListener('click', ev => { if (ev.target === qsEl) qsClose(); const li = ev.target.closest('[data-qi]'); if (li) qsGo(+li.dataset.qi); });
    qsEl.addEventListener('pointermove', ev => { const li = ev.target.closest('[data-qi]'); if (li && +li.dataset.qi !== qsSel) { qsSel = +li.dataset.qi; qsMark(); } });
    const q = qsEl.querySelector('#qsQ');
    q.addEventListener('input', qsDraw);
    q.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (qsItems.length) { qsSel = (qsSel + (ev.key === 'ArrowDown' ? 1 : qsItems.length - 1)) % qsItems.length; qsMark(); } }
      else if (ev.key === 'Enter') { ev.preventDefault(); qsGo(qsSel); }
      else if (ev.key === 'Escape') { ev.preventDefault(); qsClose(); }
    });
  }
  const w = cache.get('wire?section=all');
  if (w) w.p.then(d => { qsNews = (d && d.items || []).filter(matters).slice(0, 200); if (!qsEl.hidden) qsDraw(); }).catch(() => {});
  qsEl.hidden = false; document.body.classList.add('room-open'); track('search');
  const q = qsEl.querySelector('#qsQ'); q.value = ''; qsDraw(); q.focus();
}
function qsClose() { if (!qsEl || qsEl.hidden) return; qsEl.hidden = true; document.body.classList.remove('room-open'); const b = $('#qsBtn'); if (b) b.focus(); }
function qsDraw() {
  const q = qsEl.querySelector('#qsQ').value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hit = s => words.every(w => s.toLowerCase().includes(w));
  const shown = h => { const a = [...document.querySelectorAll('#tabs a')].find(x => x.getAttribute('href') === h); return !a || !a.hidden; };
  const pages = QS_PAGES.filter(([n, h, d]) => shown(h) && (!q || hit(n + ' ' + d))).map(([n, h, d]) => ({ kind: 'Pages', title: n, sub: d, go: () => go(h) }));
  const terms = [];
  if (q) Object.values(GLOSSARY).forEach(list => list.forEach(([t, d]) => { if (terms.length < 6 && hit(t)) terms.push({ kind: 'Market terms', title: t, sub: d, go: () => go('/glossary#t-' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-')) }); }));
  // then terms whose meaning mentions it, the ones that mention it first ranked higher
  if (q && terms.length < 4) Object.values(GLOSSARY).flat().filter(([t, d]) => !terms.some(x => x.title === t) && hit(d)).map(([t, d]) => [t, d, d.toLowerCase().indexOf(words[0])]).sort((a, b) => a[2] - b[2])
    .slice(0, 4 - terms.length).forEach(([t, d]) => terms.push({ kind: 'Market terms', title: t, sub: d, go: () => go('/glossary#t-' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-')) }));
  const news = q ? qsNews.filter(i => hit(i.title)).slice(0, 6).map(i => ({ kind: 'Headlines', title: i.title, sub: `${i.source || ''}${i.time ? ' · ' + ago(i.time) : ''}`, go: () => window.open(safeUrl(i.link), '_blank', 'noopener') })) : [];
  const saved = SAVED.list.filter(x => !q || hit(x.title)).slice(0, q ? 4 : 3).map(x => ({ kind: 'Saved stories', title: x.title, sub: `${x.source || ''}${x.at ? ' · saved ' + ago(x.at) : ''}`, go: () => window.open(safeUrl(x.link), '_blank', 'noopener') }));
  qsItems = q ? [...pages.slice(0, 4), ...terms, ...saved, ...news] : [...saved, ...pages]; qsSel = 0;
  let last = '';
  qsEl.querySelector('#qsList').innerHTML = qsItems.length ? qsItems.map((x, i) => { const h = x.kind !== last ? `<li class="qs-h" role="presentation">${esc(x.kind)}</li>` : ''; last = x.kind;
    return `${h}<li class="qs-i" id="qs${i}" role="option" data-qi="${i}" aria-selected="${i === 0}"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></li>`; }).join('') : `<li class="qs-empty">Nothing matches “${esc(q)}”. Try a market, like “gold”, or a term, like “CPI”.</li>`;
  qsMark();
}
function qsMark() { qsEl.querySelectorAll('[data-qi]').forEach(li => li.setAttribute('aria-selected', +li.dataset.qi === qsSel)); const on = qsEl.querySelector(`[data-qi="${qsSel}"]`); if (on) { on.scrollIntoView({ block: 'nearest' }); qsEl.querySelector('#qsQ').setAttribute('aria-activedescendant', on.id); } }
function qsGo(i) { const x = qsItems[i]; if (!x) return; qsClose(); track('search-go'); x.go(); }
document.addEventListener('keydown', ev => {
  const typing = ev.target.closest && ev.target.closest('input,textarea,select,[contenteditable="true"]');
  if ((ev.key === 'k' && (ev.metaKey || ev.ctrlKey)) || (ev.key === '/' && !typing && !ev.metaKey && !ev.ctrlKey && !ev.altKey)) { ev.preventDefault(); if (qsEl && !qsEl.hidden) qsClose(); else qsOpen(); }
});
{ const b = $('#qsBtn'); if (b) b.onclick = qsOpen; }
// ---------- Terminal furniture (Jan 2, 2027): the command line, world clocks in the status bar, number keys for pages ----------
{ const cl = document.getElementById('cmdLine'); if (cl) cl.onclick = () => qsOpen(); }
{ const sb = document.getElementById('sbLeft'), ms = document.getElementById('mstatus'); if (TERMINAL && sb && ms) sb.append(ms); }
const CLOCKS = [['New York', 'America/New_York'], ['London', 'Europe/London'], ['Frankfurt', 'Europe/Berlin'], ['Tokyo', 'Asia/Tokyo'], ['Hong Kong', 'Asia/Hong_Kong']];
function sbClock() {
  const el = document.getElementById('sbClk'); if (!el || document.hidden) return;
  const now = new Date();
  el.innerHTML = CLOCKS.map(([n, tz], i) => { const x = EXCH[i]; const st = x ? exchState(x) : null; return `<span class="${st && st.open ? 'on' : ''}" title="${esc(st ? st.tip : n)}"><i></i>${n} <b>${now.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</b></span>`; }).join('');
}
if (TERMINAL) { sbClock(); setInterval(sbClock, 15e3); }
document.addEventListener('keydown', ev => {
  if (!TERMINAL || ev.metaKey || ev.ctrlKey || ev.altKey || !/^[0-9]$/.test(ev.key)) return;
  if (ev.target.closest && ev.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  if ((qsEl && !qsEl.hidden) || document.body.classList.contains('room-open')) return;
  const links = [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent);
  const a = links[(+ev.key + 9) % 10]; if (!a) return;
  ev.preventDefault(); a.click();
});


// ---------- start ----------
let calendarCache = null;
tick(); setInterval(tick, 30e3);
$('#bellBtn').onclick = () => { if (started) go('/alerts'); };
// Privacy and terms show straight away, signed in or not
if (/^\/(privacy|terms)\/?$/.test(location.pathname)) { const k = location.pathname.replace(/\W/g, ''); shownPage = k; main.dataset.page = k; PAGES[k](); if (window.bootDone) window.bootDone(); }
initMe(() => {
  // Signing out and back in without a reload calls this again: only refresh the page, don't start a second set of timers
  if (started) { dispatchEvent(new Event('open:profile')); return; }
  started = true;
  orderTabs(); mountStrip(); if (TERMINAL) { cmdWorldLoad(); setInterval(() => { if (document.visibilityState === 'visible') cmdWorldLoad(); }, 120e3); }
  const planReady = plan.loaded || !signedIn() ? Promise.resolve() : new Promise(r => { const t = setTimeout(r, 900); addEventListener('open:plan', () => { clearTimeout(t); r(); }, { once: true }); });
  planReady.then(() => { loadSaved(); orderTabs(); route(); pollResults(); lastRefresh = Date.now(); mStatus(); bootFinish(); });
  startLive();
  new MutationObserver(() => { if (LS.loaded && main.querySelector('.ff-row[data-k]:not([data-lsd])')) { main.querySelectorAll('.ff-row[data-k]').forEach(r => r.dataset.lsd = 1); lsMarkCalendar(); } if (WATCH.d) { const w = main.querySelector('#mvStrip:not([data-done]), #spSec:not([data-done]), #mRadar:not([data-done])'); if (w) { main.querySelectorAll('#mvStrip, #spSec, #mRadar').forEach(x => x.dataset.done = 1); renderWatch(); } } if (TH.loaded) { if (main.querySelector('[data-id]:not([data-thd])')) markThreads(); const st = $('#thStrip'); if (st && st.hidden && TH.list.length && !st.dataset.done) { st.dataset.done = 1; renderThreadStrip(); } } }).observe(main, { childList: true, subtree: true });
  loadThreads(); setInterval(() => { if (document.visibilityState === 'visible') loadThreads(); }, 5 * 60e3);
  loadWatch(); setInterval(() => { if (document.visibilityState === 'visible') loadWatch(); }, 60e3);
  fedLiveBar(); setInterval(() => { if (document.visibilityState === 'visible') fedLiveBar(); }, 60e3);
  api('calendar', 10 * 60e3).then(d => { calendarCache = d.events; }).catch(() => {});
  startAlerts({ threads: () => TH.list, openThread, calendar: () => (LS.cal && LS.cal.length ? LS.cal : calendarCache), live: lsFor, open: x => { if (x.kind === 'stream') { const ch = lsChan(x.src); openPlayer(x.src, { title: `${x.ev.name || x.ev.title} · ${ch.name}` }); } else openRoom(x); }, wire: () => api('wire?section=all', 60e3).then(d => d.items), levels: levelRows });
});
addEventListener('open:tz', () => { TZ = userTZ(); cache.clear(); refreshing = false; tick(); mStatus(); route(); });
addEventListener('open:profile', () => { orderTabs(); mountStrip(); cache.clear(); route(); });
try { mountChatFab(); } catch {}
// ---------- market status line: open or closed, where prices are from, next update ----------
function mStatus() {
  const el = $('#mstatus'); if (!el || !started) return;
  const mk = myMarkets().filter(m => m !== 'learning');
  const reopen = allShut(mk);
  const next = fmtLeft(60e3 - Date.now() % 60e3);
  const upd = `<span>Updated ${fmtTime(lastRefresh)} ${tzAbbr()}</span><span class="ms-next">Next update in ${next}</span>`;
  if (reopen) {
    const names = [...new Set(mk.map(m => MS_NAME[m]).filter(Boolean))];
    const who = names.length > 2 ? 'Your markets' : names.join(' and ') || 'Markets';
    const friClose = reopen - 49 * 36e5; // Friday afternoon, two days before the Sunday reopen
    const fri = new Date(friClose).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
    const day = new Date(reopen).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' });
    const left = reopen - Date.now(), h = Math.floor(left / 36e5), m = Math.floor(left % 36e5 / 6e4);
    el.className = 'mstatus shut';
    el.innerHTML = `<div class="wrap ms-row"><span class="ms-state"><i></i>${esc(who)} closed for the weekend</span><span>Prices from ${esc(fri)} close</span><span>Reopens ${esc(day)} ${fmtTime(reopen)} ${tzAbbr(reopen)}, in ${h ? h + 'h ' : ''}${m}m</span>${upd}</div>`;
  } else {
    el.className = 'mstatus';
    const nm = m => MS_NAME[m] || (m === 'crypto' || m === 'memes' ? 'Crypto' : '');
    const names = on => [...new Set(mk.filter(m => (marketShut(m) == null) === on).map(nm).filter(Boolean))];
    const open = names(true), shut = names(false);
    const state = shut.length && open.length && open.length <= 2 ? `${open.join(' and ')} open · ${shut.length > 2 ? 'the rest' : shut.join(' and ')} closed` : 'Markets open';
    el.innerHTML = `<div class="wrap ms-row"><span class="ms-state"><i></i>${esc(state)}</span><span>Prices update live; futures and stocks can lag up to 15 min</span>${upd}</div>`;
  }
  el.hidden = false;
}
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  mStatus();
  // keep "Reopens … in 3h 12m" counting down
  main.querySelectorAll('[data-until]').forEach(x => { const t = hmLeft(+x.dataset.until - Date.now()); if (x.textContent !== t) x.textContent = t; });
  main.querySelectorAll('[data-cu]').forEach(x => { const ms = +x.dataset.cu - Date.now(), t = ms <= 0 ? 'now' : 'in ' + leftTxt(ms); if (x.textContent !== t) x.textContent = t; });
}, 1000);

// Headlines: check for new stories every 30 seconds on the News page
setInterval(() => {
  if (!started || document.visibilityState !== 'visible' || document.body.classList.contains('locked') || main.dataset.page !== 'news') return;
  [...cache.keys()].filter(k => String(k).startsWith('wire')).forEach(k => cache.delete(k));
  route(true);
}, 30e3);
// Refresh data on every 1-minute bar close (:00), without reloading charts
function minuteRefresh() {
  setTimeout(minuteRefresh, 60e3 - Date.now() % 60e3 + 1500);
  if (!started || document.visibilityState !== 'visible' || document.body.classList.contains('locked')) return;
  pageKeys.forEach(k => cache.delete(k)); pageKeys.clear(); mountStrip(); lastRefresh = Date.now();
  api('calendar', 60e3, { ahead: true }).then(d => { calendarCache = d.events; }).catch(() => {});
  route(true);
  setTimeout(() => prefetchAll(), 3000);
}
setTimeout(minuteRefresh, 60e3 - Date.now() % 60e3 + 1500);

// ---------- Dec 6: the site answers every touch ----------
// 1. A highlight glides to the chosen tab (tab bars and the section bar), instead of jumping
function glide(bar, sel) {
  const on = bar.querySelector(sel); let g = bar.querySelector(':scope > .glide');
  if (!on || !on.offsetParent || on.offsetParent !== bar) { if (g) g.style.opacity = 0; return; }
  if (!g) { g = document.createElement('span'); g.className = 'glide'; g.setAttribute('aria-hidden', 'true'); bar.prepend(g); bar.classList.add('has-glide'); }
  const first = !g.style.width, next = { width: on.offsetWidth + 'px', height: on.offsetHeight + 'px', transform: `translate(${on.offsetLeft}px,${on.offsetTop}px)`, opacity: '1' };
  if (Object.keys(next).every(k => g.style[k] === next[k])) return;
  if (first) g.style.transition = 'none';
  Object.assign(g.style, next);
  if (first) { void g.offsetWidth; g.style.transition = ''; }
}
function glideAll() {
  document.querySelectorAll('.tabbar').forEach(b => glide(b, '[role=tab][aria-pressed="true"]'));
  const nav = document.getElementById('tabs'); if (nav) glide(nav, 'a[aria-current="page"]');
}
let glideRaf = 0;
const glideSoon = () => { cancelAnimationFrame(glideRaf); glideRaf = requestAnimationFrame(glideAll); };
new MutationObserver(glideSoon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-current', 'hidden'] });
addEventListener('resize', glideSoon);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(glideSoon);

// 2. Arrow keys move between tabs; Home and End jump to the first and last
document.addEventListener('keydown', ev => {
  const t = ev.target.closest && ev.target.closest('[role=tab]'); if (!t || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
  const all = [...t.parentElement.querySelectorAll('[role=tab]')].filter(x => x.offsetParent), i = all.indexOf(t); if (i < 0) return;
  const n = ev.key === 'Home' ? all[0] : ev.key === 'End' ? all[all.length - 1] : all[(i + (ev.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  ev.preventDefault(); n.click(); n.focus();
});

// 3. Tap a currency pair's price to see it on the page's chart
function tvGo(el) {
  const box = main.querySelector('.t-chart .tvbox[id], .hero-chart .tvbox[id]'); if (!box) return;
  const tv = el.dataset.tvgo, pick = document.getElementById(box.id + 'Pick');
  if (pick) pick.querySelectorAll('button[data-tv]').forEach(x => x.setAttribute('aria-pressed', x.dataset.tv === tv));
  tvChart(box.id, tv);
  main.querySelectorAll('[data-tvgo]').forEach(x => x.classList.toggle('on', x.dataset.tvgo === tv));
  const r = box.getBoundingClientRect(), off = r.top < 60 || r.bottom > innerHeight;
  if (off) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  // the note shows on the chart itself, once it's in view
  setTimeout(() => flashNote(box, `${el.dataset.tvname} is on the chart`, true), off ? 450 : 0);
}
// 4. Tap a level to copy its price (to paste into your trading platform)
async function copyLevel(el) {
  try { await navigator.clipboard.writeText(el.dataset.copy); flashNote(el, `Copied ${el.dataset.copyname || el.dataset.copy}`); }
  catch { flashNote(el, 'Couldn’t copy. Select the number instead.'); }
}
// a small note that pops up next to whatever was tapped
function flashNote(el, text, inside = false) {
  let n = document.getElementById('flashNote');
  if (!n) { n = document.createElement('div'); n.id = 'flashNote'; n.className = 'fnote'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
  const r = el.getBoundingClientRect();
  n.textContent = text; n.style.left = Math.max(8, Math.min(innerWidth - 8 - 220, r.left + r.width / 2 - 110)) + 'px'; n.style.top = (inside ? Math.max(8, r.top + 12) : Math.max(8, r.top - 40)) + 'px';
  n.classList.remove('on'); void n.offsetWidth; n.classList.add('on');
  clearTimeout(n.t); n.t = setTimeout(() => n.classList.remove('on'), 1600);
}
// Which of the Dec 6 buttons get used (counted privately, like the rest of the site's clicks)
document.addEventListener('click', ev => {
  const el = ev.target.closest && ev.target.closest('[data-qc], [data-qcu], [data-copy], [data-remind], .ev-acts a, .ssc-tog, .cu-list a, #glRand, .sw-go button, .totop, .hm-try-b, .sr-go, [data-tvgo]'); if (!el) return;
  const f = el.matches('.sw-go button') ? 'btn-strong-weak' : el.matches('[data-qcu]') ? 'btn-chart-dex' : el.closest('.beff') ? 'btn-chart-story' : el.matches('.eff-b') ? 'btn-chart-lead' : el.matches('.gb[data-qc]') ? 'btn-chart-stock' : el.matches('tr[data-qc]') ? 'btn-chart-coin' : el.matches('[data-qc]') ? 'btn-chart-other'
    : el.matches('[data-copy]') ? (el.dataset.copyname ? 'btn-copy-address' : 'btn-copy-level') : el.matches('[data-remind]') ? 'btn-remind' : el.matches('.ev-acts a') ? 'btn-gcal' : el.matches('.ssc-tog') ? 'btn-hours' : el.matches('.cu-list a') ? 'btn-coming-up'
    : el.matches('#glRand') ? 'btn-random-term' : el.matches('.totop') ? 'btn-top' : el.matches('.hm-try-b') ? 'btn-heatmap-try' : el.matches('.sr-go') ? 'btn-sector-heatmap' : 'btn-pair-chart';
  track(f);
}, true);
document.addEventListener('click', ev => {
  const g = ev.target.closest && ev.target.closest('[data-tvgo]'); if (g) { tvGo(g); return; }
  const c = ev.target.closest && ev.target.closest('[data-copy]'); if (c) copyLevel(c);
});
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const el = ev.target.closest && ev.target.closest('[data-tvgo], [data-copy]'); if (!el || el !== ev.target) return;
  ev.preventDefault(); el.click();
});

// 5. Keyboard shortcuts: 1-9 open the sections in the bar, ? shows the list
const typingIn = el => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
function keysPanel(open) {
  let p = document.getElementById('keysPanel');
  if (!open) { if (p) p.hidden = true; return; }
  const links = [...document.querySelectorAll('#tabs a')].filter(a => a.offsetParent).slice(0, 9);
  if (!p) { p = document.createElement('div'); p.id = 'keysPanel'; p.className = 'keys'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Keyboard shortcuts'); document.body.appendChild(p); }
  p.innerHTML = `<div class="keys-box"><div class="keys-h"><b>Keyboard shortcuts</b><button type="button" class="tn-x" aria-label="Close">×</button></div>
    <dl>${links.map((a, i) => `<div><dt><kbd>${i + 1}</kbd></dt><dd>${esc(a.textContent.trim())}</dd></div>`).join('')}
    <div><dt><kbd>/</kbd></dt><dd>Search stories and terms</dd></div>
    <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Move between tabs (once a tab is selected)</dd></div>
    <div><dt><kbd>Esc</kbd></dt><dd>Close any popup</dd></div>
    <div><dt><kbd>?</kbd></dt><dd>Show this list</dd></div></dl></div>`;
  p.hidden = false;
  p.querySelector('.tn-x').onclick = () => keysPanel(false);
  p.onclick = e => { if (e.target === p) keysPanel(false); };
  p.querySelector('.tn-x').focus();
}
document.addEventListener('keydown', ev => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || typingIn(ev.target) || document.body.classList.contains('locked')) return;
  if (ev.key === 'Escape') { keysPanel(false); return; }
  if (ev.key === '?') { ev.preventDefault(); track('key-help'); const p = document.getElementById('keysPanel'); keysPanel(!p || p.hidden); return; }
  if (/^[1-9]$/.test(ev.key) && started) {
    const a = [...document.querySelectorAll('#tabs a')].filter(x => x.offsetParent)[+ev.key - 1];
    if (a) { ev.preventDefault(); keysPanel(false); track('key-number'); go(a.getAttribute('href')); }
  }
});

// 6. Back to the top, on long pages
(function () {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'totop'; b.setAttribute('aria-label', 'Back to the top'); b.title = 'Back to the top';
  b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.onclick = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  document.body.appendChild(b);
  let raf = 0;
  addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => b.classList.toggle('on', scrollY > innerHeight * 1.5)); }, { passive: true });
})();

// ---------- Dec 6: more buttons to press ----------
// Chart pop-up: any market, coin or stock, without leaving the page
const LABEL_TV = { 'nq': 'OANDA:NAS100USD', 'nasdaq': 'OANDA:NAS100USD', 'nasdaq 100': 'OANDA:NAS100USD', 'nq & es': 'OANDA:NAS100USD', 'index futures': 'OANDA:NAS100USD', 'es': 'OANDA:SPX500USD', 's&p 500': 'OANDA:SPX500USD', 'dow': 'OANDA:US30USD', 'ym': 'OANDA:US30USD', 'russell 2000': 'OANDA:US2000USD', 'gold': 'OANDA:XAUUSD', 'silver': 'OANDA:XAGUSD', 'oil': 'TVC:USOIL', 'crude oil': 'TVC:USOIL', 'bitcoin': 'BINANCE:BTCUSDT', 'btc': 'BINANCE:BTCUSDT', 'ethereum': 'BINANCE:ETHUSDT', 'eth': 'BINANCE:ETHUSDT', 'solana': 'BINANCE:SOLUSDT', 'sol': 'BINANCE:SOLUSDT', 'dollar': 'TVC:DXY', 'us dollar': 'TVC:DXY', 'dxy': 'TVC:DXY', 'stocks': 'OANDA:SPX500USD', 'us stocks': 'OANDA:SPX500USD', 'vix': 'TVC:VIX', 'bonds': 'TVC:US10Y', '10-year yield': 'TVC:US10Y', 'memecoins': 'BINANCE:DOGEUSDT', 'crypto': 'BINANCE:BTCUSDT' };
const STOCK_TV = { BRK: 'NYSE:BRK.B', JPM: 'NYSE:JPM', V: 'NYSE:V', LLY: 'NYSE:LLY', WMT: 'NYSE:WMT', XOM: 'NYSE:XOM', UNH: 'NYSE:UNH' };
function tvForLabel(label) {
  const l = String(label || '').trim(), k = l.toLowerCase();
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(l)) return 'FX:' + l.replace('/', '');
  const own = myAssets().find(a => a.tv && [a.id, a.short, a.name].some(x => x && String(x).toLowerCase() === k));
  return own ? own.tv : LABEL_TV[k] || null;
}
const qcBtn = label => { const tv = tvForLabel(label); return tv ? `<button type="button" class="mini-b" data-qc="${esc(tv)}" data-qct="${esc(label)}" title="Open ${esc(label)} chart">Chart</button>` : ''; };
function qcOpen(title, { tv = null, url = null } = {}) {
  let m = document.getElementById('qcModal');
  if (!m) { m = document.createElement('div'); m.id = 'qcModal'; m.className = 'qc'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); document.body.appendChild(m); }
  m.innerHTML = `<div class="qc-box"><div class="qc-h"><b>${esc(title)}</b><span class="qc-acts">${tv ? `<a class="mini-b" href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tv)}" target="_blank" rel="noopener">Open in TradingView</a>` : url ? `<a class="mini-b" href="${esc(safeUrl(url))}" target="_blank" rel="noopener">Open on DexScreener</a>` : ''}<button type="button" class="tn-x" aria-label="Close chart">×</button></span></div>
    ${tv ? '<div id="qcBox" class="tvbox qc-chart"></div>' : `<iframe class="qc-chart" title="${esc(title)} chart" src="${esc(safeUrl(url))}?embed=1&theme=dark&info=0&trades=0" loading="lazy"></iframe>`}</div>`;
  m.hidden = false; document.body.classList.add('qc-open');
  if (tv) tvChart('qcBox', tv);
  const close = () => { m.hidden = true; m.innerHTML = ''; document.body.classList.remove('qc-open'); };
  m.querySelector('.tn-x').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  m.querySelector('.tn-x').focus();
  track('quick-chart');
}
document.addEventListener('keydown', ev => { const m = document.getElementById('qcModal'); if (ev.key === 'Escape' && m && !m.hidden) { m.hidden = true; m.innerHTML = ''; document.body.classList.remove('qc-open'); } });
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-qc], [data-qcu]'); if (!b) return;
  if (ev.target.closest('a[href]') && ev.target.closest('a[href]') !== b) return; // a real link inside the row still opens
  ev.preventDefault(); qcOpen(b.dataset.qct || 'Chart', b.dataset.qc ? { tv: b.dataset.qc } : { url: b.dataset.qcu });
});
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const r = ev.target.closest && ev.target.closest('.qc-row[data-qc]'); if (!r || r !== ev.target) return;
  ev.preventDefault(); r.click();
});
// Forex: the strongest currency against the weakest is often the cleanest trend of the day
function strongWeakBtn(st) {
  if (st.length < 2) return '';
  const s = [...st].sort((a, b) => b.score - a.score), hi = s[0].ccy, lo = s[s.length - 1].ccy;
  const MAJ = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'];
  const [base, quote] = MAJ.indexOf(hi) <= MAJ.indexOf(lo) ? [hi, lo] : [lo, hi];
  return `<div class="sw-go"><button type="button" class="btn-ghost" data-qc="FX:${base}${quote}" data-qct="${base}/${quote}">Chart ${base}/${quote}: strongest against weakest</button><p class="small faint">${esc(hi)} is the strongest today and ${esc(lo)} the weakest. Pairing them shows the day’s clearest currency move.</p></div>`;
}
// Calendar: a reminder 5 minutes before, and a link to put it in your own calendar
const REMIND = { get: () => { try { return JSON.parse(localStorage.getItem('remind') || '[]'); } catch { return []; } }, set: v => { try { localStorage.setItem('remind', JSON.stringify(v)); } catch {} } };
const remKey = e => `${e.country}|${e.title}|${e.time}`;
function evActs(e) {
  const on = REMIND.get().some(r => r.k === remKey(e));
  const fmtG = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`${e.country} ${e.title}`)}&dates=${fmtG(e.time)}/${fmtG(e.time + 30 * 6e4)}&details=${encodeURIComponent('From The Open One: ' + location.origin + '/calendar')}`;
  return `<div class="ev-acts"><button type="button" class="mini-b${on ? ' on' : ''}" data-remind="${esc(remKey(e))}" data-rt="${e.time}" data-rn="${esc(`${e.country} ${e.title}`)}" aria-pressed="${on}">${on ? 'Reminder set ✓' : 'Remind me 5 min before'}</button><a class="mini-b" href="${esc(g)}" target="_blank" rel="noopener">Add to Google Calendar</a></div>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-remind]'); if (!b) return;
  ev.preventDefault();
  let list = REMIND.get().filter(r => r.t > Date.now() - 6e4);
  const on = list.some(r => r.k === b.dataset.remind);
  list = on ? list.filter(r => r.k !== b.dataset.remind) : [...list, { k: b.dataset.remind, t: +b.dataset.rt, n: b.dataset.rn }];
  REMIND.set(list);
  document.querySelectorAll(`[data-remind="${CSS.escape(b.dataset.remind)}"]`).forEach(x => { x.classList.toggle('on', !on); x.setAttribute('aria-pressed', !on); x.textContent = !on ? 'Reminder set ✓' : 'Remind me 5 min before'; });
  flashNote(b, on ? 'Reminder removed' : 'We’ll remind you 5 minutes before, while this site is open');
  if (!on && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
});
setInterval(() => {
  const list = REMIND.get(), now = Date.now(); if (!list.length) return;
  const due = list.filter(r => !r.done && r.t - now <= 5 * 6e4 && r.t > now - 6e4);
  if (!due.length) return;
  due.forEach(r => {
    r.done = true; const mins = Math.max(0, Math.round((r.t - now) / 6e4)), txt = mins ? `in ${mins} min` : 'now';
    if ('Notification' in window && Notification.permission === 'granted') { try { new Notification(`${r.n} ${txt}`, { body: 'The Open One reminder', tag: 'rem:' + r.k }); } catch {} }
    const bar = document.createElement('div'); bar.className = 'rem-bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<b>${esc(r.n)}</b> comes out ${txt}.<a href="/calendar">Calendar</a><button type="button" class="tn-x" aria-label="Dismiss">×</button>`;
    bar.querySelector('.tn-x').onclick = () => bar.remove(); document.body.appendChild(bar); setTimeout(() => bar.remove(), 60e3);
  });
  REMIND.set(list.filter(r => r.t > now - 10 * 6e4));
}, 15e3);

// ---------- Dec 6: leans, read through the reader's own strategy (never a call) ----------
// The direction only shows once that kind of lean has been right 60%+ over 20+ graded (the same rule as before).
// Without it, the reader still sees what their plan looks for, as an "if this, then that", with no direction.
const LENS = {
  ict: ['Look for a sweep of a nearby low, like the Asia low, then a shift back up before buying.', 'Look for a sweep of a nearby high, like the Asia high, then a shift lower before selling.', 'Wait for a sweep of the Asia high or low and a shift in structure, then trade back the other way.'],
  pa: ['Favor buying pullbacks that hold support, like yesterday’s high once it’s broken.', 'Favor selling bounces that fail at resistance, like yesterday’s low once it’s broken.', 'Wait for price to break and hold one of yesterday’s levels, then trade the retest.'],
  ta: ['Favor buying pullbacks that hold support.', 'Favor selling bounces that fail at resistance.', 'Wait for a clean break of support or resistance, then the retest.'],
  sd: ['Watch the nearest demand zone below for buyers to step in.', 'Watch the nearest supply zone above for sellers to step in.', 'Mark the nearest supply and demand zones and let price show which one holds.'],
  orderflow: ['Look for sellers getting absorbed on dips, with delta turning up.', 'Look for buyers getting absorbed on rallies, with delta turning down.', 'Watch which side gets absorbed first at the session high or low.'],
  ind: ['Wait for price to hold above VWAP or your moving average before buying.', 'Wait for price to stay under VWAP or your moving average before selling.', 'Let price pick a side of VWAP or your moving average first.'],
  news: ['Let the first 5-minute candle after the news finish, then follow a break of its high.', 'Let the first 5-minute candle after the news finish, then follow a break of its low.', 'Let the first 5-minute candle finish, then trade whichever side of it breaks.'],
  trend: ['Trend plans buy breakouts that hold, and stay in while the higher lows hold.', 'Trend plans sell breakdowns that hold, and stay in while the lower highs hold.', 'No clear trend: trend plans usually wait on the sidelines here.'],
  momentum: ['Momentum plans buy breakouts that hold above the high.', 'Momentum plans step aside, or short breakdowns below the low.', 'No momentum either way: momentum plans usually wait.'],
  algo: ['Your system’s long signals line up with this; keep its normal risk.', 'Your system’s short signals line up with this; keep its normal risk.', 'Mixed signals: check your system’s filter for choppy markets.'],
  fundamentals: ['The fundamentals in this story point to strength; watch what central bank speakers say next.', 'The fundamentals in this story point to weakness; watch what central bank speakers say next.', 'No clear fundamental push either way yet.'],
  carry: ['Calm, rising markets suit carry trades: holding the higher-yielding side.', 'Risk-off moves can unwind carry trades fast; smaller size or a hedge fits.', 'Carry trades work best in calm markets; check volatility before adding.'],
  buy: ['Calls or bull spreads fit this lean; buy enough time and keep size small around news.', 'Puts or bear spreads fit this lean; buy enough time and keep size small around news.', 'Buying options with no lean usually loses to time decay; waiting is a position too.'],
  sell: ['Selling puts below support fits a higher lean better than selling calls.', 'Selling calls above resistance fits a lower lean better than selling puts.', 'No lean is when premium sellers do best: iron condors or strangles outside the expected move.'],
  spreads: ['A bull call or bull put spread fits this lean with capped risk.', 'A bear put or bear call spread fits this lean with capped risk.', 'An iron condor outside the expected move fits a market with no lean.'],
  zero: ['Same-day calls can work, but only after the open settles and price holds above a level.', 'Same-day puts can work, but only after the open settles and price stays under a level.', 'Same-day options decay fast in a choppy market; wait for a clean break.'],
  earnings: ['Earnings can overrule any lean; size for the report’s expected move, not the lean.', 'Earnings can overrule any lean; size for the report’s expected move, not the lean.', 'Earnings can overrule any lean; size for the report’s expected move.'],
  hedge: ['A higher lean means hedges can stay light.', 'A lower lean is when a protective put or collar earns its cost.', 'Keep your usual hedge; nothing here says to change it.'],
  index: ['Nothing to do for a long-term plan; regular buys continue as usual.', 'For a long-term plan, dips are usually a chance for regular buys, not a reason to sell.', 'Nothing here changes a long-term plan.'],
  value: ['Higher prices make bargains rarer; stick to your buy list’s prices.', 'Lower prices can put good companies on sale; check your buy list.', 'Nothing here changes a value plan.'],
  growth: ['Growth stocks usually lead when the market leans higher.', 'Growth stocks usually fall hardest when the market leans lower; buying over time beats timing it.', 'Nothing here changes a growth plan.'],
  dividends: ['Nothing to do for an income plan; dividends keep coming.', 'Lower prices mean higher yields on new buys for an income plan.', 'Nothing here changes an income plan.'],
  hold: ['Nothing to do for a long-term plan; regular buys continue as usual.', 'For a long-term plan, dips are usually a chance for regular buys, not a reason to sell.', 'Nothing here changes a long-term plan.'],
  swing: ['Swing plans favor buying a pullback to support rather than chasing.', 'Swing plans favor selling a bounce into resistance rather than chasing.', 'Wait for a daily close above resistance or below support.'],
  perps: ['If you go long with leverage, keep your stop past the last low and use less leverage than usual around news.', 'If you go short with leverage, keep your stop past the last high; short squeezes hit fast.', 'With no lean, leverage mostly pays fees; smaller size or no trade fits.'],
  narratives: ['When Bitcoin leans higher, money often rotates into the hot sectors next.', 'When Bitcoin leans lower, smaller sector coins usually fall harder.', 'Watch which sector moves first; rotations start there.'],
  onchain: ['Look for coins leaving exchanges and stablecoins arriving to confirm it.', 'Look for coins moving onto exchanges, which often comes before selling.', 'Exchange flows can show which way the next move leans before price does.'],
  defi: ['Yields often rise with prices as borrowing demand grows.', 'Lower prices can trigger liquidations in lending markets; check your collateral.', 'Nothing here changes your yield plan.'],
  launches: ['A stronger Bitcoin usually helps new launches find buyers.', 'When Bitcoin leans lower, new launches dry up fast; be quicker to take profits.', 'Mixed market: only the strongest new launches hold their gains.'],
  trending: ['Trending coins tend to run further when Bitcoin leans higher.', 'Trending coins fall hardest when Bitcoin leans lower; tighter exits fit.', 'Mixed market: trends fade faster, so take profits sooner.'],
  kols: ['Influencer picks work better in a rising market.', 'In a falling market, influencer picks often turn into exit liquidity; be careful.', 'Mixed market: check the chart before following any pick.'],
  wallets: ['Smart wallets tend to add in rising markets; watch what they buy.', 'Watch for smart wallets selling; they often leave first.', 'Watch whether smart wallets are buying or selling.'],
  charts: ['Chart setups favor longs on pullbacks that hold.', 'Chart setups favor shorts on bounces that fail.', 'Wait for a clean break and retest.'],
};
const KEY_MK = { NQ: 'futures', ES: 'futures', BTC: 'crypto', EURUSD: 'forex', GBPUSD: 'forex', USDJPY: 'forex', GOLD: 'futures' };
// a market label ("EUR/USD", "NQ & ES", "Bitcoin") -> the market type the reader trades it as
function lensMarket(label) {
  const l = String(label || ''), mine = myMarkets();
  const kind = KEY_MK[l.replace(/\W/g, '').toUpperCase()] || (/\/|dollar|euro|yen|pound|franc/i.test(l) ? 'forex' : /bitcoin|btc|ether|solana|crypto/i.test(l) ? 'crypto' : /meme/i.test(l) ? 'memes' : /nq|es\b|nasdaq|s&p|dow|russell|futures|stocks|gold|oil/i.test(l) ? 'futures' : l);
  const order = { futures: ['futures', 'options', 'stocks'], crypto: ['crypto', 'memes'], memes: ['memes', 'crypto'], forex: ['forex'], stocks: ['stocks', 'options', 'futures'], options: ['options', 'futures', 'stocks'] }[kind] || [kind];
  return order.find(m => mine.includes(m)) || null;
}
// { label, dir: 'up' | 'down' | null } -> the lean line, or '' for a market the reader doesn't trade
function lensHTML(label, dir, { compact = false, head = true } = {}) {
  const mk = lensMarket(label); if (!mk) return '';
  const st = stratsFor(mk).find(x => LENS[x]) || null, i = dir === 'up' ? 0 : dir === 'down' ? 1 : 2;
  const lean = dir === 'up' ? '<i class="up">↗</i> Leans higher' : dir === 'down' ? '<i class="down">↘</i> Leans lower' : 'Watch the first move';
  const who = st ? `Your plan (${esc(STRAT_SHORT[st] || st)})` : 'Your plan';
  const text = st ? LENS[st][i] : dir ? 'Set your strategy in Edit my setup to see what this lean means for the way you trade.' : 'Set your strategy in Edit my setup to see what your plan looks for here.';
  return `<div class="lens${dir ? ' ' + dir : ''}${compact ? ' compact' : ''}">${head ? `<p class="lens-h"><b>${esc(label)}</b> ${lean}</p>` : ''}<p class="lens-t"><span class="lens-who">${who}:</span> ${esc(text)}</p></div>`;
}
