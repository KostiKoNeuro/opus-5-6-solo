// Things that live on YOUR table... until the next shake.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  TAU,
  clamp,
  lerp,
  damp,
  sstep,
  noise3,
  RNG,
  rnd,
  sdfMesh,
  smin,
  smax,
  sdSph,
  sdEll,
  sdCap,
  sdBox,
  part,
  merge,
  mesh,
  lathe,
  latheS,
  tube,
  noisy,
  C,
  mixC,
  canvasTex,
  cached,
  keep,
} from './util.js';
import { paint, plain, snowable, wool, knit, felt, glow, halo } from './mats.js';
import { flame } from './village.js';
import { NOISE } from './engine.js';

const FL = ['....#....', '..#.#.#..', '...###...', '.#..#..#.', '#########', '.#..#..#.', '...###...', '..#.#.#..', '....#....'];

// ------------------------------------------------------------------ cocoa mug
export function makeMug() {
  const g = new THREE.Group(),
    R = 0.33,
    Ht = 0.7;
  const t = canvasTex(1024, 512, (x, w, h) => {
    x.fillStyle = '#b3141b';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#fbf3e4';
    const s = 11,
      n = 8;
    for (let k = 0; k < n; k++)
      for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) if (FL[j][i] === '#') x.fillRect(k * 128 + 14 + i * s, 190 + j * s, s - 1.4, s - 1.4);
    for (const yy of [140, 330])
      for (let i = 0; i < 64; i++) {
        x.fillRect(i * 16 + 3, yy, 9, 9);
        x.fillRect(i * 16 + 11, yy + 12, 9, 9);
      }
    x.fillRect(0, 108, w, 7);
    x.fillRect(0, 372, w, 7);
  }, { key: 'mug' });
  const glaze = snowable(new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }), { lo: 0.5, hi: 0.8 });
  const outer = latheS(
    [
      [R * 0.82, 0.0],
      [R * 0.9, 0.012],
      [R * 0.96, 0.06],
      [R, 0.16],
      [R, 0.4],
      [R, 0.62],
      [R * 1.005, Ht - 0.012],
    ],
    72,
    44,
  );
  outer.computeVertexNormals();
  g.add(mesh(outer, glaze));
  const white = snowable(new THREE.MeshPhysicalMaterial({ color: 0xfbf3e4, roughness: 0.22, clearcoat: 1, side: THREE.DoubleSide }), {
    lo: 0.5,
    hi: 0.8,
  });
  g.add(
    mesh(
      latheS(
        [
          [R * 1.005, Ht - 0.013],
          [R * 0.99, Ht + 0.004],
          [R * 0.955, Ht + 0.004],
          [R * 0.93, Ht - 0.02],
          [R * 0.92, Ht - 0.2],
          [R * 0.9, 0.1],
          [0.0, 0.08],
        ],
        72,
        40,
      ),
      white,
    ),
  );
  const hp = [
    [R * 0.97, 0.56, 0],
    [R * 1.28, 0.575, 0],
    [R * 1.55, 0.47, 0],
    [R * 1.56, 0.3, 0],
    [R * 1.32, 0.165, 0],
    [R * 0.95, 0.15, 0],
  ];
  const hg = tube(hp, 0.042, 48, 14);
  hg.scale(1, 1, 1.25);
  g.add(
    mesh(
      hg,
      snowable(new THREE.MeshPhysicalMaterial({ color: 0xb3141b, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }), { lo: 0.5, hi: 0.8 }),
    ),
  );
  const ct = canvasTex(256, 256, (x, w) => {
    x.fillStyle = '#5b2c14';
    x.fillRect(0, 0, w, w);
    x.strokeStyle = '#8a4c27';
    x.lineWidth = 9;
    for (let k = 0; k < 3; k++) {
      x.beginPath();
      for (let i = 0; i < 90; i++) {
        const a = i * 0.13 + k * 2.1,
          r = i * 1.35;
        x.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      }
      x.globalAlpha = 0.55;
      x.stroke();
    }
    x.globalAlpha = 1;
    const gr = x.createRadialGradient(128, 128, 90, 128, 128, 128);
    gr.addColorStop(0, 'rgba(30,10,2,0)');
    gr.addColorStop(1, 'rgba(160,100,60,.8)');
    x.fillStyle = gr;
    x.fillRect(0, 0, w, w);
  }, { key: 'cocoa' });
  const cocoa = mesh(
    new THREE.CircleGeometry(R * 0.925, 48).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ map: ct, roughness: 0.25, clearcoat: 0.8 }),
    false,
  );
  cocoa.position.y = Ht - 0.075;
  g.add(cocoa);
  const mm = new THREE.MeshStandardMaterial({ color: 0xfff6ee, roughness: 0.8 }),
    mg = new RoundedBoxGeometry(0.1, 0.075, 0.1, 4, 0.032),
    marsh = [];
  [
    [-0.12, 0.1, 0.3],
    [0.13, 0.12, 1.1],
    [0.02, -0.15, 0.6],
    [-0.17, -0.07, 1.9],
    [0.17, -0.06, 2.4],
    [0.0, 0.02, 0.1],
  ].forEach(([x, z, r], i) => {
    const m = mesh(mg, mm);
    m.position.set(x, Ht - 0.062, z);
    m.rotation.set(rnd(-0.15, 0.15), r, rnd(-0.15, 0.15));
    g.add(m);
    marsh.push(m);
  });
  g.userData = { cocoa, marsh, steam: new THREE.Vector3(0, Ht, 0), level: Ht - 0.075, h: Ht, r: R };
  return g;
}

