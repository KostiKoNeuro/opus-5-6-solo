// The blizzard: thousands of flakes carried by the swirling liquid.
import * as THREE from 'three';
import { clamp, sstep, rnd } from './util.js';
import { H, RIN } from './village.js';

export class Snow {
  constructor(parent, n = 6500) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.s = new Float32Array(n);
    this.r = new Float32Array(n);
    this.st = new Uint8Array(n);
    this.al = new Float32Array(n);
    this.air = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aV = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iP', this.aP);
    g.setAttribute('iV', this.aV);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        tDepth: { value: null },
        uRes: { value: new THREE.Vector2() },
        uC0: { value: new THREE.Vector3() },
        uFog: { value: 0 },
        uAmb: { value: new THREE.Vector3(0.8, 0.85, 0.95) },
        uL: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
        uC: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
      },
      vertexShader: `attribute vec4 iP; attribute vec3 iV; varying vec2 vQ; varying vec3 vC; varying float vS,vA; uniform vec3 uAmb,uC0; uniform float uFog; uniform vec4 uL[4]; uniform vec3 uC[4];
        void main(){ vec4 c=modelViewMatrix*vec4(iP.xyz,1.); vec3 v=(modelViewMatrix*vec4(iV,0.)).xyz; vec2 d=v.xy*.0085; float l=length(d); float sz=iP.w; float st=clamp(l/max(sz,1e-5),0.,3.2); vec2 ax=l>1e-5?d/l:vec2(1.,0.); vec2 q=position.xy; vec2 o=ax*q.x*sz*(1.+st)+vec2(-ax.y,ax.x)*q.y*sz; vS=1.+st; c.xy+=o; vQ=q; gl_Position=projectionMatrix*c;
          vec3 lc=uAmb*(.80+.35*iP.y); for(int i=0;i<4;i++){ vec3 e=iP.xyz-uL[i].xyz; lc+=uC[i]*uL[i].w/(dot(e,e)+.018); } vC=lc; vec3 w=(modelMatrix*vec4(iP.xyz,1.)).xyz,rd=normalize(w-cameraPosition),oc=cameraPosition-uC0; float b=dot(oc,rd),h=max(0.,b*b-dot(oc,oc)+.93); float into=max(0.,length(w-cameraPosition)-(-b-sqrt(h))); vA=exp(-into*uFog*1.05); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC; varying float vS,vA; uniform sampler2D tDepth; uniform vec2 uRes; void main(){ if(gl_FragCoord.z>texture2D(tDepth,gl_FragCoord.xy/uRes).x) discard; vec2 q=vQ; q.x=sign(q.x)*max(0.,abs(q.x)*vS-(vS-1.))/1.; float r=dot(q,q); gl_FragColor=vec4(vC,vA*smoothstep(1.,.25,r)/(.6+.4*vS)); }`,
    });
    this.m = new THREE.Mesh(g, this.mat);
    this.m.frustumCulled = false;
    this.m.matrixAutoUpdate = false;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.m);
    this.parent = parent;
    for (let i = 0; i < n; i++) {
      this.r[i] = Math.random();
      this.s[i] = 0.003 + 0.006 * Math.pow(Math.random(), 2.4);
      this.st[i] = 0;
      const a = rnd(0, 6.283),
        q = Math.sqrt(Math.random()) * 0.84;
      this.p[i * 3] = Math.cos(a) * q;
      this.p[i * 3 + 2] = Math.sin(a) * q;
      this.p[i * 3 + 1] = H(this.p[i * 3], this.p[i * 3 + 2]);
    }
    this.f = new THREE.Vector3();
    this.q = new THREE.Vector3();
    this.spawn = 0;
    for (let i = 0; i < 170; i++) this.top(i, rnd(-0.3, 0.85));
  }
  top(i, y = null) {
    const k = i * 3,
      a = rnd(0, 6.283);
    const h = y ?? rnd(0.62, 0.9),
      R = Math.sqrt(Math.max(0, 0.93 * 0.93 - h * h)) * Math.sqrt(Math.random());
    this.p[k] = Math.cos(a) * R;
    this.p[k + 1] = h;
    this.p[k + 2] = Math.sin(a) * R;
    this.v[k] = this.v[k + 1] = this.v[k + 2] = 0;
    this.st[i] = 1;
    this.al[i] = 0;
  }
  update(dt, env) {
    const { p, v, st, r, n, al, s } = this,
      E = env.E,
      g = env.g,
      f = this.f,
      q = this.q,
      A = this.aP.array,
      Bv = this.aV.array,
      lift = sstep(0.06, 0.75, E),
      gl = Math.hypot(g.x, g.y, g.z) || 1,
      gx = g.x / gl,
      gy = g.y / gl,
      gz = g.z / gl,
      strong = Math.min(gl / 3, 4);
    let c = 0,
      air = 0;
    const kd = 1 - Math.exp(-3.2 * dt);
    // a few flakes always keep drifting: this globe never quite falls asleep
    if (E < 0.12) {
      this.spawn += dt * 17;
      while (this.spawn > 1) {
        this.spawn--;
        const i = (Math.random() * n) | 0;
        if (!st[i]) this.top(i);
      }
    }
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (!st[i]) {
        if (r[i] < lift * 1.05 && Math.random() < dt * 9 * lift) {
          st[i] = 1;
          al[i] = 0.3;
          p[k + 1] = H(p[k], p[k + 2]) + 0.012;
          v[k] = rnd(-0.5, 0.5) * E;
          v[k + 1] = rnd(0.5, 2.3) * E;
          v[k + 2] = rnd(-0.5, 0.5) * E;
        } else continue;
      }
      q.set(p[k], p[k + 1], p[k + 2]);
      env.flow(q, f);
      const fall = (0.13 + 0.17 * r[i]) * strong,
        wob = Math.sin(env.time * (1.2 + r[i] * 2) + i) * 0.045;
      v[k] += (f.x + gx * fall + wob - v[k]) * kd;
      v[k + 1] += (f.y + gy * fall - v[k + 1]) * kd;
      v[k + 2] += (f.z + gz * fall + wob * 0.8 - v[k + 2]) * kd;
      let x = p[k] + v[k] * dt,
        y = p[k + 1] + v[k + 1] * dt,
        z = p[k + 2] + v[k + 2] * dt;
      const d = Math.hypot(x, y, z),
        lim = RIN - 0.006;
      if (d > lim) {
        const o = lim / d;
        x *= o;
        y *= o;
        z *= o;
        const vn = (v[k] * x + v[k + 1] * y + v[k + 2] * z) / (lim * lim);
        if (vn > 0) {
          v[k] -= x * vn * 1.2;
          v[k + 1] -= y * vn * 1.2;
          v[k + 2] -= z * vn * 1.2;
        }
      }
      const h = H(x, z);
      if (y < h + 0.002) {
        if (E < 0.3 || Math.random() < 0.02) {
          st[i] = 0;
          p[k] = x;
          p[k + 1] = h;
          p[k + 2] = z;
          continue;
        }
        y = h + 0.004;
        v[k + 1] = Math.abs(v[k + 1]) * 0.5 + rnd(0, 1.6) * E;
      }
      p[k] = x;
      p[k + 1] = y;
      p[k + 2] = z;
      if (al[i] < 1) al[i] = Math.min(1, al[i] + dt * 1.6);
      air++;
      const j = c * 4,
        l = c * 3;
      A[j] = x;
      A[j + 1] = y;
      A[j + 2] = z;
      A[j + 3] = s[i] * al[i];
      Bv[l] = v[k];
      Bv[l + 1] = v[k + 1];
      Bv[l + 2] = v[k + 2];
      c++;
    }
    this.air = air;
    this.m.geometry.instanceCount = c;
    this.aP.clearUpdateRanges();
    this.aP.addUpdateRange(0, c * 4);
    this.aP.needsUpdate = true;
    this.aV.clearUpdateRanges();
    this.aV.addUpdateRange(0, c * 3);
    this.aV.needsUpdate = true;
  }
}
