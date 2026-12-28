// LOOPHOLE - shared constants, helpers and the shader patch that lets the whole city roll up.
import * as THREE from 'three';
export { THREE };

// ---- world layout (metres). The world is a strip of length L along X that can be rolled into a ring.
export const L = 1120, HL = L / 2, KMAX = (2 * Math.PI) / L, R0 = L / (2 * Math.PI);
export const NAV = 10, NST = 7, AV0 = -405, AVS = 90, ST0 = -240, STS = 80;
export const AVX = Array.from({ length: NAV }, (_, i) => AV0 + AVS * i);
export const STZ = Array.from({ length: NST }, (_, j) => ST0 + STS * j);
export const RW = 7, BW = 9, SW = 4, CURB = 0.15;
export const hwz = (j) => (j === 3 ? BW : RW);
export const ISL = 434, ZN = -292, ZS = 264, DECK_H = 12, GAP0 = 555, SEA = -2.6;

export const G = { mode: 'boot', rolled: false, timeScale: 1, dbg: {} }; // global registry, filled by modules

// ---- maths
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = (x) => clamp(x, 0, 1);
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export function rng(seed) { let s = seed >>> 0; const f = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.i = (a, b) => Math.floor(f.r(a, b + 1)); f.pick = (a) => a[Math.floor(f() * a.length)]; f.chance = (p) => f() < p; return f; }
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
// shortest X delta; wraps around the ring once the city is rolled up
export const dX = (a, b) => { let d = a - b; if (G.rolled) { if (d > HL) d -= L; else if (d < -HL) d += L; } return d; };
export const dist2 = (ax, az, bx, bz) => Math.hypot(dX(ax, bx), az - bz);

export function deckH(ax) { // height of the bridge deck at |x|
  if (ax < ISL) return 0; const t = sat((ax - ISL) / 104); let h = DECK_H * t * t * (3 - 2 * t);
  if (ax > 543) h += (ax - 543) * (ax - 543) * 0.0062; return h;
}
export function groundY(x, z) {
  const ax = Math.abs(x);
  if (Math.abs(z) < 8.6 && ax > ISL - 1) { if (ax < GAP0) return deckH(ax); if (ax < L - GAP0) return -60; if (G.rolled) return deckH(L - ax); return -60; }
  if (x > -428.5 && x < -419.5 && Math.abs(z) < 1.6) return 0.27;
  if (ax > ISL || z < ZN) return -60;
  if (z > ZS) { if (x > -51 && x < -39 && z < 372) return 0.9; return z < 304 ? -(z - ZS) * 0.1 : -60; }
  const da = Math.abs(((x - AV0 + AVS / 2) % AVS + AVS) % AVS - AVS / 2), ds = Math.abs(((z - ST0 + STS / 2) % STS + STS) % STS - STS / 2);
  if (da < RW && ax < 413 && z > -248 && z < 248) return 0;
  const j = Math.round((z - ST0) / STS); if (j >= 0 && j < NST && ds < hwz(j) && (ax < 413 || j === 3)) return 0;
  return CURB;
}
export const inWater = (y) => y < SEA + 0.4;

// ---- shared uniforms
export const U = {
  uBend: { value: 0 }, uCamX: { value: 0 }, uTime: { value: 0 },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
  uFogD: { value: 0.0016 }, uNight: { value: 0 }, uStars: { value: 0 }, uWet: { value: 0 }, uPl: { value: new THREE.Vector3() }, uLamp: { value: 0 }, uPaper: { value: 0 }, uSeaZ: { value: 3000 }, uRing: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
};

