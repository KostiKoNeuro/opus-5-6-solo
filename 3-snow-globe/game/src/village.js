// The village of lost things: terrain, boot house, teapot house, trees, pencil lamp-posts, snowman...
import * as THREE from 'three';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import {
  TAU,
  clamp,
  lerp,
  sstep,
  noise3,
  RNG,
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
  furry,
  C,
  mixC,
  canvasTex,
} from './util.js';
import { paint, plain, snowable, glow, halo, U } from './mats.js';
import { NOISE } from './engine.js';

export const RIN = 0.962,
  GY = -0.43,
  POND = { x: 0.4, z: 0.35, r: 0.165 };
function hRaw(x, z) {
  const r = Math.hypot(x, z);
  let h = GY + 0.022 * noise3(x * 2.3 + 5, 0, z * 2.3) + 0.007 * noise3(x * 8, 3, z * 8);
  h += 0.115 * sstep(0.1, -0.8, z) + 0.02 * sstep(0.62, 0.92, r);
  h = lerp(h, GY - 0.006, 1 - sstep(POND.r * 0.96, POND.r * 1.5, Math.hypot(x - POND.x, z - POND.z)));
  return h;
}
const GN = 200,
  GRID = new Float32Array((GN + 1) * (GN + 1));
for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) GRID[j * (GN + 1) + i] = hRaw((i / GN) * 2 - 1, (j / GN) * 2 - 1);
export function H(x, z) {
  const u = clamp((x + 1) * 0.5 * GN, 0, GN - 0.001),
    v = clamp((z + 1) * 0.5 * GN, 0, GN - 0.001),
    i = u | 0,
    j = v | 0,
    a = u - i,
    b = v - j,
    k = j * (GN + 1) + i;
  return (GRID[k] * (1 - a) + GRID[k + 1] * a) * (1 - b) + (GRID[k + GN + 1] * (1 - a) + GRID[k + GN + 2] * a) * b;
}

/** Footprints: a little canvas the hats draw on as they walk; fresh snowfall wipes it. */
export class Tracks {
  constructor() {
    const c = (this.c = document.createElement('canvas'));
    c.width = c.height = 768;
    this.x = c.getContext('2d');
    this.x.fillStyle = '#000';
    this.x.fillRect(0, 0, 768, 768);
    this.t = new THREE.CanvasTexture(c);
    this.t.generateMipmaps = true;
    this.t.anisotropy = 4;
    this.acc = 0;
    this.dirty = false;
  }
  stamp(x, z, yaw, w = 0.0085, l = 0.013, a = 0.5) {
    const k = this.x;
    k.save();
    k.translate((x + 1) * 384, (z + 1) * 384);
    k.rotate(-yaw);
    k.fillStyle = `rgba(255,255,255,${a})`;
    k.beginPath();
    k.ellipse(0, 0, w * 384, l * 384, 0, 0, 7);
    k.fill();
    k.restore();
    this.dirty = true;
  }
  update(dt, wipe) {
    this.acc += dt;
    if (this.acc < 0.1) return;
    if (wipe > 0.01) {
      this.x.fillStyle = `rgba(0,0,0,${Math.min(0.5, wipe)})`;
      this.x.fillRect(0, 0, 768, 768);
      this.dirty = true;
    }
    if (this.dirty) this.t.needsUpdate = true;
    this.dirty = false;
    this.acc = 0;
  }
}

