// Small maths / geometry toolbox shared by every module.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
export const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const dampAngle = (a, b, l, dt) => a + wrapPi(b - a) * (1 - Math.exp(-l * dt));
export const easeOutBack = (t, s = 1.7) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeInOut = (t) => t * t * (3 - 2 * t);

export function RNG(seed = 1) {
  let a = seed >>> 0;
  const r = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}
export const rnd = (lo = 0, hi = 1) => lo + (hi - lo) * Math.random();
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const shuffle = (a) => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// ---- value noise -------------------------------------------------------
const PERM = new Uint8Array(512);
{
  const r = RNG(7);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
export function noise3(x, y, z) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  x -= X;
  y -= Y;
  z -= Z;
  const u = x * x * (3 - 2 * x),
    v = y * y * (3 - 2 * y),
    w = z * z * (3 - 2 * z),
    a = X & 255,
    b = Y & 255,
    c = Z & 255;
  const h = (i, j, k) => PERM[PERM[PERM[(a + i) & 255] + ((b + j) & 255)] + ((c + k) & 255)] / 127.5 - 1;
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  );
}

// ---- signed distance primitives (plain numbers for speed) ---------------
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export const sdSph = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
export const sdEll = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const a = (x - cx) / rx,
    b = (y - cy) / ry,
    c = (z - cz) / rz,
    k0 = Math.hypot(a, b, c),
    k1 = Math.hypot(a / rx, b / ry, c / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
export const sdCap = (x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const px = x - ax,
    py = y - ay,
    pz = z - az,
    dx = bx - ax,
    dy = by - ay,
    dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - (ra + (rb - ra) * h);
};
export const sdBox = (x, y, z, cx, cy, cz, hx, hy, hz, r = 0) => {
  const a = Math.abs(x - cx) - hx + r,
    b = Math.abs(y - cy) - hy + r,
    c = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};

/** Surface-nets mesher: turns a distance function into a smooth BufferGeometry. */
/** heavy geometry is built once and shared by the table copy and the one in the globe */
const memo = new Map();
export const cached = (key, make) => {
  if (!memo.has(key)) memo.set(key, keep(make()));
  return memo.get(key);
};
/** shared geometry outlives the toys that use it */
export const keep = (g) => (g.isBufferGeometry && (g.userData.keep = true), g);
/** a stolen thing is gone for good: give its graphics memory back (materials stay, so their shaders do too) */
export const scrap = (root) =>
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !o.isSprite && !o.geometry.userData.keep) o.geometry.dispose();
  });
