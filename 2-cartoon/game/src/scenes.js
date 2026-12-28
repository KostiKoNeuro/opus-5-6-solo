/* ---------- the film: every shot is a pure function of time t (seconds) ---------- */
const END = 39.6;
const NB = [
  { hat: 'bucket', scarf: ['#2fa36b', '#eafbe9'], bw: 1.06 }, { hat: 'ushanka', scarf: ['#3b76d8', '#eef4ff'], bw: .94, bh: 1.06 },
  { hat: 'pot', scarf: ['#8a56c9', '#f6ecff'], bw: 1.12, bh: .92 }, { hat: 'beanie', scarf: ['#f0a429', '#fff7df'], bw: .92 }, { hat: 'bucket', scarf: ['#e0518c', '#fff0f6'], bh: 1.05 }];
const br = (ph = 0, a = .013) => 1 + a * sin(G * 3 + ph);
const wob = (t, t0, a = .2, f = 26, d = 7) => t < t0 ? 0 : a * sin((t - t0) * f) * exp(-(t - t0) * d);
const blink = (ph = 0) => { const u = (G + ph) % 2.9; return u < .16 ? sin(u / .16 * PI) : 0; };
function hop(t, a, b, x0, x1, y, h, n) { const u = pr(t, a, b), p = u * n, f = p - floor(p), on = u > 0 && u < 1; return { x: lp(x0, x1, u), y: y - (on ? h * 4 * f * (1 - f) : 0), q: on ? .88 + .24 * sin(PI * f) : 1 - .16 * exp(-9 * max(0, t - b)) * (t > b ? cos((t - b) * 22) : 0) }; }
function fwShow(t, t0, y0 = 90, y1 = 380) { for (let n = 0; n < 9; n++) { const per = 3.6, u = t - t0 - n * .4; if (u < -.5) continue; const L = floor((u + .5) / per), q = (u + .5) % per - .5, s = n + L * 9; firework(150 + R(s * 1.7) * 1600, lp(y0, y1, R(s * 2.3 + 4)), q, 150 + R(s) * 110, s); } }

function yard(dark = 0) {
  c.drawImage(IMG.night, 0, 0, W, H);
  if (dark) { c.fillStyle = `rgba(7,11,52,${dark})`; c.fillRect(-50, -50, W + 100, H + 100); }
  add(() => {
    glow(1733, 148, 150, '255,215,110', .5 + .18 * sin(G * 4)); glow(400, 582, 230, '255,170,70', .26 + .03 * sin(G * 11));
    for (let i = 0; i < 26; i++) { const u = pow(R(i * 1.3 + 2), .7), y = lp(240, 690, u), x = 1733 + (R(i * 2.1) * 2 - 1) * lp(18, 180, u); glow(x, y, 34, HUE[i % 7], max(0, .62 * sin(G * 3.1 + i * 2.2))); }
  });
}
function spring() {
  c.drawImage(IMG.spring, 0, 0, W, H);
  add(() => { glow(1885, 10, 620 + 20 * sin(G * 2), '255,236,170', .5); for (let i = 0; i < 6; i++) { const a = 2.05 + i * .17 + sin(G * .4 + i) * .03; c.beginPath(); c.moveTo(1900, 0); c.lineTo(1900 + cos(a) * 1900, sin(a) * 1900); c.lineTo(1900 + cos(a + .055) * 1900, sin(a + .055) * 1900); c.fillStyle = 'rgba(255,244,190,.075)'; c.fill(); } });
  for (let i = 0; i < 3; i++) { const x = (300 + i * 560 + G * 70 * (i % 2 ? -1 : 1) + 4000) % 2000, y = 640 + i * 60 + sin(G * 3 + i * 2) * 46, f = abs(sin(G * 15 + i)); for (const d of [-1, 1]) fe(x + d * 9 * f, y, 10 * f + 1, 13, ['#ffd34e', '#ff8fc0', '#fff'][i], d * .5); ln('#4a3a4e', 3, x, y - 9, x, y + 9); }
}
function beach() {
  c.drawImage(IMG.beach, 0, 0, W, H);
  add(() => { glow(1676, 194, 430 + 26 * sin(G * 3), '255,225,130', .42); for (let i = 0; i < 26; i++) { const x = R(i) * W, y = 690 + R(i + 5) * 120; star4(x, y, 5 + 6 * R(i + 9), max(0, sin(G * 3 + i * 2.4)) * .85); } });
}
function cloudWipe(t, t0) {          // a bank of cloud rushing down the frame
  const u = (t - t0) / .26; if (abs(u) > 1) return; const y = H / 2 + u * H * 1.35; c.fillStyle = '#eef6ff'; c.fillRect(0, y - H * .62, W, H * 1.24);
  for (let i = 0; i < 12; i++) for (const d of [-1, 1]) fe(i * 176, y + d * H * .62 + (R(i * 3 + d) - .5) * 110, 130 + R(i + d) * 90, 120 + R(i + 2 + d) * 110, '#eef6ff');
}

