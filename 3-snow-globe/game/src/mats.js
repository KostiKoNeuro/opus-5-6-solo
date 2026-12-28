// Shared materials: snow that gathers on anything facing up, knitted wool, felt, glow sprites.
import * as THREE from 'three';
import { NOISE } from './engine.js';
import { normalFrom, RNG, cached } from './util.js';

export const U = { uUp: { value: new THREE.Vector3(0, 1, 0) }, uSnow: { value: 1 }, uTime: { value: 0 } };

const ZERO = { value: 0 };
/** objects on the real table never get snowed on */
export const outdoors = (o) => {
  o.traverse((m) => {
    if (m.material) m.material.userData.out = true;
  });
  return o;
};
/** Adds a live snow layer: grows while flakes settle, is blown off by a shake. */
export function snowable(mat, { lo = 0.42, hi = 0.78, thick = 0, amt = 1 } = {}) {
  const k = { value: new THREE.Vector4(lo, (hi - lo) * 0.45, thick * amt, amt) }; // uniforms, so all snowy things share a program
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uUp = U.uUp;
    sh.uniforms.uSnow = mat.userData.out ? ZERO : U.uSnow;
    sh.uniforms.uSnK = k;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSN,vSP; uniform vec3 uUp; uniform float uSnow; uniform vec4 uSnK;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { float sc=length(modelMatrix[0].xyz); vSN=normalize(mat3(modelMatrix)*objectNormal); vSP=position*sc;
          transformed+=objectNormal*smoothstep(.35,.95,dot(vSN,uUp))*uSnow*uSnK.z/sc; }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSN,vSP; uniform vec3 uUp; uniform float uSnow; uniform vec4 uSnK; float sK=0.; ${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float nz=vn(vSP*46.)*.6+vn(vSP*140.)*.4; float th=mix(1.25,uSnK.x,uSnow); sK=smoothstep(th,th+uSnK.y,dot(normalize(vSN),uUp)+(nz-.5)*.5)*uSnK.w;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.89,.98),sK); }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,sK);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-sK;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-sK;');
  };
  mat.customProgramCacheKey = () => 'snow';
  return mat;
}
export const paint = (o = {}, sn) => snowable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, ...o }), sn);
export const plain = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, ...o });
export const glow = (hex, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });

/** Knitted wool. `pat(i,j)` picks a palette index for every stitch. */
export const knit = (o) => cached('knit' + Object.entries(o).join('|'), () => weave(o)); // same wool, same picture
function weave({ cols = 24, rows = 24, pal, pat, px = 18, rib = null, normal = 2.4 }) {
  const w = cols * px,
    h = rows * px,
    a = document.createElement('canvas'),
    b = document.createElement('canvas');
  a.width = b.width = w;
  a.height = b.height = h;
  const x = a.getContext('2d'),
    y = b.getContext('2d', { willReadFrequently: true }),
    r = RNG(cols * 31 + rows);
  y.fillStyle = '#000';
  y.fillRect(0, 0, w, h);
  const base = pal.map((c) => new THREE.Color(c));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const c = base[pat(i, rows - 1 - j)] || base[0],
        v = 1 + (r() - 0.5) * 0.1,
        s = (k) => `rgb(${['r', 'g', 'b'].map((q) => Math.min(255, Math.pow(c[q] * k, 1 / 2.2) * 255) | 0).join(',')})`;
      x.fillStyle = s(0.4 * v);
      x.fillRect(i * px, j * px, px, px);
      for (const sd of [-1, 1])
        for (const [ctx, hi, lo] of [
          [x, s(1.12 * v), s(0.62 * v)],
          [y, '#fff', '#444'],
        ]) {
          ctx.save();
          ctx.translate((i + 0.5 + sd * 0.235) * px, (j + 0.5) * px);
          ctx.rotate(sd * (rib && rib(i, rows - 1 - j) ? 0.08 : 0.52));
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, px * 0.62);
          g.addColorStop(0, hi);
          g.addColorStop(1, lo);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, 0, px * 0.245, px * 0.66, 0, 0, 7);
          ctx.fill();
          ctx.restore();
        }
    }
  const map = new THREE.CanvasTexture(a);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return { map, normalMap: normalFrom(b, normal) };
}
export const wool = (tex, o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
    sheen: 0.55,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0.5, 0.45, 0.42),
    ...o,
  });
  return m;
};
export const felt = (o = {}) =>
  new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.95,
    sheen: 0.5,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0.45, 0.42, 0.42),
    ...o,
  });