// ------------------------------------------------------------------ candle
export function makeCandle() {
  const g = new THREE.Group(),
    brass = snowable(new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.27 }), { lo: 0.6, hi: 0.9 });
  g.add(
    mesh(
      latheS(
        [
          [0.0, 0.012],
          [0.2, 0.0],
          [0.235, 0.004],
          [0.285, 0.035],
          [0.315, 0.066],
          [0.322, 0.07],
          [0.318, 0.076],
          [0.278, 0.044],
          [0.225, 0.022],
          [0.17, 0.024],
          [0.165, 0.07],
          [0.158, 0.074],
          [0.153, 0.03],
          [0.0, 0.028],
        ],
        72,
        70,
      ),
      brass,
    ),
  );
  const lp = mesh(new THREE.TorusGeometry(0.066, 0.014, 10, 32), brass);
  lp.position.set(0.375, 0.052, 0);
  g.add(lp);
  const f = (x, y, z) => {
    const r = Math.hypot(x, z),
      a = Math.atan2(z, x);
    let d = Math.max(r - 0.148 - 0.004 * Math.sin(a * 3 + y * 6), y - 0.55 - 0.03 * Math.sin(a * 2 + 1) - 0.015 * Math.sin(a * 5));
    d = smax(d, -sdEll(x, y, z, 0, 0.6, 0, 0.118, 0.085, 0.118), 0.03);
    for (const [an, l, w] of [
      [0.5, 0.2, 0.021],
      [1.35, 0.34, 0.026],
      [2.5, 0.14, 0.02],
      [3.6, 0.28, 0.024],
      [4.6, 0.2, 0.022],
      [5.5, 0.37, 0.022],
    ]) {
      const cx = Math.cos(an) * 0.15,
        cz = Math.sin(an) * 0.15;
      d = smin(d, sdCap(x, y, z, cx, 0.545, cz, cx * 1.01, 0.55 - l, cz * 1.01, w * 0.7, w), 0.022);
    }
    return smax(d, 0.03 - y, 0.01);
  };
  const wax = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.42,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
    emissive: 0xffffff,
    emissiveIntensity: 1,
  });
  wax.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = wax.userData.lit;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHy=position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHy; uniform float uLit;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vec3(1.,.42,.13)*uLit*(.035+1.1*pow(smoothstep(.22,.60,vHy),2.6));');
  };
  wax.userData.lit = { value: 1 };
  wax.customProgramCacheKey = () => 'wax';
  const cr = C(0xf6e8cc),
    c2 = C(0xe9cf9f);
  g.add(
    mesh(
      cached('wax', () => sdfMesh(f, [-0.2, 0, -0.2, 0.2, 0.62, 0.2], 72, { color: (x, y) => mixC(c2, cr, sstep(0.05, 0.5, y)) })),
      wax,
    ),
  );
  const wick = mesh(
    tube(
      [
        [0, 0.5, 0],
        [0.002, 0.56, 0],
        [0.012, 0.6, 0.003],
      ],
      0.0065,
      10,
      6,
    ),
    new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 }),
    false,
  );
  g.add(wick);
  const fl = flame(0.17, 0.27, 1);
  fl.position.set(0.01, 0.628, 0);
  g.add(fl);
  const hl = halo(0xff9a3c, 0.55, 1.0);
  hl.position.set(0.01, 0.68, 0);
  g.add(hl);
  g.userData = {
    flame: fl,
    hl,
    lit: wax.userData.lit,
    top: new THREE.Vector3(0.01, 0.72, 0),
    h: 0.6,
    update(t, on, lean = 0) {
      const fk = 0.92 + 0.08 * Math.sin(t * 11.3) * Math.sin(t * 7.1) + 0.05 * Math.sin(t * 23);
      fl.userData.set(t, on * fk, clamp(lean, -1.4, 1.4));
      hl.material.opacity = on * fk;
      wax.userData.lit.value = on * fk;
      return on * fk;
    },
  };
  return g;
}

