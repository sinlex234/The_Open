// Live Fed transcript: the rules the watcher follows (tests/fedlive.test.js checks each one).
// 1. The Fed's official live page (federalreserve.gov/live-broadcast.htm) names one video. When that video is a live
//    broadcast (no fixed length), the watcher listens to its audio. Recordings are never treated as live.
// 2. Deepgram turns the audio into text. Finished phrases are joined into lines of about one or two sentences.
// 3. Every 30 seconds the AI reads the newest lines. A flagged line is kept only if its quote is word for word in
//    the transcript (the same rule as posted speeches).
// 4. Only "big" lines (a clear hint about the next rate move, or a surprise) can become a Telegram alert, at most
//    3 per broadcast. Practice runs on recordings never alert readers.
"use strict";

const LIVE_PAGE = "https://www.federalreserve.gov/live-broadcast.htm";
const ACCOUNT = "66043936001";
const MAX_ALERTS = 3;

// rule 1
function liveVideoId(html) {
  const tag = (String(html || "").match(/<[^>]*data-video-id="\d{6,}"[^>]*>/) || [])[0];
  if (!tag) return null;
  const id = tag.match(/data-video-id="(\d+)"/)[1], acc = (tag.match(/data-account="(\d+)"/) || [])[1] || ACCOUNT;
  return { id, account: acc };
}
function pickHls(sources) {
  const hls = (sources || []).filter((s) => /mpegurl/i.test(s.type || "") && /^https:/.test(s.src || ""));
  return hls.length ? hls[0].src : null;
}
function isLive(video) {
  if (!video) return false;
  const d = video.duration;
  return d == null || d <= 0;
}

// rule 2: Deepgram "final" pieces -> transcript lines
function makeLiner({ minWords = 8, maxWords = 45 } = {}) {
  let buf = [];
  const words = () => buf.join(" ").split(/\s+/).filter(Boolean).length;
  return {
    // returns the finished lines (if any) after adding a piece
    add(text, endOfSpeech) {
      const t = String(text || "").trim();
      if (t) buf.push(t);
      const n = words();
      const sentenceEnd = /[.?!]["”’)]?$/.test(t);
      if (n >= maxWords || (n >= minWords && (endOfSpeech || sentenceEnd))) { const line = buf.join(" "); buf = []; return [line]; }
      return [];
    },
    flush() { if (!buf.length) return []; const line = buf.join(" "); buf = []; return [line]; }
  };
}

// rule 3: keep only flags whose quote is in the lines they point at (spacing and quote marks don't matter)
const norm = (s) => String(s || "").toLowerCase().replace(/[“”"]/g, '"').replace(/[‘’']/g, "'").replace(/[^a-z0-9%.,'" -]/g, " ").replace(/\s+/g, " ").trim();
function keepFlags(flags, lines) {
  const bySeq = new Map(lines.map((l) => [l.seq, l]));
  const all = norm(lines.map((l) => l.text).join(" "));
  const out = [], seen = new Set();
  (Array.isArray(flags) ? flags : []).forEach((f) => {
    const q = norm(f && f.quote).replace(/^["']+|["']+$/g, "").trim();
    if (q.split(" ").length < 4 || !all.includes(q)) return;
    // the line the quote starts in (the AI's seq if it's right, otherwise the first line that contains it)
    let seq = bySeq.has(+f.seq) && norm(bySeq.get(+f.seq).text + " " + ((bySeq.get(+f.seq + 1) || {}).text || "")).includes(q) ? +f.seq : null;
    if (seq == null) { const hit = lines.find((l, i) => norm(l.text + " " + ((lines[i + 1] || {}).text || "")).includes(q)); seq = hit ? hit.seq : null; }
    if (seq == null || seen.has(seq)) return;
    seen.add(seq);
    out.push({ seq, quote: String(f.quote).trim().replace(/^[“"']+|[”"']+$/g, "").slice(0, 400), means: String(f.means || "").slice(0, 240),
      dir: /hawk/i.test(f.dir) ? "hawkish" : /dov/i.test(f.dir) ? "dovish" : "neutral", level: /big/i.test(f.level) ? "big" : "normal" });
  });
  return out;
}
// rule 4
function shouldAlert(flag, session) {
  return !session.test && flag.level === "big" && flag.dir !== "neutral" && (session.alerts || 0) < MAX_ALERTS;
}

module.exports = { LIVE_PAGE, ACCOUNT, MAX_ALERTS, liveVideoId, pickHls, isLive, makeLiner, keepFlags, shouldAlert };