let _soft;
export function softTex() {
  if (_soft) return _soft;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'),
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (_soft = new THREE.CanvasTexture(c));
}
export const halo = (hex, k, size) => {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softTex(),
      color: new THREE.Color(hex).multiplyScalar(k),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    }),
  );
  s.scale.setScalar(size);
  return s;
};

/** Tiny puff system (steam, smoke, snow bursts). */
export class Puffs {
  constructor(parent, n = 90) {
    this.n = n;
    this.i = 0;
    const g = new THREE.BufferGeometry();
    this.p = new Float32Array(n * 3).fill(-99);
    this.a = new Float32Array(n * 4);
    this.d = [];
    for (let i = 0; i < n; i++) this.d.push({ t: 9, l: 1, v: new THREE.Vector3(), s0: 0, s1: 0, al: 0, k: 0, g: 0 });
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('aD', new THREE.BufferAttribute(this.a, 4));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uS: { value: 1 }, uM: { value: softTex() }, uB: { value: 1 } },
      vertexShader:
        'attribute vec4 aD; varying vec4 vD; uniform float uS; void main(){ vD=aD; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=aD.x*uS*projectionMatrix[1][1]/-m.z; }',
      fragmentShader:
        'varying vec4 vD; uniform sampler2D uM; uniform float uB; void main(){ float a=texture2D(uM,gl_PointCoord).a*vD.y; vec3 c=mix(vec3(.80,.85,.95),vec3(1.,.75,.5),vD.z)*(1.-vD.w*.75)*uB; gl_FragColor=vec4(c,a); }',
    });
    this.m = new THREE.Points(g, this.mat);
    this.m.frustumCulled = false;
    this.m.renderOrder = 6;
    parent.add(this.m);
    this.live = 0;
  }
  emit(x, y, z, o = {}) {
    const i = (this.i = (this.i + 1) % this.n),
      d = this.d[i];
    this.p.set([x, y, z], i * 3);
    d.t = 0;
    d.l = o.life || 1;
    d.v.set(o.vx || 0, o.vy || 0, o.vz || 0);
    d.s0 = o.s0 || 0.02;
    d.s1 = o.s1 || 0.08;
    d.al = o.a ?? 0.5;
    d.k = o.warm || 0;
    d.dk = o.dark || 0;
    d.g = o.g || 0;
    d.dr = o.drag ?? 1;
  }
  burst(x, y, z, n, sp, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        r = Math.random();
      this.emit(x + Math.cos(a) * 0.02, y, z + Math.sin(a) * 0.02, {
        vx: Math.cos(a) * sp * r,
        vz: Math.sin(a) * sp * r,
        vy: sp * (0.3 + Math.random() * 0.7),
        life: 0.5 + Math.random() * 0.5,
        s0: 0.02,
        s1: 0.07,
        a: 0.6,
        g: 0.5,
        drag: 3,
        ...o,
      });
    }
  }
  update(dt, H) {
    this.mat.uniforms.uS.value = H * 0.5;
    for (let i = 0; i < this.n; i++) {
      const d = this.d[i],
        k = i * 4;
      if (d.t > d.l) {
        this.a[k + 1] = 0;
        continue;
      }
      d.t += dt;
      const f = d.t / d.l,
        j = i * 3;
      const q = Math.exp(-d.dr * dt);
      d.v.multiplyScalar(q);
      d.v.y -= d.g * dt;
      this.p[j] += d.v.x * dt;
      this.p[j + 1] += d.v.y * dt;
      this.p[j + 2] += d.v.z * dt;
      this.a[k] = d.s0 + (d.s1 - d.s0) * Math.sqrt(Math.min(f, 1));
      this.a[k + 1] = f >= 1 ? 0 : d.al * Math.min(1, f * 8) * (1 - f);
      this.a[k + 2] = d.k;
      this.a[k + 3] = d.dk;
    }
    this.m.geometry.attributes.position.needsUpdate = true;
    this.m.geometry.attributes.aD.needsUpdate = true;
  }
}