// ------------------------------------------------------------------ gingerbread man
const cookieCache = {};
export function makeCookie(bites = 0) {
  const g = new THREE.Group();
  let c = cookieCache[bites];
  if (!c) {
    const cap2 = (x, y, ax, ay, bx, by, r) => {
      const dx = bx - ax,
        dy = by - ay,
        h = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
      return Math.hypot(x - ax - dx * h, y - ay - dy * h) - r;
    };
    const BT = [
      [
        [0.345, 0.59, 0.105],
        [0.265, 0.695, 0.058],
      ],
      [
        [0.155, 0.965, 0.092],
        [0.045, 1.005, 0.066],
      ],
      [
        [-0.215, 0.045, 0.105],
        [-0.105, -0.005, 0.07],
      ],
    ]
      .slice(0, bites)
      .flat();
    const d2 = (x, y) => {
      let d = Math.hypot(x, y - 0.79) - 0.178;
      d = smin(d, cap2(x, y, 0, 0.52, 0, 0.34, 0.135), 0.06);
      d = smin(d, cap2(x, y, -0.02, 0.53, -0.3, 0.6, 0.078), 0.06);
      d = smin(d, cap2(x, y, 0.02, 0.53, 0.3, 0.6, 0.078), 0.06);
      d = smin(d, cap2(x, y, -0.05, 0.3, -0.155, 0.085, 0.086), 0.05);
      d = smin(d, cap2(x, y, 0.05, 0.3, 0.155, 0.085, 0.086), 0.05);
      for (const b of BT) d = smax(d, b[2] * (1 + 0.1 * Math.sin(Math.atan2(y - b[1], x - b[0]) * 9)) - Math.hypot(x - b[0], y - b[1]), 0.008);
      return d;
    };
    const dm = new Map(),
      d2m = (x, y) => {
        const k = Math.round(x * 2e4) * 1e5 + Math.round(y * 2e4);
        let v = dm.get(k);
        if (v === undefined) dm.set(k, (v = d2(x, y)));
        return v;
      }; // the outline is flat: one lookup serves every slice
    const f = (x, y, z) => {
      const a = d2m(x, y) + 0.032,
        b = Math.abs(z) - 0.052 + 0.032;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.032;
    };
    const lo = C(0x7a3d16),
      hi = C(0xc07a3a),
      cr = C(0xe2b377);
    const geo = sdfMesh(f, [-0.42, -0.03, -0.08, 0.42, 1.0, 0.08], 104, {
      color: (x, y, z, nx, ny, nz) => {
        const e = d2(x, y),
          n = noise3(x * 30, y * 30, z * 30) * 0.5 + noise3(x * 80, y * 80, z * 60) * 0.5;
        for (const b of BT) if (Math.hypot(x - b[0], y - b[1]) < b[2] * 1.14 && Math.abs(nz) < 0.8) return mixC(cr, hi, 0.3 + n * 0.5);
        return mixC(hi, lo, sstep(-0.055, 0.0, e) * 0.85 + 0.1 + n * 0.25);
      },
    });
    const I = [],
      wv = (pts, r = 0.0125) => I.push(part(tube(pts, r, pts.length * 6, 8), 0xfffaf0));
    const ok = (p) => BT.every((b) => Math.hypot(p[0] - b[0], p[1] - b[1]) > b[2] + 0.012);
    const zig = (ax, ay, bx, by, n = 6, am = 0.022) => {
      const P = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          nx = -(by - ay),
          ny = bx - ax,
          l = Math.hypot(nx, ny);
        P.push([lerp(ax, bx, t) + (nx / l) * am * (i & 1 ? 1 : -1), lerp(ay, by, t) + (ny / l) * am * (i & 1 ? 1 : -1), 0.055]);
      }
      if (P.every(ok)) wv(P);
    };
    zig(-0.295, 0.68, -0.335, 0.53);
    zig(0.295, 0.68, 0.335, 0.53);
    zig(-0.225, 0.165, -0.09, 0.105);
    zig(0.225, 0.165, 0.09, 0.105);
    if (bites < 2) {
      const P = [];
      for (let i = 0; i <= 10; i++) {
        const a = 2.55 - (i / 10) * 1.95;
        P.push([Math.cos(a) * 0.125, 0.82 + Math.sin(a) * 0.105, 0.053]);
      }
      wv(P, 0.015);
    }
    wv(
      [
        [-0.075, 0.755, 0.054],
        [-0.045, 0.725, 0.056],
        [0, 0.712, 0.057],
        [0.045, 0.725, 0.056],
        [0.075, 0.755, 0.054],
      ],
      0.0115,
    );
    for (const s of [-1, 1])
      I.push(
        part(new THREE.SphereGeometry(0.024, 16, 12), 0x24120a, { p: [s * 0.062, 0.815, 0.052], s: [1, 1.15, 0.6] }),
        part(new THREE.SphereGeometry(0.0072, 8, 6), 0xffffff, { p: [s * 0.062 + 0.007, 0.825, 0.066] }),
        part(new THREE.SphereGeometry(0.028, 14, 10), 0xe8788a, { p: [s * 0.115, 0.765, 0.043], s: [1, 0.8, 0.4] }),
      );
    [
      [0.52, 0xd8262c],
      [0.43, 0x2fa36b],
      [0.34, 0xf2b632],
    ].forEach(([y, cc]) => I.push(part(new THREE.SphereGeometry(0.031, 18, 12), cc, { p: [0, y, 0.052], s: [1, 1, 0.62] })));
    // a tiny scarf
    I.push(
      part(
        tube(
          [
            [-0.115, 0.655, 0.02],
            [-0.05, 0.635, 0.062],
            [0.05, 0.635, 0.062],
            [0.115, 0.655, 0.02],
            [0.07, 0.66, -0.055],
            [-0.07, 0.66, -0.055],
          ],
          0.024,
          60,
          8,
          true,
        ),
        0x1f7a54,
      ),
      part(new RoundedBoxGeometry(0.055, 0.15, 0.02, 2, 0.009), 0x1f7a54, { p: [0.055, 0.56, 0.066], r: [0, 0, 0.14] }),
    );
    c = cookieCache[bites] = { geo: keep(geo), ice: keep(merge(I)) };
  }
  g.add(
    mesh(c.geo, snowable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), { lo: 0.62, hi: 0.95 })),
    mesh(c.ice, plain({ roughness: 0.35 })),
  );
  g.userData = { h: 1.0 };
  return g;
}

