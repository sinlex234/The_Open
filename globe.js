// The living globe (Jan 2, 2027: Alex asked for the site to be a trading command center "with the globes and crazy 3D
// live maps"). A dotted Earth on a canvas, lit by the real sun: the night side is dim with city lights, and it turns
// slowly. Each market hub glows while its exchange is open and carries today's move; an arc follows the sun from the
// market that opened last to the next one to open; today's big stories rise from where they are happening as beams.
// Drag to turn it, tap a hub or a beam to open it. No library: about 12 KB, drawn only while it's on screen.
// Land shape: Natural Earth 1:110m (public domain), one bit per 1°x1° cell.
const LAND = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg/wEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/v8/AOD//z8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD+///D/////5//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAH/j/+//////8PAAAAgB0AAHgAAAAAAH8AAAAAAAAAAAAAAAAAAAAAAAAAAOD//wP8//////8BAACAfx4AAAAAAAAAAP4AAAAAAAAAAAAAAAAAAAAAAAA4+I73//n///////8AAAAAfwAAAAAAAAAAAAAfAAAAAAAAAAAAAAAAAAAAAOAQACDwP4D///////8BAAAAPAQAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAADzAgPP5H8D//////38AAAAAAAAAAAAA4AEAAAD+DwAAAAAAAAAAAAAAAAAAAIC/g7PfBwAA/v////8AAAAAAAAAAADgBwAAwP//PwAA4B8AAAAAAAAAAAAAAAAMAAB8AgAA+P////8AAAAAAAAAAABwAAAA/P//AwAAAAAAAAAAAAAAAAAAAP8Ahvc5OwAA8P///38AAAAAAAAAAAAcAADg////34cHAAcAAAAAAAAAAAAAgN9/xzf8RwAA4P///z8AAAAAAAAAAAAPAB7g//////8fgD8AAAAAAQAAAAAAAO//B3f8/wsA4P///z8AAAAAAAAAAAAPAG////////8f2f8HAAAAAAD4HwAAAAD4H/D4/38A4P///xMAAAAAAPAHAAAAgN//////////////DwAAAAD+///h/4//H+/Bg/8BwP7//w8AAAAAwP8fAAAAj9///////////////88/A+D///////8DB8TPB/4AAP///wAAAAAA8P//AwDjf77/////////////////DwD////////////vh/kPwP//BwAAAAAA/P//H/P//5//////////////////34H8////////////Afw/gP//AQAQAAAA/v8fH////+///////////////////vD///////////9fAPwYgP8PAOA/AAAA/+N/8P//////////////////////QID4///////////Pw/0DAP8HAMAfAACA//F//v////////////////////8/AAP4///////////BBPAHAP4HAAAAAADg//z///////////////////////9/AID///////////8AQ4ABAPwBAAAAAAD8P/7///////////////////////9fAMD//////////z8AwA8AAPgBAAAAAAD+H/7/////////////////////Of8BAID///z//////z8AwD8AAMABAAAAAAD+P/z///////////////////9/wH8AAAD8MwD//////x8AwH8MAAAAAAAAAAD+P2D///////////////////95cAAAAACAAwD8/////38AwP8eAAAAAAAAgAGcH/D//////////////////wEAOAAAAADADgDA/////38AgP8/AAAAAAAAwANAH/T//////////////////wAAfgAAAAAwAAAA//////8PgP8/AAAAAAAAwAFwD/7/////////////////PwAAfwAAAAAGAAAA//////8/wP//AAAAAAAAwAOwA/7/////////////////DwCAPwAAAIAAAAAA/v//////8///BwAAAAAAOAcgcP//////////////////HwAAHwAAAAAAAACA+P//////4///DwAAAAAAOA74/////////////////////wUADwAAAAAAAAAA8P//////4///DwAAAAAAGD///////////////////////wUAAwAAAAAAAAAA8P//////7///FwAAAAAAAB///////////////////////wUAAgAAAAAAAAAA0P//////////DAAAAAAAgOH//////////////////////w0AAAAAAAAAAAAAYP////////8xLAAAAAAAAPz//////////////////////wwAAAAAAAAAAAAAAP7//////38HfgAAAAAAgP///////////////////////wQAAAAAAAAAAAAAAP3///////8HUAAAAAAAAP7/////////////////////fwQAAAAAAAAAAAAAAP////////+XAAAAAAAAAPz///93/D/+////////////PwwAAAAAAAAAAAAAAP////////9/AAAAAAAAAPj//f9j/g/+////////////HwAAAAAAAAAAAAAAAP////////8MAAAAAAAAAPj/+P8B/Mf/////////////DwQAAAAAAAAAAAAAAP///////z8AAAAAAAAAcPzH8/8A8I//////////////Bx4AAAAAAAAAAAAAAP///////x8AAAAAAAAA+H+Aw/8AwA/+//////////9/AA8AAAAAAAAAAAAAAP///////x8AAAAAAAAA+D8Aj//w4R/8//////////8/AAAAAAAAAAAAAAAAAP///////wMAAAAAAAAA+B8wuE/+/z/+/////////98fAAMAAAAAAAAAAAAAAP///////wMAAAAAAAAA+A8wEMf//x/+/////////0cOAAMAAAAAAAAAAAAAAP7//////wEAAAAAAAAA+A8AAM7//x/8/////////wMOAAEAAAAAAAAAAAAAAP7//////wAAAAAAAAAA+AcABob//z/8/////////zccwAEAAAAAAAAAAAAAAPz//////wAAAAAAAAAAQOB/AAQ2/////////////x8c8AEAAAAAAAAAAAAAAPj//////wAAAAAAAAAAQPx/AAAA/////////////w8Y/gEAAAAAAAAAAAAAAPD/////fwAAAAAAAAAA4P8/AAAA/////////////w+EGwAAAAAAAAAAAAAAAMD/////HwAAAAAAAAAA8P9/AACA/////////////x/AAwAAAAAAAAAAAAAAAID/////DwAAAAAAAAAA+P//BwaA/////////////x/AAAAAAAAAAAAAAAAAAID9////BwAAAAAAAAAA/P//D3+E/////////////z9AAAAAAAAAAAAAAAAAAAD5////BwAAAAAAAAAA/P//f////////////////x8AAAAAAAAAAAAAAAAAAADy/x8GBgAAAAAAAAAA/P/////v/8///////////z8AAAAAAAAAAAAAAAAAAAD0/w8ABgAAAAAAAAAA/v////+//4///////////z8AAAAAAAAAAAAAAAAAAADu/wcADgAAAAAAAACA//////8f/x/+/////////x8AAAAAAAAAAAAAAAAAAACI/wcALAAAAAAAAADA//////8//z/g/////////w8AAAAAAAAAAAAAAAAAAACQ/wcACAAAAAAAAADg//////9//r+A/////////wcAAAAAAAAAAAAAAAAAAAAQ/wMAAAAAAAAAAADg//////9//n8cgP///////ycAAAAAAAAAAAAAAAAAAAAA/gMAAAAAAAAAAADw////////+P9/AP///////xEAAAAAAAAAAAAAAAAAAAAA/AMAHQAAAAAAAADw////////+P//APz/f///fxAAAAAAAAAAAAAAAAAAAAAA+AcAYAAAAAAAAAD4////////+f9/APz/B///BgAAAAAAAAAAAAAAAAAAAAAA/AccgAEAAAAAAADw////////8f9/AOD/B/5/AAAAAAAAAAAAAAAAAQAAAAAA+A8eADgAAAAAAADw////////4f8/AOD/Afw/BgAAAAAAAAAAAAAAAAAAAAAA8J8PAPwCAAAAAADw////////4/8fAOD/APw/AgAAAAAAAAAAAAAAAAAAAAAAgP8PAAAAAAAAAADw////////x/8HAOB/APx/ADAAAAAAAAAAAAAAAAAAAAAAAP4PAAAAAAAAAAD4////////h/8BAOA/APz/ADAAAAAAAAAAAAAAAAAAAAAAAID/AAAAAAAAAAD4////////j/8AAMAPAMD/ATAAAAAAAAAAAAAAAAAAAAAAAAD/AQAAAAAAAAD4////////nx8AAMAPAMD/ATAAAAAAAAAAAAAAAAAAAAAAAAD8AAAAAAAAAAD4////////vwcAAIAPAMD/AcAAAAAAAAAAAAAAAAAAAAAAAADgAQAAAAAAAAD4////////fwAAAIAPAMD8AQABAAAAAAAAAAAAAAAAAAAAAADAAAgAAAAAAADw////////f2AAAAAPAID4AUACAAAAAAAAAAAAAAAAAAAAAADAAe9TAAAAAADg/////////34AAAAPAEBwAAgAAAAAAAAAAAAAAAAAAAAAAAAAE+9/AAAAAADA/////////38AAAAXAEAgAAQCAAAAAAAAAAAAAAAAAAAAAAAAz///AAAAAACA/////////z8AAAASAMAAAIACAAAAAAAAAAAAAAAAAAAAAAAAyP//AQAAAACA/////////z8AAAAwAIAAAEAHAAAAAAAAAAAAAAAAAAAAAAAAgP//AwAAAAAA/v///////x8AAAAwAAADAAMBAAAAAAAAAAAAAAAAAAAAAAAAwP//fwAAAAAA/A/+/////x8AAAAAAAAHAAcAAAAAAAAAAAAAAAAAAAAAAAAAgP///wAAAAAAEAD8/////w8AAAAAADAGwAcAAAAAAAAAAAAAAAAAAAAAAAAAgP///wEAAAAAAADA/////wcAAAAAAGAG4AEAAAAAAAAAAAAAAAAAAAAAAAAA4P///wEAAAAAAADA/////wMAAAAAAMAM+AMAAAAAAAAAAAAAAAAAAAAAAAAA4P///wMAAAAAAADg/////wEAAAAAAIAL/gMQAAAAAAAAAAAAAAAAAAAAAAAA8P///wMAAAAAAADg////fwAAAAAAAIAH/vMQAAAAAAAAAAAAAAAAAAAAAAAA8P///wcAAAAAAADg////PwAAAAAAAAAP/gMAAQAAAAAAAAAAAAAAAAAAAAAA+P///38AAAAAAADg////PwAAAAAAAAAO/DmAAwAAAAAAAAAAAAAAAAAAAAAA+P///38BAAAAAADA////HwAAAAAAAAA+/DkA8gAAAAAAAAAAAAAAAAAAAAAA8P////8fAAAAAACA////DwAAAAAAAAA8wChE/gcAAAAAAAAAAAAAAAAAAAAA+P////8/AAAAAACA////BwAAAAAAAAA4AEAA8B8AAAAAAAAAAAAAAAAAAAAA+P//////AQAAAAAA////BwAAAAAAAAAwAEAAxD8NAAAAAAAAAAAAAAAAAAAA+P//////AQAAAAAA////BwAAAAAAAADAAQAAxP+AAAAAAAAAAAAAAAAAAAAA8P//////AQAAAAAA/v//BwAAAAAAAACAHwAAwH8ABAAAAAAAAAAAAAAAAAAA4P//////AQAAAAAA/v//BwAAAAAAAAAAQFYEAMcAAAAAAAAAAAAAAAAAAAAA4P//////AAAAAAAA/v//DwAAAAAAAAAAAAgBAIABMAAAAAAAAAAAAAAAAAAAwP//////AAAAAAAA/v//DwAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAgP////9/AAAAAAAA/P//DwAAAAAAAAAAAAAAAQQAAAAAAAAAAAAAAAAAAAAAgP////8/AAAAAAAA/v//HyAAAAAAAAAAAACAHwQAAAAAAAAAAAAAAAAAAAAAAP////8fAAAAAAAA/v//HyAAAAAAAAAAAADADwwAAAAAAAAAAAAAAAAAAAAAAP////8fAAAAAAAA////HzAAAAAAAAAAAADsDxwAAAAAAAAAAAAAAAAAAAAAAP7///8fAAAAAAAA////DzgAAAAAAAAAAAD/DxwAAAAAAAAAAAAAAAAAAAAAAPj///8fAAAAAAAA////Dz8AAAAAAAAAAAD/Pz4AAAiAAAAAAAAAAAAAAAAAAOD///8fAAAAAAAA////Ax8AAAAAAAAAAMD//z4AAABAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA////AB8AAAAAAAAAAMD//z8AAAAAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA/v9/AB8AAAAAAAAAAOD//38AAAAAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA/v9/AB8AAAAAAAAAAPz///8BAAEAAAAAAAAAAAAAAAAAAMD///8HAAAAAAAA/P9/gA8AAAAAAAAAgP////8BAAIAAAAAAAAAAAAAAAAAAMD///8DAAAAAAAA/P//gA8AAAAAAAAAwP////8DAAAAAAAAAAAAAAAAAAAAAMD//38AAAAAAAAA/P9/AA8AAAAAAAAAwP////8HAAAAAAAAAAAAAAAAAAAAAOD//x8AAAAAAAAA+P9/AAcAAAAAAAAA4P////8PAAAAAAAAAAAAAAAAAAAAAOD//w8AAAAAAAAA+P8fAAIAAAAAAAAAwP////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA+P8fAAAAAAAAAAAA4P////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA+P8fAAAAAAAAAAAAwP////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA8P8PAAAAAAAAAAAAgP////8/AAAAAAAAAAAAAAAAAAAAAOD//wMAAAAAAAAA4P8HAAAAAAAAAAAAgP////8fAAAAAAAAAAAAAAAAAAAAAPD//wMAAAAAAAAA4P8HAAAAAAAAAAAAgP////8fAAAAAAAAAAAAAAAAAAAAAPD//wEAAAAAAAAAwP8DAAAAAAAAAAAAAP////8fAAAAAAAAAAAAAAAAAAAAAOD//wAAAAAAAAAAwP8BAAAAAAAAAAAAAP8D/P8PAAAAAAAAAAAAAAAAAAAAAPD/fwAAAAAAAAAAwH8AAAAAAAAAAAAAgP8A2P8HAAAAAAAAAAAAAAAAAAAAAPD/OwAAAAAAAAAAgAEAAAAAAAAAAAAAAAcA6P8HAAAAAAAAAAAAAAAAAAAAAPj/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwP8DAAACAAAAAAAAAAAAAAAAAPj/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8DAAAEAAAAAAAAAAAAAAAAAPz/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8DAAAIAAAAAAAAAAAAAAAAAPj/AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGgAAAA4AAAAAAAAAAAAAAAAAPg/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAPw/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAPwHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAALAAAAAAAAAAAAAAAAAPwfAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAIADAAAAAAAAAAAAAAAAAPgHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAMABAAAAAAAAAAAAAAAAAPwHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAAAAP4BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAAAAAAAAAAAP4BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAAP4DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8AAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAIAfAAAAAAAeeADADwAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAAPD/AADA/////////z8AAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAgP///wH4//////////8DAAAAAAAAAAAAAAAAAAAAADAfAAAAAAAAAAAAAADw8////wP+////////////AwAAAAAAAAAAAAAAAAAAAHA/AAAAAAAAAAA8//P//////+D/////////////HwAAAAAAAAAAAAAAAAAAAP5+AAAAAAAA5v////////////D//////////////38AAAAAAAAAAAAAAAAAAAB+AAAAAACA/////////////////////////////38AAAAAAAAAYAYA4ON/OPh/AAAAAADw/////////////////////////////x8AAAAAAADwv/EXgP////8fAAAAAADw/////////////////////////////wMAAAAAAPz///////////8HAAAAAAD+/////////////////////////////wAAAAAAAPz//////////z8AAAAAAP///////////////////////////////wAAAADA/////////////wEAAAAA8P///////////////////////////////wAAAACH////////////PwAAAPgA/////////////////////////////////wcAAAAcgP//////////fwAAAP4BwP//////////////////////////////HwAAAAAAAP7//////////wf8wD8AwP//////////////////////////////DwAAAAAA/v////////////8HAAD4////////////////////////////////HwAAAAAA+P//////////////4f///////////////////////////////////wAAAAAA/P///////////////////////////////////////////////////x8A3x8AAP7///////////////////////////////////////////////////8/////f///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////";
const bits = Uint8Array.from(atob(LAND), c => c.charCodeAt(0));
const isLand = (lat, lon) => { const x = Math.min(359, Math.max(0, Math.floor(lon + 180))), y = Math.min(179, Math.max(0, Math.floor(90 - lat))), i = y * 360 + x; return (bits[i >> 3] >> (i & 7)) & 1; };
const RAD = Math.PI / 180;
// big cities whose lights show on the night side
const CITIES = [[40.7,-74],[34.1,-118.2],[41.9,-87.6],[29.8,-95.4],[25.8,-80.2],[43.7,-79.4],[19.4,-99.1],[-23.5,-46.6],[-34.6,-58.4],[4.7,-74.1],[51.5,-0.1],[48.9,2.4],[52.5,13.4],[40.4,-3.7],[41.9,12.5],[55.8,37.6],[41,29],[30,31.2],[6.5,3.4],[-26.2,28],[25.2,55.3],[24.7,46.7],[19.1,72.9],[28.6,77.2],[13.1,80.3],[23.8,90.4],[13.8,100.5],[1.3,103.8],[-6.2,106.8],[14.6,121],[22.3,114.2],[31.2,121.5],[39.9,116.4],[23.1,113.3],[37.6,127],[35.7,139.7],[34.7,135.5],[-33.9,151.2],[-37.8,145],[47.6,-122.3],[37.8,-122.4],[45.5,-73.6],[50.1,8.7],[59.3,18.1],[35.7,51.4],[33.3,44.4],[24.9,67],[3.1,101.7],[10.8,106.6],[-1.3,36.8]];
// where the sun is overhead right now (good to a fraction of a degree)
function sunAt(t) {
  const d = t / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  let lon = (ra / RAD - gmst * 15) % 360; if (lon < -180) lon += 360; if (lon > 180) lon -= 360;
  return { lat: dec / RAD, lon };
}
// x points east at longitude 0... z out of the screen at the centre longitude (see view)
const vec = (lat, lon) => { const a = lat * RAD, b = lon * RAD; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]; };
// evenly spread points on a sphere; the ones on land make the continents
const PTS = (() => { const out = [], N = 26000, ga = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < N; i++) { const y = 1 - (i + 0.5) * 2 / N, r = Math.sqrt(1 - y * y), th = ga * i; const lat = Math.asin(y) / RAD; let lon = (Math.atan2(Math.sin(th) * r, Math.cos(th) * r) / RAD); if (isLand(lat, lon)) out.push(vec(lat, lon)); } return out; })();
const CITY_V = CITIES.map(([a, b]) => vec(a, b));
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mountGlobe(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const st = { lon: opts.lon ?? -40, lat: opts.tilt ?? 16, spin: opts.spin ?? 4, hubs: [], pins: [], arcs: [], drag: null, hover: null, t0: performance.now(), shown: 0, raf: 0, visible: true, w: 0, h: 0, r: 0, dpr: 1, onPick: opts.onPick || null, zoom: opts.zoom || 0.86, labels: opts.labels !== false };
  const accent = () => getComputedStyle(canvas).getPropertyValue('--acc').trim() || '#5b8cff';
  function size() {
    const b = canvas.getBoundingClientRect(); st.dpr = Math.min(window.devicePixelRatio || 1, 2);
    st.w = Math.max(1, b.width); st.h = Math.max(1, b.height); canvas.width = Math.round(st.w * st.dpr); canvas.height = Math.round(st.h * st.dpr);
    st.r = Math.min(st.w, st.h) / 2 * st.zoom;
  }
  // rotate a point on the unit sphere into view space: x right, y up, z toward the viewer
  function view(v) {
    const L = st.lon * RAD, T = st.lat * RAD, cl = Math.cos(L), sl = Math.sin(L), ct = Math.cos(T), stt = Math.sin(T);
    const x1 = v[0] * cl - v[2] * sl, z1 = v[2] * cl + v[0] * sl;
    return [x1, v[1] * ct - z1 * stt, z1 * ct + v[1] * stt];
  }
  const scr = (p, k = 1) => [st.w / 2 + p[0] * st.r * k, st.h / 2 - p[1] * st.r * k];
  function draw(now) {
    const cx = st.w / 2, cy = st.h / 2, R = st.r, acc = accent();
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); ctx.clearRect(0, 0, st.w, st.h);
    const grow = Math.min(1, (now - st.t0) / 1100), ease = 1 - Math.pow(1 - grow, 3);
    ctx.globalAlpha = ease;
    // atmosphere and the sphere itself
    const HR = Math.max(R * 1.02, Math.min(R * 1.22, Math.min(st.w, st.h) / 2 - 1)), halo = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, HR); halo.addColorStop(0, 'rgba(91,140,255,0.20)'); halo.addColorStop(1, 'rgba(91,140,255,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, HR, 0, 7); ctx.fill();
    const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R); body.addColorStop(0, '#111827'); body.addColorStop(1, '#06080d');
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(136,170,255,0.22)'; ctx.lineWidth = 1; ctx.stroke();
    // lines of latitude and longitude
    ctx.strokeStyle = 'rgba(136,170,255,0.06)'; ctx.lineWidth = 0.6;
    for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); let pen = false; for (let lo = -180; lo <= 180; lo += 6) { const p = view(vec(la, lo)); if (p[2] <= 0) { pen = false; continue; } const [x, y] = scr(p); pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; } ctx.stroke(); }
    for (let lo = -180; lo < 180; lo += 30) { ctx.beginPath(); let pen = false; for (let la = -84; la <= 84; la += 6) { const p = view(vec(la, lo)); if (p[2] <= 0) { pen = false; continue; } const [x, y] = scr(p); pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; } ctx.stroke(); }
    // land, lit by the sun
    const s = sunAt(Date.now()), sv = vec(s.lat, s.lon);
    const dot = Math.max(1.2, R / 170);
    for (const v of PTS) {
      const p = view(v); if (p[2] <= 0.02) continue;
      const day = v[0] * sv[0] + v[1] * sv[1] + v[2] * sv[2];
      const lit = Math.min(1, Math.max(0, (day + 0.08) * 4));
      const a = (0.2 + 0.75 * lit) * (0.35 + 0.65 * p[2]);
      ctx.fillStyle = lit > 0.5 ? `rgba(206,222,255,${a.toFixed(3)})` : `rgba(110,130,185,${(a * 0.95).toFixed(3)})`;
      const [x, y] = scr(p); ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
    // city lights on the night side
    for (const v of CITY_V) {
      const p = view(v); if (p[2] <= 0.05) continue;
      const day = v[0] * sv[0] + v[1] * sv[1] + v[2] * sv[2]; if (day > 0.05) continue;
      const [x, y] = scr(p), g = ctx.createRadialGradient(x, y, 0, x, y, dot * 5);
      g.addColorStop(0, 'rgba(255,200,120,0.85)'); g.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = g; ctx.fillRect(x - dot * 5, y - dot * 5, dot * 10, dot * 10);
    }
    // arcs between hubs (lifted off the surface), with a light travelling along them
    st.arcs.forEach((a, k) => {
      const A = vec(a.from.lat, a.from.lon), B = vec(a.to.lat, a.to.lon), om = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])) || 0.001;
      const pts = []; for (let i = 0; i <= 48; i++) { const f = i / 48, s1 = Math.sin((1 - f) * om) / Math.sin(om), s2 = Math.sin(f * om) / Math.sin(om); const v = [A[0] * s1 + B[0] * s2, A[1] * s1 + B[1] * s2, A[2] * s1 + B[2] * s2]; const lift = 1 + 0.22 * Math.sin(Math.PI * f) * Math.min(1, om); pts.push([view(v), lift]); }
      ctx.lineWidth = 1.2; ctx.strokeStyle = a.color || 'rgba(136,170,255,0.55)'; ctx.beginPath(); let pen = false;
      pts.forEach(([p, l]) => { if (p[2] < -0.1) { pen = false; return; } const [x, y] = scr(p, l); pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; }); ctx.stroke();
      const f = ((now / 2600) + k * 0.37) % 1, [pp, ll] = pts[Math.round(f * 48)];
      if (pp[2] > -0.1) { const [x, y] = scr(pp, ll); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill(); }
    });
    // news beams: a line rising from where the story is, taller for bigger stories
    st.pins.forEach((n) => {
      const v = vec(n.lat, n.lon), p = view(v); if (p[2] <= 0.08) { n._s = null; return; }
      const h = 1.06 + 0.3 * (n.heat || 0.5), [x0, y0] = scr(p), [x1, y1] = scr(p, h);
      const g = ctx.createLinearGradient(x0, y0, x1, y1); const c = n.color || '#f5a524';
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(245,165,36,0)'); ctx.strokeStyle = g; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      const gl = ctx.createRadialGradient(x0, y0, 0, x0, y0, 9); gl.addColorStop(0, 'rgba(245,165,36,.55)'); gl.addColorStop(1, 'rgba(245,165,36,0)'); ctx.fillStyle = gl; ctx.fillRect(x0 - 9, y0 - 9, 18, 18);
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x0, y0, 2.4, 0, 7); ctx.fill();
      n._s = [x0, y0, x1, y1, p[2]];
    });
    // market hubs: a ring that pulses while the exchange is open, and a tag with today's move
    const tags = [];
    st.hubs.forEach((hb) => {
      const p = view(vec(hb.lat, hb.lon)); if (p[2] <= 0.05) { hb._s = null; return; }
      const [x, y] = scr(p), up = hb.pct > 0, col = hb.pct == null ? 'rgba(200,210,230,.9)' : up ? '#22c55e' : hb.pct < 0 ? '#f43f5e' : '#a1a1aa';
      if (hb.open) { const ph = ((now / 1600) + (hb.lon + 180) / 360) % 1; ctx.strokeStyle = `rgba(91,140,255,${(0.7 * (1 - ph)).toFixed(3)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 3 + ph * 14, 0, 7); ctx.stroke(); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillStyle = hb.open ? acc : '#0b0d12'; ctx.strokeStyle = hb.open ? '#fff' : 'rgba(200,210,230,.8)'; ctx.lineWidth = 1.2; ctx.fillRect(-3.5, -3.5, 7, 7); ctx.strokeRect(-3.5, -3.5, 7, 7); ctx.restore();
      hb._s = [x, y, p[2]];
      if (st.labels && p[2] > 0.25) tags.push({ hb, x, y, col, z: p[2] });
    });
    ctx.font = `500 ${Math.max(10, Math.min(12, R / 24))}px Geist, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    const placed = [];
    tags.sort((a, b) => b.z - a.z).forEach((t) => {
      const name = t.hb.name, mv = t.hb.pct == null ? '' : `${t.hb.pct > 0 ? '+' : t.hb.pct < 0 ? '−' : ''}${Math.abs(t.hb.pct).toFixed(2)}%`;
      const w1 = ctx.measureText(name).width, w2 = mv ? ctx.measureText(mv).width + 6 : 0, W = w1 + w2 + 12, H = 18;
      let bx = t.x + 9, by = t.y - H / 2; if (bx + W > st.w - 4) bx = t.x - 9 - W;
      if (placed.some((q) => bx < q[0] + q[2] && bx + W > q[0] && by < q[1] + q[3] && by + H > q[1])) return;
      placed.push([bx, by, W, H]);
      ctx.fillStyle = 'rgba(8,9,12,0.82)'; ctx.strokeStyle = 'rgba(160,175,210,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(bx + .5, by + .5, W, H); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8eaf0'; ctx.fillText(name, bx + 6, by + H / 2 + 0.5);
      if (mv) { ctx.fillStyle = t.col; ctx.fillText(mv, bx + 6 + w1 + 6, by + H / 2 + 0.5); }
    });
    // what the pointer is over
    if (st.hover) { const h = st.hover; ctx.font = '500 12px Geist, system-ui, sans-serif'; const lines = [h.title, h.sub].filter(Boolean); const W = Math.min(260, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16), H = 10 + lines.length * 16; let x = Math.min(st.w - W - 6, h.x + 12), y = Math.max(6, h.y - H - 8); ctx.fillStyle = 'rgba(10,11,15,.95)'; ctx.strokeStyle = 'rgba(160,175,210,.45)'; ctx.beginPath(); ctx.rect(x + .5, y + .5, W, H); ctx.fill(); ctx.stroke(); lines.forEach((l, i) => { ctx.fillStyle = i ? '#a1a1aa' : '#f4f4f5'; ctx.fillText(l.length > 40 ? l.slice(0, 39) + '…' : l, x + 8, y + 13 + i * 16); }); }
    ctx.globalAlpha = 1;
  }
  let last = performance.now();
  function frame(now) {
    st.raf = 0; if (!st.visible || document.hidden) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!st.drag && !reduce()) st.lon -= st.spin * dt;
    draw(now); st.raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!st.raf && st.visible && !document.hidden) { last = performance.now(); st.raf = requestAnimationFrame(frame); } };
  function hit(ev) {
    const b = canvas.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top;
    for (const n of st.pins) if (n._s) { const [x0, y0, x1, y1] = n._s; const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2 || 1))); if (Math.hypot(x - (x0 + t * (x1 - x0)), y - (y0 + t * (y1 - y0))) < 7) return { kind: 'story', item: n, x, y, title: n.title, sub: n.sub }; }
    for (const h of st.hubs) if (h._s && Math.hypot(x - h._s[0], y - h._s[1]) < 11) return { kind: 'hub', item: h, x, y, title: `${h.name} · ${h.index || ''}`.replace(/ · $/, ''), sub: h.sub };
    return null;
  }
  canvas.addEventListener('pointerdown', (e) => { st.drag = { x: e.clientX, y: e.clientY, lon: st.lon, lat: st.lat, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (st.drag) { const dx = e.clientX - st.drag.x, dy = e.clientY - st.drag.y; st.drag.moved = Math.max(st.drag.moved, Math.abs(dx) + Math.abs(dy)); st.lon = st.drag.lon - dx * 0.35; st.lat = Math.max(-60, Math.min(60, st.drag.lat + dy * 0.25)); kick(); return; }
    const h = hit(e); st.hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; if (reduce()) draw(performance.now());
  });
  canvas.addEventListener('pointerleave', () => { st.hover = null; });
  canvas.addEventListener('pointerup', (e) => { const d = st.drag; st.drag = null; if (d && d.moved < 5) { const h = hit(e); if (h && st.onPick) st.onPick(h); } });
  const ro = new ResizeObserver(() => { size(); draw(performance.now()); }); ro.observe(canvas);
  const io = new IntersectionObserver((es) => { st.visible = es.some((x) => x.isIntersecting); kick(); }); io.observe(canvas);
  document.addEventListener('visibilitychange', kick);
  size(); draw(performance.now()); kick();
  return {
    set(data) { if (data.hubs) st.hubs = data.hubs; if (data.pins) st.pins = data.pins; if (data.arcs) st.arcs = data.arcs; if (reduce()) draw(performance.now()); kick(); },
    face(lat, lon) { st.lon = lon; st.lat = Math.max(-40, Math.min(40, lat)); draw(performance.now()); },
    destroy() { ro.disconnect(); io.disconnect(); cancelAnimationFrame(st.raf); st.visible = false; },
  };
}
// Where the stories are: words in a headline that place it on the map
export const PLACES = [
  [/\b(china|chinese|beijing|yuan|pboc|xi jinping)\b/i, 35.9, 104.2, 'China'], [/\b(japan|japanese|boj|yen|nikkei|tokyo)\b/i, 35.7, 139.7, 'Japan'],
  [/\b(taiwan|tsmc|taipei)\b/i, 23.7, 121, 'Taiwan'], [/\b(korea|korean|seoul|samsung)\b/i, 37.6, 127, 'South Korea'], [/\b(india|indian|rbi|rupee|modi)\b/i, 28.6, 77.2, 'India'],
  [/\b(ecb|eurozone|euro area|lagarde|germany|german|bund|dax|france|french|italy|italian|brussels|eu)\b/i, 50.1, 8.7, 'Europe'], [/\b(uk|britain|british|boe|bank of england|pound|sterling|gilt|london)\b/i, 51.5, -0.1, 'UK'],
  [/\b(swiss|snb|franc|zurich)\b/i, 47.4, 8.5, 'Switzerland'], [/\b(russia|russian|moscow|putin|ruble)\b/i, 55.8, 37.6, 'Russia'], [/\b(ukraine|ukrainian|kyiv|zelensky)\b/i, 50.5, 30.5, 'Ukraine'],
  [/\b(israel|israeli|gaza|hamas|hezbollah|lebanon)\b/i, 31.8, 35.2, 'Israel'], [/\b(iran|iranian|tehran|hormuz)\b/i, 32.4, 53.7, 'Iran'], [/\b(saudi|opec|riyadh|aramco|gulf)\b/i, 24.7, 46.7, 'Saudi Arabia'],
  [/\b(oil|crude|brent|wti)\b/i, 26.2, 50.6, 'Gulf oil'], [/\b(canada|canadian|loonie|boc|ottawa)\b/i, 45.4, -75.7, 'Canada'], [/\b(mexico|mexican|peso)\b/i, 19.4, -99.1, 'Mexico'],
  [/\b(brazil|brazilian|real|lula)\b/i, -15.8, -47.9, 'Brazil'], [/\b(venezuela|caracas|maduro)\b/i, 10.5, -66.9, 'Venezuela'], [/\b(australia|australian|rba|aussie)\b/i, -33.9, 151.2, 'Australia'],
  [/\b(fed|fomc|powell|treasury|white house|congress|trump|washington|tariff|tariffs)\b/i, 38.9, -77, 'Washington'], [/\b(wall street|nasdaq|s&p|dow|nvidia|apple|microsoft|tesla|amazon|meta|google|alphabet|earnings)\b/i, 40.7, -74, 'New York'],
  [/\b(bitcoin|crypto|ethereum|solana|etf)\b/i, 37.8, -122.4, 'Crypto'],
];
export function placeOf(text) { for (const [re, lat, lon, name] of PLACES) if (re.test(text || '')) return { lat, lon, name }; return null; }