export function sdfMesh(f, b, res, opt = {}) {
  const h = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / res;
  const nx = Math.ceil((b[3] - b[0]) / h) + 1,
    ny = Math.ceil((b[4] - b[1]) / h) + 1,
    nz = Math.ceil((b[5] - b[2]) / h) + 1;
  const F = new Float32Array(nx * ny * nz),
    B = 5,
    hd = h * B * 0.5 * 1.74 + h;
  const id = (i, j, k) => i + nx * (j + ny * k);
  for (let k0 = 0; k0 < nz; k0 += B)
    for (let j0 = 0; j0 < ny; j0 += B)
      for (let i0 = 0; i0 < nx; i0 += B) {
        const d = f(b[0] + (i0 + B / 2) * h, b[1] + (j0 + B / 2) * h, b[2] + (k0 + B / 2) * h),
          skip = Math.abs(d) > hd * 1.45;
        for (let k = k0; k < Math.min(k0 + B, nz); k++)
          for (let j = j0; j < Math.min(j0 + B, ny); j++)
            for (let i = i0; i < Math.min(i0 + B, nx); i++) F[id(i, j, k)] = skip ? Math.sign(d) * 10 : f(b[0] + i * h, b[1] + j * h, b[2] + k * h);
      }
  const vid = new Int32Array(nx * ny * nz).fill(-1),
    P = [],
    I = [];
  const E = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
    c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let m = 0;
        for (let q = 0; q < 8; q++) {
          c[q] = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
          if (c[q] < 0) m |= 1 << q;
        }
        if (m === 0 || m === 255) continue;
        let n = 0,
          x = 0,
          y = 0,
          z = 0;
        for (const [p, q] of E)
          if (c[p] < 0 !== c[q] < 0) {
            const t = c[p] / (c[p] - c[q]);
            n++;
            x += lerp(p & 1, q & 1, t);
            y += lerp((p >> 1) & 1, (q >> 1) & 1, t);
            z += lerp(p >> 2, q >> 2, t);
          }
        vid[id(i, j, k)] = P.length / 3;
        P.push(b[0] + (i + x / n) * h, b[1] + (j + y / n) * h, b[2] + (k + z / n) * h);
      }
  const quad = (a, b2, c2, d, flip) => {
    if (a < 0 || b2 < 0 || c2 < 0 || d < 0) return;
    flip ? I.push(a, c2, b2, a, d, c2) : I.push(a, b2, c2, a, c2, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = F[id(i, j, k)] < 0;
        if (s !== F[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
        if (s !== F[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
        if (s !== F[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
      }
  const N = new Float32Array(P.length),
    C = new Float32Array(P.length),
    UV = new Float32Array((P.length / 3) * 2),
    e = h * 0.35;
  for (let v = 0; v < P.length; v += 3) {
    let x = P[v],
      y = P[v + 1],
      z = P[v + 2],
      gx,
      gy,
      gz,
      l;
    for (let it = 0; it < 2; it++) {
      gx = f(x + e, y, z) - f(x - e, y, z);
      gy = f(x, y + e, z) - f(x, y - e, z);
      gz = f(x, y, z + e) - f(x, y, z - e);
      l = Math.hypot(gx, gy, gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
      if (it === 0) {
        const d = clamp(f(x, y, z), -h, h) * 0.9;
        x -= gx * d;
        y -= gy * d;
        z -= gz * d;
      }
    }
    P[v] = x;
    P[v + 1] = y;
    P[v + 2] = z;
    N[v] = gx;
    N[v + 1] = gy;
    N[v + 2] = gz;
    const col = opt.color ? opt.color(x, y, z, gx, gy, gz) : WHITE;
    C[v] = col.r;
    C[v + 1] = col.g;
    C[v + 2] = col.b;
    if (opt.uv) {
      const t = opt.uv(x, y, z, gx, gy, gz);
      UV[(v / 3) * 2] = t[0];
      UV[(v / 3) * 2 + 1] = t[1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(I);
  return g;
}

export const C = (hex) => new THREE.Color(hex);
const WHITE = new THREE.Color(1, 1, 1);
export const mixC = (a, b, t, out = new THREE.Color()) => out.copy(a).lerp(b, clamp(t));

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3();
/** Place + tint a geometry so it can be merged. */
export function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
  const g = geo.clone();
  const sv = Array.isArray(s) ? s : [s, s, s];
  g.applyMatrix4(_m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...sv)));
  const n = g.attributes.position.count;
  if (color != null || !g.attributes.color) {
    const c = color == null ? WHITE : color.isColor ? color : new THREE.Color(color),
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = c.r;
      a[i * 3 + 1] = c.g;
      a[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  return g;
}
export function merge(list) {
  let nv = 0,
    ni = 0;
  for (const g of list) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    Cc = new Float32Array(nv * 3),
    U = new Float32Array(nv * 2),
    I = new Uint32Array(ni);
  let v = 0,
    i = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array.subarray(0, n * 3), v * 3);
    N.set(g.attributes.normal.array.subarray(0, n * 3), v * 3);
    if (g.attributes.color) Cc.set(g.attributes.color.array.subarray(0, n * 3), v * 3);
    else Cc.fill(1, v * 3, (v + n) * 3);
    if (g.attributes.uv) U.set(g.attributes.uv.array.subarray(0, n * 2), v * 2);
    if (g.index) for (let k = 0; k < g.index.count; k++) I[i++] = g.index.array[k] + v;
    else for (let k = 0; k < n; k++) I[i++] = k + v;
    v += n;
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  o.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  o.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  o.setIndex(new THREE.BufferAttribute(I, 1));
  return o;
}
export const lathe = (pts, seg = 32) =>
  new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(Math.max(p[0], 1e-4), p[1])),
    seg,
  );
/** Smooth lathe through control points. */
export const latheS = (pts, seg = 32, n = 40) =>
  new THREE.LatheGeometry(
    new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1]))).getPoints(n).map((p) => ((p.x = Math.max(p.x, 1e-4)), p)),
    seg,
  );
export const tube = (pts, r, seg = 24, rs = 8, closed = false) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(...p)),
      closed,
    ),
    seg,
    r,
    rs,
    closed,
  );
export function mesh(geo, mat, cast = true, recv = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}
export function noisy(geo, amp, freq, seed = 0) {
  const p = geo.attributes.position,
    n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      d = noise3(x * freq + seed, y * freq, z * freq) * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}