// ------------------------------------------------------------------ toy train
export function makeTrain() {
  const cars = [],
    wood = (o) => paint({ roughness: 0.38, ...o }, { lo: 0.72, hi: 1 }),
    wheelG = (r) => {
      const L = [
        part(new THREE.CylinderGeometry(r, r, 0.028, 24).rotateX(Math.PI / 2), 0x1d1d22),
        part(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.034, 24).rotateX(Math.PI / 2), 0xe0b14a),
      ];
      for (let i = 0; i < 4; i++) L.push(part(new THREE.BoxGeometry(r * 1.5, 0.012, 0.038), 0x9c2a1c, { r: [0, 0, (i * Math.PI) / 4] }));
      return merge(L);
    };
  const RB = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, r),
    w1 = wheelG(0.045),
    w2 = wheelG(0.06),
    wm = wood();
  const wheels = (g, list) => {
    g.userData.wheels = [];
    for (const [x, r] of list)
      for (const s of [-1, 1]) {
        const m = mesh(r > 0.05 ? w2 : w1, wm);
        m.position.set(x, r, s * 0.078);
        g.add(m);
        g.userData.wheels.push({ m, r });
      }
  };
  {
    // engine, runs towards +x
    const g = new THREE.Group(),
      red = 0xb8201f,
      grn = 0x1f6e4a,
      gold = 0xe0b14a,
      L = [
        part(RB(0.4, 0.035, 0.15), 0x2a1a12, { p: [0, 0.075, 0] }),
        part(new THREE.CylinderGeometry(0.068, 0.068, 0.24, 28).rotateZ(Math.PI / 2), grn, { p: [0.065, 0.165, 0] }),
        part(new THREE.CylinderGeometry(0.074, 0.074, 0.03, 28).rotateZ(Math.PI / 2), red, { p: [0.185, 0.165, 0] }),
        part(new THREE.CylinderGeometry(0.045, 0.045, 0.036, 24).rotateZ(Math.PI / 2), 0x1d1d22, { p: [0.189, 0.165, 0] }),
        part(RB(0.13, 0.175, 0.155), red, { p: [-0.115, 0.18, 0] }),
        part(RB(0.165, 0.022, 0.19), grn, { p: [-0.115, 0.278, 0] }),
        part(new THREE.CylinderGeometry(0.02, 0.017, 0.085, 18), 0x1d1d22, { p: [0.13, 0.26, 0] }),
        part(new THREE.CylinderGeometry(0.034, 0.022, 0.032, 18), gold, { p: [0.13, 0.312, 0] }),
        part(new THREE.SphereGeometry(0.027, 18, 12), gold, { p: [0.03, 0.235, 0] }),
        part(new THREE.CylinderGeometry(0.021, 0.021, 0.03, 18).rotateZ(Math.PI / 2), gold, { p: [0.205, 0.245, 0] }),
      ];
    for (const x of [0, 0.1]) L.push(part(new THREE.TorusGeometry(0.0695, 0.0045, 8, 30).rotateY(Math.PI / 2), gold, { p: [x, 0.165, 0] }));
    for (let i = -2; i <= 2; i++) L.push(part(new THREE.BoxGeometry(0.075, 0.012, 0.01), red, { p: [0.225, 0.045, i * 0.026], r: [0, 0, -0.6] }));
    for (const s of [-1, 1])
      L.push(
        part(RB(0.07, 0.07, 0.004, 0.002), 0x120c0a, { p: [-0.115, 0.205, s * 0.078] }),
        part(new THREE.BoxGeometry(0.2, 0.01, 0.008), 0xd8dade, { p: [0.02, 0.058, s * 0.098] }),
      );
    g.add(mesh(merge(L), wood()));
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.018, 18).rotateY(Math.PI / 2), glow(0xffd27a, 4));
    lamp.position.set(0.2215, 0.245, 0);
    g.add(lamp);
    const hl = halo(0xffc060, 0.7, 0.2);
    hl.position.set(0.235, 0.245, 0);
    g.add(hl);
    wheels(g, [
      [-0.115, 0.06],
      [0.02, 0.045],
      [0.13, 0.045],
    ]);
    g.userData.stack = new THREE.Vector3(0.13, 0.335, 0);
    g.userData.len = 0.46;
    cars.push(g);
  }
  const wagon = (col, trim, load) => {
    const g = new THREE.Group(),
      L = [part(RB(0.3, 0.03, 0.15), 0x2a1a12, { p: [0, 0.075, 0] })];
    for (const s of [-1, 1])
      L.push(
        part(RB(0.3, 0.085, 0.016, 0.006), col, { p: [0, 0.13, s * 0.072] }),
        part(RB(0.016, 0.085, 0.15, 0.006), col, { p: [s * 0.143, 0.13, 0] }),
        part(RB(0.312, 0.014, 0.022, 0.005), trim, { p: [0, 0.175, s * 0.072] }),
        part(RB(0.022, 0.014, 0.166, 0.005), trim, { p: [s * 0.143, 0.175, 0] }),
      );
    L.push(part(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 8).rotateZ(Math.PI / 2), 0x8d8f99, { p: [0.19, 0.072, 0] }));
    load(L);
    g.add(mesh(merge(L), wood()));
    wheels(g, [
      [-0.09, 0.045],
      [0.09, 0.045],
    ]);
    g.userData.len = 0.38;
    g.userData.cargo = 0.1;
    cars.push(g);
  };
  wagon(0x2f6fb0, 0xe0b14a, (L) => {
    L.push(
      part(RB(0.1, 0.1, 0.1), 0xf2b632, { p: [-0.07, 0.145, 0], r: [0, 0.3, 0] }),
      part(new THREE.BoxGeometry(0.104, 0.104, 0.02), 0xb8201f, { p: [-0.07, 0.145, 0], r: [0, 0.3, 0] }),
    );
  });
  wagon(0xc23a2e, 0xf4efe2, (L) => {
    for (let i = 0; i < 4; i++)
      L.push(
        part(new THREE.SphereGeometry(0.036, 14, 10), [0xd8262c, 0x2fa36b, 0xf2b632, 0x8a4fbf][i], {
          p: [-0.11 + (i % 2) * 0.05, 0.135 + (i > 1) * 0.025, -0.03 + (i > 1) * 0.05],
        }),
      );
  });
  return cars;
}
export function makeRails(R, k = 1, H = null) {
  const L = [],
    n = Math.round((R * 46) / k),
    y = (a) => (H ? H(Math.cos(a) * R, Math.sin(a) * R) : 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    L.push(
      part(new THREE.BoxGeometry(0.19 * k, 0.014 * k, 0.036 * k), 0x6b4226, {
        p: [Math.cos(a) * R, y(a) + 0.006 * k, Math.sin(a) * R],
        r: [0, -a, 0],
      }),
    );
  }
  const g = new THREE.Group();
  g.add(mesh(merge(L), paint({ roughness: 0.8 }, { lo: 0.75, hi: 1.05 }), true));
  const ml = new THREE.MeshStandardMaterial({ color: 0xc9ccd4, metalness: 1, roughness: 0.3 });
  for (const s of [-1, 1]) {
    const P = [],
      r = R + s * 0.078 * k;
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * TAU;
      P.push([Math.cos(a) * r, y(a) + 0.019 * k, Math.sin(a) * r]);
    }
    g.add(mesh(tube(P, 0.0065 * k, 260, 5, true), ml));
  }
  return g;
}

