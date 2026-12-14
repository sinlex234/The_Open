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
// Rows allowed to scroll sideways: each shows a fade on the side that has more (see HSCROLL in app.js).
// .strip is the moving price ticker; .skip is the keyboard "Skip to content" link, hidden until focused.
const SCROLLERS = ".strip, .chips[role=group], .skip, .nav, .tfbar, .tn-strip, .th-row, .tv, .tv-wrap, .tvw, iframe, .tbl-wrap, .t-scroll, pre, code";
const MOCK = readFileSync(path.join(here, "harness/mock-supabase.js"), "utf8");
// a signed-in reader who trades everything, with lots of strategies, so every chip row is as full as it gets
const ans = { v: 2, done: true, markets: ["futures", "options", "forex", "crypto", "memes", "stocks"], "futures.strategy": ["ict", "pa", "orderflow", "news"], "forex.strategy": ["ict", "carry"], "crypto.strategy": ["swing", "perps"], "memes.strategy": ["launches", "trending"], "futures.assets": ["NQ", "ES", "GC"], "forex.assets": ["EURUSD", "GBPUSD", "USDJPY"], "crypto.assets": ["BTC", "ETH", "SOL"], level: "pro" };
const db = { users: [], profiles: [], open: [{ user_id: "u1", answers: ans }] };
const seed = `localStorage.setItem('__mocksess',JSON.stringify({user:{id:'u1',email:'t@x.com',user_metadata:{full_name:'Alex'}}}));localStorage.setItem('__mockdb',${JSON.stringify(JSON.stringify(db))});`;

