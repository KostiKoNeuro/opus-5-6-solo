'use strict';
/* ---------- maths, easing, drawing helpers ---------- */
const W = 1920, H = 1080, TAU = Math.PI * 2;
const { sin, cos, abs, min, max, PI, floor, atan2, sqrt, exp, pow } = Math;
let c, G = 0;                       // c = 2D context, G = ambient clock (snow, flicker)
const IMG = {};
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lp = (a, b, t) => a + (b - a) * t;
const pr = (t, a, b) => cl((t - a) / (b - a));
const ez = {
  l: t => t, s: t => t * t * (3 - 2 * t), i: t => t * t * t, o: t => 1 - (1 - t) ** 3,
  io: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
  b: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  e: t => t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-9 * t) * sin((t * 9 - .75) * TAU / 3) + 1
};
/* keyframes: k(t,[time,value],[time,value,ease],...) */
function k(t, ...f) {
  if (t <= f[0][0]) return f[0][1];
  for (let i = 1; i < f.length; i++) if (t < f[i][0]) {
    const a = f[i - 1], b = f[i];
    return lp(a[1], b[1], ez[b[2] || 's']((t - a[0]) / (b[0] - a[0])));
  }
  return f[f.length - 1][1];
}
const R = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };
const hx = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
const mx = (a, b, t) => {
  if (t <= 0) return a; if (t >= 1) return b; const A = hx(a), B = hx(b);
  return '#' + A.map((v, i) => Math.round(lp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
};
const el = (x, y, rx, ry = rx, r = 0, a = 0, b = TAU) => { c.beginPath(); c.ellipse(x, y, max(0, rx), max(0, ry), r, a, b); };
const fe = (x, y, rx, ry, col, r = 0) => { el(x, y, rx, ry, r); c.fillStyle = col; c.fill(); };
const ln = (col, w, ...p) => {
  c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.stroke();
};
const qd = (col, w, x0, y0, x, y, x1, y1) => {
  c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x, y, x1, y1);
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke();
};
const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const at = (x, y, r, sx, sy, fn) => { c.save(); c.translate(x, y); if (r) c.rotate(r); if (sx !== 1 || sy !== 1) c.scale(sx || 1e-4, sy || 1e-4); fn(); c.restore(); };
const al = (a, fn) => { if (a <= .003) return; c.save(); c.globalAlpha *= min(1, a); fn(); c.restore(); };
const add = fn => { c.save(); c.globalCompositeOperation = 'lighter'; fn(); c.restore(); };
const glow = (x, y, r, rgb, a) => {
  if (a <= .003 || r <= 0) return; const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.35, `rgba(${rgb},${a * .45})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
};
function cam(x, y, z, fn, sh = 0) {
  const hw = W / 2 / z, hh = H / 2 / z;
  x = cl(x, hw, W - hw); y = cl(y, hh, H - hh);
  c.save(); c.translate(W / 2 + sin(G * 91) * sh, H / 2 + cos(G * 77) * sh); c.scale(z, z); c.translate(-x, -y); fn(); c.restore();
}
const star4 = (x, y, r, a = 1, col = '#fff') => al(a, () => {
  c.beginPath(); for (let i = 0; i < 8; i++) { const q = i / 8 * TAU, d = i % 2 ? r * .17 : r; c.lineTo(x + sin(q) * d, y - cos(q) * d); }
  c.fillStyle = col; c.fill();
});

/* ---------- palettes ---------- */
const PAL = {
  night: { hi: '#f7f9ff', md: '#d6e0fc', sh: '#97ace8', dp: '#6a82d0', rim: '255,196,140', ra: .55 },
  day: { hi: '#ffffff', md: '#f1f8ff', sh: '#bcd8f4', dp: '#8fb8e4', rim: '255,248,205', ra: .55 },
  tan: { hi: '#f8cd94', md: '#e3a262', sh: '#bd763c', dp: '#935531', rim: '255,226,160', ra: .5 },
  grey: { hi: '#e9eef8', md: '#c3cde2', sh: '#8f9dbf', dp: '#6f7da6', rim: '220,230,255', ra: .3 }
};
const pm = (a, b, t) => t <= 0 ? a : t >= 1 ? b : { hi: mx(a.hi, b.hi, t), md: mx(a.md, b.md, t), sh: mx(a.sh, b.sh, t), dp: mx(a.dp, b.dp, t), rim: t < .5 ? a.rim : b.rim, ra: lp(a.ra, b.ra, t) };

/* ---------- snow ball ---------- */
function ball(x, y, rx, ry, p, seed = 1, lx = -.3) {
  if (rx < 1 || ry < 1) return;
  at(x, y, 0, rx / 100, ry / 100, () => {
    const n = 22, q = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, r = 100 * (1 + (R(seed + i) - .5) * .036); q.push([cos(a) * r, sin(a) * r]); }
    c.beginPath(); c.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
    for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    let g = c.createRadialGradient(lx * 110, -46, 4, lx * 40, -14, 138);
    g.addColorStop(0, p.hi); g.addColorStop(.42, p.md); g.addColorStop(.8, p.sh); g.addColorStop(1, p.dp);
    c.fillStyle = g; c.fill();
    g = c.createRadialGradient(lx * 73, -17, 86, lx * 20, -5, 111);
    g.addColorStop(0, `rgba(${p.rim},0)`); g.addColorStop(1, `rgba(${p.rim},${p.ra})`); c.fillStyle = g; c.fill();
    for (let i = 0; i < 12; i++) { const a = R(seed + i * 3.1) * TAU, d = 28 + R(seed + i * 7.7) * 56; fe(cos(a) * d, sin(a) * d, 1.6 + R(i + seed) * 2.4, 1.6 + R(i + seed) * 2, i % 3 ? 'rgba(255,255,255,.55)' : 'rgba(90,110,190,.16)'); }
  });
}

/* ---------- face parts, shared by snowman and cloud ---------- */
function eye(x, y, rx, ry, o) {
  const ol = o.ol || 'rgba(48,56,104,.85)', lid = o.lid || 0;
  if (lid > .9) { const h = o.happy ? -1 : 1; qd(ol, 6, x - rx * .95, y - h * 3 + 4, x, y + h * ry * .62 + 4, x + rx * .95, y - h * 3 + 4); return; }
  c.save(); el(x, y, rx, ry); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3.4; c.strokeStyle = ol; c.stroke(); el(x, y, rx - 1, ry - 1); c.clip();
  const px = x + cl(o.lx || 0, -1, 1) * rx * .42, py = y + cl(o.ly || 0, -1, 1) * ry * .42;
  if (o.sun) {
    const r = rx * .5 * o.sun;
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + G * 1.6; ln('#ff9d1c', rx * .16, px + cos(a) * r * 1.25, py + sin(a) * r * 1.25, px + cos(a) * r * 1.85, py + sin(a) * r * 1.85); }
    fe(px, py, r * 1.05, r * 1.05, '#ffb21f'); fe(px - r * .2, py - r * .25, r * .55, r * .5, '#ffe27a');
  } else {
    const r = rx * .64 * (o.ps || 1);
    fe(px, py, r, r * 1.12, '#191c33'); fe(px, py + r * .45, r * .62, r * .5, 'rgba(92,110,190,.55)');
    fe(px - r * .3, py - r * .42, r * .36, r * .38, '#fff'); fe(px + r * .36, py + r * .3, r * .17, r * .17, 'rgba(255,255,255,.85)');
    if (o.spk) { star4(px - r * .25, py - r * .35, r * .85 * o.spk, .95); fe(px + r * .4, py + r * .45, r * .22, r * .22, '#fff'); }
  }
  if (lid > 0) { fe(x, y - ry * 2.3 * (1 - lid), rx * 1.6, ry * 1.25, o.skin || '#dfe7fb'); el(x, y - ry * 2.3 * (1 - lid), rx * 1.6, ry * 1.25); c.lineWidth = 3; c.strokeStyle = ol; c.stroke(); }
  if (o.low) fe(x, y + ry * (2.25 - o.low), rx * 1.7, ry * 1.25, o.skin || '#dfe7fb');
  c.restore();
}
function mouth(x, y, w, sm, op, oo, col = '#3b2a44') {
  if (oo) { c.save(); el(x, y + op * 5, w * .5, w * .32 + op * w * .75); c.fillStyle = '#4a1a2f'; c.fill(); c.clip(); fe(x, y + op * w * .85, w * .5, w * .38, '#ef6f83'); c.restore(); return; }
  const e = y - sm * w * .3;
  if (op < .05) { qd(col, 6.5, x - w, e, x, y + sm * w * .85, x + w, e); return; }
  c.save(); c.beginPath(); c.moveTo(x - w, e); c.quadraticCurveTo(x, y + sm * w * .3, x + w, e);
  c.bezierCurveTo(x + w * .85, y + op * w * 1.6, x - w * .85, y + op * w * 1.6, x - w, e); c.closePath();
  c.fillStyle = '#4a1a2f'; c.fill(); c.lineWidth = 4; c.strokeStyle = col; c.lineJoin = 'round'; c.stroke(); c.clip();
  fe(x, y + op * w * 1.18, w * .62, op * w * .5, '#ef6f83'); c.restore();
}
/* carrot: base at 0,0, grows along +x */
function carrot(len, o = {}) {
  const w = o.w || 17, dr = o.droop || 0, n = 12, end = o.bite ? .8 : 1, top = [], bot = [];
  const px = u => len * (u - dr * .28 * u * u), py = u => dr * len * .95 * u * u;
  for (let i = 0; i <= n; i++) {
    const u = i / n * end, a = atan2(py(u + .01) - py(u), px(u + .01) - px(u)), hw = w * pow(1 - u, .72) * (.94 + .06 * cos(u * 40)) + 1.6;
    top.push([px(u) + sin(a) * hw, py(u) - cos(a) * hw]); bot.unshift([px(u) - sin(a) * hw, py(u) + cos(a) * hw]);
  }
  if (o.leaf) for (const [a, l] of [[-.5, 40], [0, 50], [.5, 40], [-.22, 48], [.26, 46]]) qd(a ? '#4fae3f' : '#6fcb4e', 8, 0, 0, -l * .5, sin(a) * l * .9, -l, sin(a) * l * 1.2);
  c.beginPath(); top.concat(bot).forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath();
  const g = c.createLinearGradient(0, -w, 0, w); g.addColorStop(0, '#ffb14a'); g.addColorStop(.5, '#ff8a24'); g.addColorStop(1, '#d95f12');
  c.fillStyle = g; c.fill();
  for (const u of [.18, .38, .56]) { const hw = w * pow(1 - u, .72) * .62; ln('rgba(176,72,8,.6)', 3, px(u), py(u) - hw, px(u) + 2, py(u) - hw * .1); }
  if (o.bite) { fe(px(end), py(end) - 5, 5.5, 5.5, '#ffe0ad'); fe(px(end), py(end) + 3, 5, 5, '#ffd08a'); }
}
const lens = (d, g = 0) => rr(d * 37 - 31 - g, -24 - g, 62 + g * 2, 50 + g * 2, [16, 16, 24, 24]);
function glasses(x, y, s, r = 0, sx = 1) {
  at(x, y, r, s * sx, s, () => {
    ln('#ffb01f', 8, -10, -8, 10, -8); ln('#ffb01f', 7, -66, -10, -84, -14); ln('#ffb01f', 7, 66, -10, 84, -14);
    for (const d of [-1, 1]) {
      lens(d); const g = c.createLinearGradient(0, -24, 0, 26); g.addColorStop(0, '#15172e'); g.addColorStop(1, '#4b3b86'); c.fillStyle = g; c.fill();
      c.save(); c.clip(); ln('rgba(255,255,255,.5)', 9, d * 37 - 26, 14, d * 37 + 2, -30); ln('rgba(255,255,255,.28)', 5, d * 37 - 8, 16, d * 37 + 18, -26); c.restore();
      lens(d); c.lineWidth = 7.5; c.strokeStyle = '#ffb01f'; c.stroke();
    }
  });
}
function face(o, p) {               // origin = head centre, head radius = 100
  const tn = o.turn || 0, X = tn * 25, Y = (o.nod || 0) * 16, f = tn < 0 ? -1 : 1, A = abs(tn), ex = 37 - A * 4, ey = -15 + Y, gl = o.gl || 0, gu = o.gup || 0, on = gl && gu < .3;
  if (o.blush) for (const d of [-1, 1]) fe(X + d * 60, 25 + Y, 18, 11, `rgba(255,105,115,${.42 * o.blush})`);
  if (o.mark) al(o.mark, () => at(X, ey, 0, 1, 1, () => {
    const s = '#fbfdff'; ln(s, 12, -12, -6, 12, -6); ln(s, 9, -66, -10, -94, -16); ln(s, 9, 66, -10, 94, -16);
    for (const d of [-1, 1]) { lens(d, 5); c.fillStyle = s; c.fill(); }
  }));
  if (!o.noface) {
    if (!on) for (const d of [-1, 1]) eye(X + d * ex, ey, d === f ? 22 - A * 4 : 22, 28 * (o.eh || 1), { lx: o.lx ?? tn * .6, ly: o.ly || 0, lid: max(o.lid || 0, o['lid' + d] || 0), low: o.low, happy: o.happy, sun: o.sun, spk: o.spk, ps: o.ps, skin: o.mark > .5 ? '#eef4ff' : o.skin || p.md });
    const by = ey - 41 - (o.br || 0) * 15 - (on ? 5 : 0), ba = o.ba || 0;
    if (!(gl && gu > .5)) for (const d of [-1, 1]) ln('#4b3429', 8.5, X + d * ex - d * 17, by - ba * 9, X + d * ex, by - 5, X + d * ex + d * 17, by + ba * 8);
    mouth(X * 1.2, 50 + Y, o.mw || 30, o.sm ?? .6, o.op || 0, o.oo);
  }
  if (gl && !(o.onHat && gu > 0)) al(gl, () => glasses(X, ey - gu * 68, 1.06, (o.gr || 0) - gu * .05));
  if (o.nose !== 0) at(X * 1.3 + (o.nx || 0), 15 + Y, .14 * f * (1 - A), f * (o.ns || 1), o.ns || 1, () => carrot(84 * (o.nl || 1), { droop: o.droop, bite: o.bite, w: 18 }));
  else if (!o.nodim) fe(X * 1.2, 16 + Y, 6, 4.5, 'rgba(80,100,170,.35)');
}

/* ---------- clothes and props ---------- */
function hat(type, o = {}) {        // origin = where the hat meets the head
  if (type === 'top') {
    fe(0, 0, 84, 17, '#1c1f3f'); c.beginPath(); c.moveTo(-54, -2); c.lineTo(-60, -92); c.quadraticCurveTo(0, -108, 60, -92); c.lineTo(54, -2); c.quadraticCurveTo(0, 12, -54, -2);
    const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, '#565d94'); g.addColorStop(.35, '#343a68'); g.addColorStop(1, '#171a35'); c.fillStyle = g; c.fill();
    fe(0, -93, 60, 9, '#4a5186'); c.beginPath(); c.moveTo(-55, -6); c.lineTo(-57, -32); c.quadraticCurveTo(0, -18, 57, -32); c.lineTo(55, -6); c.quadraticCurveTo(0, 8, -55, -6); c.fillStyle = '#e0364a'; c.fill();
    fe(-34, -13, 7, 7, '#ffd25e');
  } else if (type === 'bucket') {
    c.beginPath(); c.moveTo(-70, 6); c.lineTo(-48, -84); c.lineTo(48, -84); c.lineTo(70, 6); c.quadraticCurveTo(0, 26, -70, 6);
    const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, '#d8e2ee'); g.addColorStop(.4, '#8fa3bb'); g.addColorStop(1, '#5a6b86'); c.fillStyle = g; c.fill();
    fe(0, -84, 48, 9, '#b9c8d9'); qd('#50617c', 6, -70, 4, 0, 24, 70, 4); qd('#50617c', 5, -62, -8, -100, 62, 0, 58 + (o.sw || 0));
  } else if (type === 'ushanka') {
    fe(-82, 32, 24, 46, '#6a4632', .12); fe(82, 32, 24, 46, '#6a4632', -.12); fe(0, -30, 78, 52, '#7d553d'); rr(-80, -34, 160, 44, 22); c.fillStyle = '#a87a58'; c.fill();
    for (let i = 0; i < 9; i++) fe(-68 + i * 17, -12 + (i % 2) * 7, 11, 13, i % 2 ? '#b98b68' : '#9c6f4f'); fe(0, -44, 11, 11, '#e0364a');
  } else if (type === 'beanie') {
    c.beginPath(); c.moveTo(-74, 6); c.bezierCurveTo(-74, -96, 74, -96, 74, 6); c.fillStyle = '#23a07c'; c.fill();
    for (let i = -2; i < 3; i++) qd('#1b8265', 5, i * 26, 0, i * 24, -44, i * 9, -66); rr(-80, -10, 160, 28, 14); c.fillStyle = '#f4e3c1'; c.fill(); fe(0, -76, 24, 22, '#f4e3c1');
  } else if (type === 'pot') {
    rr(-66, -70, 132, 78, [14, 14, 24, 24]); const g = c.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, '#ff8f72'); g.addColorStop(1, '#b93333'); c.fillStyle = g; c.fill();
    ln('#8d2727', 9, -66, -46, -88, -46, -88, -26, -66, -26); ln('#8d2727', 9, 66, -46, 88, -46, 88, -26, 66, -26); rr(-72, -80, 144, 16, 8); c.fillStyle = '#e25b4c'; c.fill();
    fe(-16, -36, 8, 8, 'rgba(255,255,255,.75)'); fe(14, -24, 8, 8, 'rgba(255,255,255,.75)');
  }
}
function band(fn, w, a, b, dash) { fn(); c.lineCap = 'butt'; c.lineWidth = w; c.strokeStyle = a; c.stroke(); c.setLineDash(dash); c.strokeStyle = b; c.stroke(); c.setLineDash([]); }
function scarfTail(x, y, wind, col, w2, len = 1) {
  band(() => { c.beginPath(); c.moveTo(x, y); for (let i = 1; i <= 7; i++) c.lineTo(x + wind * i * 24 + sin(G * (5 + abs(wind) * 6) - i * .9) * i * (1.2 + abs(wind) * 3), y + i * 19 * len * (1 - abs(wind) * .85) + cos(G * 9 - i) * abs(wind) * i * 2); c.lineJoin = 'round'; }, 34, col, w2, [11, 21]);
}
function scarfBand(y, rx, col, w2) {
  const f = () => { c.beginPath(); c.moveTo(-rx, y - 4); c.quadraticCurveTo(0, y + rx * .5, rx, y - 4); }; f(); c.lineCap = 'round'; c.lineWidth = 37; c.strokeStyle = col; c.stroke(); c.setLineDash([12, 25]); c.lineDashOffset = -10; c.lineCap = 'butt'; c.strokeStyle = w2; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
  c.beginPath(); c.moveTo(-rx * .95, y + 15); c.quadraticCurveTo(0, y + rx * .5 + 17, rx * .95, y + 15); c.lineWidth = 4; c.strokeStyle = 'rgba(80,10,50,.25)'; c.stroke();
}
function ring(y, rx, type, front) {
  const [a, b] = { red: ['#ff5a4e', '#fff6ee'], duck: ['#ffd23c', '#ffe98c'], blue: ['#2fb4ee', '#fff6ee'], green: ['#51c95b', '#f6ffd9'], pink: ['#ff7fb4', '#fff0f6'] }[type];
  const g = () => front ? el(0, y, rx, rx * .27, 0, -.05, PI + .05) : el(0, y, rx, rx * .27, 0, PI, TAU);
  band(g, 50, a, b, [46, 46]);
  if (front) {
    el(0, y - 13, rx, rx * .27, 0, .3, PI * .75); c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,.6)'; c.stroke();
    el(0, y + 18, rx, rx * .27, 0, .05, PI - .05); c.lineWidth = 9; c.strokeStyle = 'rgba(70,20,60,.18)'; c.stroke();
    if (type === 'duck') at(rx * .82, y - 26, 0, 1, 1, () => { fe(6, -40, 40, 38, '#ffd23c'); fe(18, -48, 6, 8, '#26263c'); c.beginPath(); c.moveTo(40, -46); c.quadraticCurveTo(74, -38, 42, -24); c.fillStyle = '#ff8a24'; c.fill(); });
  }
}
function twig(x0, y0, x1, y1, b = .2, w = 11, o = {}) {
  const dx = x1 - x0, dy = y1 - y0, X = (x0 + x1) / 2 - dy * b, Y = (y0 + y1) / 2 + dx * b, a = atan2(y1 - Y, x1 - X), C1 = '#6d4632', C2 = '#96694b';
  qd(C1, w, x0, y0, X, Y, x1, y1); qd(C2, w * .32, x0, y0 - 2, X, Y - 2, x1, y1 - 2);
  for (const d of o.fist ? [-1.5, 1.4] : [-.62, 0, .6]) ln(C1, w * .6, x1, y1, x1 + cos(a + d) * 25, y1 + sin(a + d) * 25);
}
function puddle(x, y, rx, ry, a = 1) {
  al(a, () => { fe(x, y, rx, ry, 'rgba(120,196,246,.85)'); fe(x, y - ry * .12, rx * .9, ry * .8, 'rgba(172,224,255,.9)'); fe(x - rx * .35, y - ry * .35, rx * .28, ry * .2, 'rgba(255,255,255,.85)'); fe(x + rx * .3, y + ry * .1, rx * .16, ry * .12, 'rgba(255,255,255,.6)'); });
}
function drop(x, y, s, col = '#7fd0ff') { c.beginPath(); c.moveTo(x, y - s * 1.7); c.bezierCurveTo(x + s * .3, y - s, x + s, y - s * .4, x + s, y + s * .15); c.arc(x, y + s * .15, s, 0, PI); c.bezierCurveTo(x - s, y - s * .4, x - s * .3, y - s, x, y - s * 1.7); c.fillStyle = col; c.fill(); fe(x - s * .3, y + s * .1, s * .25, s * .35, 'rgba(255,255,255,.85)'); }
function card(x, y, w, r = 0, sx = 1) {
  const h = w * .68, b = w * .045;
  at(x, y, r, sx, 1, () => {
    rr(-w / 2 + 5, -h / 2 + 8, w, h, w * .03); c.fillStyle = 'rgba(15,20,60,.28)'; c.fill(); rr(-w / 2, -h / 2, w, h, w * .03); c.fillStyle = '#fffaf0'; c.fill();
    c.save(); rr(-w / 2 + b, -h / 2 + b, w - 2 * b, h - 2 * b, w * .015); c.clip(); const iw = IMG.beach.width, ih = IMG.beach.height; c.drawImage(IMG.beach, iw * .1, 0, iw * .9, ih, -w / 2 + b, -h / 2 + b, w - 2 * b, h - 2 * b);
    ln('rgba(255,255,255,.1)', w * .1, -w * .3, h * .6, w * .05, -h * .7); c.restore();
  });
}
function umbrella(x, y, r, s = 1) {  // origin = handle; canopy above
  at(x, y, r, s, s, () => {
    ln('#7a5238', 9, 0, 0, 0, -330); qd('#7a5238', 9, 0, 0, 2, 26, 22, 14);
    for (let i = 0; i < 6; i++) {
      const a = PI + i * PI / 6, b = a + PI / 6, p = u => [cos(u) * 230, -318 + sin(u) * 150], A = p(a), B = p(b), m = [(A[0] + B[0]) / 2, -318 + (sin((a + b) / 2) * 6)];
      c.beginPath(); c.moveTo(0, -470); c.quadraticCurveTo(A[0] * .82, -455, A[0], -318); c.quadraticCurveTo((A[0] + B[0]) / 2, -346, B[0], -318); c.quadraticCurveTo(B[0] * .82, -455, 0, -470); c.fillStyle = i % 2 ? '#fff4e4' : '#ff6a4d'; c.fill();
    }
    fe(0, -472, 8, 10, '#7a5238');
  });
}
function suitcase(x, y, s, col, r = 0) { at(x, y, r, s, s, () => { ln('#5b3a28', 8, -18, -2, -18, -18, 18, -18, 18, -2); rr(-52, 0, 104, 72, 12); c.fillStyle = col; c.fill(); ln('rgba(0,0,0,.22)', 8, -28, 4, -28, 68); ln('rgba(0,0,0,.22)', 8, 28, 4, 28, 68); rr(-52, 0, 104, 18, [12, 12, 0, 0]); c.fillStyle = 'rgba(255,255,255,.22)'; c.fill(); fe(0, 40, 13, 13, '#ffd25e'); }); }
function heap(x, y, w, h, p, seed = 5) {
  const n = 12; c.beginPath(); c.moveTo(x - w, y); let lx = x - w, ly = y;
  for (let i = 1; i <= n; i++) { const u = i / n, X = x - w + 2 * w * u, Y = y - h * pow(sin(u * PI), .72) * (1 + (R(seed + i) - .5) * .16); c.quadraticCurveTo(lx + (X - lx) * .5, min(ly, Y) - h * .05, X, i === n ? y : Y); lx = X; ly = Y; }
  c.quadraticCurveTo(x, y + h * .14, x - w, y); const g = c.createLinearGradient(x - w * .4, y - h, x + w * .3, y); g.addColorStop(0, p.hi); g.addColorStop(.5, p.md); g.addColorStop(1, p.sh); c.fillStyle = g; c.fill();
  c.save(); c.clip(); for (let i = 0; i < 9; i++) { const u = R(seed + i * 2.7) * 1.6 - .8, v = R(seed + i * 5.1) * .75, r = w * (.16 + R(seed + i) * .16), X = x + u * w, Y = y - v * h * (1 - u * u); const q = c.createRadialGradient(X - r * .3, Y - r * .4, r * .2, X, Y, r); q.addColorStop(0, p.hi); q.addColorStop(.55, p.md); q.addColorStop(1, 'rgba(160,180,235,0)'); c.globalAlpha = .75; c.fillStyle = q; c.fillRect(X - r, Y - r, 2 * r, 2 * r); } c.globalAlpha = 1; const f = c.createLinearGradient(0, y - h * .45, 0, y + h * .06); f.addColorStop(0, 'rgba(120,145,222,0)'); f.addColorStop(1, 'rgba(120,145,222,.75)'); c.fillStyle = f; c.fillRect(x - w, y - h, w * 2, h * 1.2); c.restore();
}
function fire(x, y, s, on = 1) {
  const f = 1 + .07 * sin(G * 17) + .05 * sin(G * 29 + 1);
  add(() => { glow(x, y - 70 * s, 430 * s * f, '255,140,50', .5 * on); al(on, () => { c.save(); c.translate(x, y + 6 * s); c.scale(1, .22); glow(0, 0, 420 * s * f, '255,170,80', .55); c.restore(); }); });
  at(x, y, 0, s, s, () => {
    for (const [a, X] of [[.32, -10], [-.32, 10], [0, 0]]) at(X, -14, a, 1, 1, () => { rr(-82, -15, 164, 30, 15); c.fillStyle = a ? '#6b4330' : '#58362a'; c.fill(); fe(-78, 0, 9, 14, '#c89468'); fe(78, 0, 9, 14, '#c89468'); });
    if (on > .02) for (const [w, h, col, ph] of [[66, 190, '#ff6a1f', 0], [48, 145, '#ffa62b', 2], [28, 92, '#ffe58a', 4]]) for (const d of [-1, 1, 0]) {
      const hh = h * (d ? .62 : 1) * on * (1 + .14 * sin(G * 13 + ph + d * 2)), X = d * w * .62, tx = X + sin(G * 9 + ph + d) * 15, ww = w * (d ? .6 : .85);
      c.beginPath(); c.moveTo(X - ww, -16); c.bezierCurveTo(X - ww * 1.1, -hh * .5, tx - ww * .2, -hh * .6, tx, -hh); c.bezierCurveTo(tx + ww * .3, -hh * .6, X + ww * 1.1, -hh * .45, X + ww, -16); c.quadraticCurveTo(X, 6, X - ww, -16); c.fillStyle = col; c.fill();
    }
    for (let i = 0; i < 9; i++) { const u = (G * .7 + R(i)) % 1; al((1 - u) * on, () => fe(sin(G * 3 + i * 9) * 40 + (R(i + 9) - .5) * 60, -60 - u * 270, 3.5, 3.5, '#ffcf6a')); }
  });
}

/* ---------- the snowman ---------- */
function snowman(x, y, s, o = {}) {
  const m = o.m || 0, q = o.q || 1, K = 1 - m, P0 = o.pal || PAL.night, p = o.tan ? pm(P0, PAL.tan, o.tan) : P0, bw = o.bw || 1, bh = o.bh || 1;
  const br = lp(12, 135 * bh, K), bx = 150 * bw * (1 + .3 * m), hr = 105 * lp(.25, 1, pow(K, .55)), hy = -br * 1.93 - hr * .72 + (o.hy || 0), li = o.light ?? -.3, vis = 1 - pr(m, .86, .98), tn = o.turn || 0;
  at(x, o.gy || y, 0, s, s, () => { if (!o.nosh) fe(0, 3, 168 * bw * (1 + m * .4), 22, o.shc || 'rgba(24,34,96,.3)'); if (m > .02) puddle(0, 9, 120 + 150 * m, 12 + 26 * m); });
  at(x, y, o.rot || 0, s / sqrt(q), s * q, () => {
    const sx = bx * .8, sy = -br * 1.42, Lh = o.L || [-bx * 1.32, -br * .95], Rh = o.R || [bx * 1.32, -br * .95], arms = !o.noarms && vis > .2;
    const aw = 11.5, rY = -br * .82, sc = o.scarf === undefined ? ['#e0364a', '#fff1e4'] : o.scarf;
    if (o.back) o.back();
    if (arms && o.Lb) twig(-sx, sy, Lh[0], Lh[1], o.lb ?? .18, aw); if (arms && o.Rb) twig(sx, sy, Rh[0], Rh[1], o.rb ?? -.18, aw);
    if (o.ring) ring(rY, bx * 1.0, o.ring, 0);
    al(vis, () => at(0, 0, 0, o.bs ?? 1, o.bs ?? 1, () => {
      ball(0, -br * .97, bx, br, p, 11, li); fe(0, -br * 1.72, bx * .5, br * .16, 'rgba(60,80,170,.2)');
      if (m < .6) for (const [u, r] of [[1.36, 9], [.98, 10], [.6, 9]]) { fe(tn * 34, -br * u, r, r, '#2b2d45'); fe(tn * 34 - 3, -br * u - 3, 2.6, 2.6, 'rgba(255,255,255,.7)'); }
    }));
    if (o.ring) ring(rY, bx * 1.0, o.ring, 1);
    if (sc && vis > .1 && !o.noscarf) al(vis, () => scarfTail(-tn * 20 + (o.wind > 0 ? 40 : -44), -br * 1.86, o.wind || 0, sc[0], sc[1], lp(.05, 1, pow(K, .8))));
    at(o.hx || 0, hy, o.hr || 0, o.hs ?? 1, o.hs ?? 1, () => {
      al(vis, () => { ball(0, 0, hr, hr * .95, p, 47, li); at(0, 0, 0, hr / 100, hr / 100, () => face(o.hat === 0 ? o : { ...o, onHat: 1 }, p)); });
      if (o.hat !== 0) at(4 + tn * 5, -hr * .84 + (o.hatdy || 0), (o.hatr ?? .07), 1, 1, () => hat(o.hat || 'top', o));
      if (o.gl && o.gup > 0 && o.hat !== 0) al(vis, () => at(0, 0, 0, hr / 100, hr / 100, () => glasses(tn * 25 + 2, lp(-15 + (o.nod || 0) * 16, -104, o.gup), 1, (o.gr || 0) + (o.hatr ?? .07) * o.gup)));
    });
    if (sc && vis > .1 && !o.noscarf) al(vis, () => at((o.hx || 0) * .4, 0, 0, 1, 1, () => scarfBand(-br * 1.88, 74 * lp(.6, 1, K), sc[0], sc[1])));
    if (o.sweat) for (let i = 0; i < 7; i++) { const u = (G * .8 + R(i + 3)) % 1, a = -1.2 + R(i) * 2.4; al(min(1, (1 - u) * 3) * o.sweat, () => drop(sin(a) * lp(80, bx * .95, u), lp(hy + 10, -10, u * u), 9)); }
    if (o.mid) o.mid(hy);
    if (arms && !o.Lb && !o.noL) twig(-sx, sy, Lh[0], Lh[1], o.lb ?? .18, aw, { fist: o.Lf }); if (arms && !o.Rb) twig(sx, sy, Rh[0], Rh[1], o.rb ?? -.18, aw, { fist: o.Rf });
    if (o.top) o.top(hy);
  });
}

/* ---------- the hare ---------- */
function hare(x, y, s, o = {}) {
  const d = o.dir || 1, q = o.q || 1, n = o.nt ?? 1;
  const F = mx('#c8a98c', '#9a93bd', n * .5), Fs = mx('#a08064', '#6c689f', n * .55), Fl = mx('#e6cfb6', '#c0bbdf', n * .5), Cr = mx('#fff6e9', '#dfe3fb', n * .5), Pk = mx('#f6a59b', '#c58fbd', n * .4);
  fe(x, (o.gy || y) + 3, 78 * s, 12 * s, 'rgba(24,34,80,.28)');
  at(x, y, o.rot || 0, d * s / sqrt(q), s * q, () => {
    const Rh = o.R || [66, -92], Lh = o.L || [46, -78];
    const limb = (x0, y0, h, col, pc) => { qd(col, 21, x0, y0, (x0 + h[0]) / 2 - 6, (y0 + h[1]) / 2 + 13, h[0], h[1]); fe(h[0], h[1], 13.5, 12.5, pc); };
    fe(-55, -44, 23, 21, Cr); if (o.back) o.back(); limb(34, -114, Rh, Fs, F);
    const lift = o.kick || 0; fe(36, -9 - lift, 38, 13, Fs, -lift * .02); fe(0, -8, 41, 14, F);
    let g = c.createLinearGradient(-30, -150, 30, 0); g.addColorStop(0, Fl); g.addColorStop(.45, F); g.addColorStop(1, Fs);
    fe(0, -76, 59, 77, g); fe(19, -64, 36, 53, Cr);
    at(8 + (o.hx || 0), -180 + (o.hy || 0), o.hr || 0, 1, 1, () => {
      const ear = (X, Y, a, b, col) => { const cx = X + sin(a) * 78, cy = Y - cos(a) * 78, tx = cx + sin(a + b) * 74, ty = cy - cos(a + b) * 74; qd(col, 38, X, Y, cx, cy, tx, ty); qd(Pk, 16, X + sin(a) * 30, Y - cos(a) * 30, cx, cy, lp(cx, tx, .86), lp(cy, ty, .86)); };
      ear(-22, -30, o.e1 ?? -.22, o.b1 || 0, Fs); ear(14, -36, o.e2 ?? .14, o.b2 || 0, F);
      g = c.createLinearGradient(-20, -56, 20, 60); g.addColorStop(0, Fl); g.addColorStop(.55, F); g.addColorStop(1, Fs);
      fe(0, 0, 66, 57, g); fe(28, 22, 38, 27, Cr); fe(-30, 24, 15, 9, `rgba(255,120,120,${.28 + (o.blush || 0) * .3})`);
      const op = o.op || 0, sm = o.sm ?? .5;
      if (op > .05) { c.save(); el(38, 32 + op * 12, 17 + sm * 7, 5 + op * 22); c.fillStyle = '#4a1a2f'; c.fill(); c.clip(); fe(38, 44 + op * 26, 15, 13, '#ef6f83'); c.restore(); }
      else { qd('#5b4048', 4.5, 22, 30 - sm * 4, 34, 32 + sm * 9, 46, 28); qd('#5b4048', 4.5, 46, 28, 56, 31 + sm * 7, 62, 26 - sm * 4); }
      if (!o.noteeth) { rr(37, 28, 10, 14, 3); c.fillStyle = '#fff'; c.fill(); rr(48, 28, 9, 13, 3); c.fill(); ln('rgba(90,64,72,.35)', 2, 47.5, 30, 47.5, 40); }
      fe(57, 6, 10, 7.5, '#ea5f72'); fe(54, 4, 3, 2, 'rgba(255,255,255,.7)');
      const E = { lx: o.lx ?? .3, ly: o.ly || 0, lid: o.lid, low: o.low, happy: o.happy, ps: o.ps, spk: o.spk, skin: F, ol: 'rgba(74,48,52,.9)' }, eh = o.eh || 1;
      eye(8, -13, 18, 23 * eh, E); eye(42, -14, 13, 20 * eh, E);
      const by = -45 - (o.br || 0) * 11 - (eh - 1) * 20, ba = o.ba || 0; ln(Fs, 7, -8, by + ba * 9, 18, by - ba * 8); ln(Fs, 6.5, 34, by - ba * 8, 54, by + ba * 9);
      if (o.drool) drop(44, 48 + o.drool * 22, 7 * min(1, o.drool * 2)); if (o.wet) { drop(-2, 14 + o.wet * 14, 8); drop(44, 12 + o.wet * 10, 6); }
      if (o.hat) at(-6 + (o.hatx || 0), -44 + (o.hatdy || 0), o.hatr ?? -.12, .92, .92, () => hat(o.hat));
      if (o.gl) glasses(26, -11 + (o.gdy || 0), .62, o.gr || 0);
    });
    if (o.scarf) at(6, 0, 0, 1, 1, () => { scarfTail(-26, -126, 0, '#e0364a', '#fff1e4'); scarfBand(-130, 50, '#e0364a', '#fff1e4'); });
    if (o.top) o.top(); limb(20, -112, Lh, F, Fl); if (o.over) o.over();
  });
}

/* ---------- the snowman as a cloud ---------- */
const PUFF = [[0, 62, 92], [-88, 82, 60], [88, 80, 62], [-46, 122, 56], [44, 124, 58], [-40, 18, 62], [42, 20, 60], [0, -72, 92], [-66, -58, 50], [66, -58, 50], [-30, -122, 44], [32, -120, 42]];
const PHAT = [[-74, -150, 15], [74, -150, 15], [-50, -150, 18], [50, -150, 18], [-25, -152, 19], [25, -152, 19], [0, -152, 20], [-30, -184, 22], [30, -184, 22], [0, -186, 26], [-31, -214, 21], [31, -214, 21], [0, -218, 23]];
function cloud(x, y, s, o = {}) {
  const p = o.tan ? pm(o.pal || PAL.day, PAL.tan, o.tan) : (o.pal || PAL.day), q = o.q || 1, t = G * 2.6 + (o.seed || 0), all = PUFF, hp = { hi: mx(p.hi, '#a9c4ee', .42), md: mx(p.md, '#8fb0e4', .45), sh: mx(p.sh, '#5f82c4', .45) };
  at(x, y, o.rot || 0, s / sqrt(q), s * q, () => {
    const pass = (dx, dy, kr, col, set = all) => { c.fillStyle = col; c.beginPath(); set.forEach(([X, Y, r], i) => { const R2 = r * kr * (1 + .035 * sin(t + i * 1.9)), a = X + dx + sin(t * .7 + i) * 2.5, b = Y + dy + cos(t * .8 + i * 2) * 2.5; c.moveTo(a + R2, b); c.arc(a, b, R2, 0, TAU); }); c.fill(); };
    const hand = (h, z = 1) => { for (const [X, Y, r] of [[0, 0, 27], [-17, 8, 18], [17, 8, 18], [0, -14, 17]]) fe(h[0] + X * z + 3, h[1] + Y * z + 5, r * z, r * z, p.sh); for (const [X, Y, r] of [[-2, -3, 25], [-18, 5, 15], [15, 5, 15], [-1, -15, 15]]) fe(h[0] + X * z, h[1] + Y * z, r * z, r * z, p.hi); };
    const Lh = o.L || [-150, 52 + sin(t) * 8], Rh = o.R || [150, 52 + sin(t + 1) * 8];
    if (o.ring) at(0, 82, 0, 1, 1, () => ring(0, 132, o.ring, 0));
    if (o.back) o.back(); if (o.behind) { hand(Lh); hand(Rh); }
    pass(5, 10, 1.05, p.sh); pass(-2, -3, .96, p.md); pass(-8, -13, .8, p.hi);
    if (!o.nohat) at(0, 6, .06, 1, 1, () => { pass(4, 7, 1.08, hp.sh, PHAT); pass(-1, -2, .98, hp.md, PHAT); pass(-4, -7, .76, hp.hi, PHAT); });
    if (o.ring) at(0, 82, 0, 1, 1, () => ring(0, 132, o.ring, 1));
    at(0, -66, o.hr || 0, .98, .98, () => face(Object.assign({ nose: 0, nodim: 1, skin: p.hi }, o), p));
    const fx = (o.turn || 0) * 30; for (const [X, Y, r, col] of [[2, 3, 15, p.sh], [0, 0, 14, o.chill ? '#a9c6ff' : p.hi]]) fe(fx + X, -50 + (o.nod || 0) * 16 + Y, r, r * .85, col);
    if (o.top) o.top(); if (!o.behind) { hand(Lh); hand(Rh); } if (o.over) o.over();
  });
}

/* ---------- the crab ---------- */
function crab(x, y, s, o = {}) {
  const cw = o.claw || 0, up = o.up || 0;
  at(x, y, o.rot || 0, s, s, () => {
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) qd('#d23b2c', 10, d * 60, -26 + i * 8, d * (98 + i * 4), -40 + i * 16 - up * 6, d * (112 - i * 8), 2 + i * 3);
    for (const d of [-1, 1]) at(d * (112 + up * 8), -58 - up * 78, d * (.5 - up * .45), d, 1, () => {
      ln('#d23b2c', 15, -36, 34 + up * 34, -4, 8);
      for (const [a, f] of [[-cw * .42, -1], [cw * .42, 1]]) at(0, 0, a, 1, f, () => { c.beginPath(); c.moveTo(-10, 0); c.bezierCurveTo(-8, 40, 40, 44, 62, 8); c.quadraticCurveTo(34, 12, 22, -2); c.quadraticCurveTo(6, -8, -10, 0); c.fillStyle = f < 0 ? '#ff6b52' : '#e84a38'; c.fill(); });
    });
    const g = c.createLinearGradient(0, -90, 0, 10); g.addColorStop(0, '#ff8a6a'); g.addColorStop(.6, '#ef4f3c'); g.addColorStop(1, '#c23327'); fe(0, -40, 84, 50, g); fe(-30, -62, 16, 9, 'rgba(255,255,255,.35)', -.4);
    for (const d of [-1, 1]) { ln('#ef4f3c', 13, d * 24, -78, d * 27, -112 - up * 8); eye(d * 27, -124 - up * 10, 18, 20, { lx: o.lx || 0, ly: o.ly || 0, lid: o.lid, skin: '#ff7a5e', ps: .8 }); if (o.ang) ln('#8f2016', 8, d * 46, -152 - up * 10, d * 12, -138 - up * 10); }
    if (o.gl !== undefined) glasses(0, -124 - up * 10 + o.gl * 36, .74); mouth(0, -30, 22, o.sm ?? .8, o.op || 0, 0, '#7c1b14');
  });
}

/* ---------- effects ---------- */
function snow(t, n, o = {}) {        // three depth layers of falling snow
  const wd = o.wind || 0, sp = o.sp || 1; c.fillStyle = o.col || '#fff';
  for (let l = 0; l < 3; l++) {
    const r = [2.4, 4, 7][l] * (o.r || 1), v = [70, 120, 210][l] * sp, m = floor(n * [.5, .33, .17][l]); c.globalAlpha = [.6, .8, .75][l] * (o.a ?? 1); c.beginPath();
    for (let i = 0; i < m; i++) { const a = i + l * 500, X = ((R(a) * (W + 200) + wd * t * v + sin(t * .9 + a) * 24) % (W + 200) + W + 200) % (W + 200) - 100, Y = ((R(a + .5) * (H + 60) + t * v * (.7 + R(a + .3) * .6)) % (H + 60) + H + 60) % (H + 60) - 30, q = r * (.7 + R(a + .7) * .7); c.moveTo(X + q, Y); c.arc(X, Y, q, 0, TAU); }
    c.fill();
  }
  c.globalAlpha = 1;
}
function burst(x, y, t, n, v, gr, r, col, seed = 0, life = .9) {
  if (t < 0 || t > life) return; const u = t / life;
  al(1 - u * u, () => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < n; i++) { const a = R(seed + i) * TAU, d = v * (.35 + R(seed + i + .4) * .8) * (1 - exp(-3.2 * t)) / 2.2, q = r * (.5 + R(seed + i + .8)), X = x + cos(a) * d, Y = y + sin(a) * d * .8 + gr * t * t; c.moveTo(X + q, Y); c.arc(X, Y, q, 0, TAU); } c.fill(); });
}
function poof(x, y, t, r, col = '#fff', life = .6) {
  if (t < 0 || t > life) return; const u = t / life, e = ez.o(u);
  al(min(1, (1 - u) * 2.2), () => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + R(i), d = r * e * (.6 + R(i + 3) * .6), q = r * .34 * pow(1 - u, .8) * (.6 + R(i + 5) * .7); c.moveTo(x + cos(a) * d + q, y + sin(a) * d * .85); c.arc(x + cos(a) * d, y + sin(a) * d * .85, q, 0, TAU); } c.fill(); });
}
const HUE = ['255,96,96', '255,206,84', '110,220,255', '170,255,130', '255,130,220', '255,170,70', '190,160,255'];
function firework(x, y, t, r, h, n = 34) {
  if (t <= -.5 || t > 1.7) return; const rgb = HUE[h % 7];
  add(() => {
    if (t < 0) { const u = (t + .5) / .5, Y = lp(min(H, y + 460), y, ez.o(u)); ln(`rgba(${rgb},.75)`, 5, x, Y, x - 4, Y + 46 * (1 - u) + 10); return; }
    const u = t / 1.7, e = 1 - exp(-3.6 * t), a = pow(1 - u, 1.4); glow(x, y, r * 1.5, rgb, .55 * exp(-6 * t) + .1 * a);
    for (let j = 0; j < 2; j++) { c.strokeStyle = `rgba(${j ? '255,250,225' : rgb},${a})`; c.lineWidth = j ? 2.6 : 4.4; c.lineCap = 'round'; c.beginPath(); const m = j ? n * .5 : n; for (let i = 0; i < m; i++) { const q = i / m * TAU + h, d = r * e * (j ? .52 : 1) * (.86 + R(i + h * 9) * .2), d0 = d * (.7 + .22 * u), g = 95 * t * t; c.moveTo(x + cos(q) * d0, y + sin(q) * d0 + g * .82); c.lineTo(x + cos(q) * d, y + sin(q) * d + g); } c.stroke(); }
    if (u > .3) for (let i = 0; i < 14; i++) star4(x + cos(i * 2.4) * r * e * R(i + h), y + sin(i * 2.4) * r * e * R(i + h) + 95 * t * t, 9, a * (sin(G * 30 + i * 5) > 0 ? .9 : .1), `rgb(${rgb})`);
  });
}