// ------------------------------------------------------------------ fur + cat
function fur(geo, base, len, layers, dens) {
  const g = new THREE.Group();
  base.userData.isBase = 1;
  g.add(mesh(geo, base));
  for (let i = 1; i <= layers; i++) {
    const h = i / layers,
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uH = { value: h };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vB; uniform float uH;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvB=position; transformed+=objectNormal*uH*${len.toFixed(4)}; transformed.y-=uH*uH*${(len * 0.55).toFixed(4)};`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vB; uniform float uH; ${NOISE}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n vec3 q=vB*${dens.toFixed(1)}; q+=1.3*vec3(vn(vB*17.),vn(vB*17.+7.),vn(vB*17.+13.)); vec3 ci=floor(q),cf=fract(q)-.5; float rn=h31(ci),r2=h31(ci+17.3),r3=h31(ci+41.7); cf+=(vec3(rn,r2,r3)-.5)*.62; float fa=smoothstep(.10,-.06,uH*.98-(r2*.55+rn*.55))*smoothstep(.0,-.22,length(cf)-.74*(1.10-uH*.8)); if(fa<.02) discard; diffuseColor.a*=fa; diffuseColor.rgb*=.80+.26*uH;`,
        );
    };
    m.customProgramCacheKey = () => 'fur' + len + dens;
    const me = mesh(geo, m, false, true);
    me.renderOrder = 2 + i * 0.01;
    g.add(me);
  }
  return g;
}
export function makeCat(small = false) {
  const g = new THREE.Group(),
    or = C(0xe08a3a),
    dk = C(0xa9521a),
    wh = C(0xfbf1e2),
    pk = C(0xe79a94);
  const bodyF = (x, y, z) => {
    const ax = Math.abs(x);
    let d = sdEll(x, y, z, 0, 0.3, -0.32, 0.33, 0.285, 0.5);
    d = smin(d, sdSph(ax, y, z, 0.215, 0.205, -0.56, 0.215), 0.1);
    d = smin(d, sdEll(x, y, z, 0, 0.31, 0.1, 0.235, 0.27, 0.235), 0.14);
    d = smin(d, sdCap(x, y, z, 0, 0.42, 0.1, 0, 0.58, 0.19, 0.185, 0.155), 0.09);
    d = smin(d, sdCap(ax, y, z, 0.135, 0.085, 0.1, 0.125, 0.07, 0.43, 0.088, 0.08), 0.045);
    d = smin(d, sdSph(ax, y, z, 0.125, 0.068, 0.455, 0.079), 0.03);
    return smax(d, -y + 0.004, 0.02);
  };
  const stripes = (x, y, z) => {
    const s = Math.sin(z * 24 + noise3(x * 4, y * 4, z * 4) * 2.6 + Math.abs(x) * 5);
    return sstep(0.35, 0.9, s) * sstep(0.2, 0.42, y);
  };
  const bc = (x, y, z) => {
    const wt = Math.max(
      sstep(0.1, 0.24, z) * sstep(0.46, 0.3, y) * sstep(0.2, 0.1, Math.abs(x)),
      sstep(0.3, 0.38, z) * sstep(0.16, 0.12, y),
      sstep(0.16, 0.24, z) * sstep(0.62, 0.52, y) * sstep(0.17, 0.09, Math.abs(x)),
    );
    return mixC(mixC(or, dk, stripes(x, y, z) * 0.75 + 0.06), wh, wt);
  };
  const res = small ? 60 : 92;
  const bodyG = cached('catB' + res, () => sdfMesh(bodyF, [-0.46, -0.02, -0.9, 0.46, 0.8, 0.58], res, { color: bc }));
  const headF = (x, y, z) => {
    const ax = Math.abs(x);
    let d = sdEll(x, y, z, 0, 0, 0, 0.222, 0.19, 0.19);
    d = smin(d, sdEll(ax, y, z, 0.088, -0.062, 0.095, 0.108, 0.088, 0.095), 0.05);
    d = smin(d, sdEll(ax, y, z, 0.034, -0.058, 0.186, 0.046, 0.037, 0.036), 0.025);
    d = smin(d, sdSph(x, y, z, 0, -0.105, 0.15, 0.042), 0.03);
    const zz = (z + 0.01) * 1.9;
    let e = sdCap(ax, y, zz, 0.135, 0.115, 0, 0.188, 0.285, 0, 0.078, 0.014) * 0.62;
    const hol = sdCap(ax, y, z - 0.058, 0.14, 0.13, 0, 0.18, 0.245, 0, 0.05, 0.006);
    e = smax(e, -hol, 0.012);
    return smin(d, e, 0.025);
  };
  const hc = (x, y, z, nx, ny, nz) => {
    const ax = Math.abs(x);
    if (y > 0.135 && nz > 0.45 && ax > 0.1 && z > -0.02) return mixC(pk, wh, 0.25);
    const wt = Math.max(sstep(0.11, 0.16, z) * sstep(0.005, -0.035, y) * sstep(0.13, 0.08, ax), sstep(-0.07, -0.12, y) * sstep(0.02, 0.1, z));
    const m = sstep(0.4, 0.9, Math.sin(ax * 62 + 1.7)) * sstep(0.055, 0.1, y) * sstep(0.0, 0.06, z) * sstep(0.13, 0.1, ax),
      s2 = sstep(0.5, 0.95, Math.sin(y * 60 + ax * 18)) * sstep(0.13, 0.19, ax) * sstep(0.09, 0.04, y);
    return mixC(mixC(or, dk, Math.max(m, s2) * 0.8 + 0.05), wh, wt);
  };
  const headG = cached('catH' + res, () => sdfMesh(headF, [-0.3, -0.2, -0.24, 0.3, 0.34, 0.26], small ? 48 : 72, { color: hc }));
  const bm = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.5, sheenColor: C(0xffd9b0) }),
    LY = small ? 0 : 11;
  const body = LY ? fur(bodyG, bm(), 0.034, LY, 104) : mesh(bodyG, bm());
  g.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.245);
  head.add(LY ? fur(headG, bm(), 0.022, LY, 118) : mesh(headG, bm()));
  g.add(head);
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Group();
    e.position.set(s * 0.084, 0.016, 0.15);
    e.rotation.y = s * 0.32;
    const pu = { value: 0.01 },
      em = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });
    em.onBeforeCompile = (sh) => {
      sh.uniforms.uPu = pu;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEp=position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEp; uniform float uPu;')
        .replace(
          '#include <color_fragment>',
          'float er=length(vEp.xy); vec3 ir=mix(vec3(.72,.62,.06),vec3(.22,.42,.04),smoothstep(.012,.036,er)); float an=atan(vEp.y,vEp.x); ir*=.82+.18*sin(an*38.); ir=mix(ir,vec3(.02,.012,.01),smoothstep(.036,.041,er)); float pp=length(vEp.xy/vec2(uPu,mix(.033,.029,smoothstep(.01,.027,uPu)))); ir=mix(vec3(.004),ir,smoothstep(.93,1.06,pp)); diffuseColor.rgb=ir;',
        )
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*.32;');
    };
    em.customProgramCacheKey = () => 'cateye';
    const ball = mesh(new THREE.SphereGeometry(0.046, 28, 20), em, false);
    const lm = new THREE.MeshStandardMaterial({ color: 0xc87430, roughness: 1, side: THREE.DoubleSide }),
      lid = mesh(new THREE.SphereGeometry(0.0485, 26, 12, 0, TAU, 0, Math.PI * 0.52), lm, false),
      lash = mesh(
        new THREE.TorusGeometry(0.0483, 0.0024, 6, 40).rotateX(Math.PI / 2).translate(0, -0.003, 0),
        new THREE.MeshStandardMaterial({ color: 0x3a1c0c, roughness: 1 }),
        false,
      );
    lid.add(lash);
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 8, 6), glow(0xffffff, 1.5));
    sp.position.set(-0.013, 0.016, 0.0415);
    e.add(ball, lid, sp);
    e.userData = { pu, lid, sp };
    head.add(e);
    return e;
  });
  const F = [part(new THREE.SphereGeometry(0.019, 14, 10), pk, { p: [0, -0.028, 0.219], s: [1.15, 0.75, 0.7] })];
  for (const s of [-1, 1])
    F.push(
      part(
        tube(
          [
            [0, -0.045, 0.221],
            [s * 0.012, -0.062, 0.22],
            [s * 0.036, -0.066, 0.212],
            [s * 0.052, -0.055, 0.2],
          ],
          0.0036,
          12,
          5,
        ),
        0x4a2213,
      ),
    );
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++)
      F.push(
        part(
          tube(
            [
              [s * 0.055, -0.052 - i * 0.009, 0.205],
              [s * 0.16, -0.036 - i * 0.026, 0.205],
              [s * 0.27, -0.045 - i * 0.04, 0.165],
            ],
            0.0014,
            8,
            4,
          ),
          0xffffff,
        ),
      );
  head.add(mesh(merge(F), plain({ roughness: 0.5 }), false));
  // tail: rebuilt every frame so it can flick
  const TN = 26,
    TR = 9,
    tg = new THREE.BufferGeometry(),
    tp = new Float32Array((TN + 1) * TR * 3),
    tn = new Float32Array((TN + 1) * TR * 3),
    tc = new Float32Array((TN + 1) * TR * 3),
    ti = [];
  for (let i = 0; i <= TN; i++)
    for (let j = 0; j < TR; j++) {
      const c = i > TN * 0.86 ? wh : mixC(or, dk, sstep(0.2, 0.8, Math.sin(i * 1.15)) * 0.75);
      tc.set([c.r, c.g, c.b], (i * TR + j) * 3);
      if (i < TN) {
        const a = i * TR + j,
          b = i * TR + ((j + 1) % TR);
        ti.push(a, a + TR, b, b, a + TR, b + TR);
      }
    }
  tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tg.setAttribute('normal', new THREE.BufferAttribute(tn, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  tg.setIndex(ti);
  const tail = mesh(tg, bm());
  tail.material.side = THREE.DoubleSide;
  tail.frustumCulled = false;
  g.add(tail);
  const pts = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()),
    cur = new THREE.CatmullRomCurve3(pts),
    P = new THREE.Vector3(),
    T = new THREE.Vector3(),
    A = new THREE.Vector3(),
    B = new THREE.Vector3(),
    UPv = new THREE.Vector3(0, 1, 0);
  const st = { yaw: 0, pitch: 0, open: 0.1, peek: 0, alert: 0, blink: 3 };
  g.userData = {
    head,
    eyes,
    h: 0.95,
    st,
    back: new THREE.Vector3(0, 0.6, -0.3),
    update(t, dt, look, alert) {
      // look: point in the cat's own space
      const L = look || A.set(0, 0.5, 3),
        dx = L.x,
        dy = L.y - 0.7,
        dz = L.z - 0.245;
      const k = 1 - Math.exp(-(3 + 7 * alert) * dt);
      st.yaw += (clamp(Math.atan2(dx, dz), -1.15, 1.15) - st.yaw) * k;
      st.pitch += (clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.5) - st.pitch) * k;
      st.alert += (alert - st.alert) * (1 - Math.exp(-6 * dt));
      head.rotation.set(st.pitch, st.yaw, Math.sin(t * 0.4) * 0.05);
      head.position.y = 0.7 + Math.sin(t * 1.5) * 0.006 + st.alert * 0.025;
      body.scale.set(1 + Math.sin(t * 1.5) * 0.008, 1 + Math.sin(t * 1.5) * 0.012, 1);
      st.blink -= dt;
      if (st.blink < 0) st.blink = rnd(2, 6);
      const lid = st.blink < 0.16 ? Math.abs(st.blink - 0.08) / 0.08 : 1,
        sleepy = 0.1 + 0.45 * sstep(0.55, 0.75, Math.sin(t * 0.37));
      st.open += (lerp(sleepy, 1, sstep(0.08, 0.55, st.alert)) - st.open) * (1 - Math.exp(-7 * dt));
      const op = st.open * lid;
      for (const e of eyes) {
        e.userData.lid.rotation.x = lerp(1.02, -0.62, op);
        e.userData.sp.visible = op > 0.45;
        e.userData.pu.value = lerp(0.0075, 0.0285, sstep(0.2, 0.9, st.alert));
      }
      const fk = Math.sin(t * (1.1 + st.alert * 5)) * (0.1 + 0.12 * st.alert) + Math.sin(t * 0.43) * 0.06;
      pts[0].set(0.05, 0.13, -0.74);
      pts[1].set(0.25, 0.075, -0.8);
      pts[2].set(0.44, 0.065, -0.6);
      pts[3].set(0.5 + fk * 0.1, 0.065, -0.34);
      pts[4].set(0.47 + fk * 0.5, 0.07 + Math.abs(fk) * 0.3, -0.1);
      pts[5].set(0.36 + fk * 1.1, 0.08 + Math.max(0, fk) * 0.9, 0.08);
      if (g.userData.hang) {
        pts[2].set(0.4, -0.02, -0.66);
        pts[3].set(0.47 + fk * 0.2, -0.13, -0.6);
        pts[4].set(0.49 + fk * 0.7, -0.25, -0.56 + fk * 0.3);
        pts[5].set(0.45 + fk * 1.5, -0.33 + Math.abs(fk) * 0.5, -0.5 + fk * 0.5);
      }
      for (let i = 0; i <= TN; i++) {
        const u = i / TN;
        cur.getPoint(u, P);
        cur.getTangent(u, T);
        A.crossVectors(T, UPv).normalize();
        B.crossVectors(A, T);
        const r = lerp(0.078, 0.056, u) * Math.sqrt(Math.max(0.0, 1 - Math.pow(u, 12))) + 0.0005;
        for (let j = 0; j < TR; j++) {
          const a = (j / TR) * TAU,
            c = Math.cos(a),
            s = Math.sin(a),
            q = (i * TR + j) * 3,
            nx = A.x * c + B.x * s,
            ny = A.y * c + B.y * s,
            nz = A.z * c + B.z * s;
          tp[q] = P.x + nx * r;
          tp[q + 1] = P.y + ny * r;
          tp[q + 2] = P.z + nz * r;
          tn[q] = nx;
          tn[q + 1] = ny;
          tn[q + 2] = nz;
        }
      }
      tg.attributes.position.needsUpdate = tg.attributes.normal.needsUpdate = true;
    },
  };
  g.userData.update(0, 0.1, null, 0);
  return g;
}

