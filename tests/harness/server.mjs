// Test server: sample data + the site folder given as argv[2], on port argv[3]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const realFetch = globalThis.fetch; // kept before the sample data replaces fetch
await import('./fixtures.mjs');
const root = path.resolve(process.argv[2]); const port = +process.argv[3] || 3400;
const handler = createRequire(import.meta.url)(path.join(root, 'data.js'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // LIVE_DATA=https://site: the site's own code (this folder) with today's real data from the live site, so the monitor sees what visitors see
  if (url.pathname === '/api/data' && process.env.LIVE_DATA && req.method === 'GET') {
    try {
      const r = await realFetch(process.env.LIVE_DATA.replace(/\/$/, '') + '/api/data' + url.search, { headers: { 'user-agent': 'open-one-monitor' } });
      const body = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }); return res.end(body);
    } catch (e) { res.writeHead(502); return res.end(JSON.stringify({ error: 'live data: ' + e.message })); }
  }
  // sample developing stories (the sample news is too thin to build any), so the checks see that box on every screen
  if (url.pathname === '/api/data' && url.searchParams.get('fn') === 'threads') {
    const titles = ['AI Stocks and Fed Rate Risks', 'Oil Supply Fears Return', 'Bitcoin ETF Flows Slow Down', 'China Tariff Talks Restart', 'Yen Intervention Watch', 'Big Banks Close the Year Strong'];
    const threads = titles.map((title, i) => ({ id: 'th' + i, title, status: ['hot', 'priced', 'steady'][i % 3], statusTxt: 'Heating up: 3 new headlines in the last 3 hours. Prices are still reacting.', count: 9 - i, latest: { title: 'Could Nvidia earnings reset the whole trade before the Fed meets next week?' }, since: i % 2 ? { mk: 'NQ', change: -120, unit: 'pts' } : null, live: [], items: [] }));
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ threads, updated: Date.now() }));
  }
  if (url.pathname === '/api/data') {
    const shim = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, send(b) { res.writeHead(this.statusCode, this.headers); res.end(b); } };
    try { await handler(Object.assign(req, { query: Object.fromEntries(url.searchParams) }), shim); } catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: String(e) })); }
    return;
  }
  const pages = /^\/(auth\/google|today|news|markets|futures|forex|crypto|memes|memecoins|options|calendar|economy|confluences|earnings|glossary|heatmaps|movers|scorecard|privacy|terms|plans|profile|alerts|fed-live)\/?$/;
  const p = path.join(root, decodeURIComponent(url.pathname === '/' || pages.test(url.pathname) ? '/index.html' : url.pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
}).listen(port, () => console.log('test server on ' + port));