export function canvasTex(w, h, draw, { srgb = true, repeat = null, aniso = 8, key = null } = {}) {
  if (key) return cached(key, () => canvasTex(w, h, draw, { srgb, repeat, aniso }));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
/** Height canvas -> tangent-space normal map. */
export function normalFrom(canvas, strength = 2) {
  const w = canvas.width,
    h = canvas.height,
    d = canvas.getContext('2d').getImageData(0, 0, w, h).data,
    o = document.createElement('canvas');
  o.width = w;
  o.height = h;
  const x = o.getContext('2d'),
    im = x.createImageData(w, h),
    H = (i, j) => d[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const dx = (H(i - 1, j) - H(i + 1, j)) * strength,
        dy = (H(i, j + 1) - H(i, j - 1)) * strength,
        l = 1 / Math.hypot(dx, dy, 1),
        k = (j * w + i) * 4;
      im.data[k] = (dx * l * 0.5 + 0.5) * 255;
      im.data[k + 1] = (dy * l * 0.5 + 0.5) * 255;
      im.data[k + 2] = (l * 0.5 + 0.5) * 255;
      im.data[k + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(o);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export const loadImage = (src) =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

/** Covers a geometry with hundreds of little strands: yarn pompoms, fur trims. */
export function furry(geo, n, len, w, { seed = 1, tilt = 0.45, base = 0.55 } = {}) {
  const r = RNG(seed),
    P = geo.attributes.position,
    N = geo.attributes.normal,
    ix = geo.index,
    T = ix ? ix.count / 3 : P.count / 3,
    A = new Float32Array(T),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    id = (t, k) => (ix ? ix.getX(t * 3 + k) : t * 3 + k);
  let sum = 0;
  for (let t = 0; t < T; t++) {
    a.fromBufferAttribute(P, id(t, 0));
    b.fromBufferAttribute(P, id(t, 1)).sub(a);
    c.fromBufferAttribute(P, id(t, 2)).sub(a);
    sum += b.cross(c).length();
    A[t] = sum;
  }
  const op = new Float32Array(n * 12),
    on = new Float32Array(n * 12),
    oc = new Float32Array(n * 12),
    I = new Uint32Array(n * 9),
    u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    d = new THREE.Vector3(),
    nn = new THREE.Vector3(),
    p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const q = r() * sum;
    let lo = 0,
      hi = T - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      A[m] < q ? (lo = m + 1) : (hi = m);
    }
    let x = r(),
      y = r();
    if (x + y > 1) {
      x = 1 - x;
      y = 1 - y;
    }
    const z = 1 - x - y;
    p.set(0, 0, 0);
    nn.set(0, 0, 0);
    [
      [0, x],
      [1, y],
      [2, z],
    ].forEach(([k, f]) => {
      p.addScaledVector(a.fromBufferAttribute(P, id(lo, k)), f);
      nn.addScaledVector(a.fromBufferAttribute(N, id(lo, k)), f);
    });
    nn.normalize();
    d.set(r() - 0.5, r() - 0.5, r() - 0.5)
      .multiplyScalar(tilt * 2)
      .add(nn)
      .normalize();
    u.set(nn.y, nn.z, nn.x).cross(nn).normalize();
    v.crossVectors(nn, u);
    const L = len * (0.7 + 0.6 * r()),
      sh = 0.86 + 0.22 * r();
    for (let k = 0; k < 4; k++) {
      const j = (i * 4 + k) * 3;
      if (k < 3) {
        const an = k * 2.0944 + i;
        a.copy(p)
          .addScaledVector(u, Math.cos(an) * w)
          .addScaledVector(v, Math.sin(an) * w)
          .addScaledVector(nn, -len * 0.1);
      } else a.copy(p).addScaledVector(d, L);
      a.toArray(op, j);
      b.copy(nn)
        .lerp(d, k < 3 ? 0.1 : 0.5)
        .normalize()
        .toArray(on, j);
      const cc = k < 3 ? base * sh : sh;
      oc[j] = oc[j + 1] = oc[j + 2] = cc;
    }
    I.set(
      [0, 1, 3, 1, 2, 3, 2, 0, 3].map((k) => k + i * 4),
      i * 9,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(op, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(on, 3));
  g.setAttribute('color', new THREE.BufferAttribute(oc, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  return merge([part(geo, new THREE.Color(base, base, base)), g]);
}