// ------------------------------------------------------------------ your mitten (the mouse cursor)
export function makeMitten(grip = false) {
  const palm = grip
    ? (x, y, z) => {
        let d = sdEll(x, y, z, 0, 0.2, 0, 0.15, 0.17, 0.08);
        d = smin(d, sdCap(x, y * 1, (z + 0.02) * 1.0, -0.055, 0.3, 0, -0.05, 0.36, -0.13, 0.082, 0.068), 0.07);
        d = smin(d, sdCap(x, y, z + 0.02, 0.055, 0.3, 0, 0.05, 0.36, -0.13, 0.082, 0.068), 0.07);
        d = smin(d, sdCap(x, y, z, 0.115, 0.15, -0.01, 0.205, 0.255, -0.1, 0.062, 0.055), 0.045);
        return d;
      }
    : (x, y, z) => {
        let d = sdEll(x, y, z, 0, 0.22, 0, 0.152, 0.2, 0.07);
        d = smin(d, sdEll(x, y, z, 0, 0.36, 0, 0.138, 0.145, 0.062), 0.06);
        d = smin(d, sdCap(x, y, z, 0.11, 0.16, 0, 0.235, 0.325, 0.005, 0.06, 0.054), 0.045);
        return d;
      };
  const f = (x, y, z) => {
      let d = smin(palm(x, y, z), Math.max(Math.hypot(x, z * 1.55) - 0.118, Math.abs(y - 0.04) - 0.06), 0.04);
      return smax(d, -0.02 - y, 0.01);
    },
    cuff = (x, y, z) => {
      const r = Math.hypot(x, z * 1.5) - 0.14 - 0.0045 * Math.cos(Math.atan2(z * 1.5, x) * 26);
      return smax(r, Math.abs(y + 0.035) - 0.062, 0.035);
    };
  const uv = (x, y) => [x * 2.55 + 0.5, y * 2.05 + 0.02],
    T = mittenTex(),
    g = new THREE.Group();
  g.add(
    mesh(
      cached('palm' + grip, () => sdfMesh(f, [-0.24, -0.06, -0.24, 0.34, 0.56, 0.14], 72, { uv })),
      wool(T),
    ),
  );
  g.add(
    mesh(
      cached('cuff', () =>
        sdfMesh(cuff, [-0.18, -0.13, -0.14, 0.18, 0.05, 0.14], 64, { uv: (x, y, z) => [(Math.atan2(z * 1.5, x) / TAU) * 6, y * 3] }),
      ),
      new THREE.MeshPhysicalMaterial({ color: 0xf6efe0, roughness: 1, sheen: 0.8, sheenColor: C(0xffffff) }),
    ),
  );
  return g;
}
let _mt;
function mittenTex() {
  return (
    _mt ||
    (_mt = knit({
      cols: 26,
      rows: 32,
      pal: ['#c01a22', '#fbf3e4', '#7d0d14'],
      px: 20,
      normal: 2.6,
      pat: (i, j) => {
        const x = i - 8,
          y = j - 9;
        if (x >= 0 && x < 9 && y >= 0 && y < 9 && FL[y][x] === '#') return 1;
        if ((j === 5 || j === 21) && i % 2 === 0) return 1;
        if (j === 3 || j === 23) return 1;
        if (j > 25 && (i + j) % 4 === 0) return 1;
        return 0;
      },
    }))
  );
}
