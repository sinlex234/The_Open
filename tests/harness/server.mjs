// Test server: sample data + the site folder given as argv[2], on port argv[3]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const realFetch = globalThis.fetch; // kept before the sample data replaces fetch
await import('./fixtures.mjs');
const root = path.resolve(process.argv[2]); const port = +process.argv[3] || 3400;
const handler = createRequire(import.meta.url)(path.join(root, 'data.js'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
// Dec 19: the hourly scan kept finding glitches only real data showed. The sample data now has the same tight spots:
// a "Big surprise" tag on a release, a long release name in "When price moves", and a memecoin with a long bull case and a short bear case
function tight(fn, b) {
  if (!['results', 'timing', 'memes'].includes(fn)) return b;
  let j; try { j = JSON.parse(b); } catch { return b; }
  if (fn === 'results') (j.events || []).filter(e => e.title === 'Unemployment Rate').forEach(e => { e.actual = '4.7%'; e.released = true; e.ccyDir = 'bad'; e.meter = { s: { sized: true, band: 'big', word: 'Big surprise', miss: 0.3, missTxt: '+0.3%', usualTxt: '0.1%', base: 'change' }, r: {}, v: {}, names: {} }; });
  if (fn === 'timing' && j.slots) { const x = j.slots.find(x => x.events.length) || j.slots[0]; x.events.push({ name: 'Consumer mood, Revised UoM Inflation Expectations', impact: 'Medium', country: 'USD', time: x.time }); }
  if (fn === 'memes' && j.hot && j.hot[0] && j.hot[0].thesis) Object.assign(j.hot[0].thesis, { bull: ['Momentum is on its side right now, and memecoins often keep running while attention grows.', 'Heavy trading means people are watching it, and attention is the fuel for any memecoin.', 'A deep pool for its size makes it easier for bigger buyers to get in.', 'It has an X account, a Telegram group, a website, so there is a community that can keep promoting it.', 'Someone is paying to promote it on DexScreener, which puts it in front of more buyers.', 'The wider memecoin market is in a good mood today.'], bear: ['Most new tokens go to zero.'] });
  return JSON.stringify(j);
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // LIVE_DATA=https://site: the site's own code (this folder) with today's real data from the live site, so the monitor sees what visitors see
  // LIVE_LOCAL=explain,bg: those answers are made here from sample data instead (the twice-daily look taps "Explain this" and must not pay for new write-ups)
  if (url.pathname === '/api/data' && process.env.LIVE_DATA && req.method === 'GET' && !(process.env.LIVE_LOCAL || '').split(',').includes(url.searchParams.get('fn'))) {
    try {
      // LIVE_COLD=1 asks for a fresh build every time (nothing from Vercel's cache), to time what the first visitor after a quiet spell waits for
      const r = await realFetch(process.env.LIVE_DATA.replace(/\/$/, '') + '/api/data' + url.search + (process.env.LIVE_COLD ? '&cold=' + Date.now() + Math.random().toString(36).slice(2, 6) : ''), { headers: { 'user-agent': 'open-one-monitor' } });
      const body = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', 'x-vercel-cache': r.headers.get('x-vercel-cache') || '' }); return res.end(body);
    } catch (e) { res.writeHead(502); return res.end(JSON.stringify({ error: 'live data: ' + e.message })); }
  }
  // sample developing stories (the sample news is too thin to build any), so the checks see that box on every screen
  if (url.pathname === '/api/data' && url.searchParams.get('fn') === 'threads') {
    const titles = ['AI Stocks and Fed Rate Risks', 'Oil Supply Fears Return', 'Bitcoin ETF Flows Slow Down', 'China Tariff Talks Restart', 'Yen Intervention Watch', 'Big Banks Close the Year Strong'];
    const threads = titles.map((title, i) => ({ id: 'th' + i, title, status: ['hot', 'priced', 'steady'][i % 3], statusTxt: 'Heating up: 3 new headlines in the last 3 hours. Prices are still reacting.', count: 9 - i, latest: { title: 'Could Nvidia earnings reset the whole trade before the Fed meets next week?' }, since: i % 2 ? { mk: 'NQ', change: -120, unit: 'pts' } : null, live: [], items: [] }));
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ threads, updated: Date.now() }));
  }
  if (url.pathname === '/api/data') {
    const shim = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, send(b) { res.writeHead(this.statusCode, this.headers); res.end(tight(url.searchParams.get('fn'), b)); } };
    try { await handler(Object.assign(req, { query: Object.fromEntries(url.searchParams) }), shim); } catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: String(e) })); }
    return;
  }
  const pages = /^\/(auth\/google|today|news|markets|futures|forex|crypto|memes|memecoins|options|calendar|economy|confluences|earnings|glossary|heatmaps|movers|scorecard|privacy|terms|plans|profile|alerts|fed-live)\/?$/;
  const p = path.join(root, decodeURIComponent(url.pathname === '/' || pages.test(url.pathname) ? '/index.html' : url.pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
}).listen(port, () => console.log('test server on ' + port));
