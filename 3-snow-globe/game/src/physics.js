// Mini rigid-body solver living inside the globe's own (accelerating) frame of reference.
import * as THREE from 'three';
import { clamp, lerp, sstep, rnd, easeOutBack, easeInOut } from './util.js';
import { H, RIN } from './village.js';

const V3 = THREE.Vector3,
  Q = THREE.Quaternion,
  a = new V3(),
  b = new V3(),
  c = new V3(),
  n = new V3(),
  u = new V3(),
  q0 = new Q(),
  q1 = new Q(),
  UP = new V3(0, 1, 0);

/** What the shaking feels like from the inside. */
export class Env {
  constructor() {
    this.g = new V3(0, -3, 0);
    this.W = new V3();
    this.E = 0;
    this.lat = new V3();
    this.time = 0;
    this.K = 0;
  } // E: energy of the shake, K: the same, but arriving a heartbeat later
  flow(p, out) {
    const W = this.W,
      E = this.E,
      t = this.time;
    out.set(W.y * p.z - W.z * p.y, W.z * p.x - W.x * p.z, W.x * p.y - W.y * p.x);
    {
      const s = Math.abs(W.y),
        bt = sstep(0.25, -0.35, p.y),
        r2 = p.x * p.x + p.z * p.z,
        f = s * (0.42 * bt - 0.12 * (1 - bt));
      out.x -= p.x * f;
      out.z -= p.z * f;
      out.y += s * 0.2 * (1 - 2.7 * r2);
    }
    if (E > 0.02) {
      const k = E * 1.25;
      out.x += k * Math.sin(p.y * 5.1 + t * 3.1) * Math.cos(p.z * 4.3 - t * 2.2);
      out.y += k * (0.55 * Math.sin(p.x * 4.7 + t * 2.7) * Math.cos(p.z * 5.3 + t * 1.9) + 0.55 - 1.3 * (p.x * p.x + p.z * p.z));
      out.z += k * Math.sin(p.x * 4.9 - t * 2.9) * Math.cos(p.y * 4.1 + t * 2.4);
    }
    return out;
  }
}

export class Body {
  constructor(obj, o) {
    Object.assign(
      this,
      {
        obj,
        m: 1,
        com: [0, 0.1, 0],
        sph: [[0, 0.1, 0, 0.05]],
        tip: 0.5,
        k: 60,
        sway: 0.05,
        drag: 1.6,
        ob: 0.1,
        e0: 0.32,
        e1: 0.55,
        name: '',
        home: { x: 0, z: 0, yaw: 0 },
        y0: 0,
      },
      o,
    );
    this.c = new V3(...this.com);
    this.p = new V3();
    this.q = new Q();
    this.v = new V3();
    this.w = new V3();
    this.state = 'home';
    this.tx = this.tz = this.vx = this.vz = 0;
    this.t = 0;
    this.rest = 0;
    this.looseE = rnd(this.e0, this.e1);
    let R = 0;
    for (const s of this.sph) R = Math.max(R, Math.hypot(s[0] - this.com[0], s[1] - this.com[1], s[2] - this.com[2]) + s[3] * 0.7);
    this.I = this.m * R * R * 0.42;
    this.ws = this.sph.map(() => new V3());
    this.goHome();
  }
  homeY() {
    return (this.home.y ?? H(this.home.x, this.home.z)) + this.y0;
  }
  goHome() {
    this.state = 'home';
    this.tx = this.tz = this.vx = this.vz = 0;
    this.pose(0, 0);
    this.looseE = rnd(this.e0, this.e1);
  }
  pose(tx, tz) {
    const l = Math.hypot(tx, tz);
    this.q.setFromAxisAngle(UP, this.home.yaw);
    if (l > 1e-5) this.q.premultiply(q0.setFromAxisAngle(a.set(tz / l, 0, -tx / l), l));
    this.obj.position.set(this.home.x, this.homeY(), this.home.z);
    this.obj.quaternion.copy(this.q);
  }
  loosen(kick = 1) {
    if (this.state === 'loose') return;
    const o = this.obj;
    this.state = 'loose';
    this.rest = 0;
    this.t = 0;
    this.q.copy(o.quaternion);
    this.p.copy(this.c).multiplyScalar(o.scale.x).applyQuaternion(this.q).add(o.position);
    this.v.set(rnd(-0.3, 0.3), rnd(0.1, 0.5), rnd(-0.3, 0.3)).multiplyScalar(kick);
    this.w.set(this.vz + rnd(-2, 2) * kick, rnd(-1, 1) * kick, -this.vx + rnd(-2, 2) * kick);
    this.onLoose && this.onLoose(this);
  }
  startRaise(dur = 0.8) {
    this.state = 'raise';
    this.t = 0;
    this.dur = dur;
    this.p0 = this.obj.position.clone();
    this.qs = this.obj.quaternion.clone();
    this.far = Math.hypot(this.p0.x - this.home.x, this.p0.z - this.home.z);
  }
  sync() {
    const s = this.obj.scale.x;
    this.obj.quaternion.copy(this.q);
    this.obj.position.copy(this.p).sub(a.copy(this.c).multiplyScalar(s).applyQuaternion(this.q));
  }
}

