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
// every usable stream address, best first: HLS (what live broadcasts use), then the MP4 file (recordings only)
function pickSources(sources) {
  const https = (sources || []).filter((s) => /^https:/.test(s.src || ""));
  const hls = https.filter((s) => /mpegurl/i.test(s.type || "")).map((s) => s.src);
  const mp4 = https.filter((s) => /mp4/i.test(s.container || s.type || "")).sort((a, b) => (a.size || a.avg_bitrate || 0) - (b.size || b.avg_bitrate || 0)).map((s) => s.src);
  return [...new Set([...hls.slice(0, 1), ...mp4.slice(0, 1)])];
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

// ---------- reading the stream ourselves (ffmpeg's static build can't look up web addresses on Railway) ----------
const abs = (u, base) => new URL(u, base).toString();
const attr = (line, k) => { const m = line.match(new RegExp(`${k}=("([^"]*)"|[^,]*)`)); return m ? (m[2] != null ? m[2] : m[1]) : null; };
// a master playlist -> the smallest stream that has the audio (an audio-only rendition if there is one)
function pickVariant(text, base) {
  const lines = String(text).split(/\r?\n/);
  const audio = lines.filter((l) => /^#EXT-X-MEDIA:/.test(l) && /TYPE=AUDIO/.test(l) && attr(l, "URI"));
  if (audio.length) { const def = audio.find((l) => /DEFAULT=YES/.test(l)) || audio[0]; return abs(attr(def, "URI"), base); }
  const vars = [];
  lines.forEach((l, i) => { if (/^#EXT-X-STREAM-INF:/.test(l)) { const u = lines.slice(i + 1).find((x) => x && !x.startsWith("#")); if (u) vars.push({ bw: +attr(l, "BANDWIDTH") || 0, url: abs(u, base) }); } });
  if (!vars.length) return null; // already a media playlist
  return vars.sort((a, b) => a.bw - b.bw)[0].url;
}
// a media playlist -> { init, segments: [{ seq, dur, url }], end, target, key }
function parseMedia(text, base) {
  const lines = String(text).split(/\r?\n/);
  let seq = 0, dur = 0, init = null, key = null, target = 6;
  const segments = [];
  lines.forEach((l) => {
    if (/^#EXT-X-MEDIA-SEQUENCE:/.test(l)) seq = +l.split(":")[1] || 0;
    else if (/^#EXT-X-TARGETDURATION:/.test(l)) target = +l.split(":")[1] || 6;
    else if (/^#EXT-X-MAP:/.test(l)) init = abs(attr(l, "URI"), base);
    else if (/^#EXT-X-KEY:/.test(l) && !/METHOD=NONE/.test(l)) key = attr(l, "METHOD");
    else if (/^#EXTINF:/.test(l)) dur = parseFloat(l.slice(8)) || 0;
    else if (l && !l.startsWith("#")) { segments.push({ seq: seq++, dur, url: abs(l, base) }); dur = 0; }
  });
  return { init, segments, end: lines.some((l) => /^#EXT-X-ENDLIST/.test(l)), target, key };
}

// Reads an HLS stream (live or recorded) segment by segment and writes the bytes to `out`.
// Recorded streams are paced at `speed` times real time; live streams follow the playlist until it ends or goes quiet.
async function hlsPump(url, out, { speed = 1, stop = () => false, S, ua = "Mozilla/5.0", quietMs = 3 * 6e4 } = {}) {
  const bytes = async (u, ms = 30e3) => { const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms); try { const r = await fetch(u, { signal: ctrl.signal, headers: { "User-Agent": ua } }); if (!r.ok) throw new Error(`${r.status} ${u.slice(0, 60)}`); return Buffer.from(await r.arrayBuffer()); } finally { clearTimeout(t); } };
  const text = async (u) => (await bytes(u, 15e3)).toString("utf8");
  const write = (b) => new Promise((ok) => { if (!out.write(b)) out.once("drain", ok); else ok(); });
  let media = url;
  const v = pickVariant(await text(url), url);
  if (v) media = v;
  const done = new Set();
  let initSent = false, segs = 0, quietSince = Date.now(), fails = 0;
  for (;;) {
    if (stop()) return { segs, why: "stopped" };
    let pl;
    try { pl = parseMedia(await text(media), media); fails = 0; }
    catch (e) { if (++fails >= 5) throw new Error("playlist: " + e.message); await new Promise((r) => setTimeout(r, 4e3)); continue; }
    if (pl.key) throw new Error("the stream is encrypted (" + pl.key + ")");
    if (pl.init && !initSent) { await write(await bytes(pl.init)); initSent = true; }
    const fresh = pl.segments.filter((x) => !done.has(x.seq));
    // joining a live stream: start near the newest segments, not minutes back
    const list = !pl.end && !segs ? fresh.slice(-3) : fresh;
    for (const sg of list) {
      if (stop()) return { segs, why: "stopped" };
      const t0 = Date.now();
      let b;
      try { b = await bytes(sg.url); } catch (e) { try { b = await bytes(sg.url); } catch { done.add(sg.seq); continue; } }
      await write(b); done.add(sg.seq); segs++; quietSince = Date.now();
      if (S) S.segs = segs;
      if (pl.end && speed) { const wait = sg.dur * 1000 / speed - (Date.now() - t0); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); }
    }
    if (pl.end) return { segs, why: "end of stream" };
    if (Date.now() - quietSince > quietMs) return { segs, why: "no new audio for 3 minutes" };
    await new Promise((r) => setTimeout(r, Math.max(2, pl.target / 2) * 1000));
  }
}

module.exports = { hlsPump, pickVariant, parseMedia, LIVE_PAGE, ACCOUNT, MAX_ALERTS, liveVideoId, pickHls, pickSources, isLive, makeLiner, keepFlags, shouldAlert };