export function buildTerrain(tracks) {
  const NR = 56,
    NA = 160,
    P = [],
    I = [],
    UV = [];
  for (let a = 0; a <= NA; a++) {
    const an = (a / NA) * TAU,
      cx = Math.cos(an),
      cz = Math.sin(an);
    let rm = 0.88;
    for (let i = 0; i < 12; i++) rm = Math.sqrt(Math.max(0.1, 0.985 * 0.985 - H(cx * rm, cz * rm) ** 2));
    for (let i = 0; i <= NR + 4; i++) {
      let r, y;
      if (i <= NR) {
        r = rm * Math.pow(i / NR, 0.85);
        y = H(cx * r, cz * r) + (i === NR ? 0.004 : 0);
      } else {
        y = H(cx * rm, cz * rm) - (i - NR) * 0.05;
        r = Math.sqrt(0.985 * 0.985 - y * y);
      }
      P.push(cx * r, y, cz * r);
      UV.push(cx * r * 0.5 + 0.5, 0.5 - cz * r * 0.5);
    }
  }
  const n = NR + 5;
  for (let a = 0; a < NA; a++)
    for (let i = 0; i < n - 1; i++) {
      const p = a * n + i,
        q = p + n;
      I.push(p, p + 1, q, q, p + 1, q + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(5) < 0) {
    for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
    g.setIndex(I);
    g.computeVertexNormals();
  }
  const m = new THREE.MeshStandardMaterial({ color: 0xe9eefb, roughness: 0.86, envMapIntensity: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tTr = { value: tracks.t };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP=position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLP; uniform sampler2D tTr; float tr0; ${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n tr0=texture2D(tTr,vec2(vLP.x*.5+.5,.5-vLP.z*.5)).r; diffuseColor.rgb*=1.-.30*tr0*vec3(1.1,.85,.55); float gr=vn(vLP*110.); diffuseColor.rgb*=.95+.08*gr;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { float hh=vn(vLP*70.)*.0016+vn(vLP*24.)*.004-tr0*.006; vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); vec3 gd=sign(dt)*(dFdx(hh)*r1+dFdy(hh)*r2); normal=normalize(abs(dt)*normal-gd); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        { vec3 c=floor(vLP*230.); float s=h31(c); vec3 vd=normalize(vViewPosition); float tw=pow(max(0.,sin(s*400.+dot(vd,vec3(37.,91.,53.))*9.)),30.); totalEmissiveRadiance+=vec3(.9,.95,1.)*step(.986,s)*tw*1.1; }`,
      );
  };
  return mesh(g, m, false, true);
}

export function buildPond() {
  const g = new THREE.Group(),
    m = new THREE.MeshPhysicalMaterial({
      color: 0x9fd0ea,
      roughness: 0.1,
      metalness: 0.0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
    });
  const t = canvasTex(256, 256, (x, w) => {
    x.fillStyle = '#a9d6ea';
    x.fillRect(0, 0, w, w);
    const gr = x.createRadialGradient(128, 128, 20, 128, 128, 128);
    gr.addColorStop(0, '#5fa3c9');
    gr.addColorStop(0.75, '#8cc4de');
    gr.addColorStop(1, '#e8f5fb');
    x.fillStyle = gr;
    x.fillRect(0, 0, w, w);
    const r = RNG(5);
    x.strokeStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 26; i++) {
      x.lineWidth = r() * 1.6 + 0.3;
      x.beginPath();
      const a = r() * 6.28,
        q = r() * 100,
        cx = 128 + Math.cos(a) * q,
        cy = 128 + Math.sin(a) * q;
      x.arc(cx, cy, 12 + r() * 60, r() * 6, r() * 6 + 1);
      x.stroke();
    }
  });
  m.map = t;
  m.color.set(0xffffff);
  const d = mesh(new THREE.CircleGeometry(POND.r * 1.1, 48).rotateX(-Math.PI / 2), m, false, true);
  d.position.set(POND.x, GY - 0.001, POND.z);
  g.add(d);
  return g;
}

// ------------------------------------------------------------------ trees
export function fir({ h = 0.7, r = 0.2, tiers = 6, col = 0x1e5b39, seed = 1, trunk = 0x5a3a22, segs = 88 }) {
  const rg = RNG(seed),
    L = [],
    c0 = C(col),
    c1 = c0.clone().multiplyScalar(0.38),
    y0 = h * 0.14;
  L.push(part(new THREE.CylinderGeometry(r * 0.1, r * 0.13, y0 * 1.6, 10), trunk, { p: [0, y0 * 0.6, 0] }));
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1),
      R = r * lerp(1, 0.26, Math.pow(f, 0.9)),
      yb = lerp(y0, h * 0.8, Math.pow(f, 0.94)),
      th = h * lerp(0.3, 0.22, f),
      br = Math.round(lerp(15, 8, f)),
      ph = rg() * 6.28,
      rings = 7,
      P = [],
      Cc = [],
      I = [];
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * TAU,
          k = i / rings,
          w = Math.pow(0.5 + 0.5 * Math.cos(a * br + ph), 0.7),
          nz = noise3(Math.cos(a) * 5 + seed * 9, t * 3.7, Math.sin(a) * 5),
          rr = R * Math.pow(k, 1.15) * (1 - (1 - w) * 0.34 * k + nz * 0.1 * k),
          droop = -Math.pow(k, 2.2) * th * 0.16 * (1 + (w - 0.5) * 0.9);
        P.push(Math.cos(a) * rr, yb + th * (1 - k) + droop, Math.sin(a) * rr);
        const cc = mixC(c1, c0, 0.25 + 0.75 * k * (0.35 + 0.65 * w)).multiplyScalar(1 + nz * 0.22);
        Cc.push(cc.r, cc.g, cc.b);
      }
    const n = segs + 1;
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < segs; j++) {
        const p = i * n + j;
        I.push(p, p + 1, p + n, p + 1, p + n + 1, p + n);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    L.push(g);
    const under = new THREE.ConeGeometry(R * 0.8, th * 0.12, 20, 1, false).rotateX(Math.PI).translate(0, yb - th * 0.06, 0);
    L.push(part(under, c1));
  }
  return merge(L);
}
const firMat = () => paint({ roughness: 0.92, side: THREE.DoubleSide }, { lo: 0.4, hi: 0.75, thick: 0.006 });
export function smallFir(h, seed) {
  const g = new THREE.Group();
  g.add(mesh(fir({ h, r: h * 0.33, tiers: 4, seed, col: [0x1f5d3d, 0x2a6b46, 0x17503a][seed % 3], segs: 56 }), firMat()));
  return g;
}

export const BULBS = [0xff3b30, 0xffc53d, 0x3ddc84, 0x3fa9ff, 0xff6ad5, 0xffa23d];
export function christmasTree() {
  const g = new THREE.Group(),
    h = 0.74,
    r = 0.205;
  g.add(mesh(fir({ h, r, tiers: 7, seed: 3, col: 0x1d6540 }), firMat()));
  // the pot is a thimble
  const th = latheS(
    [
      [0.044, 0.004],
      [0.052, 0.0],
      [0.054, 0.008],
      [0.05, 0.014],
      [0.046, 0.07],
      [0.049, 0.077],
      [0.044, 0.078],
    ],
    28,
    20,
  );
  g.add(mesh(th, new THREE.MeshStandardMaterial({ color: 0xcfd3da, metalness: 1, roughness: 0.28 })));
  const rg = RNG(11),
    lights = [],
    n = 58;
  const cone = (f, a, k = 1) => {
    const R = r * lerp(1, 0.1, f) * (0.86 + 0.1 * Math.sin(a * 5)) * k;
    return [Math.cos(a) * R, lerp(h * 0.15, h * 0.93, f), Math.sin(a) * R];
  };
  const garl = [];
  for (let i = 0; i <= 90; i++) {
    const f = i / 90,
      a = f * TAU * 4.3;
    garl.push(cone(f * 0.93, a, 1.0));
  }
  g.add(mesh(tube(garl, 0.0032, 260, 5), new THREE.MeshStandardMaterial({ color: 0xffc64d, metalness: 0.9, roughness: 0.3 })));
  const bm = glow(0xffffff, 1),
    im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0074, 10, 8), bm, n),
    m = new THREE.Matrix4();
  im.frustumCulled = false;
  for (let i = 0; i < n; i++) {
    const f = Math.pow((i + 0.5) / n, 1.25) * 0.94,
      a = i * 2.399963 + rg() * 0.5,
      p = cone(f, a, 1.05);
    im.setMatrixAt(i, m.makeTranslation(...p));
    lights.push({ c: C(BULBS[i % BULBS.length]), ph: rg() * 6 });
    im.setColorAt(i, lights[i].c);
  }
  g.add(im);
  // ornaments: lost buttons
  const bt = (hex, p, a, s) => {
    const b = new THREE.Group(),
      geo = lathe(
        [
          [0.0, 0.006],
          [0.013, 0.005],
          [0.015, 0.0065],
          [0.0175, 0.004],
          [0.0165, 0],
          [0, 0],
        ],
        24,
      );
    const me = mesh(geo, new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.28, clearcoat: 1 }));
    me.rotation.x = Math.PI / 2;
    b.add(me);
    for (const [u, v] of [
      [-1, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
    ]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 8), new THREE.MeshBasicMaterial({ color: 0x140a08 }));
      d.position.set(u * 0.0042, v * 0.0042, 0.0061);
      b.add(d);
    }
    b.position.set(...p);
    b.rotation.y = Math.PI / 2 - a;
    b.scale.setScalar(s);
    g.add(b);
  };
  [0xe23b3b, 0xf6e7c8, 0x2f7fd0, 0xf2b632, 0xd94f9a, 0xe23b3b, 0xf6e7c8, 0x2fa36b, 0xf2b632, 0x8a4fbf].forEach((c, i) => {
    const f = 0.06 + i * 0.083,
      a = 1.0 + i * 2.1;
    bt(c, cone(f, a, 1.06), a, 1.35 - f * 0.5);
  });
  const st = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2,
      q = i % 2 ? 0.017 : 0.04;
    st[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
  }
  st.closePath();
  const sg = new THREE.ExtrudeGeometry(st, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.006, bevelSegments: 2 });
  sg.translate(0, 0, -0.004);
  const star = mesh(
    sg,
    new THREE.MeshStandardMaterial({ color: 0xffc23d, emissive: 0xffa21a, emissiveIntensity: 1.8, metalness: 0.4, roughness: 0.3 }),
  );
  star.position.y = h * 1.03;
  g.add(star);
  const hl = halo(0xffb84a, 0.55, 0.22);
  hl.position.copy(star.position);
  g.add(hl);
  g.userData = {
    star,
    update(t, on) {
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const L = lights[i],
          k = on * (0.35 + 2.6 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 + L.ph + (i % 3) * 2.1), 2));
        im.setColorAt(i, c.copy(L.c).multiplyScalar(k + 0.06));
      }
      im.instanceColor.needsUpdate = true;
      star.material.emissiveIntensity = 1.8 * on;
      hl.material.opacity = on;
    },
  };
  return g;
}

// ------------------------------------------------------------------ houses
const winM = () => new THREE.MeshStandardMaterial({ color: 0x2a1604, emissive: 0xffa646, emissiveIntensity: 2.6, roughness: 0.4 });
function windowPane(w, h, round, frame = 0x5a3018) {
  const g = new THREE.Group(),
    s = new THREE.Shape();
  if (round) s.absellipse(0, 0, w / 2, h / 2, 0, TAU);
  else {
    s.moveTo(-w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2);
    s.lineTo(w / 2, h * 0.2);
    s.absarc(0, h * 0.2, w / 2, 0, Math.PI);
    s.closePath();
  }
  const pane = new THREE.Mesh(new THREE.ShapeGeometry(s, 16), winM());
  g.add(pane);
  const f = [],
    fr = 0.0055;
  if (round) f.push(part(new THREE.TorusGeometry(w / 2, fr, 8, 28), frame));
  else {
    const pts = s.getPoints(12).map((p) => [p.x, p.y, 0]);
    f.push(part(tube(pts, fr, 48, 6, true), frame));
    f.push(part(new THREE.BoxGeometry(w * 1.35, 0.011, 0.02), frame, { p: [0, -h / 2 - 0.004, 0.006] }));
  }
  f.push(
    part(new THREE.BoxGeometry(0.004, h * 1.02, 0.005), frame, { p: [0, round ? 0 : h * 0.08, 0.002] }),
    part(new THREE.BoxGeometry(w, 0.004, 0.005), frame, { p: [0, 0, 0.002] }),
  );
  g.add(mesh(merge(f), paint({ roughness: 0.7 })));
  g.userData.pane = pane;
  return g;
}
function door(w, h, col) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, 0, Math.PI);
  s.closePath();
  const g = new THREE.Group();
  const L = [part(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 14 }), col)],
    pts = [
      [-w / 2, 0, 0.008],
      [-w / 2, h - w / 2, 0.008],
    ];
  for (let i = 1; i < 10; i++) {
    const a = Math.PI - (i / 10) * Math.PI;
    pts.push([(Math.cos(a) * w) / 2, h - w / 2 + (Math.sin(a) * w) / 2, 0.008]);
  }
  pts.push([w / 2, h - w / 2, 0.008], [w / 2, 0, 0.008]);
  L.push(part(tube(pts, 0.007, 40, 6), 0x4a2612));
  for (const x of [-0.2, 0.2]) L.push(part(new THREE.BoxGeometry(0.0025, h * 0.8, 0.003), 0x2c1408, { p: [x * w, h * 0.42, 0.013] }));
  L.push(part(new THREE.SphereGeometry(0.0055, 10, 8), 0xf2b632, { p: [w * 0.3, h * 0.42, 0.017] }));
  g.add(mesh(merge(L), paint({ roughness: 0.6 })));
  return g;
}
export function bootHouse() {
  const g = new THREE.Group();
  const f = (x, y, z) => {
    // leather winter boot, toe towards +z
    let d = sdCap(x, y, z, 0, 0.43, -0.004, 0, 0.14, -0.012, 0.098, 0.086);
    d = smin(d, sdEll(x, y, z, 0, 0.078, -0.015, 0.088, 0.075, 0.098), 0.05);
    d = smin(d, sdEll(x, y, z, 0.004, 0.066, 0.145, 0.083, 0.07, 0.112), 0.085);
    d = smin(d, sdCap(x, y, z, 0, 0.165, 0.01, 0.003, 0.095, 0.12, 0.068, 0.058), 0.06);
    d = smax(d, y - 0.43, 0.012);
    d = smax(d, 0.02 - y, 0.012);
    d -= 0.003 * Math.sin(y * 60 + z * 26) * sstep(0.1, 0.17, y) * sstep(0.33, 0.24, y);
    return d;
  };
  const lea = C(0xa5632f),
    dk = C(0x6e3a1a),
    cr = C(0xd9a266);
  const geo = sdfMesh(f, [-0.14, 0, -0.16, 0.14, 0.47, 0.29], 74, {
    color: (x, y, z) => {
      const n = noise3(x * 22, y * 22, z * 22);
      if (z > 0.165 + 0.02 * Math.cos(x * 26)) return mixC(dk, lea, 0.25 + n * 0.2);
      if (y < 0.115 && z < -0.055) return mixC(dk, lea, 0.3);
      if (Math.abs(x) < 0.034 && z > 0.03 && y > 0.15) return mixC(cr, lea, 0.35 + n * 0.2);
      return mixC(lea, dk, 0.22 + n * 0.26);
    },
  });
  g.add(mesh(geo, paint({ roughness: 0.52, envMapIntensity: 0.9 }, { lo: 0.58, hi: 0.92, thick: 0.008 })));
  const sole = new THREE.Shape();
  {
    const o = [
      [0, -0.118],
      [0.062, -0.1],
      [0.09, -0.04],
      [0.08, 0.03],
      [0.088, 0.12],
      [0.084, 0.2],
      [0.05, 0.252],
      [0.0, 0.268],
      [-0.05, 0.252],
      [-0.082, 0.2],
      [-0.086, 0.12],
      [-0.08, 0.03],
      [-0.09, -0.04],
      [-0.062, -0.1],
    ].map((p) => new THREE.Vector2(p[0] * 1.02, -p[1] * 1.0));
    const c = new THREE.SplineCurve([...o, o[0]]);
    sole.setFromPoints(c.getPoints(60));
  }
  const L = [
    part(
      new THREE.ExtrudeGeometry(sole, { depth: 0.024, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).rotateX(
        -Math.PI / 2,
      ),
      0x2b1a12,
    ),
    part(new THREE.CylinderGeometry(0.074, 0.078, 0.022, 24).scale(1, 1, 0.8), 0x2b1a12, { p: [0, -0.006, -0.05] }),
  ];
  for (let i = 0; i < 5; i++) {
    const y = 0.175 + i * 0.042,
      z = 0.088 + (i === 0 ? 0.022 : i === 1 ? 0.006 : 0);
    for (const s of [-1, 1])
      L.push(
        part(new THREE.CapsuleGeometry(0.0048, 0.064, 4, 8), 0xd8262c, { p: [0, y, z + 0.008], r: [0, 0, Math.PI / 2 + s * 0.33] }),
        part(new THREE.TorusGeometry(0.0062, 0.0026, 6, 12), 0xe8b64a, { p: [s * 0.036, y + 0.012, z - 0.001] }),
      );
  }
  for (const s of [-1, 1])
    L.push(
      part(new THREE.TorusGeometry(0.021, 0.0045, 8, 20).scale(1.25, 0.8, 1), 0xd8262c, { p: [s * 0.027, 0.372, 0.108], r: [0, s * 0.3, s * 0.5] }),
      part(new THREE.CapsuleGeometry(0.0042, 0.04, 4, 8), 0xd8262c, { p: [s * 0.018, 0.345, 0.11], r: [0, 0, s * 0.4] }),
    );
  g.add(mesh(merge(L), paint({ roughness: 0.6 }, { lo: 0.7, hi: 1 })));
  g.add(
    mesh(
      furry(new THREE.TorusGeometry(0.098, 0.021, 14, 56).rotateX(Math.PI / 2).translate(0, 0.422, -0.004), 2600, 0.0165, 0.0036),
      new THREE.MeshPhysicalMaterial({ color: 0xf7ecd9, vertexColors: true, roughness: 1, sheen: 1, sheenColor: C(0xffffff) }),
    ),
  );
  // roof = a folded paper-red cone with a stove pipe
  const roof = mesh(
    latheS(
      [
        [0.128, 0.425],
        [0.12, 0.44],
        [0.078, 0.505],
        [0.036, 0.567],
        [0.004, 0.6],
      ],
      40,
      24,
    ),
    paint({ color: 0xb5282b, roughness: 0.8 }, { lo: 0.3, hi: 0.62, thick: 0.013 }),
  );
  g.add(roof);
  const pipe = merge([
    part(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 14), 0x595d66, { p: [0.046, 0.55, -0.02], s: [1, 1.5, 1] }),
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14), 0x595d66, { p: [0.046, 0.642, -0.02] }),
    part(new THREE.ConeGeometry(0.026, 0.018, 14), 0x595d66, { p: [0.046, 0.668, -0.02] }),
  ]);
  g.add(mesh(pipe, paint({ metalness: 0.7, roughness: 0.45 })));
  const W = [];
  const w = (x, y, z, ry, sz, rd) => {
    const q = windowPane(sz, sz * 1.15, rd);
    q.position.set(x, y, z);
    q.rotation.y = ry;
    g.add(q);
    W.push(q.userData.pane);
  };
  w(0.099, 0.33, -0.004, Math.PI / 2 - 0.1, 0.058, true);
  w(-0.099, 0.3, -0.004, -Math.PI / 2 + 0.1, 0.058, true);
  w(0.091, 0.185, -0.02, Math.PI / 2, 0.05, true);
  w(0.0865, 0.098, 0.145, Math.PI / 2 - 0.05, 0.042, true);
  w(-0.08, 0.098, 0.15, -Math.PI / 2 + 0.05, 0.042, true);
  const dr = door(0.066, 0.115, 0x2f7f86);
  dr.position.set(0.079, 0.02, 0.045);
  dr.rotation.y = Math.PI / 2 - 0.02;
  g.add(dr);
  g.userData = {
    panes: W,
    smoke: new THREE.Vector3(0.046, 0.685, -0.02),
    door: new THREE.Vector3(0.17, 0, 0.045),
    top: new THREE.Vector3(0.0, 0.6, 0),
  };
  return g;
}
export function teapotHouse() {
  const g = new THREE.Group(),
    tp = new TeapotGeometry(0.125, 14, true, true, true, true, true);
  tp.translate(0, 0.125, 0);
  const p = tp.attributes.position,
    base = C(0x2a86a8),
    wh = C(0xf4efe2),
    col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      r = Math.hypot(x, z),
      a = Math.atan2(z, x);
    let c = base;
    if (r < 0.215 && y > 0.03 && y < 0.2) {
      const u = (a * 13) / TAU,
        row = (y - 0.055) / 0.055,
        ro = Math.round(row),
        k = Math.hypot((((u + (ro & 1) * 0.5 - Math.round(u + (ro & 1) * 0.5)) * 0.095 * r) / 0.2) * 6.0, (row - ro) * 0.055 * 1.0);
      if (k < 0.0125 && ro >= 0 && ro < 3) c = wh;
    }
    if (y < 0.018 || (y > 0.213 && y < 0.226)) c = wh;
    col.set([c.r, c.g, c.b], i * 3);
  }
  tp.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(
    mesh(
      tp,
      snowable(
        new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide }),
        { lo: 0.52, hi: 0.85, thick: 0.01 },
      ),
    ),
  );
  const W = [];
  for (const [a, y, s] of [
    [0.95, 0.15, 0.056],
    [2.2, 0.15, 0.056],
    [-1.4, 0.15, 0.056],
  ]) {
    const q = windowPane(s, s, true, 0xf4efe2),
      R = 0.157;
    q.position.set(Math.cos(a) * R, y, Math.sin(a) * R);
    q.rotation.y = Math.PI / 2 - a;
    q.rotation.order = 'YXZ';
    q.rotation.x = -0.12;
    g.add(q);
    W.push(q.userData.pane);
  }
  const dr = door(0.082, 0.128, 0xc23a2e);
  dr.position.set(0.0, 0.0, 0.15);
  g.add(dr);
  g.userData = { panes: W, smoke: new THREE.Vector3(0.255, 0.205, 0), door: new THREE.Vector3(0, 0, 0.235), top: new THREE.Vector3(0, 0.27, 0) };
  return g;
}
export function pencilPost(col, h = 0.42) {
  const g = new THREE.Group(),
    r = 0.0125,
    L = [
      part(new THREE.CylinderGeometry(r, r, h * 0.84, 6), col, { p: [0, h * 0.42, 0] }),
      part(new THREE.CylinderGeometry(r * 1.04, r * 1.04, h * 0.07, 16), 0xd8dade, { p: [0, h * 0.875, 0] }),
      part(new THREE.CylinderGeometry(r * 0.98, r * 0.98, h * 0.07, 16), 0xf28aa0, { p: [0, h * 0.945, 0] }),
      part(new THREE.SphereGeometry(r * 0.98, 16, 8, 0, TAU, 0, 1.57).scale(1, 0.5, 1), 0xf28aa0, { p: [0, h * 0.98, 0] }),
    ];
  for (const q of [0.855, 0.895]) L.push(part(new THREE.TorusGeometry(r * 1.06, 0.0012, 5, 18).rotateX(Math.PI / 2), 0x9a9ca3, { p: [0, h * q, 0] }));
  g.add(mesh(merge(L), paint({ roughness: 0.42 }, { lo: 0.7, hi: 1 })));
  g.userData.tip = new THREE.Vector3(0, h * 0.9, 0);
  return g;
}
export function gift(sz, col, rib) {
  const g = new THREE.Group(),
    [a, b, c] = sz,
    L = [
      part(new THREE.BoxGeometry(a, b, c), col, { p: [0, b / 2, 0] }),
      part(new THREE.BoxGeometry(a * 1.02, b * 1.02, c * 0.16), rib, { p: [0, b / 2, 0] }),
      part(new THREE.BoxGeometry(a * 0.16, b * 1.02, c * 1.02), rib, { p: [0, b / 2, 0] }),
    ];
  for (const s of [-1, 1])
    L.push(part(new THREE.TorusGeometry(a * 0.17, a * 0.045, 6, 14).scale(1.3, 0.8, 1), rib, { p: [s * a * 0.19, b * 1.12, 0], r: [0, 0, s * 0.5] }));
  g.add(mesh(merge(L), paint({ roughness: 0.5 }, { lo: 0.66, hi: 0.95 })));
  return g;
}
export function snowmanParts() {
  const sm = new THREE.MeshStandardMaterial({ color: 0xeef2fb, roughness: 0.9 }),
    ball = (r) => mesh(noisy(new THREE.SphereGeometry(r, 32, 24), r * 0.07, (5 / r) * 0.35), sm),
    coal = new THREE.MeshStandardMaterial({ color: 0x17151a, roughness: 0.7 });
  const mk = (r) => {
    const g = new THREE.Group();
    const b = ball(r);
    b.position.y = r;
    g.add(b);
    return g;
  };
  const A = mk(0.066),
    B = mk(0.05),
    D = mk(0.037);
  for (const y of [0.035, 0.06]) {
    const c = mesh(new THREE.SphereGeometry(0.0058, 10, 8), coal);
    c.position.set(0, y, 0.0485 - Math.abs(y - 0.05) * 0.16);
    B.add(c);
  }
  for (const s of [-1, 1]) {
    const st = tube(
        [
          [s * 0.045, 0.055, 0],
          [s * 0.075, 0.07, 0.004],
          [s * 0.098, 0.098, 0.002],
        ],
        0.003,
        12,
        6,
      ),
      tw = tube(
        [
          [s * 0.078, 0.073, 0.004],
          [s * 0.098, 0.072, 0.008],
        ],
        0.0022,
        6,
        5,
      );
    B.add(mesh(merge([part(st, 0x4a2f1b), part(tw, 0x4a2f1b)]), plain({ roughness: 0.9 })));
  }
  const face = new THREE.Group();
  face.position.y = 0.037;
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.0052, 10, 8), coal);
    e.position.set(s * 0.0125, 0.009, 0.0345);
    face.add(e);
  }
  for (let i = 0; i < 5; i++) {
    const e = mesh(new THREE.SphereGeometry(0.0026, 8, 6), coal),
      a = -0.6 + i * 0.3;
    e.position.set(Math.sin(a) * 0.017, -0.01 - Math.cos(a) * 0.005 + 0.002, 0.0345);
    face.add(e);
  }
  const car = mesh(
    new THREE.ConeGeometry(0.0068, 0.036, 10).rotateX(Math.PI / 2).translate(0, 0, 0.018),
    new THREE.MeshStandardMaterial({ color: 0xf07a1c, roughness: 0.6 }),
  );
  car.position.set(0, 0, 0.035);
  face.add(car);
  D.add(face);
  const hat = mesh(
    latheS(
      [
        [0.026, 0.0],
        [0.029, 0.001],
        [0.0275, 0.006],
        [0.0235, 0.032],
        [0.02, 0.036],
        [0.001, 0.037],
      ],
      24,
      18,
    ),
    new THREE.MeshStandardMaterial({ color: 0xc9ced8, metalness: 1, roughness: 0.3 }),
  );
  hat.position.y = 0.066;
  hat.rotation.z = 0.16;
  D.add(hat);
  D.userData = { face, car, hat };
  return [A, B, D];
}
export function campfire() {
  const g = new THREE.Group(),
    L = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    L.push(
      part(noisy(new THREE.SphereGeometry(0.0125, 10, 8), 0.004, 90, i), 0x8d8f99, {
        p: [Math.cos(a) * 0.05, 0.004, Math.sin(a) * 0.05],
        s: [1, 0.8, 1],
      }),
    );
  }
  // logs are matchsticks
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const m = merge([
      part(new THREE.BoxGeometry(0.0085, 0.075, 0.0085), 0xe2bd83, { p: [0, 0.0375, 0] }),
      part(new THREE.SphereGeometry(0.0078, 10, 8).scale(1, 1.35, 1), i % 2 ? 0x1c1414 : 0xb8242a, { p: [0, 0.078, 0] }),
    ]);
    m.applyMatrix4(new THREE.Matrix4().makeRotationZ(0.7));
    m.applyMatrix4(new THREE.Matrix4().makeRotationY(a));
    m.translate(Math.cos(a) * 0.04, 0, -Math.sin(a) * 0.04);
    L.push(m);
  }
  g.add(mesh(merge(L), paint({ roughness: 0.85 }, { lo: 0.8, hi: 1.1 })));
  const fl = flame(0.085, 0.115);
  fl.position.y = 0.058;
  g.add(fl);
  const hl = halo(0xff8a2a, 0.5, 0.34);
  hl.position.y = 0.05;
  g.add(hl);
  g.userData = {
    flame: fl,
    hl,
    update(t, on) {
      fl.userData.set(t, on);
      hl.material.opacity = on * (0.8 + 0.2 * Math.sin(t * 13) * Math.sin(t * 7.3));
    },
  };
  return g;
}
/** Billboard fire. */
export function flame(w, h, slim = 0) {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uOn: { value: 1 }, uW: { value: w }, uH: { value: h }, uL: { value: new THREE.Vector2() }, uSl: { value: slim } },
    vertexShader:
      'varying vec2 v; uniform float uW,uH; uniform vec2 uL; void main(){ v=uv; vec3 up=normalize((modelMatrix*vec4(0.,1.,0.,0.)).xyz); vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; float s=length(modelMatrix[0].xyz); vec3 f=normalize(cameraPosition-c); vec3 r=normalize(cross(up,f)); vec3 p=c+r*(position.x*uW*s)+up*((position.y+.32)*uH*s); float k=position.y+.5; p+=r*uL.x*k*k*s*uH+f*0.012*s; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
    fragmentShader: `varying vec2 v; uniform float uT,uOn,uSl; ${NOISE}
      void main(){ vec2 p=vec2(v.x*2.-1.,v.y); float n=vn(vec3(p.x*2.2,p.y*2.4-uT*2.6,uT*.7))-.5; float n2=vn(vec3(p.x*6.,p.y*5.-uT*5.,uT))-.5; float am=mix(1.,.16,uSl); p.x+=(n*.75+n2*.35)*p.y*am; float y=p.y/max(uOn,.05);
        float w=mix(.62,.40,uSl)*pow(max(0.,1.-y),mix(.62,.55,uSl))*smoothstep(-.02,mix(.16,.26,uSl),y)*1.15; float d=w-abs(p.x)+n2*.10*am; float a=smoothstep(0.,.20,d); float c=smoothstep(.06,.46,d+(1.-y)*.16);
        vec3 col=mix(vec3(1.,.22,.03),vec3(1.,.62,.14),smoothstep(.0,.25,d)); col=mix(col,vec3(1.,.93,.62),c); col=mix(col,vec3(.25,.42,1.),uSl*smoothstep(.17,.03,y)*.7); gl_FragColor=vec4(col*a*uOn*mix(2.2,3.4,uSl),1.); }`,
  });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  f.frustumCulled = false;
  f.renderOrder = 5;
  f.userData.set = (t, on, lx = 0) => {
    m.uniforms.uT.value = t;
    m.uniforms.uOn.value = on;
    m.uniforms.uL.value.x = lx;
    f.visible = on > 0.02;
  };
  return f;
}