const server = spawn(process.execPath, [path.join(here, "harness/server.mjs"), root, String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok) => server.stdout.on("data", (d) => /test server/.test(String(d)) && ok()));
const AUDIT = ({ SCROLLERS }) => {
        const out = [], vw = innerWidth;
        if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px wide on a ${vw}px screen)`);
        const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
        const name = (el) => (el.innerText || el.getAttribute("aria-label") || el.className || el.tagName).toString().trim().slice(0, 40);
        // buttons, tabs and chips must be fully on screen unless they sit in an allowed scroller
        document.querySelectorAll("button, a, .chip, .pill, [role=tab]").forEach((el) => {
          if (!vis(el) || el.closest(SCROLLERS) || el.closest("[hidden]")) return;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 1 || r.left < -1) out.push(`cut off at the screen edge: "${name(el)}"`);
          // Dec 11: the header lost its side padding and the logo and profile button sat on the screen edges
          else if (r.width < vw - 8 && (r.left < 4 || r.right > vw - 4)) out.push(`no margin at the screen edge: "${name(el)}" (${Math.round(r.left)}px from the left, ${Math.round(vw - r.right)}px from the right)`);
          // cut off by a parent that hides overflow
          let p = el.parentElement;
          while (p && p !== document.body) {
            const cs = getComputedStyle(p);
            if (/(hidden|clip|auto|scroll)/.test(cs.overflowX) && !p.matches(SCROLLERS)) { const pr = p.getBoundingClientRect(); if (r.right > pr.right + 1 || r.left < pr.left - 1) { out.push(`cut off inside its box: "${name(el)}"`); break; } }
            p = p.parentElement;
          }
        });
        // boxes that hide content sideways without showing they scroll
        document.querySelectorAll("body *").forEach((el) => {
          if (!vis(el) || el.matches(SCROLLERS) || el.closest(SCROLLERS) || el.closest(".boot, .ld-bar")) return; // loading bars slide inside their track on purpose
          const cs = getComputedStyle(el);
          if (!/(hidden|clip|auto|scroll)/.test(cs.overflowX) || cs.textOverflow === "ellipsis" || /line-clamp|-webkit-box/.test(cs.display + cs.webkitLineClamp)) return;
          if (el.scrollWidth > el.clientWidth + 2 && el.children.length) out.push(`content clipped sideways in "${name(el)}" (${el.scrollWidth}px in a ${el.clientWidth}px box)`);
        });
        // boxes in the same row or grid must not overlap, and a box must not spill out of the box it sits in
        const flow = (el) => { const cs = getComputedStyle(el); return vis(el) && !/(absolute|fixed|sticky)/.test(cs.position) && cs.float === "none"; };
        const inScroller = (el) => el.closest(SCROLLERS) || el.closest("[hidden]");
        const r2 = (el) => el.getBoundingClientRect();
        document.querySelectorAll("main *").forEach((box) => {
          if (!vis(box) || inScroller(box)) return;
          const cs = getComputedStyle(box);
          const kids = [...box.children].filter((c) => flow(c) && c.tagName !== "SCRIPT" && c.tagName !== "STYLE" && !c.matches(".ld-spin")); // a turning spinner's corners aren't content
          if (/(grid|flex)/.test(cs.display) && kids.length > 1 && kids.length < 80) {
            for (let a = 0; a < kids.length; a++) for (let b = a + 1; b < kids.length; b++) {
              const A = r2(kids[a]), B = r2(kids[b]);
              const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
              if (ox > 3 && oy > 3) { out.push(`boxes overlap: "${name(kids[a])}" and "${name(kids[b])}"`); a = kids.length; break; }
            }
          }
          // spilling out sideways: a child wider than its parent's inside, when the parent doesn't clip or scroll
          if (!/(hidden|clip|auto|scroll)/.test(cs.overflowX) && box.tagName !== "svg" && !box.closest("svg")) {
            const B = r2(box), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0, bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
            for (const c of kids) {
              const C = r2(c), ml = parseFloat(getComputedStyle(c).marginLeft) || 0, mr = parseFloat(getComputedStyle(c).marginRight) || 0;
              if (ml < 0 || mr < 0) continue; // pulled outward on purpose
              if (C.right > B.right - br + 2 || C.left < B.left + bl - 2) { out.push(`spills out of its box: "${name(c)}" (${Math.round(C.width)}px inside "${name(box)}", ${Math.round(B.width - pl - pr - bl - br)}px wide)`); break; }
            }
          }
        });
        // squeezed or spilling downward (Dec 6: a session card shrank to a 30px dot and its words ran down the page)
        document.querySelectorAll("main *").forEach((el) => {
          if (!vis(el) || inScroller(el) || el.closest("svg")) return;
          const cs = getComputedStyle(el), R = el.getBoundingClientRect();
          const boxed = cs.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(cs.borderTopWidth) > 0;
          const words = (el.innerText || "").trim().length;
          if (boxed && words > 25 && R.width < 48 && R.width > 0 && el.children.length) out.push(`squeezed: "${name(el)}" is only ${Math.round(R.width)}px wide`);
          if (boxed && cs.overflowY === "visible" && el.children.length && el.scrollHeight > el.clientHeight + 6 && el.clientHeight > 0 && !/(absolute|fixed)/.test(cs.position)) out.push(`content spills out of the bottom of "${name(el)}"`);
          // Dec 6: a line of text sitting right against the box above it (the "For you" line under the crowd box)
          const prev = el.previousElementSibling;
          if (!boxed && /^(P|LI|H3|H4|DIV|SPAN)$/.test(el.tagName) && (el.innerText || "").trim().length > 10 && prev && vis(prev) && !/(absolute|fixed)/.test(cs.position) && getComputedStyle(el).display !== "inline") {
            const ps = getComputedStyle(prev), P = prev.getBoundingClientRect();
            const pBox = (ps.backgroundColor !== "rgba(0, 0, 0, 0)" || (parseFloat(ps.borderBottomWidth) > 0 && parseFloat(ps.borderLeftWidth) > 0 && parseFloat(ps.borderTopWidth) > 0)) && P.height > 30 && P.width > 120; // a real box, not a row divider
            // measured from where the text starts (inside its padding), not the row's outer edge (Dec 11: padded table rows were flagged)
            const gap = R.top + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0) - P.bottom;
            if (pBox && prev.tagName !== "SUMMARY" && prev.classList[0] !== el.classList[0] && gap >= -1 && gap < 6 && R.left < P.right && R.right > P.left && !/(inline|table-cell)/.test(ps.display)) out.push(`"${name(el)}" touches the box above it (${Math.round(gap)}px, under .${prev.classList[0] || prev.tagName.toLowerCase()})`);
          }
        });
        // (close buttons are only the ones whose label starts with Close, Dismiss or Hide: Dec 13, a story titled "...Close..." was skipped and its row read as empty space)
        // Dec 12 (Alex: "Developing stories" had 24px of empty space on top and none below): space inside an outlined box must be even
        document.querySelectorAll("body *").forEach((b) => {
          if (!vis(b) || b.closest(SCROLLERS) || b.closest("[hidden],#toastStack,#boot")) return;
          const s = getComputedStyle(b); if (/(absolute|fixed)/.test(s.position)) return;
          const edge = (k) => parseFloat(s["border" + k + "Width"]) > 0 && !/rgba\(0, 0, 0, 0\)/.test(s["border" + k + "Color"]);
          const B = b.getBoundingClientRect();
          if (!["Top", "Right", "Bottom", "Left"].every(edge) || B.height < 56 || B.width < 120) return;
          if (b.querySelector(".ld")) return; // still loading: its spinner and placeholder lines aren't the content
          let top = Infinity, bot = -Infinity;
          const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) { if (!n.textContent.trim() || !vis(n.parentElement) || n.parentElement.closest(".x,[aria-label^=Close],[aria-label^=Dismiss],[aria-label^=Hide]")) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (!q.height) continue; top = Math.min(top, q.top); bot = Math.max(bot, q.bottom); } }
          b.querySelectorAll("*").forEach((m) => { if (!vis(m) || m.closest(".x,[aria-label^=Close],[aria-label^=Dismiss],[aria-label^=Hide]")) return; if (!m.matches("img,svg,canvas,iframe,input,select,textarea,button,.chip,.pill,[class*=btn],[class*=bar],[class*=chart]")) { const ms = getComputedStyle(m), mc = ms.backgroundColor; const framed = ["Top", "Right", "Bottom", "Left"].filter((k) => parseFloat(ms["border" + k + "Width"]) > 0).length >= 3; if (!framed && (mc === "rgba(0, 0, 0, 0)" || mc === s.backgroundColor)) return; } const q = m.getBoundingClientRect(); if (q.height < 2) return; top = Math.min(top, q.top); bot = Math.max(bot, q.bottom); });
          if (!isFinite(top)) return;
          const t = top - B.top, bo = B.bottom - bot;
          if (Math.abs(t - bo) > 14 && Math.max(t, bo) > 22) out.push(`uneven space inside "${name(b)}": ${Math.round(t)}px above the content, ${Math.round(bo)}px below`);
        });
        // a small button's label is one style (Dec 12: "AI read" bold next to a lighter "on all of them")
        document.querySelectorAll("button, .btn-ghost, .btn-primary, .ai-btn, .chip").forEach((b) => {
          if (!vis(b) || b.getBoundingClientRect().height > 48 || b.getBoundingClientRect().width > 320) return; // (wide bars like "2 sudden moves · latest: NQ" bold their key words on purpose)
          const st = new Set(); const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const pe = n.parentElement; if (!vis(pe) || pe.closest(".risk,.pill,.badge,kbd,.cnt,.count,.nr-chip")) continue; const c = getComputedStyle(pe); st.add(c.fontWeight + " " + c.fontSize); }
          if (st.size > 1) out.push(`button "${name(b)}" mixes text styles (${[...st].join(" / ")})`);
        });
        // Dec 12: a title, button or label sitting right on the edge of the box below it (the Developing stories button touched its box)
        document.querySelectorAll("body *").forEach((b) => {
          if (!vis(b) || b.closest(SCROLLERS) || b.closest("[hidden],#toastStack,#boot")) return;
          const s = getComputedStyle(b); if (/(absolute|fixed)/.test(s.position)) return;
          if (!["Top", "Right", "Bottom", "Left"].every((k) => parseFloat(s["border" + k + "Width"]) > 0 && !/rgba\(0, 0, 0, 0\)/.test(s["border" + k + "Color"]))) return;
          const B = b.getBoundingClientRect(); if (B.height < 40) return;
          let p = b.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling;
          if (!p || /(absolute|fixed)/.test(getComputedStyle(p).position)) return;
          const P = p.getBoundingClientRect();
          if (P.right <= B.left || P.left >= B.right || P.height < 8) return;
          const gap = B.top - P.bottom;
          if (gap >= 0 && gap < 6) out.push(`"${name(p)}" sits right on top of the box below it (${Math.round(gap)}px)`);
        });
        // Dec 12 (Alex): the site never says "AI" in its own buttons, titles, tabs, labels or notes (market topics like "AI and chips" are fine)
        const AI_OK = /AI (and|&) chips|Chips (and|&) AI|Tech and AI|AI coins|AI[- ]themed|AI theme|AI trade|AI stocks|AI agent|AI spending|AI hype|AI chip/gi;
        document.querySelectorAll("button, [role=tab], h1, h2, h3, .sec, .page-intro, .pill, .ai-ask-note, .air-head, .tag, label, .plan-feat, .mast, .ms-row").forEach((e) => {
          // news headlines and story titles are the news itself ("AI stocks and rates"), not the site talking about itself
          if (!vis(e) || e.closest(".th-list,.th-item,.wire,.stories,.nr-lead,.nr-side,.nr-row,.bc,.topic,.ev,.rd-card,.tok,.rc,.rel,.ls-card,.slist,.bsum")) return;
          const t = (e.innerText || "").replace(AI_OK, ""); if (t.length > 80) return;
          if (/\bAI\b/.test(t)) out.push(`says "AI": "${name(e)}"`);
        });
        // Dec 14 (Alex: an underline under a "High risk" tag): tags, pills, chips and buttons are never underlined
        document.querySelectorAll(".pill, .risk, .chip, .tag, .badge, [class*='-chip'], [class*='-pill'], button, .btn-primary, .btn-ghost, .more").forEach((e) => {
          if (!vis(e) || e.matches(".gl-t")) return; // glossary words inside sentences are meant to be dotted-underlined
          for (let x = e; x && x !== document.body; x = x.parentElement) { if (getComputedStyle(x).textDecorationLine.includes("underline")) { out.push(`underlined tag or button: "${name(e)}"`); return; } if (x.matches("p, li, article, section, main")) return; }
        });
        // Dec 12 monitor: broken pieces a visitor would see (an error box, "undefined", "NaN", an empty price)
        document.querySelectorAll(".err").forEach((e) => { if (vis(e)) out.push(`error box showing: "${name(e)}"`); });
        { const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) { const t = n.textContent; if (!/\bundefined\b|\bNaN\b|\[object Object\]|\$NaN|Infinity%/.test(t)) continue; const pe = n.parentElement; if (!pe || !vis(pe) || pe.closest("script,style,code,.gl,dd")) continue; out.push(`broken value showing: "${t.trim().slice(0, 60)}"`); } }
        // two buttons with the same words side by side in one place: one of them is useless
        document.querySelectorAll("body *").forEach((p) => {
          const bs = [...p.children].filter((c) => c.matches("button,a.btn-ghost,a.btn-primary,.linkbtn") && vis(c)).map((c) => (c.innerText || "").trim().toLowerCase()).filter(Boolean);
          const dup = bs.find((t, i) => bs.indexOf(t) !== i && !/^[0-9]{1,2}$/.test(t)); // (calendar day numbers repeat across months) if (dup) out.push(`two "${dup}" buttons side by side`);
        });
        // Dec 11-12 (Alex): every lean is one direction with a risk tag, never "no direction", "mixed" or "paused"
        document.querySelectorAll(".pill, .lens, .bsum-r, .pl-lean, .lsr-call, .rel-call, .dp-h, .air-dir, .sai-top").forEach((e) => {
          if (vis(e) && /No (clear )?direction|No lean|Lean paused|Headlines are (mixed|evenly split)|\bmixed\b/i.test(e.innerText || "")) out.push(`lean without a direction: "${name(e)}"`);
        });
        // one "Write my …" button per screen
        const asks = [...document.querySelectorAll(".ai-go")].filter(vis);
        if (asks.length > 1) out.push(`${asks.length} "Write my…" buttons showing at once`);
        return [...new Set(out)].slice(0, 12);
      };
// Empty gaps (Dec 6): a card left alone with a big empty stretch beside it, a box much narrower than the column it
// sits in with nothing next to it, or a column that ends far above the one next to it. Each looks broken.
const GAPS = () => {
  const out = [], MIN = 200;
  const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !el.closest("[hidden]"); };
  const name = (el) => (el.querySelector("h1,h2,h3,.sec,b") || el).innerText.trim().split("\n")[0].slice(0, 40) || el.className;
  const flow = (el) => { const cs = getComputedStyle(el); return vis(el) && !/(absolute|fixed)/.test(cs.position) && cs.float === "none" && !["SCRIPT", "STYLE", "BR"].includes(el.tagName); };
  const boxy = (el) => { const cs = getComputedStyle(el); return cs.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0; };
  const inner = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { l: r.left + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0), r: r.right - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderRightWidth) || 0), t: r.top, b: r.bottom - (parseFloat(cs.paddingBottom) || 0) }; };
  const skip = (el) => el.closest(".strip, .tv, .tvbox, .tvw, iframe, svg, .chips, .nav, .tabs, table, .modal, .pop, [role=dialog], .tn-strip, .th-row");
  const cards = new Set();
  document.querySelectorAll("main *").forEach((box) => {
    if (!vis(box) || skip(box)) return;
    const cs = getComputedStyle(box), B = inner(box), W = B.r - B.l;
    const kids = [...box.children].filter(flow);
    // 1. the first row of a grid (or wrapping row) of cards ends with a big empty stretch
    if ((cs.display.includes("grid") || (cs.display.includes("flex") && cs.flexWrap === "wrap")) && kids.length) {
      const top = Math.min(...kids.map((k) => k.getBoundingClientRect().top));
      const row = kids.filter((k) => Math.abs(k.getBoundingClientRect().top - top) < 4);
      const right = Math.max(...row.map((k) => k.getBoundingClientRect().right));
      if (row.every((k) => k.getBoundingClientRect().height >= 80 && boxy(k)) && B.r - right >= MIN && B.r - right >= 0.3 * W) { out.push(`card${row.length > 1 ? "s" : ""} leave ${Math.round(B.r - right)}px empty beside them in "${name(box)}"`); row.forEach((k) => cards.add(k)); }
    }
    // 2. a box much narrower than its column, with nothing beside it
    // (boxes stacked in CSS columns, like Markets and World markets, sit beside the other columns: not alone)
    if ((!/(flex|grid)/.test(cs.display) || cs.flexDirection === "column") && cs.columnWidth === "auto" && cs.columnCount === "auto") kids.forEach((k) => {
      if (cards.has(k) || !boxy(k) || skip(k)) return;
      const K = k.getBoundingClientRect();
      if (K.height < 80 || K.width < 120) return;
      const free = B.r - K.right;
      if (free < MIN || free < 0.3 * W) return;
      const beside = kids.some((o) => o !== k && o.getBoundingClientRect().left >= K.right - 2 && o.getBoundingClientRect().top < K.bottom && o.getBoundingClientRect().bottom > K.top);
      if (!beside) out.push(`"${name(k)}" is ${Math.round(K.width)}px wide in a ${Math.round(W)}px column, leaving ${Math.round(free)}px empty beside it`);
    });
    // 3. side-by-side columns: one ends far above the others
    if (/(flex|grid)/.test(cs.display) && cs.flexDirection !== "column" && kids.length > 1 && box.getBoundingClientRect().height > 400) {
      // a sticky column follows the page as it scrolls, so it never leaves a hole
      const cols = kids.filter((k) => k.getBoundingClientRect().width >= 200);
      const sticky = (k) => getComputedStyle(k).position === "sticky";
      const tops = cols.map((k) => k.getBoundingClientRect().top);
      if (cols.length > 1 && Math.max(...tops) - Math.min(...tops) < 4) {
        const ends = cols.map((k) => { const ch = [...k.children].filter(flow); return ch.length ? Math.max(...ch.map((c) => c.getBoundingClientRect().bottom)) : k.getBoundingClientRect().bottom; });
        const low = Math.max(...ends);
        cols.forEach((k, i) => { if (sticky(k)) return; const gap = low - ends[i]; if (gap >= 320 && gap >= 0.25 * (low - tops[i])) out.push(`column "${name(k)}" ends ${Math.round(gap)}px above the column next to it`); });
      }
    }
  });
  // 4. (Dec 7) a big empty band between two stacked blocks: margins and gaps piling up
  document.querySelectorAll("main, main *").forEach((box) => {
    const cs = getComputedStyle(box);
    if (box.tagName !== "MAIN" && (!vis(box) || skip(box))) return;
    if (/(flex|grid)/.test(cs.display) && cs.flexDirection !== "column") return;
    const kids = [...box.children].filter((k) => flow(k) && getComputedStyle(k).display !== "inline");
    for (let i = 1; i < kids.length; i++) {
      if (/flex/.test(cs.display) && parseFloat(getComputedStyle(kids[i]).marginTop) > 40) continue; // a footer pinned to the bottom of an equal-height card (margin-top: auto)
      const A = kids[i - 1].getBoundingClientRect(), B = kids[i].getBoundingClientRect(), g = B.top - A.bottom;
      if (g > 40 && B.top >= A.bottom) out.push(`${Math.round(g)}px of empty space between "${name(kids[i - 1])}" and "${name(kids[i])}"`);
    }
  });
  return [...new Set(out)].slice(0, 12);
};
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
