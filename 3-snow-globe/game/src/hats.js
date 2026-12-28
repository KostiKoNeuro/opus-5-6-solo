// The inhabitants: lost winter hats that grew eyes, mittens and very quick little feet.
import * as THREE from 'three';
import { latheS, lathe, mesh, merge, part, noisy, furry, C, canvasTex, tube, keep } from './util.js';
import { knit, wool, felt } from './mats.js';

const S = 1.32; // overall inhabitant scale
const FLAKE = ['....#....', '..#.#.#..', '...###...', '.#..#..#.', '#########', '.#..#..#.', '...###...', '..#.#.#..', '....#....'];
const HEART = ['..#...#..', '.###.###.', '.#######.', '..#####..', '...###...', '....#....'];
const bmp = (b, i, j, w, ox = 0) => {
  const x = (((i + ox) % w) + w) % w;
  return j >= 0 && j < b.length && b[b.length - 1 - j][x] === '#';
};
export const PAT = {
  stripes: (i, j) => (j % 6 < 3 ? 0 : 1),
  thin: (i, j) => (j % 5 === 0 ? 1 : j % 5 === 2 ? 2 : 0),
  zig: (i, j) => {
    const k = Math.abs((i % 6) - 3);
    return (j + k) % 8 < 2 ? 1 : (j + k) % 8 === 4 ? 2 : 0;
  },
  dots: (i, j) => ((i % 4 === 0 && j % 4 === 0) || (i % 4 === 2 && j % 4 === 2) ? 1 : 0),
  nordic: (i, j) => (bmp(FLAKE, i, j - 3, 12, 1) ? 1 : j === 1 || j === 13 ? 1 : (j === 15 || j === 16) && (i + j) % 2 ? 2 : 0),
  heart: (i, j) => (bmp(HEART, i, j - 4, 12, 1) ? 1 : j % 12 === 1 ? 2 : 0),
  check: (i, j) => (Math.floor(i / 3) + Math.floor(j / 3)) % 2,
};

const DOME = [
  [0.0445, 0.017],
  [0.0475, 0.03],
  [0.0465, 0.044],
  [0.0405, 0.058],
  [0.029, 0.07],
  [0.014, 0.0775],
  [0.001, 0.079],
];
const domeG = latheS(DOME, 28, 26),
  brimG = latheS(
    [
      [0.04, 0.0],
      [0.0475, 0.001],
      [0.051, 0.008],
      [0.051, 0.016],
      [0.048, 0.0225],
      [0.0435, 0.023],
    ],
    28,
    16,
  );
const pomG = furry(new THREE.SphereGeometry(0.0145, 16, 12), 620, 0.0085, 0.0019),
  pomS = furry(new THREE.SphereGeometry(0.01, 14, 10), 420, 0.0062, 0.0015);
const ringG = furry(new THREE.TorusGeometry(0.044, 0.0095, 12, 40).rotateX(Math.PI / 2).translate(0, 0.01, 0), 1500, 0.0065, 0.0019);
const bodyG = noisy(new THREE.SphereGeometry(0.0375, 24, 18), 0.0028, 150);
const footG = new THREE.SphereGeometry(1, 14, 10).scale(0.0138, 0.0098, 0.0205).translate(0, 0.0078, 0.006);
const armG = merge([
  part(new THREE.CapsuleGeometry(0.0048, 0.022, 4, 8), 0x241a22, { p: [0, -0.013, 0] }),
  part(new THREE.SphereGeometry(0.0112, 14, 10), 0xffffff, { p: [0, -0.031, 0] }),
  part(new THREE.SphereGeometry(0.0052, 8, 6), 0xffffff, { p: [0.0085, -0.026, 0.003] }),
]);
const eyeG = merge([-1, 1].map((s) => part(new THREE.SphereGeometry(1, 16, 12), null, { p: [s * 0.0142, 0, 0], s: [0.0088, 0.0122, 0.0052] })));

[domeG, brimG, pomG, pomS, ringG, bodyG, footG, armG, eyeG].forEach(keep);

