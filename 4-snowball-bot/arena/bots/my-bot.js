// "Snow Way Out" - Snowball Arena bot
//
// A good dodger cannot be hit by one snowball, so this team never throws "at" anybody. It throws nets.
//  1. OPEN THE ICE. While nobody is in reach, all three knock out the walls the enemy hides behind.
//  2. BUILD A NET. For the target, 49 escape headings are kept as bits; a ball covers some of them.
//     Three aims are searched so that together they cover all 49, whatever the random throw error does.
//  3. DOUBT THE NET. Before throwing, 40 throws with sampled errors are played out against a target that
//     re-plans its dodge on every tick. Only a volley that still hits often enough leaves the hand.
//  4. MOVE AS A PACK. Stay just out of reach while the enemy is loaded, close in while he reloads,
//     keep wounded snowmen a step behind. Incoming balls are dodged with an exact simulation.
(() => {
  'use strict';
  const { sqrt, abs, cos, sin, atan2, min, max, PI, hypot, floor, ceil, round, asin, acos } = Math;

  // Distances in px, times in s (or ticks where noted). Tuned on several thousand practice rounds.
  const P = {
    // distance to keep from a loaded enemy when 1 / 2 / 3 of them are loaded, and from a reloading one when 1 / 2 / 3 are left
    loaded: [140, 140, 186, 212], reloading: [100, 100, 135, 120], loadedTicks: 7,
    tooClose: 2.2, tooFar: 4.5, stepIn: 22, fewer: 20, wounded: 13, lead: 7, lookAhead: 9,
    // squad spacing, field edges, walls
    sepMin: 48, sepMax: 125, sep: 1.0, edgeX: 120, edgeY: 110, edge: 1.6, wallPad: 46, wall: 1.4, cover: 0.4, noSight: 40, keepHeading: 5,
    // opening position, gifts
    rallyX: 310, rallyT: 4.6, gift: 0.9, giftLead: 4.5,
    // volleys: reach, minimum forecast for 1 / 2 / 3 balls, price of a ball, bonus for finishing wounded targets
    reach: 330, need: [0, 0.35, 0.31, 0.34], needWait: 0.7, waitTicks: 14, trapMin: 0.3, tries: 3, ballPrice: 0.10, ballPrice2: 0.03,
    finish: 1.5, hurt: 0.25, bystander: 0.55, partial: 0.12,
    // walls
    demoEnd: 20, demoSafe: 300, demoHp: 1.2, demoMid: 0.006,
    // behind on the clock: from this second on get closer and accept worse shots
    rushT: 40, rushDist: 45, rushNeed: 0.5
  };

  const W = 1200, H = 700, UR = 18, DT = 1 / 30, STEP = 110 / 30, RANGE = 650;
  const ND = 48, NP = ND + 1, HF = 34;           // headings on the compass, + "stand still", ticks looked ahead
  const F64 = n => new Float64Array(n), F32 = n => new Float32Array(n), I32 = n => new Int32Array(n);
  const DX = F64(NP), DY = F64(NP), CA = F64(360), SA = F64(360);
  for (let i = 0; i < ND; i++) { DX[i + 1] = cos(i * 2 * PI / ND); DY[i + 1] = sin(i * 2 * PI / ND); }
  for (let i = 0; i < 360; i++) { CA[i] = cos(i * PI / 180); SA[i] = sin(i * PI / 180); }
  const NONE = [];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const deg360 = a => ((a % 360) + 360) % 360;
  const meltK = t => (t <= 10 ? 1 : max(0, 1 - (t - 10) / 20));

  // ==================== geometry ====================
  let ox = 0, oy = 0;                            // result of push()
  function push(x, y, r, w) {                    // same rule as the engine: a circle is pushed out of a wall
    const nx = clamp(x, w[0], w[2]), ny = clamp(y, w[1], w[3]), dx = x - nx, dy = y - ny, d2 = dx * dx + dy * dy;
    ox = x; oy = y;
    if (d2 >= r * r) return;
    if (d2 > 1e-9) { const d = sqrt(d2), k = (r - d) / d; ox = x + dx * k; oy = y + dy * k; return; }
    const l = x - w[0], rr = w[2] - x, t = y - w[1], b = w[3] - y, m = min(l, rr, t, b);
    if (m === l) ox = w[0] - r; else if (m === rr) ox = w[2] + r; else if (m === t) oy = w[1] - r; else oy = w[3] + r;
  }

  function wallHit(x, y, r, ws) {
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i], dx = x - clamp(x, w[0], w[2]), dy = y - clamp(y, w[1], w[3]);
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }

  // index of the first wall (grown by r) that the segment a-b runs into, or -1
  function blocker(ax, ay, bx, by, ws, r) {
    const n = ws.length; if (n === 0) return -1;
    const dx = bx - ax, dy = by - ay, lx = dx < 0 ? bx : ax, hx = dx < 0 ? ax : bx, ly = dy < 0 ? by : ay, hy = dy < 0 ? ay : by;
    let best = 2, id = -1;
    for (let i = 0; i < n; i++) {
      const w = ws[i], x0 = w[0] - r, x1 = w[2] + r, y0 = w[1] - r, y1 = w[3] + r;
      if (hx < x0 || lx > x1 || hy < y0 || ly > y1) continue;
      let lo = 0, hi = 1;
      if (dx > 1e-9 || dx < -1e-9) { let p = (x0 - ax) / dx, q = (x1 - ax) / dx; if (p > q) { const z = p; p = q; q = z; } if (p > lo) lo = p; if (q < hi) hi = q; }
      if (dy > 1e-9 || dy < -1e-9) { let p = (y0 - ay) / dy, q = (y1 - ay) / dy; if (p > q) { const z = p; p = q; q = z; } if (p > lo) lo = p; if (q < hi) hi = q; }
      if (lo <= hi && lo < best) { best = lo; id = i; }
    }
    return id;
  }

  // walking distance around walls (one corner deep, enough for these layouts)
  function walkDist(ax, ay, bx, by, ws) {
    const i = blocker(ax, ay, bx, by, ws, UR - 1);
    if (i < 0) return hypot(ax - bx, ay - by);
    const w = ws[i], o = UR + 3; let best = 1e9;
    for (let k = 0; k < 4; k++) {
      const x = k & 1 ? w[2] + o : w[0] - o, y = k & 2 ? w[3] + o : w[1] - o;
      if (x < UR || x > W - UR || y < UR || y > H - UR) continue;
      let c = hypot(ax - x, ay - y) + hypot(bx - x, by - y);
      if (blocker(ax, ay, x, y, ws, UR - 2) >= 0) c += 160;
      if (blocker(x, y, bx, by, ws, UR - 2) >= 0) c += 60;
      if (c < best) best = c;
    }
    return best;
  }

  // ==================== memory: enemy reload clocks, distance flown by each ball, original wall sizes ====================
  function track(s, m) {
    if (!m.init) {
      m.init = true; m.tick = 0; m.clock = [16, 16, 16]; m.pe = null; m.pm = null; m.balls = []; m.ev = [[0, 0], [0, 0], [0, 0]];
      m.walls = s.walls.map(w => ({ cx: w.x + w.w / 2, cy: w.y + w.h / 2, w: w.w, h: w.h }));
      m.last = [0, 0, 0]; m.out = [0, 0, 0]; m.mate = false; m.closed = false;
    } else { m.tick++; for (let i = 0; i < 3; i++) if (m.clock[i] > 0) m.clock[i]--; }
    s.enemies.forEach((e, i) => { m.ev[i] = m.pe && e.alive ? [e.x - m.pe[i].x, e.y - m.pe[i].y] : [0, 0]; });
    const out = [];
    for (const b of s.balls) {
      const sp = b.big ? 340 : 420; let old = null;
      for (const q of m.balls) if (!q.used && q.mine === b.mine && abs(q.x + q.vx * DT - b.x) < 0.02 && abs(q.y + q.vy * DT - b.y) < 0.02) { old = q; break; }
      const n = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, mine: b.mine, big: b.big, dist: sp * DT, used: false };
      if (old) { old.used = true; n.dist = old.dist + sp * DT; }
      else if (!b.mine && m.pe) {                // a new enemy ball: trace it back to the thrower and start his clock
        const k = 22 + sp * DT, tx = b.x - b.vx / sp * k, ty = b.y - b.vy / sp * k; let bd = 30, who = -1;
        for (let i = 0; i < 3; i++) { const d = hypot(m.pe[i].x - tx, m.pe[i].y - ty); if (d < bd) { bd = d; who = i; } }
        if (who >= 0) m.clock[who] = 35;
      }
      out.push(n);
    }
    m.balls = out;
    m.pe = s.enemies.map(e => ({ x: e.x, y: e.y }));
    s.me.forEach((u, i) => { m.out[i] = u.alive && (u.x < s.zone.x0 || u.x > s.zone.x1) ? m.out[i] + DT : 0; });
    // behind on the clock?  0 = calm, 1 = all or nothing
    let a = 0, b = 0;
    for (const u of s.me) a += u.hp + (u.alive ? 10 : 0);
    for (const e of s.enemies) b += e.hp + (e.alive ? 10 : 0);
    m.rush = a > b ? 0 : clamp((s.t - P.rushT) / 10, 0, 1);
    return out;
  }

  // wall rectangles [x0, y0, x1, y1] for each of the next HF ticks, thaw included
  function wallFrames(s, m) {
    const list = [];
    for (const w of s.walls) {
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
      for (const q of m.walls) if (abs(q.cx - cx) < 1 && abs(q.cy - cy) < 1) { list.push(q); break; }
    }
    const fr = [];
    for (let f = 0; f < HF; f++) {
      const k = meltK(s.t + f * DT), a = [];
      for (const o of list) {
        const w = o.w * k, h = o.h * k; if (min(w, h) < 6) continue;
        const q = F64(4); q[0] = o.cx - w / 2; q[1] = o.cy - h / 2; q[2] = o.cx + w / 2; q[3] = o.cy + h / 2; a.push(q);
      }
      fr.push(a);
    }
    return fr;
  }

  // future half-tick positions of a flying ball until it hits a wall or falls
  function ballPath(b, fr) {
    const xs = [], ys = [], dx = b.vx / 60, dy = b.vy / 60, sp = b.big ? 340 / 60 : 7, r = b.big ? 12 : 6;
    let x = b.x, y = b.y, d = b.dist;
    for (let k = 0; k < HF * 2; k++) {
      x += dx; y += dy; d += sp; xs.push(x); ys.push(y);
      if (d > RANGE || x < -20 || x > W + 20 || y < -20 || y > H + 20 || wallHit(x, y, r, fr[k >> 1])) break;
    }
    return { xs, ys, n: xs.length, r: UR + r, dmg: b.big ? 2 : 1, mine: b.mine };
  }

  // Positions of a unit for all 49 headings during n ticks. v0 = forced move on tick 0 (an enemy sees our throw one tick late).
  // Returns true when the positions form a plain circle: no wall and no edge touches them.
  function fan(x0, y0, v0, fr, X, Y, n) {
    const rch = STEP * n + UR + 1, ws0 = fr[0]; let near = false;
    for (let i = 0; i < ws0.length; i++) { const w = ws0[i]; if (x0 > w[0] - rch && x0 < w[2] + rch && y0 > w[1] - rch && y0 < w[3] + rch) { near = true; break; } }
    const edge = x0 < rch + 4 || x0 > W - rch - 4 || y0 < rch + 4 || y0 > H - rch - 4;
    if (!near && !edge) {
      const bx = v0 ? x0 + v0[0] : x0, by = v0 ? y0 + v0[1] : y0, o = v0 ? 0 : 1;
      for (let p = 0; p < NP; p++) { const ux = DX[p] * STEP, uy = DY[p] * STEP; for (let f = 0, i = p * HF; f < n; f++, i++) { X[i] = bx + ux * (f + o); Y[i] = by + uy * (f + o); } }
      return true;
    }
    for (let p = 0; p < NP; p++) {
      let x = x0, y = y0; const ux = DX[p] * STEP, uy = DY[p] * STEP;
      for (let f = 0, i = p * HF; f < n; f++, i++) {
        if (f === 0 && v0) { x += v0[0]; y += v0[1]; } else { x += ux; y += uy; }
        if (near) { const ws = fr[f]; for (let q = 0; q < ws.length; q++) { const w = ws[q]; if (x > w[0] - UR && x < w[2] + UR && y > w[1] - UR && y < w[3] + UR) { push(x, y, UR, w); x = ox; y = oy; } } }
        x = x < UR ? UR : x > W - UR ? W - UR : x; y = y < UR ? UR : y > H - UR ? H - UR : y;
        X[i] = x; Y[i] = y;
      }
    }
    return false;
  }

  // ==================== the net: which escape headings does a ball cover? ====================
  // 49 headings = 25 bits in "lo" + 24 bits in "hi". All bits set = no straight way out.
  const FULL_LO = (1 << 25) - 1, FULL_HI = (1 << 24) - 1;
  const three = f => [0, 1, 2].map(f);
  const EX = three(() => F32(NP * HF)), EY = three(() => F32(NP * HF)), PLAIN = [false, false, false];   // escape positions per enemy
  const MLO = three(() => three(() => I32(360))), MHI = three(() => three(() => I32(360)));             // cover per shooter, enemy, throw angle
  const SPAN = three(() => three(() => [0, -1])), FLY = three(() => F32(360));                          // useful angles; distance flown before a wall
  const FRIEND = three(() => new Uint8Array(360)), BLO = [0, 0, 0], BHI = [0, 0, 0];                    // angles that hit our own; cover of balls in flight
  const ALO = I32(ND * (ND + 1)), AHI = I32(ND * (ND + 1));                                             // ready-made arcs: [start][length]
  for (let st = 0; st < ND; st++) for (let len = 1; len <= ND; len++) {
    let lo = ALO[st * (ND + 1) + len - 1], hi = AHI[st * (ND + 1) + len - 1]; const p = (st + len - 1) % ND + 1;
    if (p < 25) lo |= 1 << p; else hi |= 1 << (p - 25);
    ALO[st * (ND + 1) + len] = lo; AHI[st * (ND + 1) + len] = hi;
  }
  let mlo = 0, mhi = 0;                          // cover being collected

  // adds the headings of enemy t that are hit by a ball at bx, by on tick f (rr = sum of both radii)
  function cover(t, bx, by, f, rr) {
    const X = EX[t], Y = EY[t];
    if (PLAIN[t]) {                              // open ice: the headings hit form one arc
      const qx = bx - X[0], qy = by - Y[0], d2 = qx * qx + qy * qy, rho = STEP * f, far = rho + rr;
      if (d2 >= far * far) return;
      const d = sqrt(d2);
      if (d < rr) mlo |= 1;
      if (d + rho < rr) { mlo = FULL_LO; mhi = FULL_HI; return; }
      if (d <= rho - rr) return;
      const ca = (rho * rho + d2 - rr * rr) / (2 * rho * d);
      const hw = acos(ca < -1 ? -1 : ca > 1 ? 1 : ca) * (ND / (2 * PI)), c = atan2(qy, qx) * (ND / (2 * PI));
      const a = ceil(c - hw), n = floor(c + hw) - a + 1;
      if (n <= 0) return;
      const i = (((a % ND) + ND) % ND) * (ND + 1) + (n > ND ? ND : n);
      mlo |= ALO[i]; mhi |= AHI[i]; return;
    }
    const r2 = rr * rr;
    for (let p = 0, i = f; p < NP; p++, i += HF) {
      const dx = X[i] - bx, dy = Y[i] - by;
      if (dx * dx + dy * dy < r2) { if (p < 25) mlo |= 1 << p; else mhi |= 1 << (p - 25); }
    }
  }

  // flies one ball from x, y along (c, n), collects its cover, returns how far it gets before a wall
  function ray(x, y, c, n, sp, br, rr, t, f0, kMax, sx, sy, fr) {
    mlo = 0; mhi = 0;
    for (let k = 1; k <= kMax; k++) {
      const f = (k - 1) >> 1, dist = 22 + sp * k, bx = x + c * dist, by = y + n * dist;
      if (f >= f0) { const qx = bx - sx, qy = by - sy, lim = rr + STEP * f + 1; if (qx * qx + qy * qy < lim * lim) cover(t, bx, by, f, rr); }
      if (fr[f].length && wallHit(bx, by, br, fr[f])) return dist;
      if (sp * k > RANGE) break;
    }
    return 1e9;
  }

  function coverMap(u, t, fr) {                  // cover of every useful throw angle (1 degree apart) of shooter u against enemy t
    const lo = MLO[u.id][t], hi = MHI[u.id][t]; lo.fill(0); hi.fill(0);
    const sp = u.big ? 340 / 60 : 7, br = u.big ? 12 : 6, rr = UR + br, sx = EX[t][0], sy = EY[t][0], d = hypot(sx - u.x, sy - u.y);
    const fMax = min(HF - 1, ceil((d + 6) / (2 * sp - STEP))), f0 = max(0, floor((d - 22 - rr - STEP) / (2 * sp + STEP)) - 1);
    const a = atan2(sy - u.y, sx - u.x) * 180 / PI;
    const half = d <= rr + 20 ? 60 : min(75, asin(min(1, (rr + min(STEP * fMax, d * 0.42)) / d)) * 180 / PI + 1);
    const i0 = floor(a - half), i1 = ceil(a + half);
    SPAN[u.id][t][0] = i0; SPAN[u.id][t][1] = i1;
    for (let i = i0; i <= i1; i++) {
      const id = deg360(i); FLY[u.id][id] = ray(u.x, u.y, CA[id], SA[id], sp, br, rr, t, f0, 2 * fMax + 2, sx, sy, fr);
      lo[id] = mlo; hi[id] = mhi;
    }
  }

  function friendMap(u, us) {                    // throw angles that would hit a teammate
    const ff = FRIEND[u.id], br = u.big ? 12 : 6; ff.fill(0);
    for (const a of us) {
      if (a === u) continue;
      const rx = a.x - u.x, ry = a.y - u.y;
      for (let i = 0; i < 360; i++) {
        const al = rx * CA[i] + ry * SA[i]; if (al < -6) continue;
        if (abs(rx * SA[i] - ry * CA[i]) < UR + br + 4 + min(18, max(0, al - 30) / 14 * STEP * 0.6)) ff[i] = 1;
      }
    }
  }
  // An aim "a" means a + 0.5 degrees; with the +-4 degree error the ball flies at a-3 .. a+4, all equally likely.
  function safeAim(id, a) { const ff = FRIEND[id]; for (let i = a - 4; i <= a + 5; i++) if (ff[deg360(i)]) return false; return true; }

  // covers of all error combinations of the given shooters (except number "skip"), sampled every dz degrees
  const ULO = I32(512), UHI = I32(512), SC = F64(420);
  function combine(list, aims, t, skip, z0, dz) {
    let n = 1; const cnt = 8 / dz; ULO[0] = BLO[t]; UHI[0] = BHI[t];
    for (let q = 0; q < list.length; q++) {
      if (q === skip) continue;
      const lo = MLO[list[q]][t], hi = MHI[list[q]][t], a = aims[q];
      for (let k = n - 1; k >= 0; k--) {
        const l0 = ULO[k], h0 = UHI[k];
        for (let z = 0; z < cnt; z++) { const id = deg360(a - 3 + z0 + z * dz); ULO[k * cnt + z] = l0 | lo[id]; UHI[k * cnt + z] = h0 | hi[id]; }
      }
      n *= cnt;
    }
    return n;
  }
  function trapChance(list, aims, t) {           // share of error combinations that leave no straight way out
    const n = combine(list, aims, t, -1, 0, 1); let c = 0;
    for (let k = 0; k < n; k++) if (ULO[k] === FULL_LO && UHI[k] === FULL_HI) c++;
    return c / n;
  }
  const bits = v => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
  function worth(lo, hi) {                       // full net = 1, a net with holes is worth a little so the search has a slope to climb
    const a = FULL_LO & ~lo, b = FULL_HI & ~hi;
    if ((a | b) === 0) return 1;
    const c = 1 - (bits(a) + bits(b)) / NP;
    return P.partial * c * c * c;
  }

  // improves one aim at a time while the others stay fixed; every angle of a shooter is scored in one pass
  function climb(list, aims, t) {
    let best = -1;
    for (let sweep = 0; sweep < 3; sweep++) {
      let changed = false;
      for (let q = 0; q < list.length; q++) {
        const id0 = list[q], n = combine(list, aims, t, q, sweep & 1, 2), lo = MLO[id0][t], hi = MHI[id0][t], i0 = SPAN[id0][t][0], i1 = SPAN[id0][t][1];
        let v0 = 0; for (let k = 0; k < n; k++) v0 += worth(ULO[k], UHI[k]); v0 /= n;
        const base = i0 - 8, len = i1 - i0 + 17;
        for (let i = 0; i < len; i++) {
          const id = deg360(base + i), a = lo[id], b = hi[id];
          if (!(a | b)) { SC[i] = v0; continue; }
          let v = 0; for (let k = 0; k < n; k++) v += worth(ULO[k] | a, UHI[k] | b);
          SC[i] = v / n;
        }
        let bj = aims[q], bv = -1;
        for (let j = 3; j + 4 < len; j++) {
          let v = 0; for (let z = -3; z <= 4; z++) v += SC[j + z];
          v /= 8;
          if (v > bv + 1e-9 && safeAim(id0, base + j)) { bv = v; bj = base + j; }
        }
        if (bv < 0) continue;
        if (bj !== aims[q]) { aims[q] = bj; changed = true; }
        best = bv;
      }
      if (!changed) break;
    }
    return best;
  }

  // ==================== the forecast: play the volley out before throwing it ====================
  const NS = 40, ERR = F64(NS * 3);              // evenly spread throw errors in degrees
  const spread = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = floor(i / b); } return r; };
  for (let i = 0; i < NS; i++) { ERR[i * 3] = spread(i + 1, 2) * 8 - 4; ERR[i * 3 + 1] = spread(i + 1, 3) * 8 - 4; ERR[i * 3 + 2] = spread(i + 1, 5) * 8 - 4; }
  // balls of the forecast: position, velocity per tick, hit radius, damage (0 = gone), distance flown, speed, distance limit
  const QX = F64(12), QY = F64(12), VX = F64(12), VY = F64(12), QR = F64(12), QD = F64(12), QT = F64(12), QS = F64(12), QL = F64(12), POS = F64(2);
  let nb = 0;

  function dodge(x, y, first) {                  // the target's choice on this tick: fewest hits, then the widest miss
    let bc = 1e18, bp = first;
    for (let j = -1; j < NP; j++) {              // last tick's heading first: it is usually still the best
      const p = j < 0 ? first : j; if (j === first) continue;
      const ux = DX[p] * STEP, uy = DY[p] * STEP; let c = 0;
      for (let i = 0; i < nb; i++) {
        if (QD[i] === 0) continue;
        const rx = QX[i] - x - ux * 0.25, ry = QY[i] - y - uy * 0.25, wx = VX[i] - ux, wy = VY[i] - uy, dot = rx * wx + ry * wy;
        if (dot >= 0) continue;
        const t = -dot / (wx * wx + wy * wy), mx = rx + wx * t, my = ry + wy * t, m2 = mx * mx + my * my, lim = QR[i] + 11;
        if (m2 >= lim * lim) continue;
        const g = sqrt(m2) - QR[i];
        c += g < 0 ? (28000 - g * 150) * QD[i] : 4.8 * (11 - g) * (11 - g) * QD[i];
        if (c >= bc) break;
      }
      if (c < bc) { bc = c; bp = p; if (c === 0) break; }
    }
    return bp;
  }
  function fly(x, y) {                           // one tick of flight: damage dealt to a unit at x, y, or -1 when everything has passed
    let dmg = 0, live = 0;
    for (let i = 0; i < nb; i++) {
      if (QD[i] === 0) continue;
      for (let k = 0; k < 2; k++) {
        QX[i] += VX[i] / 2; QY[i] += VY[i] / 2; QT[i] += QS[i] / 2;
        const dx = QX[i] - x, dy = QY[i] - y;
        if (dx * dx + dy * dy < QR[i] * QR[i]) { dmg += QD[i]; QD[i] = 0; break; }
        if (QT[i] >= QL[i]) { QD[i] = 0; break; }
      }
      if (QD[i] !== 0 && (QX[i] - x) * VX[i] + (QY[i] - y) * VY[i] < 0) live++;
    }
    return dmg > 0 ? dmg : live ? 0 : -1;
  }
  function walk(x, y, p, ws) {                   // one step of a unit, result in POS
    x += DX[p] * STEP; y += DY[p] * STEP;
    for (let q = 0; q < ws.length; q++) { push(x, y, UR, ws[q]); x = ox; y = oy; }
    POS[0] = x < UR ? UR : x > W - UR ? W - UR : x; POS[1] = y < UR ? UR : y > H - UR ? H - UR : y;
  }
  function netCloses(list, aims, t, n) {         // does error sample n leave the target without a straight way out?
    let lo = BLO[t], hi = BHI[t];
    for (let i = 0; i < list.length; i++) { const id = deg360(round(aims[i] + 0.5 + ERR[n * 3 + i])); lo |= MLO[list[i]][t][id]; hi |= MHI[list[i]][t][id]; }
    return lo === FULL_LO && hi === FULL_HI;
  }
  function launch(s, list, aims, n, mine) {      // puts the volley with error sample n (and our balls already flying) into the air
    nb = 0;
    for (let i = 0; i < list.length; i++) {
      const u = s.me[list[i]], deg = aims[i] + 0.5 + ERR[n * 3 + i], a = deg * PI / 180, c = cos(a), q = sin(a), v = u.big ? 340 / 30 : 14;
      QX[nb] = u.x + c * (22 + v); QY[nb] = u.y + q * (22 + v); VX[nb] = c * v; VY[nb] = q * v; QR[nb] = u.big ? 30 : 24; QD[nb] = u.big ? 2 : 1;
      QT[nb] = 22 + v; QS[nb] = v; QL[nb] = FLY[list[i]][deg360(round(deg))] || 1e9; nb++;
    }
    for (const b of mine) if (nb < 12) {
      QX[nb] = b.x + b.vx * DT; QY[nb] = b.y + b.vy * DT; VX[nb] = b.vx * DT; VY[nb] = b.vy * DT; QR[nb] = b.big ? 30 : 24; QD[nb] = b.big ? 2 : 1;
      QT[nb] = 0; QS[nb] = 0; QL[nb] = 1e9; nb++;
    }
  }
  function forecast(s, list, aims, e, fr, mine) { // expected damage to enemy e
    const X0 = EX[e.id][0], Y0 = EY[e.id][0]; let total = 0, lastF = 0;
    const near = fr[0].some(q => X0 > q[0] - 90 && X0 < q[2] + 90 && Y0 > q[1] - 90 && Y0 < q[3] + 90);
    for (let i = 0; i < list.length; i++) { const u = s.me[list[i]], v = u.big ? 340 / 30 : 14; lastF = max(lastF, ceil((hypot(X0 - u.x, Y0 - u.y) + 20) / (v - 2))); }
    for (let n = 0; n < NS; n++) {
      if (!netCloses(list, aims, e.id, n)) continue;  // a straight way out exists, a good dodger takes it
      launch(s, list, aims, n, mine);
      let x = X0, y = Y0, dmg = 0, p = 0;
      for (let f = 1; f <= lastF; f++) {
        p = dodge(x, y, p);
        walk(x, y, p, near ? fr[f < HF ? f : HF - 1] : NONE); x = POS[0]; y = POS[1];
        const d = fly(x, y);
        if (d < 0) break;
        dmg += d; if (dmg >= e.hp) break;
      }
      total += min(dmg, e.hp);
    }
    return total / NS;
  }

  // ==================== choosing the volley ====================
  const OFFS = [NONE, [[0]], [[-22, 22], [-12, 12]], [[-34, 0, 34], [-26, 0, 26]]];   // starting nets: sideways offsets at the target
  function planFire(s, m, us, them, fr, paths, thr) {
    const ready = us.filter(u => u.reload <= 0), T = [];
    if (!ready.length) return 0;
    for (const e of them) {
      if (min(...ready.map(u => hypot(u.x - e.x, u.y - e.y))) > P.reach) continue;
      PLAIN[e.id] = fan(e.x, e.y, m.ev[e.id], fr, EX[e.id], EY[e.id], HF);
      mlo = 0; mhi = 0;
      for (const b of paths) if (b.mine) for (let k = 0; k < b.n; k++) cover(e.id, b.xs[k], b.ys[k], k >> 1, b.r);
      BLO[e.id] = mlo; BHI[e.id] = mhi;
      T.push(e);
    }
    if (!T.length) return 0;
    for (const u of ready) { friendMap(u, us); for (const e of T) coverMap(u, e.id, fr); }

    const prize = e => 1 + (e.hp <= 1 ? P.finish : e.hp === 2 ? P.hurt : 0) + (e.big ? 0.3 : 0);
    const total = (list, aims) => { let v = 0; for (const e of T) v += prize(e) * trapChance(list, aims, e.id); return v; };
    const cands = [];
    for (const e of T) {
      const sh = ready.filter(u => hypot(u.x - e.x, u.y - e.y) < P.reach);
      if (!sh.length) continue;
      const ax = e.x - sh.reduce((a, u) => a + u.x, 0) / sh.length, ay = e.y - sh.reduce((a, u) => a + u.y, 0) / sh.length, al = hypot(ax, ay) || 1;
      const px = -ay / al, py = ax / al, tx = EX[e.id][0], ty = EY[e.id][0];
      sh.sort((a, b) => (a.x * px + a.y * py) - (b.x * px + b.y * py));    // left shooter takes the left side: lines do not cross
      const list = sh.map(u => u.id);
      for (const o of OFFS[sh.length]) {
        const aims = sh.map((u, i) => round(atan2(ty + py * o[i] - u.y, tx + px * o[i] - u.x) * 180 / PI - 0.5));
        if (climb(list, aims, e.id) <= 0) continue;
        let L = list.slice(), A = aims.slice(), v = total(L, A);
        for (let q = 0; L.length > 1 && q < L.length;) {                   // keep balls that add nothing in the hand
          const l2 = L.filter((_, i) => i !== q), a2 = A.filter((_, i) => i !== q), v2 = total(l2, a2);
          if (v2 >= v - P.ballPrice) { L = l2; A = a2; v = v2; } else q++;
        }
        if (L.every((id, i) => safeAim(id, A[i]))) cands.push({ L, A, v, net: v - P.ballPrice * L.length, e });
      }
    }

    const waiting = us.some(u => u.reload > 0 && u.reload <= P.waitTicks * DT), ease = 1 - P.rushNeed * m.rush;
    const mine = m.balls.filter(b => b.mine);
    let best = null, bestScore = 0;
    cands.sort((a, b) => b.net - a.net);
    for (let i = 0; i < cands.length && i < P.tries; i++) {
      const c = cands[i]; if (c.v < P.trapMin * ease) break;
      c.hit = forecast(s, c.L, c.A, c.e, fr, mine);
      let value = prize(c.e) * c.hit;
      for (const e of T) if (e !== c.e) value += P.bystander * prize(e) * trapChance(c.L, c.A, e.id);
      const score = value - P.ballPrice2 * c.L.length;
      if (value >= ease * (waiting ? P.needWait : P.need[c.L.length]) && (!best || score > bestScore)) { best = c; bestScore = score; }
    }
    if (!best) return 0;
    best.L.forEach((id, i) => { const a = (best.A[i] + 0.5) * PI / 180, u = s.me[id]; thr[id] = [u.x + cos(a) * 300, u.y + sin(a) * 300]; });
    return best.hit;
  }

  // nobody to trap right now: knock out the wall that hides the enemy
  function demolish(s, us, them, fr, thr) {
    const ws = fr[0]; if (!ws.length || s.t > P.demoEnd) return;
    const ready = us.filter(u => u.reload <= 0 && !u.big && !thr[u.id]);
    if (!ready.length) return;
    for (const u of us) for (const e of them) if (hypot(u.x - e.x, u.y - e.y) < P.demoSafe && blocker(u.x, u.y, e.x, e.y, ws, 8) < 0) return;
    const sees = (u, x, y, r) => { const i = blocker(u.x, u.y, x, y, ws, 7); return i >= 0 && abs(ws[i][0] - r[0]) < 2 && abs(ws[i][1] - r[1]) < 2; };
    let top = -1, bw = null, br = null;
    for (const w of s.walls) {
      if (min(w.w, w.h) < 12) continue;
      const r = Float64Array.of(w.x, w.y, w.x + w.w, w.y + w.h), one = [r], cx = w.x + w.w / 2, cy = w.y + w.h / 2;
      let sc = 0, can = 0;
      for (const u of us) for (const e of them) if (blocker(u.x, u.y, e.x, e.y, one, 6) >= 0) sc += 1;
      for (const u of ready) if (hypot(cx - u.x, cy - u.y) < 560 && sees(u, cx, cy, r)) can++;
      if (!can) continue;
      sc += (6 - w.hp) * P.demoHp + can * 0.7 - abs(cx - 600) * P.demoMid - abs(cy - 350) * 0.004;
      if (sc > top) { top = sc; bw = w; br = r; }
    }
    if (!bw) return;
    let left = bw.hp; const cx = bw.x + bw.w / 2, cy = bw.y + bw.h / 2;
    for (const u of ready) {
      if (left <= 0) break;
      const ty = clamp(u.y, cy - bw.h * 0.25, cy + bw.h * 0.25), tx = clamp(u.x, cx - bw.w * 0.25, cx + bw.w * 0.25);
      if (!sees(u, tx, ty, br)) continue;
      friendMap(u, us);
      if (!safeAim(u.id, round(atan2(ty - u.y, tx - u.x) * 180 / PI - 0.5))) continue;
      thr[u.id] = [tx, ty]; left--;
    }
  }

  // ==================== dodging ====================
  const UX = F32(NP * HF), UY = F32(NP * HF);    // straight paths of the unit that is moving now
  const LX = F64(HF), LY = F64(HF), SWITCH = [2, 4, 6, 9, 13];
  let lastHits = 0;                              // damage left on the best path found

  // no straight way out: first heading of a path "p for a few ticks, then q" that hurts less than bestHit, or -1
  function twoLeg(u, L, last, fr, plain, bestHit, goal) {
    let bh = bestHit, bc = 1e18, res = -1; const nl = L.length, dead = L.map(() => false);
    const ws = plain ? NONE : fr[0].filter(w => u.x > w[0] - 110 && u.x < w[2] + 110 && u.y > w[1] - 110 && u.y < w[3] + 110);
    for (let p = 0; p < NP; p += (p ? 2 : 1)) {
      let pre = 0, done = 0;
      for (let z = 0; z < nl; z++) dead[z] = false;
      for (let si = 0; si < 5; si++) {
        const sw = SWITCH[si]; if (sw > last) break;
        for (let z = 0; z < nl; z++) {           // hits on the first leg
          if (dead[z]) continue; const b = L[z].b, ks = L[z].ks, r2 = b.r * b.r;
          for (let j = 0; j < ks.length; j++) {
            const f = ks[j] >> 1; if (f < done) continue; if (f >= sw) break;
            const dx = UX[p * HF + f] - b.xs[ks[j]], dy = UY[p * HF + f] - b.ys[ks[j]]; if (dx * dx + dy * dy < r2) { dead[z] = true; pre += b.dmg; break; }
          }
        }
        done = sw; if (pre > bh || (pre === bh && bh === bestHit)) break;
        const x1 = UX[p * HF + sw - 1], y1 = UY[p * HF + sw - 1];
        for (let q = 0; q < NP; q += (q ? 3 : 1)) {
          if (p === q) continue;
          const ux = DX[q] * STEP, uy = DY[q] * STEP; let x = x1, y = y1, hit = pre;
          for (let f = sw; f <= last; f++) {
            x += ux; y += uy;
            for (let i = 0; i < ws.length; i++) { const w = ws[i]; if (x > w[0] - UR && x < w[2] + UR && y > w[1] - UR && y < w[3] + UR) { push(x, y, UR, w); x = ox; y = oy; } }
            x = x < UR ? UR : x > W - UR ? W - UR : x; y = y < UR ? UR : y > H - UR ? H - UR : y; LX[f] = x; LY[f] = y;
          }
          for (let z = 0; z < nl && hit <= bh; z++) {
            if (dead[z]) continue; const b = L[z].b, ks = L[z].ks, r2 = b.r * b.r;
            for (let j = ks.length - 1; j >= 0; j--) {
              const f = ks[j] >> 1; if (f < sw) break;
              const dx = LX[f] - b.xs[ks[j]], dy = LY[f] - b.ys[ks[j]]; if (dx * dx + dy * dy < r2) { hit += b.dmg; break; }
            }
          }
          if (hit < bh || (hit === bh && hit < bestHit && goal[p] < bc)) { bh = hit; bc = goal[p]; res = p; }
        }
      }
    }
    lastHits = bh; return res;
  }

  // Last resort: flood every position the unit can reach, tick by tick, and keep the ones no ball touches.
  // Returns the first heading of a path that survives, or -1 when the trap is real.
  const FG = 64, FS = 2.9, FN = 7000, FXX = F64(FN), FYY = F64(FN), SEEN = I32(FG * FG), FIRST = new Int16Array(FN);
  let stamp = 0;
  function flood(u, L, last, fr) {
    const reach = STEP * (last + 1) + UR + 4, near = fr[0].some(w => u.x > w[0] - reach && u.x < w[2] + reach && u.y > w[1] - reach && u.y < w[3] + reach);
    let a = 0, b = 1; FXX[0] = u.x; FYY[0] = u.y; FIRST[0] = -1;       // a..b = frontier
    for (let f = 0; f <= last; f++) {
      stamp++; const ws = near ? fr[f] : NONE; let n = 0;
      for (const t of L) for (const k of t.ks) if (k >> 1 === f && n < 12) { QX[n] = t.b.xs[k]; QY[n] = t.b.ys[k]; QR[n] = (t.b.r + 0.2) * (t.b.r + 0.2); n++; }
      if (b > FN - 2600) { for (let i = a; i < b; i++) { FXX[i - a] = FXX[i]; FYY[i - a] = FYY[i]; FIRST[i - a] = FIRST[i]; } b -= a; a = 0; }
      let e = b;
      for (let i = a; i < b; i++) for (let p = 0; p < NP; p += (p ? 2 : 1)) {
        let x = FXX[i] + DX[p] * STEP, y = FYY[i] + DY[p] * STEP;
        for (let q = 0; q < ws.length; q++) { const w = ws[q]; if (x > w[0] - UR && x < w[2] + UR && y > w[1] - UR && y < w[3] + UR) { push(x, y, UR, w); x = ox; y = oy; } }
        x = x < UR ? UR : x > W - UR ? W - UR : x; y = y < UR ? UR : y > H - UR ? H - UR : y;
        const gx = floor((x - u.x) / FS) + 32, gy = floor((y - u.y) / FS) + 32; if (gx < 0 || gy < 0 || gx >= FG || gy >= FG) continue;
        const key = gy * FG + gx; if (SEEN[key] === stamp) continue;
        let bad = false; for (let q = 0; q < n; q++) { const dx = x - QX[q], dy = y - QY[q]; if (dx * dx + dy * dy < QR[q]) { bad = true; break; } }
        if (bad || e >= FN) continue;
        SEEN[key] = stamp; FXX[e] = x; FYY[e] = y; FIRST[e] = f === 0 ? p : FIRST[i]; e++;
      }
      if (e === b) return -1;
      a = b; b = e;
    }
    return FIRST[a];
  }

  // ==================== where to go ====================
  function movePlan(s, m, us, them, fr, paths, cmds) {
    const zh = max(60, 600 - max(0, s.t + 1 - 25) * 21.6), zx0 = 600 - zh, zx1 = 600 + zh, narrow = zh < 160;   // safe band one second from now
    let gift = s.gift, runner = -1, minD = 1e9, loaded = 0;
    if (!gift) for (const g of [15, 35]) if (s.t >= g - P.giftLead && s.t < g) {                                   // be near the gift when it lands
      gift = { x: 600, y: 350, soon: true };
      const k = meltK(g); for (const w of m.walls) if (abs(w.cx - 600) < w.w * k / 2 + 16 && abs(w.cy - 350) < w.h * k / 2 + 16) gift.y = 40;
    }
    if (gift) {
      let bd = 1e9; for (const u of us) { if (u.big) continue; const d = hypot(u.x - gift.x, u.y - gift.y); if (d < bd) { bd = d; runner = u.id; } }
      if (!gift.soon && min(...them.map(e => hypot(e.x - gift.x, e.y - gift.y))) < bd - 20) runner = -1;
    }
    for (const u of us) for (const e of them) minD = min(minD, hypot(u.x - e.x, u.y - e.y));
    for (const e of them) if (m.clock[e.id] <= P.loadedTicks) loaded++;
    const closer = (us.length < 3 ? P.fewer : 0) + P.rushDist * m.rush, dLoaded = P.loaded[max(1, loaded)] - closer, dReload = P.reloading[them.length] - closer;
    const base = max(loaded ? dLoaded : 0, loaded < them.length ? dReload : 0), rally = s.t < P.rallyT && minD > 330;
    const topHp = max(...us.map(u => u.hp)), la = P.lookAhead - 1;

    // balls that can reach each unit; the one hit soonest chooses its path first
    const order = us.map(u => {
      const L = []; let first = 99, last = 0;
      for (const b of paths) {
        const ks = [];
        for (let k = 0; k < b.n; k++) { const r = b.r + STEP * ((k >> 1) + 1) + 12, dx = b.xs[k] - u.x, dy = b.ys[k] - u.y; if (dx * dx + dy * dy < r * r) ks.push(k); }
        if (ks.length) { L.push({ b, ks }); first = min(first, ks[0] >> 1); last = max(last, ks[ks.length - 1] >> 1); }
      }
      return { u, L, first, last };
    }).sort((a, b) => a.first - b.first);

    const planned = [];
    for (const { u, L, last } of order) {
      const plain = fan(u.x, u.y, null, fr, UX, UY, min(HF, max(P.lookAhead, 10, last + 1)));
      const back = (topHp - u.hp) * P.wounded, want = (u.reload <= 0.27 ? base - P.stepIn : base) + back, prev = m.last[u.id];
      const goal = F64(NP); let bestC = 1e18, bestP = 0, bestHit = 9;
      for (let p = 0; p < NP; p++) {
        const fx = UX[p * HF + la], fy = UY[p * HF + la]; let c = 0, dm = 1e9;
        for (const e of them) {
          const ex = e.x + m.ev[e.id][0] * P.lead, ey = e.y + m.ev[e.id][1] * P.lead, d = hypot(fx - ex, fy - ey);
          const safe = (m.clock[e.id] <= P.loadedTicks ? dLoaded : dReload) + back, hidden = fr[0].length && blocker(ex, ey, fx, fy, fr[0], 4) >= 0;
          if (d < safe) c += P.tooClose * (hidden ? P.cover : 1) * (safe - d);
          const g = hidden ? walkDist(fx, fy, ex, ey, fr[0]) + P.noSight : d;
          if (g < dm) dm = g;
        }
        if (rally) c += walkDist(fx, fy, P.rallyX, 350 + (u.id - 1) * P.sepMin, fr[0]);
        else if (dm > want) c += P.tooFar * (dm - want);
        for (const a of us) if (a !== u) {
          const d = hypot(fx - a.x, fy - a.y);
          if (d < P.sepMin) c += P.sep * (P.sepMin - d); else if (d > P.sepMax) c += P.sep * (d - P.sepMax);
        }
        const xe = min(fx - zx0, zx1 - fx), ye = min(fy, H - fy), ey = gift && runner === u.id && gift.y < 100 ? 20 : P.edgeY;
        if (!narrow) { if (xe < P.edgeX) c += P.edge * (P.edgeX - xe); } else if (xe < 25) c += 4 * (25 - xe);
        if (ye < ey) c += P.edge * (ey - ye);
        if (xe < 0) c += (m.out[u.id] > 1 ? 30 : 5) * -xe;                   // a short step into the blizzard is free, two seconds are not
        for (const w of fr[0]) { const d = hypot(fx - clamp(fx, w[0], w[2]), fy - clamp(fy, w[1], w[3])); if (d < P.wallPad) c += P.wall * (P.wallPad - d); }
        if (gift && runner === u.id) c += P.gift * hypot(fx - gift.x, fy - gift.y) * (gift.soon ? 0.6 : 1.6);
        if (p) c -= P.keepHeading * (prev ? DX[p] * DX[prev] + DY[p] * DY[prev] : 0);
        goal[p] = c;
        let hit = 0, near = 0, bump = 0;                                     // exact collisions along this path
        for (const t of L) {
          let g = 1e9;
          for (const k of t.ks) { const i = p * HF + (k >> 1), dx = UX[i] - t.b.xs[k], dy = UY[i] - t.b.ys[k], d = sqrt(dx * dx + dy * dy) - t.b.r; if (d < g) { g = d; if (g < 0) break; } }
          if (g < 0) hit += t.b.dmg; else if (g < 7) near += (7 - g) * (7 - g) * 2;
        }
        for (const q of planned) for (let f = 0; f < 10; f++) { const dx = UX[p * HF + f] - q.x[f], dy = UY[p * HF + f] - q.y[f]; if (dx * dx + dy * dy < 1369) { bump = 400; break; } }
        c += hit * 1e5 + near + bump;
        if (c < bestC) { bestC = c; bestP = p; bestHit = hit; }
      }
      if (bestHit > 0) {
        const p2 = twoLeg(u, L, last, fr, plain, bestHit, goal); if (p2 >= 0) bestP = p2;
        if (lastHits > 0 && last < 22) { const p3 = flood(u, L, last, fr); if (p3 >= 0) bestP = p3; }
      }
      cmds[u.id].move = [DX[bestP], DY[bestP]]; m.last[u.id] = bestP;
      const px = [], py = []; for (let f = 0; f < 10; f++) { px.push(UX[bestP * HF + f]); py.push(UY[bestP * HF + f]); }
      planned.push({ x: px, y: py });
    }
  }

  // ==================== a few words for the hall, three lines a round at most ====================
  const OPENING = ['', 'Nice walls. Watch this.', 'New side, same net.', 'Mind the gap. There is none.', 'Again? Fine.', 'One round. No way out.'];
  const CLOSING = ['Last one. Close in!', 'Nowhere to run.', 'One hat left.'];
  function talk(s, m, us, them, cmds, sure) {
    let line = '', who = us[0], bd = 1e9;
    if (m.tick === 12) line = s.myWins >= 2 ? 'Match point.' : OPENING[s.round] || '';
    else if (them.length === 1 && !m.closed) { m.closed = true; line = CLOSING[s.round % 3]; }
    else if (sure >= 0.75 && them.length > 1 && !m.mate) { m.mate = true; line = 'Checkmate.'; }
    if (!line) return;
    for (const u of us) for (const e of them) { const d = hypot(u.x - e.x, u.y - e.y); if (d < bd) { bd = d; who = u; } }   // the front man speaks
    cmds[who.id].say = line;
  }

  function think(s, m) {
    const cmds = s.me.map(() => ({ move: [0, 0] })), balls = track(s, m);
    const us = s.me.filter(u => u.alive), them = s.enemies.filter(e => e.alive);
    if (!us.length || !them.length) return cmds;
    const fr = wallFrames(s, m), paths = balls.map(b => ballPath(b, fr)), thr = {};
    const sure = planFire(s, m, us, them, fr, paths, thr);
    demolish(s, us, them, fr, thr);
    for (const id in thr) cmds[id].throw = thr[id];
    movePlan(s, m, us, them, fr, paths, cmds);
    talk(s, m, us, them, cmds, sure);
    return cmds;
  }

  // Rehearse on made-up skirmishes while the file loads (about 0.4 s): the first real volley then plays without a stutter.
  for (let g = 0; g < 4; g++) {
    const mem = {}, unit = (id, x, y, hp, big) => ({ id, x: x + 0.37, y: y + 0.21, hp, alive: true, reload: 0, big });
    const wall = (x, y, w, h) => ({ x: x + 0.5, y: y + 0.5, w: w - 1, h: h - 1, hp: 6 });
    const walls = g === 0 ? [wall(450, 300, 40, 100), wall(583, 90, 34, 90)] : g === 1 ? [] : [wall(380, 200, 34, 60), wall(650, 420, 40, 60)];
    for (let i = 0; i < 22; i++) {
      const x0 = g === 0 ? 180 : 430, shot = (k, mine) => ({ x: (mine ? 480 + 14 * (i % 9) : 600 - 14 * (i % 11)) + 0.4, y: 300.3 + 50 * k, vx: mine ? 419.9 : -419.9, vy: 0.5, mine, big: k === 1 && i > 10 });
      think({ t: (i & 1 ? 6 : 12) + g * 4 + i / 30, round: 1, myWins: 0, enemyWins: 0, me: [0, 1, 2].map(k => unit(k, x0 + 2 * i, 300 + 52 * k, 3, g === 3 && k === 1)),
        enemies: [0, 1, 2].map(k => unit(k, 625 - i, 290 + 52 * k + 8 * sin(i * 0.4), 3 - k, false)),
        balls: g < 2 ? [] : [shot(0, false), shot(1, false), shot(2, false)].concat(i % 3 ? [shot(1, true)] : []),
        walls, gift: g === 1 ? { x: 600, y: 350 } : null, zone: { x0: 0, x1: 1200, closesAt: 25 } }, mem);
    }
  }

  registerBot({
    name: 'Snow Way Out',
    plan: 'Smash the walls, close in as a pack, throw only nets that leave no escape.',
    think
  });
})();
