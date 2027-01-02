// Why a data request is slow when nothing is cached (Jan 2): builds one data answer in a fresh process, the way a cold
// Vercel function does, and lists every outside request it made with how long each took.
// Usage: node tests/coldbuild.mjs "recap&i=BTC&from=570&to=960&st=swing,perps"
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const q = Object.fromEntries(new URLSearchParams("fn=" + (process.argv[2] || "desk")));
const calls = [], real = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const t0 = Date.now(), u = String(url && url.url || url);
  try { const r = await real(url, opts); calls.push({ u, ms: Date.now() - t0, s: r.status }); return r; }
  catch (e) { calls.push({ u, ms: Date.now() - t0, s: "error " + String(e.message || e).slice(0, 40) }); throw e; }
};
const t0 = Date.now();
const handler = createRequire(import.meta.url)(path.join(here, "..", "data.js"));
const tLoad = Date.now() - t0;
let size = 0, status = 0;
const res = { setHeader() {}, status(c) { status = c; return this; }, send(b) { size = String(b).length; } };
await handler({ query: q, headers: {}, method: "GET" }, res);
const total = Date.now() - t0;
console.log(`${process.argv[2]}: ${(total / 1000).toFixed(1)} s (loading the code ${tLoad} ms), status ${status}, ${(size / 1024).toFixed(0)} KB, ${calls.length} outside requests`);
calls.sort((a, b) => b.ms - a.ms).slice(0, 10).forEach((c) => console.log(`   ${(c.ms / 1000).toFixed(1).padStart(5)} s  ${c.s}  ${c.u.replace(/^https?:\/\//, "").slice(0, 120)}`));
process.exit(0);