const bodyM = new THREE.MeshStandardMaterial({ color: 0x1b131a, roughness: 1 });
const matCache = new Map();
const tint = (hex, o = {}) => {
  const k = hex + JSON.stringify(o);
  if (!matCache.has(k))
    matCache.set(
      k,
      new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.95,
        sheen: 0.4,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(0.5, 0.5, 0.5),
        ...o,
      }),
    );
  return matCache.get(k);
};
const fluff = (hex, o = {}) => tint(hex, { vertexColors: true, ...o });
const armMats = new Map();
const armMat = (hex) => {
  if (!armMats.has(hex)) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = { value: new THREE.Color(hex) };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uT;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vColor.r>.6 ? uT : vColor.rgb;');
    };
    m.customProgramCacheKey = () => 'arm';
    armMats.set(hex, m);
  }
  return armMats.get(hex);
};
const ribTex = (a) => knit({ cols: 30, rows: 4, pal: [a, a], pat: () => 0, px: 14, rib: () => true });

const KINDS = {
  beanie(o) {
    const g = new THREE.Group(),
      t = knit({ cols: 24, rows: 18, pal: o.pal, pat: PAT[o.pat], px: 14 });
    g.add(mesh(domeG, wool(t)));
    g.add(mesh(brimG, wool(ribTex(o.brim))));
    const p = mesh(pomG, fluff(o.pom));
    p.position.y = 0.089;
    g.add(p);
    g.userData.pom = p;
    g.userData.top = 0.105;
    return g;
  },
  santa(o) {
    const g = new THREE.Group(),
      geo = latheS(
        [
          [0.043, 0.012],
          [0.0425, 0.028],
          [0.036, 0.05],
          [0.0255, 0.074],
          [0.0145, 0.095],
          [0.004, 0.11],
          [0.001, 0.112],
        ],
        26,
        28,
      ),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, (p.getY(i) - 0.036) / 0.076);
      p.setX(i, p.getX(i) + t * t * 0.052);
      p.setY(i, p.getY(i) - t * t * 0.04);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, tint(0xc4161c)));
    g.add(mesh(ringG, fluff(0xfbf7ee)));
    const b = mesh(pomS, fluff(0xfbf7ee));
    b.position.set(0.053, 0.068, 0);
    g.add(b);
    g.userData.pom = b;
    g.userData.top = 0.08;
    return g;
  },
  tophat() {
    const g = new THREE.Group(),
      m = new THREE.MeshPhysicalMaterial({
        color: 0x17161c,
        roughness: 0.55,
        sheen: 1,
        sheenRoughness: 0.3,
        sheenColor: new THREE.Color(0.3, 0.3, 0.42),
      });
    const geo = lathe(
      [
        [0.0, 0.004],
        [0.04, 0.002],
        [0.066, 0.0],
        [0.0705, 0.003],
        [0.069, 0.0065],
        [0.045, 0.0085],
        [0.0415, 0.012],
        [0.0385, 0.045],
        [0.0405, 0.078],
        [0.0435, 0.092],
        [0.041, 0.095],
        [0.001, 0.095],
      ],
      36,
    );
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      if (p.getY(i) < 0.01) p.setY(i, p.getY(i) + x * x * 2.6);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, m));
    g.add(
      mesh(
        latheS(
          [
            [0.0418, 0.012],
            [0.0425, 0.018],
            [0.0408, 0.03],
            [0.0395, 0.031],
          ],
          36,
          8,
        ),
        tint(0xa3122a),
      ),
    );
    const pin = mesh(
      new THREE.SphereGeometry(0.008, 12, 8).scale(1, 1, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xffc64d, metalness: 1, roughness: 0.25 }),
    );
    pin.position.set(0.022, 0.021, 0.036);
    g.add(pin);
    g.userData.top = 0.097;
    return g;
  },
  ushanka() {
    const g = new THREE.Group();
    g.add(
      mesh(
        latheS(
          [
            [0.041, 0.006],
            [0.0465, 0.026],
            [0.0455, 0.044],
            [0.036, 0.058],
            [0.016, 0.064],
            [0.001, 0.065],
          ],
          26,
          22,
        ),
        tint(0x5b4632),
      ),
    );
    const fur = fluff(0xb8966b);
    g.add(mesh(furry(new THREE.TorusGeometry(0.043, 0.0115, 12, 36).rotateX(Math.PI / 2).translate(0, 0.012, 0), 1500, 0.008, 0.0021), fur));
    g.add(mesh(furry(new THREE.SphereGeometry(1, 24, 16).scale(0.034, 0.0215, 0.0115).translate(0, 0.033, 0.043), 760, 0.008, 0.0021), fur));
    const star = mesh(
      new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 5).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xd4202a, roughness: 0.4 }),
    );
    star.position.set(0, 0.036, 0.0595);
    g.add(star);
    g.userData.flaps = [-1, 1].map((s) => {
      const h = new THREE.Group();
      h.position.set(s * 0.046, 0.016, 0);
      const m = mesh(furry(new THREE.SphereGeometry(1, 18, 14).scale(0.0095, 0.028, 0.019).translate(0, -0.022, 0), 620, 0.008, 0.0021), fur);
      h.add(m);
      h.userData.s = s;
      g.add(h);
      return h;
    });
    g.userData.top = 0.067;
    return g;
  },
  straw() {
    const g = new THREE.Group();
    const t = canvasTex(
      256,
      64,
      (x, w, h) => {
        x.fillStyle = '#d9ab52';
        x.fillRect(0, 0, w, h);
        for (let j = 0; j < 16; j++) {
          x.fillStyle = j % 2 ? 'rgba(120,70,10,.35)' : 'rgba(255,235,170,.35)';
          x.fillRect(0, j * 4, w, 2);
        }
        for (let i = 0; i < 128; i++) {
          x.fillStyle = 'rgba(90,50,5,.16)';
          x.fillRect(i * 2, 0, 1, h);
        }
      },
      { repeat: [3, 2] },
    );
    const geo = latheS(
      [
        [0.092, 0.002],
        [0.09, 0.0055],
        [0.066, 0.0035],
        [0.0445, 0.01],
        [0.043, 0.028],
        [0.039, 0.042],
        [0.022, 0.049],
        [0.001, 0.05],
      ],
      40,
      34,
    );
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        r = Math.hypot(x, z);
      if (r > 0.05) p.setY(i, p.getY(i) + Math.sin(Math.atan2(z, x) * 3) * (r - 0.05) * 0.16);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide })));
    g.add(
      mesh(
        latheS(
          [
            [0.0452, 0.01],
            [0.0452, 0.016],
            [0.0438, 0.023],
            [0.042, 0.024],
          ],
          36,
          8,
        ),
        tint(0xd23a2e),
      ),
    );
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.003, 0.05).translate(0.0, 0.009, -0.064), tint(0xd23a2e)));
    g.userData.top = 0.052;
    return g;
  },
  party() {
    const g = new THREE.Group(),
      t = canvasTex(
        128,
        128,
        (x, w, h) => {
          const c = ['#ffd23f', '#ee4266', '#3bceac', '#6a4cff'];
          for (let i = -8; i < 16; i++) {
            x.fillStyle = c[((i % 4) + 4) % 4];
            x.beginPath();
            x.moveTo(i * 16, 0);
            x.lineTo(i * 16 + 16, 0);
            x.lineTo(i * 16 + 80, h);
            x.lineTo(i * 16 + 64, h);
            x.fill();
          }
        },
        { repeat: [2, 1], key: 'party' },
      );
    g.add(
      mesh(
        lathe(
          [
            [0.0465, 0.002],
            [0.0475, 0.004],
            [0.024, 0.062],
            [0.002, 0.116],
          ],
          32,
        ),
        new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }),
      ),
    );
    const p = mesh(pomS, fluff(0xffffff));
    p.position.y = 0.116;
    g.add(p);
    g.userData.pom = p;
    g.userData.top = 0.126;
    return g;
  },
  cowboy() {
    const g = new THREE.Group(),
      geo = latheS(
        [
          [0.001, 0.003],
          [0.045, 0.001],
          [0.08, 0.0],
          [0.083, 0.003],
          [0.078, 0.006],
          [0.046, 0.0085],
          [0.0425, 0.016],
          [0.0395, 0.046],
          [0.034, 0.056],
          [0.014, 0.053],
          [0.001, 0.05],
        ],
        40,
        44,
      ),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        r = Math.hypot(x, z);
      if (r > 0.046) p.setY(i, y + (x * x * 5.4 - z * z * 1.4));
      else if (y > 0.02) {
        p.setX(i, x * (1 - (y - 0.02) * 4.2));
        p.setZ(i, z * 1.06);
      }
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, new THREE.MeshStandardMaterial({ color: 0x8a5a2f, roughness: 0.7, side: THREE.DoubleSide })));
    g.add(mesh(new THREE.TorusGeometry(0.0415, 0.0032, 8, 36).rotateX(Math.PI / 2).translate(0, 0.014, 0), tint(0x3b2413)));
    g.userData.top = 0.058;
    return g;
  },
};

