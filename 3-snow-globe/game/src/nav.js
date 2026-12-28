// Finding the way round the furniture: A* on a coarse grid, then straight lines wherever the view is clear.
import { clamp } from './util.js';

const N = 46,
  S = 1.7,
  C = S / N,
  FOOT = 0.05, // elbow room for one hat
  cell = (v) => clamp(Math.floor((v + S / 2) / C), 0, N - 1),
  mid = (i) => (i + 0.5) * C - S / 2,
  STEPS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [1, -1, 1.414],
    [-1, 1, 1.414],
    [-1, -1, 1.414],
  ];

export class Nav {
  constructor(rim) {
    this.rim = rim;
    this.obs = [];
    this.cost = new Float32Array(N * N).fill(1);
    this.g = new Float32Array(N * N);
    this.from = new Int16Array(N * N);
    this.sig = 0;
    this.wait = 0;
  }
  /** redraw the map when something has moved (never more than a few times a second) */
  map(obs, dt) {
    this.obs = obs;
    if ((this.wait -= dt) > 0) return;
    let s = obs.length * 100;
    for (const o of obs) s += o.x * 31.7 + o.z * 17.3 + o.r * 7.1;
    if (Math.abs(s - this.sig) < 0.02) return;
    this.sig = s;
    this.wait = 0.3;
    for (let j = 0, k = 0; j < N; j++)
      for (let i = 0; i < N; i++, k++) {
        const x = mid(i),
          z = mid(j);
        // nothing is truly impassable, only very unattractive: so there is always a way
        let c = Math.hypot(x, z) > this.rim ? 30 : 1;
        for (const o of obs) {
          const e = Math.hypot(x - o.x, z - o.z) - o.r - FOOT;
          if (e < 0) c += 14;
          else if (e < 0.03) c += 0.6;
        }
        this.cost[k] = c;
      }
  }
  /** can you walk straight from a to b, without going deeper into anything than either end already is? */
  clear(ax, az, bx, bz, skip) {
    const dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1e-9;
    for (const o of this.obs) {
      if (o === skip || o.b === skip) continue;
      const R = Math.min(o.r + FOOT, Math.hypot(ax - o.x, az - o.z), Math.hypot(bx - o.x, bz - o.z)) - 0.005;
      if (R <= 0) continue;
      const t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2);
      if (Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) < R) return false;
    }
    return true;
  }
  /** where to head next on the way to (x, z): straight there if the view is clear, otherwise the next corner */
  next(who, p, x, z, skip, dt) {
    if (this.clear(p.x, p.z, x, z, skip)) {
      who.route = null;
      return { x, z };
    }
    let r = who.route;
    if (!r || Math.hypot(r.x - x, r.z - z) > 0.06 || (r.age += dt) > 0.9) r = who.route = this.path(p.x, p.z, x, z, skip);
    while (r.length > 1 && (Math.hypot(r[0].x - p.x, r[0].z - p.z) < 0.02 || this.clear(p.x, p.z, r[1].x, r[1].z, skip))) r.shift();
    return r[0];
  }
  /** corners to visit on the way from a to b */
  path(ax, az, bx, bz, skip) {
    const { g, from, cost } = this,
      a = cell(az) * N + cell(ax),
      b = cell(bz) * N + cell(bx),
      bi = b % N,
      bj = (b / N) | 0,
      far = (k) => Math.hypot((k % N) - bi, ((k / N) | 0) - bj),
      F = [far(a)],
      Q = [a]; // binary heap: score, cell
    g.fill(Infinity);
    g[a] = 0;
    from[a] = -1;
    while (Q.length) {
      const k = Q[0],
        lf = F.pop(),
        lq = Q.pop(),
        n = Q.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && F[c + 1] < F[c]) c++;
          if (F[c] >= lf) break;
          F[i] = F[c];
          Q[i] = Q[c];
          i = c;
        }
        F[i] = lf;
        Q[i] = lq;
      }
      if (k === b) break;
      const x = k % N,
        y = (k / N) | 0;
      for (const [sx, sy, l] of STEPS) {
        const u = x + sx,
          v = y + sy;
        if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const m = v * N + u,
          w = g[k] + l * cost[m];
        if (w >= g[m]) continue;
        g[m] = w;
        from[m] = k;
        const f = w + far(m);
        let i = Q.length;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (F[p] <= f) break;
          F[i] = F[p];
          Q[i] = Q[p];
          i = p;
        }
        F[i] = f;
        Q[i] = m;
      }
    }
    const P = [{ x: bx, z: bz }];
    for (let k = from[b]; k > 0 && k !== a; k = from[k]) P.push({ x: mid(k % N), z: mid((k / N) | 0) });
    P.reverse();
    // pull the string tight
    const R = [];
    let x = ax,
      z = az;
    for (let i = 0; i < P.length; i++) {
      let j = P.length - 1;
      while (j > i && !this.clear(x, z, P[j].x, P[j].z, skip)) j--;
      R.push(P[j]);
      ({ x, z } = P[j]);
      i = j;
    }
    return Object.assign(R, { x: bx, z: bz, age: 0 });
  }
}
