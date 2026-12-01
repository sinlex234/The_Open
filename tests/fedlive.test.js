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