export const CAST = [
  { k: 'beanie', pal: ['#c8202f', '#f6ead4', '#1f5f4a'], pat: 'nordic', brim: '#f6ead4', pom: 0xf6ead4, s: 1.08 },
  { k: 'beanie', pal: ['#1d6fa5', '#f3f0e6', '#f2b632'], pat: 'zig', brim: '#174f78', pom: 0xf2b632, s: 1.0 },
  { k: 'beanie', pal: ['#f2a71b', '#c4391d', '#fff3d6'], pat: 'stripes', brim: '#c4391d', pom: 0xc4391d, s: 0.98 },
  { k: 'tophat', hand: 0xf1ede2, s: 1.14 },
  { k: 'santa', hand: 0xf1ede2, s: 1.06 },
  { k: 'beanie', pal: ['#2f8f5b', '#f6ead4', '#c8202f'], pat: 'heart', brim: '#246f46', pom: 0xf6ead4, s: 1.02 },
  { k: 'ushanka', hand: 0x6d5234, s: 1.14 },
  { k: 'beanie', pal: ['#8a4fbf', '#f7c6e0', '#ffffff'], pat: 'dots', brim: '#f7c6e0', pom: 0xf7c6e0, s: 0.74 },
  { k: 'straw', hand: 0xd23a2e, s: 1.0 },
  { k: 'party', hand: 0x3bceac, s: 0.94 },
  { k: 'beanie', pal: ['#ec6a9c', '#fff2f5', '#8d2552'], pat: 'thin', brim: '#8d2552', pom: 0xfff2f5, s: 0.92 },
  { k: 'cowboy', hand: 0xb5392a, s: 1.06 },
  { k: 'beanie', pal: ['#19a7a0', '#ffe066', '#ffffff'], pat: 'check', brim: '#ffe066', pom: 0xffe066, s: 0.7 },
  { k: 'santa', hand: 0xf1ede2, s: 0.72 },
];

