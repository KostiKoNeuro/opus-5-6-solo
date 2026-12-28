// "Absolute Zero" — Snowball Arena Bot
// Tactics: cohesive tight open-ice phalanx that rallies safely, orbits away from walls
// and corners, rotates wounded teammates back, steals safe gifts, dodges with exact
// 30 Hz wall-thaw & teammate-collision simulation, and deletes targets with exact
// probabilistic 3-ball walls (including deterministic in-flight follow-up checkmates).
(() => {
  'use strict';
  const { sqrt, abs, cos, sin, atan2, min, max, PI, hypot } = Math;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (ax, ay, bx, by) => hypot(ax - bx, ay - by);
  const TAU = PI * 2;
  const SPREAD_TAN = Math.tan(4 * PI / 180);

  // Sampled heading rings: movement (stay + 48), escape minimax (stay + 24), phalanx orbit (36)
  const MOVE_DIRS = [[0, 0]];
  for (let i = 0; i < 48; i++) {
    const a = (i * TAU) / 48;
    MOVE_DIRS.push([cos(a), sin(a)]);
  }
  const ESC_DIRS = [[0, 0]];
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24;
    ESC_DIRS.push([cos(a), sin(a)]);
  }
  const PHALANX_DIRS = [];
  for (let i = 0; i < 36; i++) {
    const a = (i * TAU) / 36;
    PHALANX_DIRS.push([cos(a), sin(a)]);
  }

  // Segment vs padded rect entry fraction in [0, 1], or 2 if clear
  function segEntry(ax, ay, bx, by, w, r) {
    const dx = bx - ax, dy = by - ay;
    const x0 = w.x - r - ax, x1 = x0 + w.w + 2 * r;
    const y0 = w.y - r - ay, y1 = y0 + w.h + 2 * r;
    let lo = 0, hi = 1;
    if (dx > 0) { lo = max(lo, x0 / dx); hi = min(hi, x1 / dx); }
    else if (dx < 0) { lo = max(lo, x1 / dx); hi = min(hi, x0 / dx); }
    else if (x0 > 0 || x1 < 0) return 2;
    if (dy > 0) { lo = max(lo, y0 / dy); hi = min(hi, y1 / dy); }
    else if (dy < 0) { lo = max(lo, y1 / dy); hi = min(hi, y0 / dy); }
    else if (y0 > 0 || y1 < 0) return 2;
    return lo <= hi ? lo : 2;
  }

  function clearLOS(ax, ay, bx, by, walls, r) {
    for (let i = 0; i < walls.length; i++) {
      if (segEntry(ax, ay, bx, by, walls[i], r) <= 1) return false;
    }
    return true;
  }

  function meltK(t, R) {
    if (t <= R.meltStart) return 1;
    return max(0, 1 - (t - R.meltStart) / (R.meltEnd - R.meltStart));
  }

  function pushFlat(pt, r, x0, y0, x1, y1) {
    const nx = pt[0] < x0 ? x0 : (pt[0] > x1 ? x1 : pt[0]);
    const ny = pt[1] < y0 ? y0 : (pt[1] > y1 ? y1 : pt[1]);
    const dx = pt[0] - nx, dy = pt[1] - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return;
    if (d2 > 1e-9) {
      const d = sqrt(d2);
      const k = (r - d) / d;
      pt[0] += dx * k;
      pt[1] += dy * k;
    } else {
      const l = pt[0] - x0, rr = x1 - pt[0], t = pt[1] - y0, b = y1 - pt[1];
      const m = min(l, rr, t, b);
      if (m === l) pt[0] = x0 - r;
      else if (m === rr) pt[0] = x1 + r;
      else if (m === t) pt[1] = y0 - r;
      else pt[1] = y1 + r;
    }
  }

  function pushRect(pt, r, w) {
    pushFlat(pt, r, w.x, w.y, w.x + w.w, w.y + w.h);
  }

  function insideWall(x, y, walls, r) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (x > w.x - r && x < w.x + w.w + r && y > w.y - r && y < w.y + w.h + r) return true;
    }
    return false;
  }

  function wallDist(x, y, walls) {
    let best = 1e9;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const nx = clamp(x, w.x, w.x + w.w), ny = clamp(y, w.y, w.y + w.h);
      const d = hypot(x - nx, y - ny);
      if (d < best) best = d;
    }
    return best;
  }

  // Open escape distance behind (fx, fy) away from threat (ex, ey), capped at 72 px
  function backClearance(fx, fy, ex, ey, walls, W, H, UR, zoneX0, zoneX1) {
    const dx = fx - ex, dy = fy - ey;
    const dl = hypot(dx, dy) || 1;
    const ux = dx / dl, uy = dy / dl;
    const maxD = 72;
    const bx = fx + ux * maxD, by = fy + uy * maxD;
    let bestT = 1.0;
    if (ux > 1e-4) bestT = min(bestT, (zoneX1 - UR - fx) / (ux * maxD));
    else if (ux < -1e-4) bestT = min(bestT, (zoneX0 + UR - fx) / (ux * maxD));
    if (uy > 1e-4) bestT = min(bestT, (H - UR - fy) / (uy * maxD));
    else if (uy < -1e-4) bestT = min(bestT, (UR - fy) / (uy * maxD));
    for (let i = 0; i < walls.length; i++) {
      const t = segEntry(fx, fy, bx, by, walls[i], UR);
      if (t < bestT) bestT = t;
    }
    return max(0, bestT) * maxD;
  }

  // Precompute shrinking wall bounds for future ticks 0..maxH once per tick
  function precomputeWallFrames(walls, tNow, R, maxH) {
    const baseMelt = meltK(tNow, R);
    const frames = new Array(maxH + 1);
    for (let f = 0; f <= maxH; f++) {
      const sc = baseMelt > 0.001 ? meltK(tNow + f * R.tick, R) / baseMelt : 0;
      const list = [];
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const nw = w.w * sc, nh = w.h * sc;
        if (nw < 6 || nh < 6) continue;
        const ox = (w.w - nw) * 0.5, oy = (w.h - nh) * 0.5;
        list.push([w.x + ox, w.y + oy, w.x + ox + nw, w.y + oy + nh]);
      }
      frames[f] = list;
    }
    return frames;
  }

  function waypoint(ux, uy, gx, gy, walls, R) {
    const W = R.fieldW, H = R.fieldH, UR = R.unitRadius;
    let hit = null, bestT = 1;
    for (let i = 0; i < walls.length; i++) {
      const k = segEntry(ux, uy, gx, gy, walls[i], UR - 1);
      if (k < bestT) { bestT = k; hit = walls[i]; }
    }
    if (!hit) return [gx, gy];
    const pad = UR + 9;
    let bestCost = 1e9, out = [gx, gy];
    const xs = [clamp(hit.x - pad, UR, W - UR), clamp(hit.x + hit.w + pad, UR, W - UR)];
    const ys = [clamp(hit.y - pad, UR, H - UR), clamp(hit.y + hit.h + pad, UR, H - UR)];
    for (let xi = 0; xi < 2; xi++) {
      for (let yi = 0; yi < 2; yi++) {
        const px = xs[xi], py = ys[yi];
        if (dist(ux, uy, px, py) < 5) continue;
        let cost = dist(ux, uy, px, py) + dist(px, py, gx, gy);
        if (!clearLOS(ux, uy, px, py, walls, UR - 2)) cost += 240;
        if (!clearLOS(px, py, gx, gy, walls, UR - 2)) cost += 90;
        if (insideWall(px, py, walls, UR - 2)) cost += 400;
        if (cost < bestCost) { bestCost = cost; out = [px, py]; }
      }
    }
    return out;
  }

  function updateMemory(s, m, us, them) {
    const R = s.rules, dt = R.tick;
    if (!m.init) {
      m.init = true;
      m.tick = 0;
      m.prevE = {};
      m.velE = {};
      m.reloadE = {};
      m.stormMe = {};
      m.prevBalls = [];
      m.prevMoves = {};
      m.phalanxDir = null;
      m.rallyPoint = null;
      for (const e of s.enemies) {
        m.reloadE[e.id] = 15;
        m.velE[e.id] = [0, 0];
      }
      for (const u of s.me) m.stormMe[u.id] = 0;
    } else {
      m.tick++;
    }

    // Dynamic open-ice opening rally lane on our side of center (general for any layout)
    if (!m.rallyPoint) {
      const walls = s.walls, W = R.fieldW, H = R.fieldH;
      let bestScore = -1e9, bestY = 350, bestX = 365;
      for (let cy = 175; cy <= H - 175; cy += 25) {
        for (let cx = 310; cx <= 390; cx += 40) {
          let sc = 0;
          for (const dy of [-60, 0, 60]) {
            const wd = wallDist(cx, cy + dy, walls);
            if (wd < 42) sc -= (42 - wd) * 8;
            if (!clearLOS(cx, cy + dy, 540, cy + dy, walls, 16)) sc -= 120;
            for (const u of us) {
              if (!clearLOS(u.x, u.y, cx, cy + dy, walls, 14)) sc -= 18;
            }
          }
          sc -= abs(cy - H * 0.5) * 0.35;
          sc += cx * 0.1;
          if (!clearLOS(cx, cy, W * 0.5, cy, walls, 18)) sc -= 150;
          if (sc > bestScore) { bestScore = sc; bestX = cx; bestY = cy; }
        }
      }
      m.rallyPoint = [bestX, bestY];
    }

    // Track enemy velocities and individual reload clocks
    for (const e of s.enemies) {
      const p = m.prevE[e.id];
      if (p && e.alive) {
        const vx = (e.x - p.x) / dt, vy = (e.y - p.y) / dt;
        const old = m.velE[e.id] || [0, 0];
        m.velE[e.id] = [vx * 0.65 + old[0] * 0.35, vy * 0.65 + old[1] * 0.35];
        e.vx = vx; e.vy = vy;
        e.svx = m.velE[e.id][0]; e.svy = m.velE[e.id][1];
      } else {
        m.velE[e.id] = [0, 0];
        e.vx = 0; e.vy = 0; e.svx = 0; e.svy = 0;
      }
      m.prevE[e.id] = { x: e.x, y: e.y };
      m.reloadE[e.id] = max(0, (m.reloadE[e.id] || 0) - 1);
    }

    // Track our blizzard exposure timers (2.0 s grace before damage)
    for (const u of s.me) {
      if (!u.alive) continue;
      if (u.x < s.zone.x0 || u.x > s.zone.x1) m.stormMe[u.id] = (m.stormMe[u.id] || 0) + dt;
      else m.stormMe[u.id] = 0;
    }

    // Match balls across ticks for exact distance-traveled and thrower reload inference
    const usedOld = new Array(m.prevBalls.length).fill(false);
    const curBalls = [];
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i];
      const sp = hypot(b.vx, b.vy);
      const stepDist = sp * dt;
      let matchIdx = -1, bestD = 18;
      for (let j = 0; j < m.prevBalls.length; j++) {
        if (usedOld[j]) continue;
        const o = m.prevBalls[j];
        if (o.mine !== b.mine || o.big !== b.big) continue;
        if (abs(o.vx - b.vx) > 1 || abs(o.vy - b.vy) > 1) continue;
        const d = dist(b.x, b.y, o.x + o.vx * dt, o.y + o.vy * dt);
        if (d < bestD) { bestD = d; matchIdx = j; }
      }
      let distTraveled, age, owner = -1;
      if (matchIdx >= 0) {
        usedOld[matchIdx] = true;
        const o = m.prevBalls[matchIdx];
        distTraveled = o.dist + stepDist;
        age = o.age + 1;
        owner = o.owner;
      } else {
        distTraveled = stepDist;
        age = 1;
        if (!b.mine && sp > 1) {
          const ux = b.vx / sp, uy = b.vy / sp;
          const ox = b.x - ux * (R.unitRadius + 4 + stepDist);
          const oy = b.y - uy * (R.unitRadius + 4 + stepDist);
          let bestE = null, bd = 48;
          for (const e of them) {
            const d = dist(ox, oy, e.x, e.y);
            if (d < bd) { bd = d; bestE = e; }
          }
          if (bestE) {
            owner = bestE.id;
            m.reloadE[bestE.id] = 35;
          }
        }
      }
      curBalls.push({
        x: b.x, y: b.y, vx: b.vx, vy: b.vy, mine: b.mine, big: b.big,
        dist: distTraveled, age, owner, virtual: false
      });
    }
    m.prevBalls = curBalls;
    return curBalls;
  }

  // Exact uniform +-4 deg spread hit probability against escape velocity (ex, ey) * unitSpeed
  function ballHitProb(sx, sy, nx, ny, speed, hitR, tx, ty, ex, ey, unitSpeed, maxRange) {
    const off = 22;
    const rx = tx - (sx + nx * off);
    const ry = ty - (sy + ny * off);
    const vx = speed * nx - unitSpeed * ex;
    const vy = speed * ny - unitSpeed * ey;
    const vv = vx * vx + vy * vy;
    const tRaw = vv > 1e-6 ? (rx * vx + ry * vy) / vv : 0;
    const t = clamp(tRaw, 0, maxRange / speed);
    const miss = hypot(rx - t * vx, ry - t * vy);
    const err = (off + speed * t) * SPREAD_TAN;
    if (err < 1e-6) return miss < hitR ? 1 : 0;
    return clamp(0.5 + 0.5 * (hitR - miss) / err, 0, 1);
  }

  function targetEscapePos(tx, ty, ex, ey, walls, R, horizonTicks) {
    const pt = [tx, ty];
    const step = R.speed * R.tick;
    const steps = max(4, min(14, horizonTicks));
    for (let f = 0; f < steps; f++) {
      pt[0] += ex * step; pt[1] += ey * step;
      for (let wi = 0; wi < walls.length; wi++) pushRect(pt, R.unitRadius, walls[wi]);
      pt[0] = clamp(pt[0], R.unitRadius, R.fieldW - R.unitRadius);
      pt[1] = clamp(pt[1], R.unitRadius, R.fieldH - R.unitRadius);
    }
    return [(pt[0] - tx) / (step * steps), (pt[1] - ty) / (step * steps)];
  }

  // Deterministic collision check for an already-in-flight friendly ball
  function inflightHit(b, tx, ty, ex, ey, walls, R) {
    const dx = b.vx / 60, dy = b.vy / 60;
    const br = b.big ? R.bigBallRadius : R.ballRadius;
    const r = br + R.unitRadius;
    const stepD = hypot(dx, dy);
    const uvx = ex * R.speed / 30, uvy = ey * R.speed / 30;
    let bx = b.x, by = b.y, d = b.dist;
    const pt = [tx, ty];
    for (let i = 1; i <= 48; i++) {
      bx += dx; by += dy; d += stepD;
      if (d > R.range) return false;
      if (i >= 3 && (i % 2 === 1)) {
        pt[0] += uvx; pt[1] += uvy;
        for (let wi = 0; wi < walls.length; wi++) pushRect(pt, R.unitRadius, walls[wi]);
        pt[0] = clamp(pt[0], R.unitRadius, R.fieldW - R.unitRadius);
        pt[1] = clamp(pt[1], R.unitRadius, R.fieldH - R.unitRadius);
      }
      if (hypot(pt[0] - bx, pt[1] - by) < r) return true;
      for (let wi = 0; wi < walls.length; wi++) {
        const w = walls[wi];
        const cx = bx - clamp(bx, w.x, w.x + w.w), cy = by - clamp(by, w.y, w.y + w.h);
        if (cx * cx + cy * cy < br * br) return false;
      }
    }
    return false;
  }

  function wallBlocksCone(u, nx, ny, d, walls, br, marginDeg) {
    const a = atan2(ny, nx);
    const m = marginDeg * PI / 180;
    for (let s = -1; s <= 1; s++) {
      const aa = a + s * m;
      if (!clearLOS(u.x, u.y, u.x + cos(aa) * d, u.y + sin(aa) * d, walls, br)) return true;
    }
    return false;
  }

  function hitsTeammate(u, nx, ny, d, us, br, R) {
    const maxLatPad = R.unitRadius + br + 4;
    for (let i = 0; i < us.length; i++) {
      const a = us[i];
      if (a.id === u.id) continue;
      const rx = a.x - u.x, ry = a.y - u.y;
      const along = rx * nx + ry * ny;
      if (along < -18 || along > d + 28) continue;
      const side = abs(rx * ny - ry * nx);
      const travelT = max(0, along) / (u.big ? R.bigBallSpeed : R.ballSpeed);
      const cone = maxLatPad + max(0, along) * 0.08 + min(24, travelT * R.speed * 0.5);
      if (side < cone) return true;
    }
    return false;
  }

  // Jointly optimize 1-3 shooter aims to maximize worst-case P(>=1 hit) across all 25 escape headings
  function evalVolleyForTarget(e, readyUs, us, balls, walls, R) {
    const tx = e.x + clamp(e.vx || 0, -R.speed, R.speed) * R.tick;
    const ty = e.y + clamp(e.vy || 0, -R.speed, R.speed) * R.tick;

    let minD0 = 1e9;
    for (const u of readyUs) { const d = dist(u.x, u.y, tx, ty); if (d < minD0) minD0 = d; }
    const escHorizon = clamp(Math.round((minD0 / R.ballSpeed) * 30), 6, 14);
    const effEsc = new Array(ESC_DIRS.length);
    for (let j = 0; j < ESC_DIRS.length; j++) {
      effEsc[j] = targetEscapePos(tx, ty, ESC_DIRS[j][0], ESC_DIRS[j][1], walls, R, escHorizon);
    }

    const baseHitP = new Float32Array(ESC_DIRS.length);
    const baseDmg = new Float32Array(ESC_DIRS.length);
    let anyInflight = false;
    for (let bi = 0; bi < balls.length; bi++) {
      const b = balls[bi];
      if (!b.mine) continue;
      if (dist(b.x, b.y, e.x, e.y) > 400) continue;
      if ((e.x - b.x) * b.vx + (e.y - b.y) * b.vy < -1500) continue;
      for (let j = 0; j < ESC_DIRS.length; j++) {
        if (inflightHit(b, tx, ty, ESC_DIRS[j][0], ESC_DIRS[j][1], walls, R)) {
          baseHitP[j] = 1.0;
          baseDmg[j] += b.big ? 2 : 1;
          anyInflight = true;
        }
      }
    }

    const candidates = [];
    for (const u of readyUs) {
      const d = dist(u.x, u.y, tx, ty);
      const sp = u.big ? R.bigBallSpeed : R.ballSpeed;
      const br = u.big ? R.bigBallRadius : R.ballRadius;
      const hitR = R.unitRadius + br;
      const dmg = u.big ? 2 : 1;
      if (d > R.range - 15 || d < 26) continue;
      if (!clearLOS(u.x, u.y, tx, ty, walls, br)) continue;

      const dx = (tx - u.x) / d, dy = (ty - u.y) / d;
      const px = -dy, py = dx;
      const opts = [];
      const maxK = d < 92 ? 0 : (d < 200 ? 4 : 5);
      const stepPx = d < 200 ? 9 : 11;

      for (let k = -maxK; k <= maxK; k++) {
        const ax = tx + px * (k * stepPx), ay = ty + py * (k * stepPx);
        const l = dist(u.x, u.y, ax, ay);
        const nx = (ax - u.x) / l, ny = (ay - u.y) / l;
        if (wallBlocksCone(u, nx, ny, min(d + 20, R.range), walls, br, d < 180 ? 1.8 : 2.6)) continue;
        if (hitsTeammate(u, nx, ny, d, us, br, R)) continue;

        const probs = new Float32Array(ESC_DIRS.length);
        let sum = 0;
        for (let j = 0; j < ESC_DIRS.length; j++) {
          const p = ballHitProb(u.x, u.y, nx, ny, sp, hitR, tx, ty, effEsc[j][0], effEsc[j][1], R.speed, R.range);
          probs[j] = p;
          sum += p;
        }
        const aimD = max(120, d);
        opts.push({
          u, aim: [u.x + nx * aimD, u.y + ny * aimD], nx, ny,
          probs, dmg, avgP: sum / ESC_DIRS.length, d, big: u.big
        });
      }
      if (opts.length) candidates.push({ u, d, opts });
    }
    candidates.sort((a, b) => a.d - b.d);
    if (!candidates.length) return null;

    const n = min(3, candidates.length);
    const zeroP = new Float32Array(ESC_DIRS.length);
    const skip = { u: null, aim: null, probs: zeroP, dmg: 0, avgP: 0, d: 0, big: false };
    const lists = [];
    for (let i = 0; i < 3; i++) {
      if (i < n) {
        const raw = candidates[i].opts;
        let kept;
        if (n === 3 && raw.length > 9) {
          kept = [];
          const step = (raw.length - 1) / 8;
          for (let q = 0; q < 9; q++) kept.push(raw[Math.round(q * step)]);
        } else {
          kept = raw.slice();
        }
        kept.push(skip);
        lists.push(kept);
      } else {
        lists.push([skip]);
      }
    }

    const hp = e.hp;
    let bestScore = -1e9, bestShots = null, bestMinP = 0, bestAvgDmg = 0, bestUsed = 0;
    for (let i = 0; i < lists[0].length; i++) {
      const a = lists[0][i];
      for (let j = 0; j < lists[1].length; j++) {
        const b = lists[1][j];
        for (let k = 0; k < lists[2].length; k++) {
          const c = lists[2][k];
          const used = (a.aim ? 1 : 0) + (b.aim ? 1 : 0) + (c.aim ? 1 : 0);
          if (used === 0) continue;
          let minP = 1, sumDmg = 0, sumP = 0;
          for (let h = 0; h < ESC_DIRS.length; h++) {
            const pHit = 1 - (1 - baseHitP[h]) * (1 - a.probs[h]) * (1 - b.probs[h]) * (1 - c.probs[h]);
            const eDmg = min(hp, baseDmg[h] + a.probs[h] * a.dmg + b.probs[h] * b.dmg + c.probs[h] * c.dmg);
            if (pHit < minP) minP = pHit;
            sumP += pHit;
            sumDmg += eDmg;
          }
          const avgDmg = sumDmg / ESC_DIRS.length;
          const avgP = sumP / ESC_DIRS.length;
          const score = 3.4 * minP + 1.3 * avgDmg + 0.35 * avgP - 0.14 * used;
          if (score > bestScore) {
            bestScore = score;
            bestShots = [a, b, c].filter(x => x.aim);
            bestMinP = minP;
            bestAvgDmg = avgDmg;
            bestUsed = used;
          }
        }
      }
    }
    if (!bestShots || !bestShots.length) return null;
    return {
      e, shots: bestShots, score: bestScore, minP: bestMinP, avgDmg: bestAvgDmg,
      used: bestUsed, anyInflight,
      minDist: min(...bestShots.map(x => x.d)),
      maxDist: max(...bestShots.map(x => x.d))
    };
  }

  function planAttacks(s, m, us, them, balls, walls, R) {
    const throws = {};
    const ready = us.filter(u => u.reload <= 0);
    if (!ready.length) return throws;

    let bestTrap = null;
    for (const e of them) {
      const v = evalVolleyForTarget(e, ready, us, balls, walls, R);
      if (!v) continue;

      const singleSure = v.used === 1 && (v.minP >= 0.80 || v.minDist <= (v.shots[0].big ? 114 : 108));
      const pairTrap = v.used === 2 && v.minP >= 0.70 && v.maxDist <= 188;
      const tripleTrap = v.used === 3 && v.minP >= 0.70 && v.maxDist <= 236;
      const followUp = v.anyInflight && v.minP >= 0.72 && v.maxDist <= 260;
      const finishKO = e.hp <= 1 && v.minP >= 0.68 && v.maxDist <= 235;
      const bigCombo = v.shots.some(sh => sh.big) && v.minP >= 0.74 && v.avgDmg >= 1.4;
      const endDesp = s.t > 50 && v.minP >= 0.55;
      const lastStand = v.used === 1 && v.shots[0].u.hp === 1 && v.minDist <= 135 && v.minP >= 0.42;

      if (singleSure || pairTrap || tripleTrap || followUp || finishKO || bigCombo || endDesp || lastStand) {
        const prio = v.score
          + (e.hp === 1 ? 1.5 : (e.hp === 2 ? 0.55 : 0))
          + (e.big ? 0.9 : 0)
          + (v.anyInflight ? 1.1 : 0)
          - v.minDist * 0.0025;
        if (!bestTrap || prio > bestTrap.prio) bestTrap = { v, prio };
      }
    }

    if (bestTrap) {
      const usedIds = new Set();
      for (const sh of bestTrap.v.shots) {
        throws[sh.u.id] = { aim: sh.aim, nx: sh.nx, ny: sh.ny, big: sh.big, targetId: bestTrap.v.e.id };
        usedIds.add(sh.u.id);
      }
      const remReady = ready.filter(u => !usedIds.has(u.id));
      if (remReady.length) {
        for (const e of them) {
          if (e.id === bestTrap.v.e.id) continue;
          const v2 = evalVolleyForTarget(e, remReady, us, balls, walls, R);
          if (v2 && (v2.minP >= 0.76 || v2.minDist <= 108)) {
            for (const sh of v2.shots) {
              if (!throws[sh.u.id]) {
                throws[sh.u.id] = { aim: sh.aim, nx: sh.nx, ny: sh.ny, big: sh.big, targetId: e.id };
              }
            }
          }
        }
      }
    }
    return throws;
  }

  function simulateThreats(u, dir, hz, nearFrameLists, R, horizon, plannedPaths) {
    const ux0 = u.x, uy0 = u.y;
    const vx = dir[0] * R.speed * R.tick;
    const vy = dir[1] * R.speed * R.tick;
    const pt = [ux0, uy0];
    const px = new Float32Array(horizon + 1);
    const py = new Float32Array(horizon + 1);
    px[0] = ux0; py[0] = uy0;
    const W1 = R.fieldW - R.unitRadius, H1 = R.fieldH - R.unitRadius, UR = R.unitRadius;
    let bumpCost = 0;

    for (let f = 1; f <= horizon; f++) {
      pt[0] += vx; pt[1] += vy;
      const wl = nearFrameLists[f];
      for (let wi = 0; wi < wl.length; wi++) {
        const w = wl[wi];
        pushFlat(pt, UR, w[0], w[1], w[2], w[3]);
      }
      for (let pi = 0; pi < plannedPaths.length; pi++) {
        const op = plannedPaths[pi];
        const of = f < op.px.length ? f : op.px.length - 1;
        const dx = pt[0] - op.px[of], dy = pt[1] - op.py[of];
        const d = hypot(dx, dy);
        if (d < 36 && d > 1e-5) {
          if (op.hadThreat && f <= op.horizon) bumpCost += 1200;
          const push = (36 - d) * 0.5;
          pt[0] += (dx / d) * push;
          pt[1] += (dy / d) * push;
        }
      }
      if (pt[0] < UR) pt[0] = UR; else if (pt[0] > W1) pt[0] = W1;
      if (pt[1] < UR) pt[1] = UR; else if (pt[1] > H1) pt[1] = H1;
      px[f] = pt[0]; py[f] = pt[1];
    }

    let cost = bumpCost;
    for (let bi = 0; bi < hz.length; bi++) {
      const b = hz[bi];
      let minGap = 1e6;
      const seq = b.seq;
      for (let si = 0; si < seq.length; si++) {
        const p = seq[si];
        if (p.f > horizon) break;
        const dx = px[p.f] - p.x, dy = py[p.f] - p.y;
        const g = sqrt(dx * dx + dy * dy) - b.r;
        if (g < minGap) minGap = g;
      }
      if (minGap < 0) {
        cost += (28000 - minGap * 150) * b.dmg;
      } else if (minGap < 11) {
        const mg = 11 - minGap;
        cost += 4.8 * mg * mg * b.dmg;
      }
    }
    return { cost, endX: px[horizon], endY: py[horizon], px, py, horizon, hadThreat: hz.length > 0 };
  }

  function buildBallHazards(u, balls, wallFrames, R) {
    const hazards = [];
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.virtual && b.owner === u.id) continue;
      const dx = b.vx / 60, dy = b.vy / 60;
      const stepD = hypot(dx, dy);
      const br = b.big ? R.bigBallRadius : R.ballRadius;
      const br2 = br * br;
      const hitR = br + R.unitRadius + (b.virtual ? 5 : 0);
      const rx = u.x - b.x, ry = u.y - b.y;
      if (!b.virtual && rx * dx + ry * dy < -hitR * stepD && hypot(rx, ry) > hitR + 10) continue;
      if (abs(rx * dy - ry * dx) > (120 + hitR) * max(1, stepD)) continue;

      const seq = [];
      let x = b.x, y = b.y, d = b.dist;
      const maxSub = b.virtual ? 30 : 44;
      for (let k = 1; k <= maxSub; k++) {
        x += dx; y += dy; d += stepD;
        if (d > R.range) break;
        const f = (k + 1) >> 1;
        const wl = wallFrames[f] || wallFrames[wallFrames.length - 1];
        let hitW = false;
        for (let wi = 0; wi < wl.length; wi++) {
          const w = wl[wi];
          const nx = x < w[0] ? w[0] : (x > w[2] ? w[2] : x);
          const ny = y < w[1] ? w[1] : (y > w[3] ? w[3] : y);
          const ex = x - nx, ey = y - ny;
          if (ex * ex + ey * ey < br2) { hitW = true; break; }
        }
        if (hitW) break;
        if (hypot(u.x - x, u.y - y) < hitR + 8 + f * R.speed * R.tick) {
          seq.push({ x, y, f });
        }
        if (x < -20 || x > R.fieldW + 20 || y < -20 || y > R.fieldH + 20) break;
      }
      if (seq.length) {
        hazards.push({ seq, r: hitR, dmg: b.big ? 2 : 1, maxF: seq[seq.length - 1].f });
      }
    }
    return hazards;
  }

  function choosePhalanxAnchor(s, m, us, them, walls, R, giftPos, zoneX0, zoneX1, wantDist, winningLate) {
    const W = R.fieldW, H = R.fieldH, UR = R.unitRadius;
    let cx = 0, cy = 0;
    for (const u of us) { cx += u.x; cy += u.y; }
    cx /= us.length; cy /= us.length;

    let ecx = 0, ecy = 0, ewSum = 0;
    for (const e of them) {
      const w = 1 / Math.pow(max(90, dist(cx, cy, e.x, e.y)), 1.2);
      ecx += e.x * w; ecy += e.y * w; ewSum += w;
    }
    ecx /= ewSum; ecy /= ewSum;

    const narrow = (zoneX1 - zoneX0) < 320;
    const lookR = 145;
    const giftTop = giftPos && giftPos.y < 120;

    let bestScore = -1e12, bestGoal = [cx, cy];
    for (let i = 0; i < PHALANX_DIRS.length; i++) {
      const dx = PHALANX_DIRS[i][0], dy = PHALANX_DIRS[i][1];
      const px = clamp(cx + dx * lookR, zoneX0 + 36, zoneX1 - 36);
      const py = clamp(cy + dy * lookR, 42, H - 42);
      if (dist(cx, cy, px, py) < 30) continue;

      let score = 0;
      let minED = 1e9, minBack = 72;
      for (const e of them) {
        const d = dist(px, py, e.x, e.y);
        if (d < minED) minED = d;
        if (d < 290) {
          const bc = backClearance(px, py, e.x, e.y, walls, W, H, UR, zoneX0, zoneX1);
          if (bc < minBack) minBack = bc;
        }
      }

      if (winningLate) {
        score += min(minED, 360) * 2.2;
      } else {
        if (minED < wantDist) score -= (wantDist - minED) * 4.9;
        else if (minED > wantDist + 52) score -= (minED - (wantDist + 52)) * 1.25;
        score -= abs(dist(px, py, ecx, ecy) - (wantDist + 32)) * 0.35;
      }

      if (!narrow && minBack < 58) score -= (58 - minBack) * 3.8;

      const lx = min(px - zoneX0, zoneX1 - px);
      const ly = min(py, H - py);
      if (!narrow) {
        if (lx < 168) score -= (168 - lx) * 4.4;
        const yThresh = (giftTop && dist(px, py, giftPos.x, giftPos.y) < 260) ? 55 : 155;
        if (ly < yThresh) score -= (yThresh - ly) * 4.4;
        if (lx < 205 && ly < 195 && !(giftTop && dist(px, py, giftPos.x, giftPos.y) < 200)) {
          score -= (205 - lx) * (195 - ly) * 0.042;
        }
      } else {
        if (ly < 120) score -= (120 - ly) * 4.0;
        if (lx < 26) score -= (26 - lx) * 5.0;
      }

      const wd = wallDist(px, py, walls);
      if (wd < 56) score -= (56 - wd) * 2.5;

      if (giftPos) {
        const gd = dist(px, py, giftPos.x, giftPos.y);
        const eMinG = min(...them.map(e => dist(e.x, e.y, giftPos.x, giftPos.y)));
        if (s.gift || gd < eMinG + 160) {
          score -= gd * 0.95;
        }
      }

      if (m.phalanxDir) {
        score += 50 * (dx * m.phalanxDir[0] + dy * m.phalanxDir[1]);
      }

      if (score > bestScore) {
        bestScore = score;
        bestGoal = [px, py, dx, dy];
      }
    }
    m.phalanxDir = bestGoal.length === 4 ? [bestGoal[2], bestGoal[3]] : null;
    return [bestGoal[0], bestGoal[1], ecx, ecy];
  }

  function think(s, m) {
    const R = s.rules, W = R.fieldW, H = R.fieldH, UR = R.unitRadius;
    const us = s.me.filter(u => u.alive);
    const them = s.enemies.filter(e => e.alive);
    const cmds = s.me.map(() => ({}));
    if (!us.length || !them.length) return cmds;

    const balls = updateMemory(s, m, us, them);
    const walls = s.walls;

    // 1. Plan throws first so movement treats our own new shots as virtual hazards
    const throws = planAttacks(s, m, us, them, balls, walls, R);
    for (const uid in throws) cmds[+uid].throw = throws[uid].aim;

    const allBalls = balls.slice();
    for (const uid in throws) {
      const th = throws[uid];
      const u = s.me[+uid];
      const sp = th.big ? R.bigBallSpeed : R.ballSpeed;
      const baseA = atan2(th.ny, th.nx);
      for (let sgn = -1; sgn <= 1; sgn++) {
        const a = baseA + sgn * (4 * PI / 180);
        allBalls.push({
          x: u.x + cos(a) * 22, y: u.y + sin(a) * 22,
          vx: cos(a) * sp, vy: sin(a) * sp,
          mine: true, big: th.big, dist: 0, age: 0, owner: +uid, virtual: true
        });
      }
    }

    // 2. Team formation and strategic standoff
    const hpUs = us.reduce((a, u) => a + u.hp, 0);
    const hpThem = them.reduce((a, e) => a + e.hp, 0);
    const maxMyHp = max(...us.map(u => u.hp));
    const eBigs = them.filter(e => e.big).length;

    let cx = 0, cy = 0;
    for (const u of us) { cx += u.x; cy += u.y; }
    cx /= us.length; cy /= us.length;

    let minTeamED = 1e9;
    const unitMinED = {};
    for (const u of us) {
      let md = 1e9;
      for (const e of them) { const d = dist(u.x, u.y, e.x, e.y); if (d < md) md = d; }
      unitMinED[u.id] = md;
      if (md < minTeamED) minTeamED = md;
    }

    let giftPos = s.gift;
    if (!giftPos) {
      for (const gt of R.giftTimes) {
        if (s.t >= gt - 4.8 && s.t < gt) {
          giftPos = { x: W * 0.5, y: H * 0.5 };
          for (const w of walls) {
            const nx = clamp(giftPos.x, w.x, w.x + w.w), ny = clamp(giftPos.y, w.y, w.y + w.h);
            if (hypot(giftPos.x - nx, giftPos.y - ny) < R.giftRadius) { giftPos.y = 40; break; }
          }
          break;
        }
      }
    }

    const futureZoneHalf = max(R.stormMinHalf, W * 0.5 - max(0, (s.t + 1.0 - R.stormStart) * 21.6));
    const zoneX0 = W * 0.5 - futureZoneHalf, zoneX1 = W * 0.5 + futureZoneHalf;
    const zoneW = zoneX1 - zoneX0;

    const allReady = us.every(u => u.reload <= 0.12);
    const anyReloading = us.some(u => u.reload > 0.35);

    const finishDesp = (s.t > 49 && hpUs < hpThem) || (them.length === 1 && them[0].hp === 1 && us.length >= 2 && hpUs >= 4 && !eBigs);
    const winningLate = s.t > 46 && (us.length > them.length || (us.length === them.length && hpUs > hpThem));

    let wantDist;
    if (finishDesp) {
      wantDist = allReady ? 140 : 185;
    } else if (allReady) {
      wantDist = us.length === 3 ? 198 : (us.length === 2 ? (them.length >= 2 ? 184 : 156) : 215);
    } else if (anyReloading) {
      wantDist = 256;
    } else {
      wantDist = 200;
    }
    if (eBigs && !finishDesp) wantDist += 26;

    const useRally = s.t < 4.5 && minTeamED > 265 && us.length === 3 && !s.gift && m.rallyPoint;
    let ax, ay, ecx, ecy;
    if (useRally) {
      ax = m.rallyPoint[0];
      ay = m.rallyPoint[1];
      ecx = them.reduce((a, e) => a + e.x, 0) / them.length;
      ecy = them.reduce((a, e) => a + e.y, 0) / them.length;
    } else {
      const anc = choosePhalanxAnchor(s, m, us, them, walls, R, giftPos, zoneX0, zoneX1, wantDist, winningLate);
      ax = anc[0]; ay = anc[1]; ecx = anc[2]; ecy = anc[3];
    }

    const toEx = ecx - cx, toEy = ecy - cy;
    const toEL = hypot(toEx, toEy) || 1;
    const fwdX = toEx / toEL, fwdY = toEy / toEL;
    const fpx = -fwdY, fpy = fwdX;

    // Tight side-by-side phalanx (52 px spacing keeps all 3 synchronized and wall-agile)
    const lineSorted = us.slice().sort((a, b) => ((a.x - cx) * fpx + (a.y - cy) * fpy) - ((b.x - cx) * fpx + (b.y - cy) * fpy));
    const slotGap = zoneW < 220 ? 44 : 52;
    const goals = {};
    for (let i = 0; i < lineSorted.length; i++) {
      const u = lineSorted[i];
      const off = (i - (lineSorted.length - 1) * 0.5) * slotGap;
      const backShift = us.length >= 2 && maxMyHp > u.hp ? (maxMyHp - u.hp) * 28 : 0;
      let gx = clamp(ax + fpx * off - fwdX * backShift, zoneX0 + 28, zoneX1 - 28);
      let gy = clamp(ay + fpy * off - fwdY * backShift, 42, H - 42);
      if (insideWall(gx, gy, walls, UR + 2)) { gx = ax; gy = ay; }
      goals[u.id] = [gx, gy];
    }

    // Safe gift pickup (never send a 1-HP unit or leave the squad outnumbered)
    if (s.gift) {
      let bestU = null, bestD = 1e9;
      const eBest = min(...them.map(e => dist(e.x, e.y, s.gift.x, s.gift.y)));
      for (const u of us) {
        if (u.big) continue;
        const d = dist(u.x, u.y, s.gift.x, s.gift.y);
        if (u.hp >= 2 && (minTeamED > 170 || us.length >= them.length) && d < 250 && d < eBest - 12 && d < bestD) {
          bestD = d;
          bestU = u;
        }
      }
      if (bestU) goals[bestU.id] = [s.gift.x, s.gift.y];
    }

    // 3. Coordinated dodging and steering
    const wallFrames = precomputeWallFrames(walls, s.t, R, 22);
    const hazardsById = {};
    const urgency = {};
    for (const u of us) {
      const hz = buildBallHazards(u, allBalls, wallFrames, R);
      hazardsById[u.id] = hz;
      let minF = 999;
      for (const h of hz) if (h.seq[0].f < minF) minF = h.seq[0].f;
      urgency[u.id] = minF * 10 + u.hp;
    }
    const order = us.slice().sort((a, b) => urgency[a.id] - urgency[b.id]);
    const plannedPaths = [];
    const giftGrabId = (s.gift ? Object.keys(goals).find(k => goals[k][0] === s.gift.x && goals[k][1] === s.gift.y) : null);

    for (const u of order) {
      const hz = hazardsById[u.id];
      let horizon = 0;
      for (const h of hz) if (h.maxF > horizon) horizon = h.maxF;
      horizon = max(8, min(22, horizon));

      const reach = UR + horizon * R.speed * R.tick + 18;
      const nearFrameLists = new Array(horizon + 1);
      for (let f = 0; f <= horizon; f++) {
        const wl = wallFrames[f];
        const nf = [];
        for (let wi = 0; wi < wl.length; wi++) {
          const w = wl[wi];
          if (u.x >= w[0] - reach && u.x <= w[2] + reach && u.y >= w[1] - reach && u.y <= w[3] + reach) {
            nf.push(w);
          }
        }
        nearFrameLists[f] = nf;
      }

      const g = goals[u.id];
      const wp = waypoint(u.x, u.y, g[0], g[1], walls, R);
      const stormLeft = R.stormHitEvery - (m.stormMe[u.id] || 0);
      const aheadF = max(4, min(14, Math.round(dist(u.x, u.y, wp[0], wp[1]) * 30 / R.speed)));
      const lastDir = m.prevMoves[u.id];
      const isGiftRunner = giftGrabId !== null && +giftGrabId === u.id;
      const injuredExtra = (us.length >= 2 && u.hp < maxMyHp) ? (maxMyHp - u.hp) * 24 : 0;

      let minOtherD = 1e9;
      for (const a of us) if (a.id !== u.id && unitMinED[a.id] < minOtherD) minOtherD = unitMinED[a.id];
      const isolated = us.length >= 2 && !isGiftRunner && unitMinED[u.id] < 245 && unitMinED[u.id] < minOtherD - 55;

      let bestCost = 1e12, bestDir = [0, 0], bestSim = null;
      for (let di = 0; di < MOVE_DIRS.length; di++) {
        const dir = MOVE_DIRS[di];
        const sim = simulateThreats(u, dir, hz, nearFrameLists, R, horizon, plannedPaths);
        let cost = sim.cost;

        const fx = clamp(u.x + dir[0] * R.speed * R.tick * aheadF, UR, W - UR);
        const fy = clamp(u.y + dir[1] * R.speed * R.tick * aheadF, UR, H - UR);
        cost += dist(fx, fy, wp[0], wp[1]) * 1.05;
        cost += dist(sim.endX, sim.endY, wp[0], wp[1]) * 0.2;

        const xEdge = min(fx - zoneX0, zoneX1 - fx);
        const yEdge = min(fy, H - fy);
        if (zoneW >= 320) {
          if (xEdge < 108) cost += (108 - xEdge) * 2.3;
          if (yEdge < (isGiftRunner ? 26 : 98)) cost += ((isGiftRunner ? 26 : 98) - yEdge) * 2.3;
        } else {
          if (yEdge < 80) cost += (80 - yEdge) * 2.0;
        }

        for (let wi = 0; wi < walls.length; wi++) {
          const w = walls[wi];
          const nx = clamp(fx, w.x, w.x + w.w), ny = clamp(fy, w.y, w.y + w.h);
          const d = hypot(fx - nx, fy - ny);
          if (d < 44) cost += (44 - d) * 1.1;
        }

        for (const a of us) {
          if (a.id === u.id) continue;
          const d = dist(fx, fy, a.x, a.y);
          const minSep = zoneW < 220 ? 42 : 48;
          if (d < minSep) cost += (minSep - d) * 2.2;
          if (isolated && d > 130) cost += (d - 130) * 1.3;
        }

        for (const e of them) {
          const d = dist(fx, fy, e.x, e.y);
          const er = m.reloadE[e.id] || 0;
          const dangerous = er <= 14;
          let buf = finishDesp ? 65 : (u.reload > 0.25 && dangerous ? 198 : (dangerous ? 166 : 122));
          buf += injuredExtra + (isolated ? 50 : 0);
          if (e.big) buf += 24;
          if (d < buf) cost += (buf - d) * (dangerous ? 2.5 : 1.05);

          if (!useRally && zoneW >= 320 && d < 235 && dangerous) {
            const bc = backClearance(fx, fy, e.x, e.y, walls, W, H, UR, zoneX0, zoneX1);
            if (bc < 56) cost += (56 - bc) * 3.2;
          }
        }

        const outDist = max(0, zoneX0 + 8 - fx, fx - (zoneX1 - 8));
        if (outDist > 0) {
          cost += outDist * (stormLeft < 0.8 ? 28 : (stormLeft < 1.35 ? 7 : 2.0));
        }

        if (lastDir && hz.length === 0) {
          cost -= 6 * (dir[0] * lastDir[0] + dir[1] * lastDir[1]);
        }

        if (cost < bestCost) {
          bestCost = cost;
          bestDir = dir;
          bestSim = sim;
        }
      }

      cmds[u.id].move = bestDir;
      m.prevMoves[u.id] = bestDir;
      if (bestSim) plannedPaths.push(bestSim);
    }

    if (us.length && m.tick === 15) {
      cmds[us[0].id].say = 'Hold the line.';
    }

    return cmds;
  }

  registerBot({
    name: 'Absolute Zero',
    plan: 'Open-ice phalanx: kite, steal gifts, delete with 3-ball walls.',
    think
  });
})();
