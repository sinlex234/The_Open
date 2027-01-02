// The layout rules (Jan 2: moved out of layout.check.mjs so the twice-daily look (look.mjs) uses exactly the same rules).
// Each function runs inside the page (Playwright's page.evaluate) and returns a list of problems in plain words.
// Rows allowed to scroll sideways: each shows a fade on the side that has more (see HSCROLL in app.js).
// .strip is the moving price ticker; .skip is the keyboard "Skip to content" link, hidden until focused.
export const SCROLLERS = ".strip, .cmd-stats, .statusbar, .ph .chips, .chart-h .chips, .pb:has(> .tt), .map-pb, .mf-map, .tm-chart, .chips[role=group], .skip, .nav, .tfbar, .tn-strip, .th-row, .tv, .tv-wrap, .tvw, iframe, .tbl-wrap, .t-scroll, pre, code";
export const AUDIT = ({ SCROLLERS }) => {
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
            if (pBox && !prev.matches(".ph, .th-head, .chart-h, .mf-tabs") && prev.tagName !== "SUMMARY" && prev.classList[0] !== el.classList[0] && gap >= -1 && gap < 6 && R.left < P.right && R.right > P.left && !/(inline|table-cell)/.test(ps.display)) out.push(`"${name(el)}" touches the box above it (${Math.round(gap)}px, under .${prev.classList[0] || prev.tagName.toLowerCase()})`);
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
          // Jan 2 (the command center): a window has a fixed height and its content starts at the top; space under it is the window, not a glitch
          if (b.matches(".pnl, .kt, .desk>*") || (b.closest(".front3") && b.parentElement && b.parentElement.matches(".t-left, .t-right, .t-now"))) return;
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
          if (!vis(b) || b.matches(".cmd-line") || b.getBoundingClientRect().height > 48 || b.getBoundingClientRect().width > 320) return; // (the command line's ">" is meant to stand out) // (wide bars like "2 sudden moves · latest: NQ" bold their key words on purpose)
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
        // Dec 14 / Jan 2 (Alex: "remove the underline fully from the website"): nothing is ever underlined, text, links, tags or market terms
        { const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; const seen = new Set();
          while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const pe = n.parentElement; if (!pe || seen.has(pe) || !vis(pe) || pe.closest("script,style,[hidden]")) continue; seen.add(pe);
            for (let x = pe; x && x !== document.documentElement; x = x.parentElement) { const d = getComputedStyle(x).textDecorationLine; if (d.includes("underline")) { out.push(`underlined: "${name(pe)}"`); break; } } } }
        // Jan 2 (Alex: "the text isn't spaced out": "Your plan, replayed" sat right on top of "ICT"): a short label that starts a
        // group (a framed block, or a block of several lines) needs room under it
        document.querySelectorAll("main *").forEach((el) => {
          if (!vis(el) || inScroller(el) || el.closest("svg,button,summary,table,.chip,.pill")) return;
          const cs = getComputedStyle(el); if (!/^(block|flex|grid)$/.test(cs.display) || /(absolute|fixed)/.test(cs.position)) return;
          const t = (el.innerText || "").trim(); if (t.length < 3 || t.length > 40 || t.includes("\n") || [...el.children].some((c) => getComputedStyle(c).display !== "inline")) return;
          let nx = el.nextElementSibling; while (nx && !vis(nx)) nx = nx.nextElementSibling; if (!nx || /(absolute|fixed)/.test(getComputedStyle(nx).position)) return;
          const ns = getComputedStyle(nx), framed = ["Top", "Right", "Bottom", "Left"].some((k) => parseFloat(ns["border" + k + "Width"]) > 0) || ns.backgroundColor !== "rgba(0, 0, 0, 0)";
          const blocks = [...nx.children].filter((c) => vis(c) && (c.innerText || "").trim()).length;
          if (!framed && blocks < 2) return;
          const rg = document.createRange(); rg.selectNodeContents(el); const rs = [...rg.getClientRects()].filter((q) => q.height); if (!rs.length) return;
          const bottom = Math.max(...rs.map((q) => q.bottom));
          let top = Infinity; const tw = document.createTreeWalker(nx, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) { if (!n.textContent.trim() || !vis(n.parentElement)) continue; const r = document.createRange(); r.selectNodeContents(n); const q = [...r.getClientRects()].find((q) => q.height); if (q) { top = q.top; break; } }
          const R = nx.getBoundingClientRect(), E = el.getBoundingClientRect();
          if (R.left >= E.right - 2 || R.right <= E.left + 2) return; // side by side, not stacked
          const gap = Math.min(top, framed ? R.top : Infinity) - bottom;
          if (isFinite(gap) && gap > -2 && gap < 6) out.push(`"${name(el)}" is cramped against what's under it (${Math.round(gap)}px)`);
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
export const GAPS = () => {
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