export class Physics {
  constructor(env) {
    this.env = env;
    this.bodies = [];
    this.acc = 0;
  }
  add(b) {
    this.bodies.push(b);
    return b;
  }
  update(dt) {
    const env = this.env,
      B = this.bodies;
    for (const b of B) {
      if (b.state === 'home') {
        // upright things sway like reeds, then topple
        const L = env.lat;
        b.vx += (L.x * b.sway * 60 - b.k * b.tx - 5 * b.vx) * dt;
        b.vz += (L.z * b.sway * 60 - b.k * b.tz - 5 * b.vz) * dt;
        b.tx += b.vx * dt;
        b.tz += b.vz * dt;
        const l = Math.hypot(b.tx, b.tz);
        if (l > b.tip || env.K > b.looseE) {
          b.pose(b.tx, b.tz);
          b.loosen();
        } else if (l > 0.0004 || b.was) {
          b.pose(b.tx, b.tz);
          b.was = l > 0.0004;
        }
      } else if (b.state === 'raise') {
        b.t += dt;
        const k = clamp(b.t / b.dur),
          m = easeInOut(clamp(k * 1.5)),
          r = k < 0.25 ? 0 : easeOutBack((k - 0.25) / 0.75, 1.3);
        b.q.setFromAxisAngle(UP, b.home.yaw);
        b.obj.position.set(
          lerp(b.p0.x, b.home.x, m),
          lerp(b.p0.y, b.homeY(), m) + Math.sin(k * Math.PI) * (0.03 + b.far * 0.25),
          lerp(b.p0.z, b.home.z, m),
        );
        b.obj.quaternion.copy(b.qs).slerp(b.q, r);
        if (k >= 1) {
          b.goHome();
          b.vx = rnd(-0.5, 0.5);
          b.vz = rnd(-0.5, 0.5);
          b.onHome && b.onHome(b);
        }
      }
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    const h = 1 / 120;
    while (this.acc >= h) {
      this.acc -= h;
      this.step(h);
    }
    for (const b of B) if (b.state === 'loose') b.sync();
  }
  step(h) {
    const env = this.env,
      B = this.bodies,
      E = env.E,
      calm = 1 - sstep(0.1, 0.5, E);
    for (const b of B) {
      if (b.state !== 'loose') continue;
      const s = b.obj.scale.x;
      b.t += h;
      env.flow(b.p, u);
      const kd = b.drag * (0.55 + 1.5 * E),
        k = 1 - Math.exp(-kd * h);
      b.v.x += (u.x - b.v.x) * k;
      b.v.y += (u.y * 0.9 - b.v.y) * k;
      b.v.z += (u.z - b.v.z) * k;
      b.v.addScaledVector(env.g, h);
      if (calm > 0) {
        const f = calm * 7;
        b.v.x += (b.home.x - b.p.x) * f * h;
        b.v.z += (b.home.z - b.p.z) * f * h;
      }
      if (E > 0.2) {
        const f = E * 26 * h;
        b.w.x += rnd(-f, f);
        b.w.y += rnd(-f, f);
        b.w.z += rnd(-f, f);
      }
      b.w.multiplyScalar(Math.exp(-(1.1 + 2.2 * calm) * h));
      const wl = b.w.length();
      if (wl > 14) b.w.multiplyScalar(14 / wl);
      const vl = b.v.length();
      if (vl > 4) b.v.multiplyScalar(4 / vl);
      b.p.addScaledVector(b.v, h);
      if (wl > 1e-4) b.q.premultiply(q0.setFromAxisAngle(a.copy(b.w).multiplyScalar(1 / b.w.length()), b.w.length() * h)).normalize();
      b.touch = false;
      for (let i = 0; i < b.sph.length; i++) {
        const sp = b.sph[i],
          r = sp[3] * s,
          w = b.ws[i].set((sp[0] - b.com[0]) * s, (sp[1] - b.com[1]) * s, (sp[2] - b.com[2]) * s).applyQuaternion(b.q),
          x = b.p.x + w.x,
          y = b.p.y + w.y,
          z = b.p.z + w.z;
        const gy = H(x, z),
          pen = gy + r * 0.86 - y;
        if (pen > 0) {
          n.set(H(x - 0.02, z) - H(x + 0.02, z), 0.04, H(x, z - 0.02) - H(x, z + 0.02)).normalize();
          this.hit(b, w, r, n, pen, 0.12, 0.75);
          b.touch = true;
        }
        const d = Math.hypot(x, y, z),
          over = d + r - RIN;
        if (over > 0) {
          n.set(-x / d, -y / d, -z / d);
          this.hit(b, w, r, n, over, 0.3, 0.25);
        }
        b.ws[i].set(x, y, z);
      }
      const sl = b.v.lengthSq() + b.w.lengthSq() * 0.01;
      b.rest = b.touch && sl < 0.02 ? b.rest + h : 0;
      if (E < 0.1 && b.touch) {
        b.v.multiplyScalar(1 - 5 * h);
        b.w.multiplyScalar(1 - 6 * h);
      }
    }
    for (let i = 0; i < B.length; i++) {
      const p = B[i];
      if (p.state !== 'loose') continue;
      for (let j = i + 1; j < B.length; j++) {
        const o = B[j];
        if (o.state !== 'loose') continue;
        for (let s = 0; s < p.sph.length; s++)
          for (let t = 0; t < o.sph.length; t++) {
            const A = p.ws[s],
              C = o.ws[t],
              R = p.sph[s][3] * p.obj.scale.x + o.sph[t][3] * o.obj.scale.x,
              dx = A.x - C.x,
              dy = A.y - C.y,
              dz = A.z - C.z,
              d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= R * R || d2 < 1e-9) continue;
            const d = Math.sqrt(d2),
              k = Math.min((R - d) * 14, 1.2),
              ma = o.m / (p.m + o.m),
              mb = 1 - ma;
            p.v.x += (dx / d) * k * ma;
            p.v.y += (dy / d) * k * ma;
            p.v.z += (dz / d) * k * ma;
            o.v.x -= (dx / d) * k * mb;
            o.v.y -= (dy / d) * k * mb;
            o.v.z -= (dz / d) * k * mb;
          }
      }
    }
  }
  hit(b, w, r, n, pen, e, mu) {
    c.copy(w).addScaledVector(n, -r);
    a.crossVectors(b.w, c).add(b.v);
    const vn = a.dot(n);
    b.p.addScaledVector(n, pen * 0.45);
    if (vn < 0) {
      const im = 1 / b.m;
      u.crossVectors(c, n);
      const j = (-(1 + e) * vn) / (im + u.lengthSq() / b.I);
      b.v.addScaledVector(n, j * im);
      b.w.addScaledVector(u, j / b.I);
      a.addScaledVector(n, -vn);
      const vt = a.length();
      if (vt > 1e-5) {
        a.multiplyScalar(-1 / vt);
        u.crossVectors(c, a);
        const jt = Math.min(mu * j, vt / (im + u.lengthSq() / b.I));
        b.v.addScaledVector(a, jt * im);
        b.w.addScaledVector(u, jt / b.I);
      }
      if (vn < -0.55 && this.onHit) this.onHit(b, -vn, b.p);
    }
  }
}