export function makeHat(def) {
  const root = new THREE.Group(),
    body = new THREE.Group(),
    hat = KINDS[def.k](def),
    hs = new THREE.Group();
  root.add(body);
  const b = mesh(bodyG, bodyM);
  b.position.y = 0.042;
  body.add(b);
  hs.add(hat);
  hs.position.set(0, 0.0535, -0.002);
  hs.rotation.x = -0.1;
  body.add(hs);
  const eyes = new THREE.Mesh(eyeG, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.72, 1.15), toneMapped: false }));
  eyes.position.set(0, 0.0475, 0.0345);
  body.add(eyes);
  const hand = def.hand ?? (def.brim ? new THREE.Color(def.brim).getHex() : 0xffffff),
    am = armMat(hand);
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.0345, 0.044, 0.002);
    const m = mesh(armG, am);
    m.scale.x = s;
    a.add(m);
    a.rotation.order = 'YXZ';
    body.add(a);
    return a;
  });
  const feet = [-1, 1].map((s) => {
    const f = mesh(footG, armMat(hand));
    f.position.set(s * 0.0185, 0, 0);
    f.material = tint(hand);
    root.add(f);
    return f;
  });
  root.traverse((o) => {
    if (o.isMesh) o.receiveShadow = o.castShadow = o !== eyes;
  });
  const scale = def.s * S;
  root.scale.setScalar(scale);
  return { root, body, hs, hat, eyes, arms, feet, scale, flaps: hat.userData.flaps, pom: hat.userData.pom, def };
}