/* 1. New Year's Eve. A snowman, and a hare who fancies his nose. */
function s1(t) {
  const Z = k(t, [0, 1], [3.7, 1.4]);
  cam(k(t, [0, 960], [3.7, 960]), k(t, [0, 540], [3.7, 690]), Z, () => {
    yard(); firework(1010, 235, t - .5, 150, 1); firework(720, 190, t - 1.15, 120, 4); firework(1270, 215, t - 1.8, 135, 2); firework(860, 260, t - 2.7, 120, 5);
    fire(1385, 830, .6); fence(t); yardActors(t); snow(G, 150, { wind: -.12 });
  });
}
function fence(t, o = {}) {
  snowman(385, 806, .5, { ...NB[0], q: br(1), turn: .35, sm: -.1, lid: max(.2, blink(1)), ...o }); snowman(552, 784, .44, { ...NB[1], q: br(2), turn: .3, sm: .1, lid: max(.15, blink(2)), ...o });
}
const NOSE = 26;
function yardActors(t) {
  const lean = k(t, [2.38, 0], [2.48, -.2, 'o'], [2.78, -.15], [2.98, 0, 'b']), see = pr(t, .95, 1.35), wag = pr(t, 2.95, 3.1), sc = t > 2.4 && t < 2.9;
  snowman(800, 930, .95, {
    q: br() + k(t, [2.4, 0], [2.48, .07], [2.8, 0]), rot: lean + (1 - see) * sin(G * 2) * .02, turn: lp(.2, .8, see), nod: lp(-.5, .1, see), lx: lp(.1, .75, see), ly: lp(-.7, .4, see), lid: sc ? 0 : blink(), eh: sc ? 1.2 : 1, br: sc ? 1 : wag * .2, ba: sc ? .7 : -wag * .9,
    sm: lp(.8, .15, wag), oo: sc, op: sc ? .9 : 0, blush: .5,
    L: [lp(-196, -205 + sin(t * 17) * 24, wag), lp(-126, -345, wag)], R: [lp(196, 92, pr(t, 2.55, 2.8)), lp(-126, -308, pr(t, 2.55, 2.8))], lb: lp(.18, -.25, wag), rb: lp(-.18, -.5, pr(t, 2.55, 2.8))
  });
  const h = hop(t, .7, 1.6, 1620, 1075, 930, 80, 3); let x = h.x, y = h.y, q = h.q, rot = 0;
  if (t > 1.6) { x = k(t, [1.7, 1075], [2.1, 1050], [2.28, 1060], [2.5, 978, 'o'], [2.78, 1030]); y = k(t, [2.28, 930], [2.5, 772, 'o'], [2.78, 930, 'i']); q *= k(t, [2.1, 1], [2.26, .7], [2.34, 1.2], [2.6, 1.1], [2.78, .72], [2.98, 1, 'b']); rot = k(t, [2.28, 0], [2.42, .35], [2.7, 0]); }
  const saw = pr(t, 1.62, 1.72), inn = pr(t, 2.98, 3.12), bite = k(t, [2.26, 0], [2.36, 1.25], [2.46, 1.25], [2.5, 0]);
  hare(x, y, .9, {
    dir: -1, gy: 930, q, rot, eh: 1 + (saw - inn) * .3, lx: lp(lp(.2, .75, saw), -.7, inn), ly: lp(lp(0, -.75, saw), -.8, inn), e1: lp(lp(-.35, -.05, saw), -.75, inn), e2: lp(lp(.25, .12, saw), .6, inn), b1: lp(-.3, 0, saw) - inn * .5, b2: inn * .5,
    sm: lp(.6, 1, saw), op: max(bite, t > 1.75 && t < 2.2 ? .35 : 0), drool: t > 1.75 && t < 2.25 ? pr(t, 1.75, 2.25) : 0, br: saw * .7, blush: inn, R: inn > .5 ? [10, -70] : t > 2.28 && t < 2.6 ? [96, -170] : [66, -92], L: inn > .5 ? [-24, -76] : t > 2.28 && t < 2.6 ? [84, -150] : [46, -78], hr: inn * -.16
  });
  if (t > 2.48 && t < 2.7) for (let i = 0; i < 3; i++) { const a = -1 + i * .7, u = (t - 2.48) / .22; ln(`rgba(255,240,180,${1 - u})`, 7, 925 + cos(a) * (30 + u * 40), 618 + sin(a) * (30 + u * 40), 925 + cos(a) * (55 + u * 60), 618 + sin(a) * (55 + u * 60)); }
}
/* 2. The wind slaps him with a postcard: summer! */
function s2a(t) {
  cam(k(t, [3.7, 960], [5.2, 880]), k(t, [3.7, 690], [5.2, 670]), k(t, [3.7, 1.4], [5.2, 1.62]), () => {
    yard(); fire(1385, 830, .6); fence(t);
    const g = k(t, [3.7, 0], [3.95, 1], [4.7, .9], [5.2, .1]), hit = t >= 4.5, peel = k(t, [4.95, 0], [5.12, 1, 'b']), hx = 800, hy = 609, grab = pr(t, 4.7, 4.88);
    snowman(800, 930, .95, {
      q: br() - wob(t, 4.5, .1, 30, 8), rot: hit ? wob(t, 4.5, -.13, 20, 5) : -.05 * g, turn: lp(.5, .1, pr(t, 4.4, 4.5)), lx: hit ? 0 : .9, ly: hit ? .2 : -.5, eh: t > 4.2 && !hit ? 1.25 : 1, lid: t > 5.12 ? (sin(t * 40) > .2 ? .95 : 0) : 0, br: .5, ba: hit ? .4 : .6, sm: hit ? -.1 : .1, oo: t > 4.2 && !hit, op: .6, wind: -g * .95, blush: .4,
      L: [lp(-196, lp(-104, -40, peel), grab), lp(-126, lp(-322, -205, peel), grab)], R: [lp(lp(196, 215, g), lp(108, 200, peel), grab), lp(-126, lp(-322, -215, peel), grab)],
      mid: () => { if (hit) card(lp(4, 80, peel), lp(-332, -212, peel), 212 + 30 * peel, wob(t, 4.5, .2, 24, 6) - .06 + peel * .1, 1 - .25 * sin(PI * cl(peel))); }
    });
    if (t > 5.0 && t < 5.25) star4(812, 610, 60 * sin(pr(t, 5, 5.25) * PI), .8);
    hare(1035, 930, .9, { dir: -1, q: k(t, [4.1, 1], [4.3, .74], [4.6, .8], [4.75, 1, 'b']), lx: hit ? .7 : 0, ly: -.8, eh: 1.25, e1: -.3 - g * -.7, e2: .1 + g * .6, b1: g * .5, b2: g * .5, op: hit ? .55 : .1, sm: .9 });
    if (!hit && t > 3.9) { const u = pr(t, 3.9, 4.5), e = u * u * .6 + u * .4; card(lp(1720, hx + 4, e), lp(330, hy + 5, e) + sin(u * 9) * 90 * (1 - u), lp(120, 200, u), (1 - u) * 10, .35 + .65 * abs(cos((1 - u) * 9))); }
    for (let i = 0; i < 16; i++) { const u = (t * 2.3 + R(i)) % 1, Y = 330 + R(i * 3) * 640; al(g * .5 * sin(u * PI), () => qd('#fff', 4, 1700 - u * 1700, Y, 1600 - u * 1700, Y - 26, 1460 - u * 1700, Y + 8)); }
    burst(812, 610, t - 4.5, 26, 420, 300, 8, '#fff', 3, .6); snow(G, 170, { wind: -.3 - g * 3.4 });
  }, t > 4.5 && t < 4.7 ? 9 * (1 - (t - 4.5) / .2) : 0);
}
function s2b(t) {
  c.drawImage(IMG.nightB, 40, 10, 100, 56, 0, 0, W, H); const w = pr(t, 5.6, 6.5), sun = k(t, [6.35, 0], [6.75, 1, 'e']), hug = k(t, [7.05, 0], [7.3, 1, 'b']);
  add(() => { glow(960, 900, 1000, '255,190,90', .3 * w); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * .25; c.beginPath(); c.moveTo(960, 850); c.lineTo(960 + cos(a) * 1500, 850 + sin(a) * 1500); c.lineTo(960 + cos(a + .16) * 1500, 850 + sin(a + .16) * 1500); c.fillStyle = `rgba(255,215,120,${.075 * w})`; c.fill(); } });
  snowman(960, 1112 - hug * 14, 2.05, {
    q: br() + wob(t, 6.35, .05, 18, 5), rot: hug * sin(t * 7) * .025, turn: lp(.05, -.15, hug), nod: lp(.35, .1, hug), hr: hug * .13, lx: 0, ly: lp(.85, .7, w), eh: 1 + .2 * w, lid: hug > .5 ? 1 : t < 5.75 ? max(blink(t), pr(t, 5.3, 5.36) * (1 - pr(t, 5.4, 5.5))) : 0, happy: 1, br: .2 + w * .9, ba: .25, spk: pr(t, 5.9, 6.1) * (.9 + .2 * sin(t * 20)), sun: hug > .5 ? 0 : sun * (1 + .08 * sin(t * 12)), oo: t > 5.85 && t < 6.35, op: t < 5.85 ? 0 : t < 6.35 ? .7 : lp(.85, .35, hug), sm: 1, mw: lp(28, 38, sun), blush: .4 + w * .6,
    L: [lp(-168, -128, hug), lp(-120, -196, hug)], R: [lp(168, 142, hug), lp(-120, -150, hug)], lb: -.25, rb: .25, wind: .06,
    mid: () => card(lp(0, 12, hug), lp(-122, -178, hug) + sin(t * 3) * 2, lp(318, 262, hug), lp(-.03, .16, hug))
  });
  add(() => glow(960, 830, 640, '255,205,110', .2 * w * (.9 + .1 * sin(t * 9))));
  for (let i = 0; i < 18; i++) { const u = (t * .55 + R(i)) % 1; star4(400 + R(i * 3) * 1120 + sin(t * 2 + i) * 30, 1000 - u * 900, 16 + 14 * R(i + 2), w * sin(u * PI) * .9, '#ffe7a0'); }
  snow(G, 60, { r: 1.5, a: .8, wind: -.2 });
}
/* 3a. Plan A: sunbathing under a street lamp. */
function s3a(t) {
  const on = t < 9.28 ? 1 : t < 9.5 ? (sin(t * 90) > 0 ? .9 : .15) : 0, fl = t >= 10, fall = pr(t, 9.8, 10);
  cam(905, 720, k(t, [7.8, 1.46], [9.5, 1.54]), () => {
    yard(lp(.66, .5, on));
    ln('#232a55', 17, 600, 935, 600, 500); c.beginPath(); c.moveTo(600, 505); c.quadraticCurveTo(604, 425, 700, 424); c.lineTo(812, 424); c.lineWidth = 13; c.strokeStyle = '#232a55'; c.stroke(); rr(576, 905, 48, 34, 8); c.fillStyle = '#1a2046'; c.fill();
    if (on) add(() => { const g = c.createLinearGradient(0, 450, 0, 950); g.addColorStop(0, `rgba(255,214,120,${.62 * on})`); g.addColorStop(1, `rgba(255,190,90,${.12 * on})`); c.beginPath(); c.moveTo(776, 452); c.lineTo(850, 452); c.lineTo(1290, 950); c.lineTo(520, 950); c.fillStyle = g; c.fill(); });
    al(.25 + .75 * on, () => { for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(650 + i * 62, 898); c.lineTo(712 + i * 62, 898); c.lineTo(692 + i * 64, 962); c.lineTo(628 + i * 64, 962); c.fillStyle = i % 2 ? '#fff3e2' : '#ff6a4d'; c.fill(); } });
    heap(815, 935, 112, 78, PAL.night, 9);
    const look = pr(t, 9.55, 9.7), tap = on === 1 ? sin(t * 12) * .02 : 0;
    snowman(1085, 812, .74, {
      rot: -PI / 2 + .1 + tap, nosh: 1, turn: .8, gl: fl ? 0 : 1, gup: look * .9, sm: look ? -.1 : 1, oo: look > .5, op: look ? .5 : .12, mw: 26, lx: .9, ly: -.2, eh: 1.1, br: look, light: .35, q: 1 + .012 * sin(t * 5), hat: fl ? 0 : 'top', Lb: 1, L: [-88, -436], lb: -.45, R: [190, -120], wind: .1,
      pal: pm(PAL.night, { ...PAL.day, md: '#fff0cf', sh: '#e7bd8a', dp: '#a98292', rim: '255,226,150' }, on * .75)
    });
    at(1011, 652, .08 + tap * 3, 1, 1, () => { c.beginPath(); c.moveTo(-24, -34); c.lineTo(24, -34); c.lineTo(15, 26); c.lineTo(-15, 26); c.closePath(); c.fillStyle = 'rgba(210,240,255,.55)'; c.fill(); c.beginPath(); c.moveTo(-21, -14); c.lineTo(21, -14); c.lineTo(15, 24); c.lineTo(-15, 24); c.fillStyle = '#ff7f50'; c.fill(); ln('#fff', 5, 4, 18, 20, -62); at(-12, -42, -.3, .16, .16, () => umbrella(0, 330, 0)); });
    fe(815, 448, 44, 17, '#1a2046'); fe(815, 456, 33, 11, on ? '#fff3bd' : '#4a5488'); if (on) add(() => glow(815, 460, 170, '255,220,130', .8 * on));
    if (t > 9.5 && t < 9.9) poof(822, 476, t - 9.5, 34, 'rgba(190,200,230,.8)', .4);
    if (!fl) { const Y = 440 + fall * fall * 330; heap(822 + fall * 10, Y, 52 + fall * 20, 34 + fall * 46, PAL.night, 3); }
    hare(1330, 932, .85, { dir: -1, hr: t < 10 ? .16 : 0, b1: .9, e1: -.2, e2: .3, sm: fl ? 1 : -.1, op: fl ? .6 : 0, lid: fl ? 1 : blink(), happy: 1, q: fl ? 1 + .05 * sin(t * 34) : br(), br: .5, lx: .7, ly: look ? -.4 : 0 });
    if (fl) {
      const e = ez.e(pr(t, 10, 10.35)); at(842, 945, 0, 1, lp(.5, 1, e), () => heap(0, 0, 176, 236, PAL.night, 4)); at(842, 716 - 4 * sin(t * 20) * pr(t, 10.2, 10.3), -PI / 2 + .1, 1, 1, () => carrot(64));
      for (const d of [-1, 1]) eye(842 + d * 25, 778, 17, 21, { lx: sin(t * 13) * .8, ly: -.1, lid: t < 10.12 || (t > 10.24 && t < 10.31) ? 1 : 0, skin: '#d6e0fc' });
      at(842, 822, 0, 1, 1, () => mouth(0, 0, 15, -.8, 0)); at(1000, 930, .5, .74, .74, () => hat('top')); burst(842, 830, t - 10, 40, 760, 700, 12, '#f2f6ff', 8, .6);
    }
    snow(G, 170, { wind: -.05 });
  }, fl ? 10 * (1 - pr(t, 10, 10.2)) : 0);
}
/* 3b. Plan B: the campfire. The neighbours are horrified. */
function s3b(t) {
  const m = k(t, [10.75, 0], [12.45, .42]), hit = t >= 12.5, al1 = pr(t, 11.55, 11.7), pop = k(t, [12.92, 0], [13.2, 1, 'e']), thr = pr(t, 12.0, 12.16), fo = hit ? 1 - pr(t, 12.5, 12.6) : 1;
  cam(k(t, [10.5, 940], [11.6, 900], [13.6, 920]), 715, k(t, [10.5, 1.42], [11.6, 1.36], [12.6, 1.45]), () => {
    yard(.12);
    const pan = (i, X, Y, s) => snowman(X, Y - al1 * (1 - pr(t, 13, 13.2)) * abs(sin(t * 15 + i)) * 24, s, { ...NB[i], gy: Y, q: br(i) + al1 * .04, turn: .75, lx: .9, ly: .1, eh: 1 + .3 * al1, br: al1, ba: al1, oo: al1 > .5 && t < 12.7, op: al1 * 1.1, sm: t > 12.7 ? .5 : 0, lid: al1 ? 0 : .2, L: i || !thr ? [lp(-190, -92, al1), lp(-126, -400, al1)] : [lp(-150, 190, pr(t, 12.02, 12.2)), lp(-430, -330, pr(t, 12.02, 12.2))], R: i || !thr ? [lp(190, 96, al1), lp(-126, -400, al1)] : [lp(-60, 260, pr(t, 12.02, 12.2)), lp(-460, -280, pr(t, 12.02, 12.2))], lb: lp(.18, -.4, al1), rb: lp(-.18, .4, al1) });
    pan(1, 610, 806, .58); pan(0, 420, 838, .66);
    fire(1190, 912, 1.15, fo);
    hare(1475, 930, .88, { dir: -1, lx: .5, ly: hit ? 0 : .1, sm: hit ? -.6 : .8, eh: hit ? 1.3 : 1, lid: hit ? 0 : blink(1), q: br(3), R: [80, -110], L: [62, -96], back: () => { ln('#7a5238', 6, 78, -108, 230, -150); for (let i = 0; i < 2; i++) { rr(188 + i * 32, -168 - i * 7, 28, 28, 8); c.fillStyle = hit ? '#eef4ff' : i ? '#fff' : '#ffe9cf'; c.fill(); } if (hit) fe(218, -176, 42, 18, '#f7f9ff'); } });
    if (hit) for (let i = 0; i < 7; i++) { const u = ((t - 12.5) * 1.1 + i / 7) % 1; al((1 - u) * .5, () => fe(1190 + sin(i * 4 + t * 2) * 34, 860 - u * 260, 26 + u * 46, 24 + u * 40, '#dfe8fb')); }
    const down = hit ? lp(250, 0, pop) : 0, bl = t < 11.5; c.save(); if (hit) { c.beginPath(); c.rect(0, 0, W, 925); c.clip(); }
    snowman(880, 918 + down, .92, {
      m: hit ? 0 : m, q: hit ? 1 + wob(t, 12.95, .06) : br() + .015 * sin(t * 9), rot: hit ? 0 : sin(t * 5) * .025, nosh: hit, ring: 'red', turn: .7, gl: 1, gup: hit ? 1 : 0, gr: hit ? -.25 : 0, droop: hit ? 1.05 : k(t, [11.25, 0], [11.7, 1.05, 'e']), sm: hit ? -.8 : bl ? 1 : .8, op: hit ? 0 : .16, lx: .1, ly: .5, lid: hit ? max(.35, blink(1.6)) : 0, br: hit ? .1 : .6, ba: hit ? 1 : .2, sweat: hit ? 0 : pr(t, 10.8, 11.1), blush: hit ? 0 : 1, wind: .05,
      L: hit ? [-150, -330] : [-60, lp(-215, -150, m)], R: hit ? [170, -320] : [225, lp(-240, -170, m)], lb: hit ? -.2 : .5, pal: pm(PAL.night, { ...PAL.day, md: '#ffe9cc', sh: '#c9a7b8', dp: '#7f83c4', rim: '255,160,70', ra: .8 }, fo * .6), light: .3
    });
    c.restore(); if (hit) { heap(895, 962, 345, lp(400, 285, pr(t, 12.5, 12.7)), PAL.night, 6); burst(900, 700, t - 12.5, 80, 1500, 900, 16, '#f5f8ff', 11, .9); if (t > 13.2) { const u = pr(t, 13.2, 13.6); al(1 - u, () => fe(985 + u * 70, 660 - u * 26, 14 + 26 * u, 10 + 18 * u, '#fff')); } }
    else if (t > 12.12) { const u = pr(t, 12.12, 12.5); at(lp(470, 890, u), lp(560, 640, u) - sin(u * PI) * 130, u * 5, 1, 1, () => ball(0, 0, lp(50, 150, u), lp(46, 140, u), PAL.night, 21)); }
    snow(G, 120, { wind: -.05 });
  }, hit ? 16 * (1 - pr(t, 12.5, 12.8)) : 0);
}
/* 4. The sun comes. Everybody flees - he stays. */
function s4a(t) {
  const X = k(t, [13.75, 2250], [14.95, -420, 'l']), lit = x => pr(X, x + 160, x - 160), H0 = lit(1010);
  cam(960, 600, k(t, [13.6, 1.06], [15.5, 1.2]), () => {
    yard(); fire(1460, 850, .5, 0);
    if (X < 2200) {
      c.save(); c.beginPath(); c.moveTo(W + 60, -60); for (let y = -60; y <= H + 60; y += 40) c.lineTo(X + sin(y * .012 + t * 4) * 46 + y * .12, y); c.lineTo(W + 60, H + 60); c.closePath(); c.clip(); spring(); c.restore();
      if (X > -420) add(() => { const g = c.createLinearGradient(X - 330, 0, X + 230, 0); g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(.62, 'rgba(255,214,120,.42)'); g.addColorStop(1, 'rgba(255,240,190,0)'); c.fillStyle = g; c.fillRect(X - 330, -60, 560, H + 120); });
    }
    for (const [i, x0, y0, s] of [[1, 470, 838, .62], [0, 660, 872, .7]]) {
      const a = 14.18 + (1 - i) * .1, h = hop(t, a, 15.15, x0, -420, y0, 74, 5), pan = pr(t, 13.95, 14.1), run = t > a;
      snowman(h.x, h.y - (pan && !run ? sin(pr(t, 13.95, a) * PI) * 60 : 0), s, { ...NB[i], gy: y0, q: h.q, rot: run ? -.16 : 0, turn: run ? -.8 : pan * .8, lx: run ? -.4 : .9, ly: 0, eh: 1 + .35 * pan, br: pan, ba: pan, oo: pan > .5, op: pan * 1.1, sm: -.4, sweat: run ? 1 : 0, wind: run ? .8 : 0, pal: pm(PAL.night, PAL.day, lit(h.x)), light: .3, L: run ? [-210, -270 + sin(t * 30) * 40] : [-120, -390 * pan - 126 * (1 - pan)], R: [190, lp(-126, -110, pan)], top: () => { if (run) suitcase(196, -112, 1.25, i ? '#b9643a' : '#3f8f8a', sin(t * 24) * .2); } });
      if (run) for (let j = 0; j < 4; j++) { const u = ((t - a) * 3 + j / 4) % 1; al((1 - u) * .7, () => fe(h.x + 90 + u * 110, y0 - 8 - u * 26, 16 + u * 22, 13 + u * 16, '#fff')); }
    }
    al(H0, () => { fe(1010, 938, 250, 30, '#f7fbff'); fe(1010, 934, 215, 20, '#fff'); });
    const op = k(t, [14.35, 0], [14.7, 1, 'b']);
    snowman(1010, 928, .88, { q: br() + op * .03, rot: sin(t * 4) * .015 * op, turn: lp(.2, .75, pr(t, 14, 14.2)), nod: -op * .6, lx: .6, ly: -.5, lid: t > 14.75 ? 1 : 0, happy: 1, gl: 1, gup: 1, sm: 1, op: op * .5, mw: 34, br: .6, blush: 1, pal: pm(PAL.night, PAL.day, H0), light: lp(-.3, .35, H0), L: [lp(-190, -225, op), lp(-120, -330, op)], R: [lp(190, 232, op), lp(-120, -345, op)], lb: lp(.18, -.15, op), rb: lp(-.18, .15, op), wind: .12, mid: () => 0, back: () => card(lp(-196, -238, op), lp(-90, -368, op), 150, -.2) });
    if (X > 200) snow(G, 90, { a: cl((X - 200) / 1200) });
  });
}
const SX = 1010, SY = 928;
const patch = m => { fe(SX, SY + 10, lp(250, 170, m), lp(30, 18, m), '#f7fbff'); };
function s4b(t) {                    // the hare tries to save him, he gives away the nose, he melts
  const m = k(t, [15.5, .06], [17.3, .27], [18.9, .33], [19.85, 1, 'io']), Z = k(t, [15.5, 1.28], [17.1, 1.34], [17.45, 1.95, 'io'], [18.7, 2], [19.4, 1.62], [20.3, 1.6]), hx = hop(t, 15.55, 16, 380, 778, 928, 50, 2), pu = k(t, [16.55, 0], [17.0, 1, 'io']);
  const no = pr(t, 16.15, 16.5) * (1 - pr(t, 16.6, 16.75)), off = t >= 17.5, tk = t >= 18.08, gv = k(t, [17.62, 0], [18.05, 1]), pat = pr(t, 18.25, 18.4) * (1 - pr(t, 18.75, 18.9)), bye = pr(t, 18.8, 19.0), sad = pr(t, 18.2, 18.6);
  cam(k(t, [15.5, 1000], [17.1, 985], [17.45, 925, 'io'], [18.7, 925], [19.4, 975]), k(t, [15.5, 620], [17.1, 640], [17.45, 745, 'io'], [19.4, 760]), Z, () => {
    spring(); patch(m); card(1228, 905, 140, .13);
    const dr = pr(t, 16.98, 17.42), uA = lp(.36, -.62, pu) - dr * dr * 1.15, drawU = () => umbrella(hx.x + 54 - dr * dr * 420, hx.y - 74 + dr * dr * 60, uA + sin(t * 26) * .012 * (1 - pu), 1.34);
    if (dr < 1) drawU();
    const br0 = lp(12, 135, 1 - m), hr = 105 * lp(.25, 1, pow(1 - m, .55)), hy = -br0 * 1.93 - hr * .72, nx = -98, ny = hy + 16;
    let L = [-190, -110], lb = .18; if (t > 16.4 && t < 17.3) { const a = pr(t, 16.4, 16.6); L = [lp(-190, lp(-196, -262, pu), a), lp(-110, lp(-262, -250, pu), a)]; }
    if (t >= 17.3 && t < 18.1) { const a = pr(t, 17.3, 17.42); L = [lp(-190, off ? lp(nx - 24, -168, gv) : nx, a), lp(-110, off ? lp(ny - 12, -128, gv) : ny, a)]; lb = -.1; }
    if (pat) L = [lp(-168, -226, pat), lp(-128, -246 + abs(sin(t * 14)) * 14, pat)];
    snowman(SX, SY, .9, {
      m, q: br(), pal: PAL.day, light: .35, shc: 'rgba(30,80,40,.25)', gl: t < 19.45 ? 1 : 0, gup: 1, nose: off ? 0 : 1, ns: 1, nx: !off && t > 17.42 ? -5 : 0, turn: t < 15.95 ? .4 : lp(k(t, [15.95, .4], [16.12, -.5]) + sin(t * 24) * .3 * no, .35, bye), nod: lp(t < 16.1 ? -.3 : 0, -.6, bye), lx: bye ? .4 : t < 15.95 ? .5 : -.7, ly: t > 16 && t < 16.3 ? -.8 : lp(.35, -.4, bye), lid: t > 18.95 ? 1 : blink(.8), happy: 1, sm: lp(.75, 1, bye), op: t < 16 ? .25 : 0, br: .4, ba: .35, blush: .8, sweat: lp(.8, 1, pr(t, 16, 18)) * (1 - pr(t, 19.4, 19.7)), noL: 1, hat: t > 19.93 ? 0 : 'top', R: [196, lp(-110, -70, m)], hatdy: pr(m, .7, 1) * 62, hatr: lp(.07, -.12, pr(m, .6, 1)), wind: .1
    });
    if (t >= 17.5 && !tk) { const a = [SX + (nx - 24) * .9, SY + (ny - 14) * .9], b = [866, 822], j = k(t, [17.5, 0], [17.62, 1, 'b']); at(lp(lp(SX - 16, a[0], j), b[0], gv), lp(lp(SY + ny * .9, a[1], j), b[1], gv), PI - .1 + gv * 1.35, 1, 1, () => carrot(78, { w: 17 })); if (t < 17.7) star4(SX - 60, SY + ny * .9, 40 * (1 - pr(t, 17.5, 17.7)), .9); }
    if (t > 19.75) remains(pr(t, 19.75, 19.95));
    if (t >= 19.45) { const u = pr(t, 19.45, 19.85), y0 = SY + .9 * (hy - hr * 1.04); at(lp(SX + 6, SX + 128, u), lp(y0, SY - 8, u * u) - sin(u * PI) * 50, u * TAU + .1 * u, .92, lp(.95, .8, u), () => glasses(0, 0, 1)); }
    const lift = t < 17.2;
    hare(hx.x, hx.y, .92, {
      gy: 928, nt: 0, q: hx.q * br(2), hr: lp(0, .12, bye), eh: t < 17.3 ? 1.15 : tk ? 1.25 : 1.3, lx: tk && t < 18.3 ? .6 : .85, ly: tk && t < 18.35 ? .75 : lp(-.7, -.15, bye * pr(m, .4, 1)), e1: lp(lift ? -.45 : -.2, -1.2, sad), e2: lp(lift ? .1 : .15, -.72, sad), b1: sad * -1.25, b2: sad * -1.5, ba: lift || t > 18.25 ? 1 : -.1, br: .5, sm: t < 17.3 ? -.6 : tk ? lp(.2, -.9, sad) : .3, op: t < 16.6 ? .2 : t > 17.5 && t < 18.25 ? .3 : 0, noteeth: sad > .5, spk: sad, wet: sad * (t > 18.6 ? pr(t, 18.6, 19.4) : 0),
      R: lift ? [66, -84] : tk ? [70, -106] : t > 17.6 ? [88, -112] : [66, -92], L: lift ? [58, -70] : tk ? [54, -92] : [46, -78], over: () => { if (tk) at(66, -92, -1.05, 1, 1, () => carrot(80, { w: 17 })); }
    });
    if (m < .8) at(SX, SY, 0, .9, .9, () => twig(-120 * (1 + .3 * m), -br0 * 1.42, L[0], L[1], lb, 11.5, { fist: t > 17.42 && t < 18.05 }));
  });
}
function remains(a = 1, dry = 0) {
  al(a, () => {
    band(() => { c.beginPath(); c.moveTo(SX - 165, SY + 14); c.bezierCurveTo(SX - 110, SY - 16, SX - 60, SY + 30, SX + 10, SY + 12); c.bezierCurveTo(SX + 50, SY + 2, SX + 90, SY + 26, SX + 150, SY + 14); }, 25, '#e0364a', '#fff1e4', [10, 20]);
    at(SX + 4, SY - 2, -.12, .9, .9, () => hat('top'));
  });
}
/* 5. A puddle, a tear... and - POOF! */
function s5(t) {
  const P = 21.75, up = t >= P, dry = k(t, [21.1, 0], [21.8, 1]), go = k(t, [22.5, 0], [22.62, -.12], [23, 1, 'i']), joy = t > 22.35, hh = joy ? abs(sin((t - 22.35) * 11)) * 70 : 0, st = up && !joy;
  cam(965, k(t, [20.3, 790], [21.75, 760], [22.6, 740], [23, 500, 'i']), k(t, [20.3, 1.6], [21.7, 1.78], [21.85, 1.62], [22.6, 1.5], [23, 1.35]), () => {
    spring(); if (dry < 1) puddle(SX, SY + 10, 268 * (1 - dry * .85), 36 * (1 - dry * .8), 1 - pr(t, 21.7, 21.8)); card(1228 - (t > 22.15 ? 999 : 0), 905, 140, .13);
    for (const t1 of [20.95, 21.2]) { const u = pr(t, t1, t1 + .5); if (u > 0 && u < 1) { el(SX - 150 + (t1 > 21 ? 180 : 0), SY + 8, 14 + u * 90, 3 + u * 13); c.lineWidth = 4; c.strokeStyle = `rgba(255,255,255,${1 - u})`; c.stroke(); } }
    remains();
    if (t < 22.2) at(SX + 128, SY - 8, .1, .92, .8, () => glasses(0, 0, 1));
    if (t > 21.1 && !up) {
      for (let i = 0; i < 12; i++) { const u = ((t - 21.1) * 2.1 + R(i)) % 1; al(sin(u * PI) * .95, () => { el(SX - 170 + R(i * 3) * 340, SY + 8 - u * 26, 9 + R(i) * 9); c.fillStyle = 'rgba(214,240,255,.75)'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke(); }); }
      const g = pr(t, 21.15, 21.75); add(() => glow(SX, SY - 220 * g, 300, '255,245,200', .5 * g)); for (let i = 0; i < 16; i++) { const u = cl(g * 1.6 - R(i) * .6), a = i * 2.4 + t * 5; al(u * .9, () => fe(lp(SX - 160 + R(i * 3) * 320, SX + cos(a) * 60, u), lp(SY, 672 + sin(a) * 46, u), 16 + 30 * u, 15 + 28 * u, '#fff')); }
    }
    const HX = k(t, [21.75, 800], [21.95, 735, 'o']), hy = 928 - (st ? sin(pr(t, 21.75, 21.98) * PI) * 60 : hh);
    if (t < 20.95 && t > 20.62) { const u = pr(t, 20.62, 20.95); drop(lp(846, 862, u), lp(782, 930, u * u), 10); }
    hare(HX, hy, .92, {
      gy: 928, nt: 0, rot: up ? 0 : .1, hr: up ? -.22 : .2, q: st ? 1.06 : joy ? 1 + .08 * sin(t * 22) : br(1, .02), e1: up ? (joy ? -.35 : -.08) : -1.2, e2: up ? (joy ? .3 : .1) : -.72, b1: up ? 0 : -1.25, b2: up ? 0 : -1.5, eh: up && !joy ? 1.5 : 1.15, ps: st ? .62 : 1, lx: up ? .5 : .5, ly: up ? -.85 : .7, lid: joy ? 1 : t > 20.45 && t < 20.7 ? 1 : 0, happy: joy, ba: up ? 0 : 1, br: up ? 1 : .2, sm: up ? 1 : -.9, op: st ? 1.15 : joy ? .8 : 0, noteeth: !up, wet: up ? 0 : pr(t, 20.3, 20.62),
      R: joy ? [94, -214 + sin(t * 26) * 18] : up ? [92, -120] : [66, -96], L: joy ? [46, -196] : [52, -84], over: () => at(joy ? 90 : up ? 88 : 62, joy ? -212 + sin(t * 26) * 18 : up ? -118 : -88, joy ? -1.4 : -1.05, 1, 1, () => carrot(80, { w: 17 }))
    });
    if (up) {
      const s = .8 * k(t, [P, .15], [P + .42, 1, 'e']), grin = pr(t, 22.02, 22.12), gl = pr(t, 22.15, 22.38), sal = pr(t, 22.4, 22.5);
      cloud(SX + 6, 672 + sin(t * 5) * 8 - go * 900, s, { q: 1 + max(-.16, go * 1.3) + wob(t, P, .12, 24, 6), eh: 1.22, turn: k(t, [21.9, 0], [22, .3], [22.12, -.2], [22.3, -.1]), lx: k(t, [21.85, 0], [21.95, .8], [22.1, -.8], [22.2, -.2]), ly: lp(.7, .2, grin), oo: grin < .5, op: lp(.75, .75, grin), sm: 1, mw: 32, br: .9, blush: grin, gl: gl > .95 ? 1 : 0, L: [lp(-150, -160, sal), 40 - 30 * sin(t * 9) * (1 - sal)], R: [lp(150, 108, sal), lp(40, -118, sal)], back: () => { if (t > 22.2) card(-176, 34, 170, -.2); } });
      if (gl > 0 && gl <= .95) at(lp(SX + 128, SX + 4, gl), lp(SY - 8, 602, gl) - sin(gl * PI) * 90, (1 - gl) * 7, 1, 1, () => glasses(0, 0, .86));
      if (t > 22.38 && t < 22.7) star4(SX + 44, 590 - go * 800, 60 * sin(pr(t, 22.38, 22.7) * PI), 1);
      poof(SX, 680, t - P, 330, '#fff', .55); if (t < P + .16) add(() => glow(SX, 680, 700, '255,255,240', 1 - (t - P) / .16));
      if (go > .1) for (let i = 0; i < 9; i++) ln('rgba(255,255,255,.6)', 6, SX - 130 + i * 32, 760 + R(i) * 60, SX - 130 + i * 32, 860 + R(i + 3) * 160);
    }
  });
}
/* 6. Summer at last. */
function s6a(t) {
  const ar = k(t, [23, 1350], [23.6, 470, 'b']), li = k(t, [23.75, 0], [23.95, 1, 'b']), cd = k(t, [24.2, 0], [24.42, 1, 'b']), sp = k(t, [24.92, 0], [25.38, 1, 'io']);
  cam(k(t, [23, 960], [25.4, 985]), k(t, [23, 520], [25.4, 500]), k(t, [23, 1.02], [25.4, 1.14]), () => {
    beach(); const awe = t > 23.85 && t < 24.4, cmp = t > 24.4 && t < 24.9;
    cloud(800 + sin(t * 2) * 10, ar + sin(t * 4) * 8 - sin(sp * PI) * 70, 1.12, { rot: sp * TAU, q: 1 + wob(t, 23.45, .08, 18, 5), gl: 1, gup: li, turn: cmp ? sin((t - 24.4) * 19) * .4 + .35 : .45, eh: 1.25, lx: cmp ? .8 * sin((t - 24.4) * 19) + .2 : .8, ly: .25, spk: li * (.9 + .2 * sin(t * 18)), oo: awe, op: awe ? .95 : .85, sm: 1, mw: 36, br: 1, blush: 1, lid: sp > .05 ? 1 : 0, happy: 1, L: [lp(-150, -176, sp), lp(40, -60, max(li, sp)) + sin(t * 14) * 8 * li], R: [lp(150, 236, cd), lp(50, -14, cd)], top: () => card(lp(170, 340, cd), lp(80, -70, cd), lp(170, 310, cd), lp(-.3, .02, cd)) });
    if (t > 24.4) for (let i = 0; i < 7; i++) { const u = pr(t, 24.4 + i * .03, 24.95 + i * .03); star4(1180 + cos(i * .9) * (190 + 60 * u), 392 + sin(i * .9) * (130 + 40 * u), 34 * sin(u * PI), 1, '#fff6c8'); }
  });
}
function s6b(t) {                    // the crab wanted that sunshine
  const x = k(t, [25.4, 60], [26.05, 905], [27.0, 930], [27.55, 1800, 'i']), sh = pr(t, 25.7, 26.0) * (1 - pr(t, 27.1, 27.35)), up = k(t, [26.3, 0], [26.42, 1, 'b'], [27.3, 1], [27.45, 0]), gd = k(t, [26.1, 0], [26.24, 1], [27.4, 1], [27.52, 0]), oops = t > 26.6;
  cam(960, 800, 1.78, () => {
    beach(); for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(760 + i * 50, 980); c.lineTo(810 + i * 50, 980); c.lineTo(808 + i * 54, 1040); c.lineTo(752 + i * 54, 1040); c.fillStyle = i % 2 ? '#fff' : '#33b7e8'; c.fill(); }
    fe(960, 1012, 120, 14, 'rgba(120,60,20,.25)'); if (sh) at(x + 20, 1006, 0, 1, .24, () => { const g = c.createRadialGradient(0, 0, 120, 0, 0, 340); g.addColorStop(0, `rgba(48,34,96,${.6 * sh})`); g.addColorStop(1, 'rgba(48,34,96,0)'); c.fillStyle = g; c.fillRect(-340, -340, 680, 680); }); crab(960, 1010 - up * abs(sin(t * 22)) * 10, 1.12, { gl: gd, up, claw: up * abs(sin((t - 26.42) * 15.7)), ly: gd > .5 ? -1 : 0, lx: cl((x - 960) / 400, -1, 1), ang: up > .5, sm: up > .5 ? -.9 : .9, op: up > .5 ? .55 : 0, rot: up ? 0 : sin(t * 4) * .02 });
    if (sh) { c.fillStyle = `rgba(30,40,110,${.2 * sh})`; c.fillRect(0, 0, W, H); }
    if (up > .5) for (let i = 0; i < 5; i++) { const a = -2.5 + i * .47; ln('rgba(255,255,255,.85)', 6, 960 + cos(a) * 176, 850 + sin(a) * 80, 960 + cos(a) * 212, 850 + sin(a) * 112); }
    cloud(x, 628 + sin(t * 6) * 6 - (t > 27 ? abs(sin(t * 16)) * 14 : 0), .72, { turn: oops ? (t > 27 ? .6 : .1) : .5, nod: .5, gl: 1, gup: 1, lx: oops ? cl((960 - x) / 300, -.8, .8) : .7, ly: oops ? 1 : .1, eh: 1.15, br: .8, ba: oops ? 1 : 0, oo: oops && t < 26.95, op: oops ? .7 : .5, sm: oops ? .5 : 1, mw: 26, blush: oops ? 1.6 : .7, L: oops ? [-92, -8] : [-150, 50], R: oops ? [92, -8] : [150, 50] });
  });
}
function s6c(t) {
  const tn = k(t, [28.15, 0], [29.05, 1]);
  cam(1180, 420, k(t, [27.8, 1.22], [29.5, 1.34]), () => {
    beach(); add(() => { for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + t * .35; c.beginPath(); c.moveTo(1676, 194); c.lineTo(1676 + cos(a) * 1500, 194 + sin(a) * 1500); c.lineTo(1676 + cos(a + .1) * 1500, 194 + sin(a + .1) * 1500); c.fillStyle = 'rgba(255,232,150,.085)'; c.fill(); } });
    cloud(1110, 450 + sin(t * 3) * 12, 1.18, { rot: -.52, tan: tn, turn: .55, nod: -.2, gl: 1, gr: 0, sm: 1, op: t > 29.05 ? .55 : .12, mw: 32, br: .5, blush: .6, behind: 1, L: [-112, -132], R: [104, -140] });
    if (tn > .05 && tn < 1) for (let i = 0; i < 7; i++) { const u = (t * 1.5 + R(i)) % 1; al(sin(u * PI) * .7, () => { const X = 960 + i * 46, Y = 330 - u * 110; qd('#fff3cf', 6, X, Y + 40, X + 16 * sin(t * 6 + i), Y + 20, X, Y); }); }
    if (t > 29.05) star4(1098, 336, 90 * sin(pr(t, 29.05, 29.45) * PI), 1);
  });
}
/* 7. Autumn. Ah... ah... */
function s7(t) {
  const A = 30.9, u = pr(t, 29.5, 29.95), boom = t >= A, cx = 960;
  if (!boom) {
    cam(960, 470, 1.12, () => { beach(); }); al(u, () => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#4d5a8e'); g.addColorStop(.6, '#8d97bf'); g.addColorStop(1, '#c9c3cf'); c.fillStyle = g; c.fillRect(0, 0, W, H); for (let i = 0; i < 9; i++) { const X = (R(i) * 2300 - (t - 29.5) * (200 + i * 40) + 4600) % 2300 - 190, Y = 90 + R(i + 4) * 880; at(X, Y, 0, 1, .26, () => { glow(0, 0, 330, '236,239,250', .55); glow(120, -90, 220, '236,239,250', .5); }); } });
    for (let i = 0; i < 22; i++) { const v = 700 + R(i) * 600, X = (R(i * 3) * 2300 - (t - 29.5) * v + 6900) % 2300 - 150, Y = 80 + R(i * 5) * 900 + sin(t * 6 + i) * 50; al(u, () => at(X, Y, t * 7 + i, 1, .35 + .65 * abs(sin(t * 8 + i)), () => { c.beginPath(); c.moveTo(-24, 0); c.quadraticCurveTo(0, -22, 24, 0); c.quadraticCurveTo(0, 22, -24, 0); c.fillStyle = ['#e2782c', '#d9a02d', '#b9482f'][i % 3]; c.fill(); ln('rgba(90,40,20,.6)', 3, -28, 0, 18, 0); })); }
    const sv = pr(t, 29.75, 29.9), inh = k(t, [30.12, 0], [30.3, .45], [30.42, .32], [30.72, 1], [30.86, 1.05]), sq = pr(t, 30.12, 30.25);
    cloud(cx + sin(t * 70) * 7 * sv * (1 - sq), 540 - inh * 26, 1.2 * (1 + inh * .13), { q: 1 + inh * .06, tan: 1 - .25 * u, gl: 1, gup: k(t, [29.6, 0], [29.8, 1]), turn: lp(.2, 0, sq), nod: -inh * .9, hr: -inh * .1, eh: 1, lid: sq ? .5 + inh * .45 : 0, lx: 0, ly: .2, ba: sq ? 1 : .8, br: .3 + inh * .6, sm: -.6, oo: sq, op: sq ? .35 + inh * .75 : .12, mw: 28, chill: sv, blush: sv * 1.4, L: sq ? [-150, 10 - inh * 40] : [-62, 34], R: sq ? [150, 10 - inh * 40] : [62, 44] });
  } else {
    const v = t - A, d = pr(t, A, 31.6); c.drawImage(IMG.night, -W * .17, lp(120, -H * .32, d * d), W * 1.34, H * 1.34); if (d < .5) { c.fillStyle = '#0a1a5c'; c.fillRect(0, 0, W, max(0, lp(120, -H * .32, d * d)) + 1); }
    if (v < .13) { c.fillStyle = '#7f8ab8'; c.globalAlpha = 1 - v / .13; c.fillRect(0, 0, W, H); c.globalAlpha = 1; cloud(cx, 560, 1.5, { q: .72, tan: .7, lid: 1, happy: 1, op: 1.5, mw: 60, sm: 0, ba: -1, L: [-190, 90], R: [190, 90] }); }
    for (let i = 0; i < 3; i++) burst(cx, 500, v, 110, 2300 + i * 700, 260, 10 + i * 5, i ? '#fff' : '#e6eeff', i * 200, .95); poof(cx, 520, v, 760, '#fff', .5);
    snow(G, 260 * d + 40, { sp: 1.5, wind: .1 }); at(cx + sin(v * 5) * 90, k(t, [A, 440], [31.12, 250, 'o'], [31.6, 610, 'i']), v * 13, 1, 1, () => glasses(0, 0, lp(2.1, 1.3, d), 0, cos(v * 9) * .35 + .65));
    if (v < .22) { c.fillStyle = `rgba(255,255,255,${1 - v / .22})`; c.fillRect(0, 0, W, H); }
  }
}
/* 8. The hare has been waiting all year. */
const BX = 1055;
function s8a(t) {
  const P = 32, on = t >= P, off = t > 32.24, aha = t > 32.36, a = k(t, [32.36, 0], [32.56, 1, 'b']);
  cam(960, 730, k(t, [31.6, 1.5], [32.6, 1.7]), () => {
    yard(); snow(G, 150, { r: .8 });
    hare(930, 930, 1.08, {
      q: (on ? 1 - wob(t, P, .16, 28, 8) : br(0, .02)) + a * .03, hr: on && !off ? .1 : lp(-.02, -.18, on ? a : pr(t, 31.7, 31.9) * .7), e1: lp(-1.35, -.3, a), e2: lp(-1.0, .25, a), b1: lp(-1.1, 0, a), b2: lp(-1.25, 0, a), hat: 'top', hatdy: -sin(cl(a) * PI) * 110 - a * 16, scarf: 1, gl: on && !off ? 1 : 0, gr: .22, eh: aha ? 1.45 : 1, lx: off ? (aha ? .3 : .8) : .3, ly: off ? (aha ? -.9 : .5) : -.6, lid: aha ? 0 : on ? 0 : .3, spk: aha ? 1 : 0, ba: on ? lp(.4, 0, a) : 1, br: aha ? 1 : .1, sm: aha ? 1 : -.7, op: aha ? .9 : 0, noteeth: !aha,
      R: off ? [96, -128] : [66, -96], L: [40, -84], over: () => { if (off) glasses(104, -138, .62, .1); at(40, -80, -1.2, .8, .8, () => carrot(80, { w: 17, bite: 1 })); }
    });
    if (!on) { const u = pr(t, 31.6, P); at(966 + sin(t * 9) * 16 * (1 - u), lp(260, 716, u * u * .5 + u * .5), (1 - u) * 6, 1, 1, () => glasses(0, 0, .72)); }
    if (aha && t < 32.6) for (let i = 0; i < 5; i++) { const q = -2.3 + i * .38; ln('rgba(255,240,170,.95)', 7, 940 + cos(q) * 190, 740 + sin(q) * 190, 940 + cos(q) * 230, 740 + sin(q) * 230); }
    burst(966, 716, t - P, 18, 340, 400, 6, '#fff', 2, .5); snow(G, 90, { r: 1.4 });
  });
}
const heroNew = (t, o) => snowman(BX, 930, .95, { hat: t > 33.2 ? 'top' : 0, noscarf: t < 33.2, gl: t > 33.36 ? 1 : 0, noarms: t < 33.36, L: [-180, -108], R: [186, -108], ...o });
function s8b(t) {
  const b = k(t, [32.72, 0], [32.98, 1, 'e']), h = k(t, [32.98, 0], [33.24, 1, 'e']), f = t * 24;
  cam(990, 735, k(t, [32.6, 1.5], [33.5, 1.62]), () => {
    yard(); const run = () => { for (let i = 3; i >= 0; i--) al([1, .4, .22, .1][i], () => hare(BX + cos(f - i * .32) * 270, 936 + sin(f - i * .32) * 34, .95, { dir: sin(f) > 0 ? -1 : 1, rot: .1, e1: -1.1, e2: -.9, eh: 1.1, op: .6, sm: 1, hat: t < 33.2 ? 'top' : 0, scarf: t < 33.2, R: [96, -120], L: [80, -100] })); };
    const back = sin(f) < 0; if (back) run();
    if (t > 32.72) heroNew(t, { bs: b, hs: t > 32.98 ? h : .001, noface: 1, nose: 0, hatdy: -90 * (1 - pr(t, 33.2, 33.3)), q: 1 + wob(t, 33.2, .06) }); if (!back) run();
    for (const [a, y] of [[32.72, 860], [32.98, 640], [33.2, 540], [33.36, 610]]) { poof(BX, y, t - a, 190, 'rgba(255,255,255,.95)', .26); burst(BX, y, t - a, 24, 620, 500, 9, '#fff', a * 10, .5); }
    for (let i = 0; i < 9; i++) { const q = f - i * .6; al(.5 * (1 - i / 9), () => fe(BX + cos(q) * 300, 940 + sin(q) * 36, 34, 22, '#fff')); }
    snow(G, 170);
  });
}
function s8c(t) {                    // a year without eating it
  const lk = pr(t, 33.6, 33.72), want = k(t, [33.72, 0], [34.0, 1], [34.1, 1], [34.2, 0]), res = pr(t, 34.2, 34.3), jp = pr(t, 34.42, 34.7), sad = pr(t, 34.05, 34.15) * (1 - res);
  cam(k(t, [33.5, 890], [34.7, 930]), k(t, [33.5, 725], [34.7, 706]), k(t, [33.5, 1.6], [34.7, 1.63]), () => {
    yard(); snow(G, 90, { r: .8 }); heroNew(t, { noface: 1, nose: 0, turn: -.45, q: 1 });
    const x = lp(775, 905, jp), y = 930 - sin(jp * PI * .62) * 168;
    hare(x, y, 1, { gy: 930, rot: jp * .12, q: k(t, [34.28, 1], [34.4, .72], [34.48, 1.14], [34.7, 1]), eh: 1.2, lx: sad || res ? .9 : .75, ly: sad || res ? -.7 : .35, spk: want, br: .5 + want * .4, ba: sad - res * .9, sm: want ? 1 : sad ? -.7 : .4, op: want * .95, drool: want > .1 ? pr(t, 33.76, 34.05) : 0, e1: lp(-.25, -.95, sad), e2: lp(.15, .8, sad), hr: want * .1 - jp * .2, R: jp ? [100, -190] : [lp(20, lp(94, 78, want), lk), lp(-70, lp(-118, -140, want), lk)], L: jp ? [86, -170] : [lp(10, 62, lk), lp(-70, -104, lk)], over: () => { if (lk > 0) at(jp ? 110 : lp(20, lp(88, 78, want), lk), jp ? -196 : lp(-74, lp(-112, -140, want), lk), jp ? -2.9 : lp(-1.3, -1.62, want), lk, lk, () => carrot(80, { w: 17, bite: 1 })); } });
    snow(G, 70, { r: 1.4 });
  });
}
function s8d(t) {
  const L = 35.2, live = t >= L, tn = k(t, [35.25, 0], [35.62, 1]), rv = k(t, [35.88, 0], [36.0, 1, 'b']), laugh = t > 36.12, hug = k(t, [36.24, 0], [36.42, 1, 'o']), land = pr(t, 34.7, 34.92);
  cam(k(t, [34.7, 945], [35.2, 950], [36.6, 960]), k(t, [34.7, 706], [36.6, 700]), k(t, [34.7, 1.63], [35.15, 1.67], [35.3, 1.52, 'o'], [36.6, 1.48]), () => {
    yard(); if (live) { fwShow(t, 35.25, 200, 420); add(() => glow(BX, 620, 560, '255,214,120', .45 * exp(-3 * (t - L)))); } snow(G, 90, { r: .8 });
    heroNew(t, { noface: live ? 0 : 1, turn: lp(-.45, -.3, rv), nose: 1, bite: 1, ns: t < 34.9 ? 1 + wob(t, 34.7, .5, 30, 9) : 1, q: live ? 1 + wob(t, L, .13, 20, 5) : 1, tan: tn, br: live ? 1 : 0, sm: 1, op: live ? .75 : 0, mw: 36, blush: .5, mark: tn, gup: rv, eh: 1.1, lx: -.7, ly: lp(.3, .5, hug), lid: hug > .6 ? 1 : 0, happy: 1, rot: hug ? sin(t * 9) * .02 : 0, L: hug ? [lp(-86, -168, hug), lp(-420, -150, hug)] : live ? (t > 35.7 ? [lp(-215, -80, pr(t, 35.72, 35.88)), lp(-330, lp(-345, -420, rv), pr(t, 35.72, 35.88))] : [-215, -330 + sin(t * 24) * 12]) : [-180, -108], R: hug ? [lp(215, 40, hug), lp(-330, -120, hug)] : live ? [215, -335 - sin(t * 24) * 12] : [186, -108], lb: live ? -.15 : .18, rb: live ? .15 : -.18, wind: .08 });
    if (t < 34.95) star4(BX - 60, 624, 70 * (1 - pr(t, 34.7, 34.95)), .95);
    if (live) for (let i = 0; i < 14; i++) { const u = pr(t, L, L + .75), a = i / 14 * TAU; star4(BX + cos(a) * (120 + 260 * ez.o(u)), 700 + sin(a) * (120 + 240 * ez.o(u)), 26 * (1 - u), 1, '#ffe9a8'); }
    if (rv > .5) star4(BX + 52, 560, 80 * sin(pr(t, 35.94, 36.3) * PI), 1);
    const jaw = t > 35.98 && !laugh, x = lp(lp(905, 800, land), BX - 186, hug), y = lp(930 - (1 - land) * (1 - land) * 160, 930, land) - hug * 46 - (laugh && !hug ? abs(sin(t * 20)) * 30 : 0);
    hare(x, y, 1, { gy: 930, q: t < 35.1 ? 1 - wob(t, 34.92, .2) : laugh ? 1 + .06 * sin(t * 30) : 1, rot: hug * .1, hr: tn > .4 && !jaw && !laugh ? .24 : hug * .12, eh: jaw ? 1.6 : live ? 1.3 : 1.15, ps: jaw ? .6 : 1, lx: .9, ly: -.7, lid: laugh ? 1 : 0, happy: 1, ba: live ? 0 : .9, br: live ? 1 : .4, sm: live ? 1 : -.1, op: jaw ? 1.3 : laugh ? .95 : live ? .45 : 0, e1: jaw ? -.02 : -.3, e2: jaw ? .08 : .2, b1: tn > .4 && !jaw && !laugh ? .9 : 0, noteeth: 0, R: hug ? [112, -140] : [78, -108], L: hug ? [104, -112] : [62, -96] });
    if (hug > .6) twig(BX - 112, 748, BX - 214, 822, .2, 11);
    snow(G, 80, { r: 1.4 });
  });
}
/* 9. And the neighbours? */
function s9a(t) {
  const j = k(t, [36.72, 0], [36.84, 1, 'b']), g = pr(t, 37.02, 37.12);
  cam(960, 730, k(t, [36.6, 1.36], [37.25, 1.46]), () => {
    yard(); fwShow(t, 35.25, 200, 400);
    [[1, 965, 916, .9], [0, 610, 942, .98], [2, 1325, 942, .95]].forEach(([i, X, Y, s], n) => { const lk = [t > 37.12 ? -.8 : .8, .85, -.85][n]; suitcase(X + 172, Y - 82, 1.15, ['#b9643a', '#3f8f8a', '#7c5ab8'][n]); snowman(X, Y, s, { ...NB[i], q: 1 + wob(t, 36.74, .13, 22, 6), turn: lp(-.6, lk * .8, g), lx: lp(-.9, lk, g), ly: 0, eh: 1 + j * .4, ps: lp(1, .62, j * (1 - g)), br: j, ba: 0, oo: j > .4 && !g, op: g ? .6 : j * 1.9, mw: g ? 34 : 34, sm: 1, hatdy: -sin(pr(t, 36.72, 36.98) * PI) * 70, L: [-190, -120], R: [190, -96] }); });
    snow(G, 150);
  });
}
const GEAR = [{ ring: 'red', gl: 1, gup: 1 }, { ring: 'duck' }, { ring: 'blue', gl: 1, gup: 1 }, { ring: 'green' }, { ring: 'pink', gl: 1, gup: 1 }, { ring: 'red' }];
function s9b(t) {
  const FX = 1480, go = [37.62, 38.14];
  cam(k(t, [37.25, 930], [38.4, 960]), k(t, [37.25, 740], [38.4, 700]), k(t, [37.25, 1.32], [38.4, 1.2]), () => {
    yard(); fwShow(t, 35.25, 120, 380); const st = go.reduce((a, g) => a + k(t, [g, 0], [g + .22, 1, 'io']), 0);
    fire(FX, 918, 1.2, 1 + .5 * go.reduce((a, g) => a + (t > g ? exp(-7 * (t - g)) : 0), 0));
    for (let i = 5; i >= 0; i--) {
      if (i < 2 && t >= go[i]) continue; const ju = i < 2 ? pr(t, go[i] - .2, go[i]) : 0, X = 1250 - (i - st) * 255, b = abs(sin(t * 6.03 + i * .9)), nb = NB[i % 5];
      snowman(lp(X, FX - 20, ju), 928 - b * 26 - sin(ju * PI) * 190, .74, { ...nb, ...GEAR[i], gy: 928, q: .95 + b * .1, turn: .6, lx: .7, sm: 1, op: .55 + .25 * b, br: .8, blush: 1, eh: 1.1, L: [-196, -160 - b * 150], R: [196, -190 - b * 130], lb: -.1, rb: .1, top: () => { if (i % 2) suitcase(196, -190 - b * 130, 1, ['#7c5ab8', '#b9643a', '#3f8f8a'][i >> 1]); } });
    }
    go.forEach((g, i) => { const v = t - g; if (v < 0) return; poof(FX, 790, v, 190, '#fff', .42); const s = .62 * k(v, [0, .1], [.35, 1, 'e']); cloud(FX + sin(v * 5) * 24, 720 - v * v * 420 - v * 130, s, { ...GEAR[i], gl: 1, gup: 0, nohat: 1, pal: PAL.day, sm: 1, op: .8, mw: 36, seed: i * 3, L: [-150, -50 + sin(t * 20) * 40], R: [150, -50 - sin(t * 20) * 40], over: () => at(0, -146, .1, .9, .9, () => hat(NB[i].hat)) }); });
    snow(G, 150);
  });
}
function s9c(t) {
  const u = t - 38.4;
  cam(960, 540, lp(1.12, 1, ez.o(cl(u / 1.6))), () => {
    yard(); fe(1010, 205, 104, 104, '#fff4cf'); fe(985, 180, 18, 16, 'rgba(226,205,150,.5)'); fe(1040, 232, 24, 20, 'rgba(226,205,150,.45)'); fe(1022, 160, 10, 9, 'rgba(226,205,150,.45)'); add(() => glow(1010, 205, 330, '255,240,190', .22));
    fwShow(t, 35.25, 90, 360);
    for (let f = 0; f < 2; f++) { const X = (800 + u * 150 + f * 1750 + 600) % 3500 - 600; for (let i = 6; i >= 0; i--) { const r = Math.ceil(i / 2), d = i % 2 ? -1 : 1, fl = sin(t * 9 + i); cloud(X - r * 142, 280 + d * r * 67 + sin(t * 2.4 + i) * 8, .325, { ring: ['red', 'duck', 'blue', 'green', 'pink'][(i + f) % 5], gl: 1, nohat: 1, seed: i * 2, turn: .5, sm: 1, op: .6, mw: 34, rot: .1, L: [-158, 10 - fl * 62], R: [158, 10 - fl * 62], over: () => at(0, -146, .1, .85, .85, () => hat(NB[(i + f) % 5].hat)) }); } }
    fire(1230, 838, .62); const w = sin(t * 9);
    snowman(325, 962, .84, { tan: 1, mark: 1, gl: 1, gup: 1, bite: 1, turn: .6, nod: -.7, lx: .5, ly: -.8, sm: 1, op: .7, mw: 34, br: .8, blush: .6, q: br(), L: [-190, -120], R: [205 + w * 26, -385], rb: .15 });
    hare(535, 962 - max(0, sin(t * 6)) * 22, .9, { gy: 962, hr: -.2, lx: .5, ly: -.8, sm: 1, op: .7, br: .7, e1: -.25, e2: .2, q: 1 + .03 * sin(t * 12), R: [86, -206 - w * 14], L: [40, -86] });
    snow(G, 170);
  });
}
const CUTS = [[3.7, s1], [5.3, s2a], [7.8, s2b], [10.5, s3a], [13.6, s3b], [15.5, s4a], [20.3, s4b], [23, s5], [25.4, s6a], [27.8, s6b], [29.5, s6c], [31.6, s7], [32.6, s8a], [33.5, s8b], [34.7, s8c], [36.6, s8d], [37.25, s9a], [38.4, s9b], [1e9, s9c]];
let VIG;
function draw(ctx, t, g, o = {}) {
  c = ctx; G = g; c.save(); CUTS.find(q => t < q[0])[1](t); c.restore(); c.globalAlpha = 1;
  cloudWipe(t, 23); const day = t > 14.6 && t < 29.6;
  if (!VIG) { VIG = c.createRadialGradient(W / 2, H * .48, H * .55, W / 2, H * .5, H * 1.12); VIG.addColorStop(0, 'rgba(6,8,40,0)'); VIG.addColorStop(1, 'rgba(6,8,40,1)'); }
  c.globalAlpha = day ? .22 : .55; c.fillStyle = VIG; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
  if (o.dip && t < .4) { c.fillStyle = `rgba(4,6,28,${1 - t / .4})`; c.fillRect(0, 0, W, H); }
}
