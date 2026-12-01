// Live Fed transcript rules (worker/fedlive.js)
const test = require("node:test");
const assert = require("node:assert");
const F = require("../worker/fedlive.js");

test("rule 1: the live page's video is found; only a video with no fixed length counts as live", () => {
  const html = `<div class="x"><video-js data-video-id="6407552581112" data-account="66043936001" data-player="default" data-embed="default"></video-js></div>`;
  assert.deepEqual(F.liveVideoId(html), { id: "6407552581112", account: "66043936001" });
  assert.equal(F.liveVideoId("<p>no video</p>"), null);
  assert.equal(F.isLive({ duration: 2056810 }), false, "the Oct 28 recording");
  assert.equal(F.isLive({ duration: -1 }), true);
  assert.equal(F.isLive({ duration: 0 }), true);
  assert.equal(F.pickHls([{ type: "application/x-mpegURL", src: "http://a/x.m3u8" }, { type: "application/x-mpegURL", src: "https://a/x.m3u8" }, { type: "video/mp4", src: "https://a/x.mp4" }]), "https://a/x.m3u8");
});

test("rule 2: pieces become lines at the end of a sentence, never mid-thought, and never too long", () => {
  const L = F.makeLiner();
  assert.deepEqual(L.add("Good afternoon.", false), [], "too short to be a line");
  assert.deepEqual(L.add("My colleagues and I remain squarely focused on our dual mandate", false), []);
  assert.deepEqual(L.add("to promote maximum employment and stable prices.", true), ["Good afternoon. My colleagues and I remain squarely focused on our dual mandate to promote maximum employment and stable prices."]);
  const long = Array(50).fill("word").join(" ");
  assert.equal(L.add(long, false).length, 1);
  L.add("and then", false);
  assert.deepEqual(L.flush(), ["and then"]);
});

const lines = [
  { seq: 1, text: "Inflation has eased substantially but remains somewhat elevated." },
  { seq: 2, text: "We are prepared to adjust the stance of monetary policy as appropriate" },
  { seq: 3, text: "if risks emerge. A December cut is not a foregone conclusion." }
];

test("rule 3: a flag is kept only if its quote is word for word in the transcript", () => {
  const out = F.keepFlags([
    { seq: 3, quote: "A December cut is not a foregone conclusion.", means: "Don't count on a cut.", dir: "hawkish", level: "big" },
    { seq: 1, quote: "We will cut rates in December.", dir: "dovish", level: "big" },
    { seq: 9, quote: "“Inflation has eased substantially but remains somewhat elevated.”", dir: "neutral", level: "normal" },
    { seq: 2, quote: "as appropriate if risks emerge", dir: "dovish", level: "normal" }
  ], lines);
  assert.deepEqual(out.map((f) => [f.seq, f.dir, f.level]), [[3, "hawkish", "big"], [1, "neutral", "normal"], [2, "dovish", "normal"]]);
});

test("rule 4: only big, one-sided lines alert, at most 3 a broadcast, never on a practice run", () => {
  const big = { level: "big", dir: "hawkish" };
  assert.equal(F.shouldAlert(big, { test: false, alerts: 0 }), true);
  assert.equal(F.shouldAlert(big, { test: false, alerts: 3 }), false);
  assert.equal(F.shouldAlert(big, { test: true, alerts: 0 }), false);
  assert.equal(F.shouldAlert({ level: "normal", dir: "hawkish" }, { test: false }), false);
  assert.equal(F.shouldAlert({ level: "big", dir: "neutral" }, { test: false }), false);
});

test("stream addresses: live HLS first, then the smallest MP4 (recordings only)", () => {
  const src = [{ type: "application/x-mpegURL", src: "http://a/m.m3u8" }, { type: "application/x-mpegURL", src: "https://a/m.m3u8" }, { container: "MP4", src: "https://a/big.mp4", size: 900 }, { container: "MP4", src: "https://a/small.mp4", size: 100 }, { type: "application/dash+xml", src: "https://a/d.mpd" }];
  assert.deepEqual(F.pickSources(src), ["https://a/m.m3u8", "https://a/small.mp4"]);
  assert.deepEqual(F.pickSources([{ type: "application/x-mpegURL", src: "https://live/x.m3u8" }]), ["https://live/x.m3u8"]);
});

test("stream reading: smallest stream or the audio-only one, then its segments in order", () => {
  const master = `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720\nhi/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=416x234\nlo/index.m3u8\n`;
  assert.equal(F.pickVariant(master, "https://a.net/x/master.m3u8"), "https://a.net/x/lo/index.m3u8");
  const withAudio = `#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="en",DEFAULT=YES,URI="aud/en.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=400000,AUDIO="a"\nlo.m3u8\n`;
  assert.equal(F.pickVariant(withAudio, "https://a.net/x/m.m3u8"), "https://a.net/x/aud/en.m3u8");
  assert.equal(F.pickVariant("#EXTM3U\n#EXTINF:6,\ns1.ts\n", "https://a.net/m.m3u8"), null, "already a media playlist");
  const media = F.parseMedia(`#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:41\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:6.0,\nseg41.m4s\n#EXTINF:5.5,\nhttps://cdn.b/seg42.m4s\n#EXT-X-ENDLIST\n`, "https://a.net/p/media.m3u8");
  assert.equal(media.init, "https://a.net/p/init.mp4");
  assert.deepEqual(media.segments.map((x) => [x.seq, x.dur, x.url]), [[41, 6, "https://a.net/p/seg41.m4s"], [42, 5.5, "https://cdn.b/seg42.m4s"]]);
  assert.equal(media.end, true);
  assert.equal(F.parseMedia(`#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:6,\na.ts\n`, "https://a/").key, "AES-128");
});