export const GLSL_BEND = /* glsl */`
uniform float uBend; uniform float uCamX; uniform float uTime; uniform vec4 uRing[12];
vec3 bendPos(vec3 p){ vec3 o=p; float n=floor((p.y+500.)/1000.); if(n>.5){ p.y-=n*1000.; vec4 q=uRing[int(n+.5)]; float a=p.x*.00560999, s=sin(a), c=cos(a); float X=s*178.2535-p.y*s, cy=cos(q.w), sy=sin(q.w); o=vec3(X*cy+p.z*sy, -c*178.2535+p.y*c, p.z*cy-X*sy)+q.xyz; } else if(uBend>1e-6){ float a=(p.x-uCamX)*uBend, s=sin(a), c=cos(a), h=sin(a*.5); o=vec3(uCamX + s/uBend - p.y*s, 2.*h*h/uBend + p.y*c, p.z); } return o; }
vec3 unbendDir(vec3 d, float x){ float a=(x-uCamX)*uBend, s=sin(a), c=cos(a); return vec3(d.x*c+d.y*s, -d.x*s+d.y*c, d.z); }
`;
export const GLSL_SKY = /* glsl */`
uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uGlow; uniform vec3 uSunDir; uniform float uFogD; uniform float uNight; uniform float uLamp; uniform float uWet; uniform vec3 uPl;
vec3 skyBase(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-h*3.4)); float s=max(dot(d,uSunDir),0.); float az=max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz)),0.);
  c+=uGlow*(pow(s,5.)*.35+pow(s,60.)*.6+pow(az,4.)*.42*exp(-abs(d.y)*7.)); if(d.y<0.) c=mix(c,uHor*.42+uZen*.55,min(1.,-d.y*1.6)); return c; }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.1+3.7)*.125+vn(p*8.3+1.9)*.0625; }
`;
// Street lamps are a lattice, so every lit material can evaluate them analytically - the whole city glows, even upside down overhead.
export const GLSL_LAMP = /* glsl */`
const vec3 LAMPC=vec3(1.,.64,.32);
vec3 lampOne(vec3 p, vec3 n, vec3 l){ vec3 d=l-p; float r2=dot(d,d); if(r2>520.) return vec3(0.); float r=sqrt(r2); float nl=max(dot(n,d/r)*.85+.15,0.); float cone=smoothstep(.12,.75,d.y/r+.18); float w=1.-r2/520.; return LAMPC*(nl*cone*w*w*250./(r2+14.)); }
vec3 lampIrr(vec3 p, vec3 n){ if(uLamp<.01||p.y>16.||abs(p.x)>436.||p.z>262.||p.z<-262.) return vec3(0.); vec3 s=vec3(0.);
  float ax=clamp(floor((p.x+450.)/90.),0.,9.)*90.-405.; float zk=clamp(floor((p.z+240.)/26.667),0.,17.)*26.667-226.667; float sd=p.x>ax?1.:-1.; s+=lampOne(p,n,vec3(ax+sd*5.6,6.6,zk)); s+=lampOne(p,n,vec3(ax-sd*5.6,6.6,zk));
  float jz=clamp(floor((p.z+280.)/80.),0.,6.)*80.-240.; float hw=abs(jz)<1.?7.6:5.6; float xk=clamp(floor((p.x+405.)/30.),0.,26.)*30.-390.; sd=p.z>jz?1.:-1.; s+=lampOne(p,n,vec3(xk,6.6,jz+sd*hw)); s+=lampOne(p,n,vec3(xk,6.6,jz-sd*hw)); return s*uLamp; }
`;
const PROJECT = /* glsl */`
#include <project_vertex>
{ vec4 wpF=vec4(transformed,1.);
#ifdef USE_INSTANCING
  wpF=instanceMatrix*wpF;
#endif
  wpF=modelMatrix*wpF; vFlat=wpF.xyz; vFlat.y-=floor((vFlat.y+500.)/1000.)*1000.; vBent=bendPos(wpF.xyz); gl_Position=projectionMatrix*viewMatrix*vec4(vBent,1.); }
`;
const SHARED = ['uBend', 'uCamX', 'uTime', 'uZen', 'uHor', 'uGlow', 'uSunDir', 'uFogD', 'uNight', 'uLamp', 'uWet', 'uPl', 'uRing'];
// opt: key, uniforms, vPars, vBegin, vEnd, fPars, fColor, fRough, fNormal, fEmis, fEnd, fog:'mix'|'fade'|'none', lamp:boolean
export function bendify(mat, opt = {}) {
  mat.onBeforeCompile = (sh) => {
    for (const k of SHARED) sh.uniforms[k] = U[k];
    if (opt.uniforms) Object.assign(sh.uniforms, opt.uniforms);
    if (mat.userData.uni) Object.assign(sh.uniforms, mat.userData.uni);
    let v = sh.vertexShader, f = sh.fragmentShader;
    v = v.replace('#include <common>', '#include <common>\nvarying vec3 vFlat; varying vec3 vBent;\n' + GLSL_BEND + (opt.vPars || ''));
    if (opt.vBegin) v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + opt.vBegin);
    if (opt.vNormal) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + opt.vNormal);
    v = v.replace('#include <project_vertex>', PROJECT + (opt.vEnd || ''));
    f = f.replace('#include <common>', '#include <common>\nvarying vec3 vFlat; varying vec3 vBent;\n' + GLSL_BEND + GLSL_SKY + GLSL_LAMP + (opt.fPars || ''));
    if (opt.fColor) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + opt.fColor);
    if (opt.fRough) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + opt.fRough);
    if (opt.fNormal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + opt.fNormal);
    if (opt.fEmis) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + opt.fEmis);
    if (opt.fClear) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + opt.fClear);
    if (opt.lamp !== false && f.includes('#include <lights_fragment_end>')) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 nF=normalize((vec4(normal,0.)*viewMatrix).xyz); vec3 li=lampIrr(vFlat,nF); reflectedLight.directDiffuse+=li*diffuseColor.rgb*(1.-metalnessFactor*.7)*.3183; ${opt.lampSpec || ''} }`);
    const fog = opt.fog || 'mix';
    const fogc = `{ vec3 vd=vBent-cameraPosition; float dl=length(vd); float ff=1.-exp(-dl*uFogD);` + (fog === 'mix' ? 'gl_FragColor.rgb=mix(gl_FragColor.rgb,skyBase(vd/dl),ff);' : fog === 'fade' ? 'gl_FragColor.rgb*=1.-ff;' : '') + '}';
    f = f.replace('#include <fog_fragment>', (opt.fEnd || '') + (fog === 'none' ? '' : fogc));
    sh.vertexShader = v; sh.fragmentShader = f; mat.userData.shader = sh;
  };
  mat.customProgramCacheKey = () => 'bend:' + (opt.key || 'std') + (opt.fog || '');
  return mat;
}
// JS twin of bendPos
export function bendPoint(p, out = new THREE.Vector3()) {
  const k = U.uBend.value, cx = U.uCamX.value; if (k < 1e-6) return out.copy(p);
  const a = (p.x - cx) * k, s = Math.sin(a), c = Math.cos(a), h = Math.sin(a / 2), y = p.y; return out.set(cx + s / k - y * s, (2 * h * h) / k + y * c, p.z);
}

// ---- tiny geometry builder (tessellates along X so everything bends smoothly)
export class Geo {
  constructor(extra = 0) { this.p = []; this.n = []; this.c = []; this.u = []; this.e = []; this.x = extra; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, c, u = 0, w = 0, e) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.u.push(u, w); if (this.x) for (let k = 0; k < this.x; k++) this.e.push(e ? e[k] : 0); return this.p.length / 3 - 1; }
  // quad a-b-c-d counter-clockwise, uv from 0..uw, 0..vh; split so that no segment spans more than `step` metres of X
  quad(a, b, c, d, col, e, uv, step = 9) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const su = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(c[0] - d[0])) / step)), sv = Math.max(1, Math.ceil(Math.max(Math.abs(d[0] - a[0]), Math.abs(c[0] - b[0])) / step));
    const U0 = uv ? uv[0] : 0, V0 = uv ? uv[1] : 0, U1 = uv ? uv[2] : 1, V1 = uv ? uv[3] : 1; const base = this.count;
    for (let r = 0; r <= sv; r++) for (let q = 0; q <= su; q++) { const s = q / su, t = r / sv; const L1 = (k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t; this.v(L1(0), L1(1), L1(2), nx, ny, nz, col, U0 + (U1 - U0) * s, V0 + (V1 - V0) * t, e); }
    for (let r = 0; r < sv; r++) for (let q = 0; q < su; q++) { const k = base + r * (su + 1) + q; this.i.push(k, k + 1, k + su + 2, k, k + su + 2, k + su + 1); }
    return this;
  }
  // box with optional yaw; faces: which sides to emit (string of 'tbnsew')
  box(cx, cy, cz, sx, sy, sz, col, e, ry = 0, faces = 'tnsew', topCol) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, C = Math.cos(ry), S = Math.sin(ry); const P = (x, y, z) => [cx + x * C + z * S, cy + y, cz - x * S + z * C];
    if (faces.includes('t')) this.quad(P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), topCol || col, e);
    if (faces.includes('b')) this.quad(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), col, e);
    if (faces.includes('s')) this.quad(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), col, e);
    if (faces.includes('n')) this.quad(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), col, e);
    if (faces.includes('e')) this.quad(P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), col, e);
    if (faces.includes('w')) this.quad(P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), col, e);
    return this;
  }
  // cylinder / cone between two points
  cyl(a, b, r0, r1, col, e, seg = 8, caps = true) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), t = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(d, t).normalize(), w = new THREE.Vector3().crossVectors(s, d); const base = this.count;
    for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2, x = s.x * Math.cos(an) + w.x * Math.sin(an), y = s.y * Math.cos(an) + w.y * Math.sin(an), z = s.z * Math.cos(an) + w.z * Math.sin(an); this.v(A.x + x * r0, A.y + y * r0, A.z + z * r0, x, y, z, col, k / seg, 0, e); this.v(B.x + x * r1, B.y + y * r1, B.z + z * r1, x, y, z, col, k / seg, 1, e); }
    for (let k = 0; k < seg; k++) { const q = base + k * 2; this.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    if (caps) for (const [c, r, dir] of [[A, r0, -1], [B, r1, 1]]) { if (r < 0.01) continue; const b0 = this.v(c.x, c.y, c.z, d.x * dir, d.y * dir, d.z * dir, col, 0, 0, e); for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2; this.v(c.x + (s.x * Math.cos(an) + w.x * Math.sin(an)) * r, c.y + (s.y * Math.cos(an) + w.y * Math.sin(an)) * r, c.z + (s.z * Math.cos(an) + w.z * Math.sin(an)) * r, d.x * dir, d.y * dir, d.z * dir, col, 0, 0, e); } for (let k = 0; k < seg; k++) dir > 0 ? this.i.push(b0, b0 + k + 2, b0 + k + 1) : this.i.push(b0, b0 + k + 1, b0 + k + 2); }
    return this;
  }
  // low-poly blob (squashed icosphere with flat-ish normals)
  blob(cx, cy, cz, rx, ry, rz, col, e, det = 1, jit = 0, seed = 1) {
    const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, r = rng(seed * 97 + 13); const m = new Map();
    const J = (x, y, z) => { const k = (x * 50 | 0) + '_' + (y * 50 | 0) + '_' + (z * 50 | 0); if (!m.has(k)) m.set(k, 1 + (r() - 0.5) * jit); return m.get(k); };
    for (let t = 0; t < p.count; t += 3) { const q = []; for (let k = 0; k < 3; k++) { const x = p.getX(t + k), y = p.getY(t + k), z = p.getZ(t + k), j = J(x, y, z); q.push([x * rx * j, y * ry * j, z * rz * j]); } const a = q[0], b = q[1], c = q[2]; let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const l = Math.hypot(nx, ny, nz) || 1; const sh = 0.82 + 0.3 * sat((a[1] + b[1] + c[1]) / 3 / ry * 0.5 + 0.5); const cc = col.map((v) => v * sh);
      const ids = q.map((w) => this.v(cx + w[0], cy + w[1], cz + w[2], nx / l * 0.6 + w[0] / rx * 0.4, ny / l * 0.6 + w[1] / ry * 0.4, nz / l * 0.6 + w[2] / rz * 0.4, cc, 0, 0, e)); this.i.push(...ids); }
    return this;
  }
  add(o, m) { // merge another Geo transformed by Matrix4
    const base = this.count, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let k = 0; k < o.count; k++) { v.fromArray(o.p, k * 3).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromArray(o.n, k * 3).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); }
    for (const x of o.c) this.c.push(x); for (const x of o.u) this.u.push(x); for (const x of o.e) this.e.push(x); for (const x of o.i) this.i.push(base + x); return this;
  }
  build(extraName) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.x) g.setAttribute(extraName || 'aX', new THREE.Float32BufferAttribute(this.e, this.x)); g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g;
  }
}
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // sRGB hex -> linear triple
export function b64buf(s) { const b = atob(s), n = b.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = b.charCodeAt(i); return a.buffer; }
