// Brains and body language of the hats.
import * as THREE from 'three';
import { TAU, clamp, lerp, damp, dampAngle, sstep, rnd, pick, wrapPi, shuffle } from './util.js';
import { CAST, makeHat } from './hats.js';
import { H, RIN, POND } from './village.js';
import { Nav } from './nav.js';

const V3 = THREE.Vector3,
  Q = THREE.Quaternion,
  UP = new V3(0, 1, 0),
  a = new V3(),
  b = new V3(),
  u = new V3(),
  q0 = new Q(),
  q1 = new Q(),
  m4 = new THREE.Matrix4();
const REST = { af0: 0.12, as0: 0.34, af1: 0.12, as1: 0.34, lean: 0, roll: 0, by: 0, sq: 0, ex: 1, ey: 1, ox: 0, oy: 0, fl: 0, ht: 0, tuck: 0 };
const GROUND = new Set(['idle', 'walk', 'task', 'alert', 'panic', 'duck', 'help', 'cheer', 'toHide', 'toCling', 'dizzy', 'shake', 'gather', 'flee']);
const RMAX = 0.815;

export class Hat {
  constructor(def, i, F) {
    Object.assign(this, makeHat(def));
    this.F = F;
    this.i = i;
    this.pos = new V3();
    this.v = new V3();
    this.q = new Q();
    this.w = new V3();
    this.yaw = rnd(0, 6);
    this.state = 'idle';
    this.t = 0;
    this.dur = rnd(0.5, 2);
    this.P = { ...REST };
    this.T = { ...REST };
    this.ph = rnd(0, 6);
    this.hl = 0;
    this.hv = 0;
    this.blink = rnd(1, 4);
    this.gx = this.gz = 0;
    this.way = { x: 0, z: 0, t: 0 };
    this.jam = 0;
    this.delay = 0;
    this.r = 0.046 * this.scale;
    this.spd = rnd(0.85, 1.15) * (def.s < 0.8 ? 1.2 : 1);
    this.sep = ({ straw: 0.064, cowboy: 0.064, tophat: 0.056 }[def.k] || 0.043) * Math.max(0.8, def.s);
    this.e0 = rnd(0.24, 0.5);
    this.slip = new V3();
    this.pitch = i / 14;
    this.foot = 0;
    this.vis = 1;
    this.warm = 0;
    this.squeakT = 0;
  }
  set(s, dur = 0) {
    this.state = s;
    this.t = 0;
    this.dur = dur;
    this.jam = 0;
    this.route = null;
    this.way.x = this.pos.x;
    this.way.z = this.pos.z;
    this.way.t = 0;
  }
  place(x, z) {
    this.pos.set(x, H(x, z), z);
  }
  jumpHat(k = 1) {
    this.hv = Math.max(this.hv, 0.62 * k);
  }
  free() {
    return this.state === 'idle' || this.state === 'walk' || (this.state === 'task' && !this.task?.spot?.keep);
  }
  dropTask() {
    const s = this.task?.spot;
    if (s && s.busy === this) s.busy = null;
    this.task = null;
  }
  /** walk there, round whatever is in the way; returns true on arrival */
  go(x, z, sp, dt, stop = 0.02, skip = null) {
    const p = this.pos,
      w = this.way,
      d = Math.hypot(x - p.x, z - p.z);
    // no headway? somebody is standing there: near enough counts as arrived, otherwise step aside
    if ((w.t += dt) > 0.4) {
      this.jam = Math.hypot(p.x - w.x, p.z - w.z) < sp * this.spd * w.t * 0.3 ? this.jam + 1 : 0;
      if (this.jam) this.dodge = Math.random() < 0.5 ? 1.25 : -1.25;
      w.x = p.x;
      w.z = p.z;
      w.t = 0;
    }
    let there = d < stop || (this.jam > 1 && d < 0.17);
    if (!there) {
      const c = this.F.nav.next(this, p, x, z, skip, dt),
        an = Math.atan2(c.x - p.x, c.z - p.z) + (this.jam ? this.dodge : 0),
        st = Math.min(sp * this.spd * dt, d);
      p.x += Math.sin(an) * st;
      p.z += Math.cos(an) * st;
      this.sp = sp * this.spd;
      this.yaw = dampAngle(this.yaw, an, 11, dt);
    }
    for (const o of this.F.obs) {
      if (o === skip || o.b === skip) continue;
      const ex = p.x - o.x,
        ez = p.z - o.z,
        e = Math.hypot(ex, ez),
        q = Math.hypot(x - o.x, z - o.z), // how close to it do we want to be?
        R = Math.min(o.r + 0.044, q);
      if (q < o.r && e < o.r + 0.05) there = true;
      if (e < R && e > 1e-4) {
        p.x += (ex / e) * (R - e) * 0.35;
        p.z += (ez / e) * (R - e) * 0.35;
      }
    }
    if (there) {
      this.sp = this.jam = 0;
      this.route = null;
    }
    return there;
  }
  steps(dt, amp = 1) {
    // little feet + footprints
    const sp = this.sp || 0;
    const o = this.ph;
    this.ph += (sp * 62 + (sp > 0.02 ? 3 : 0)) * dt;
    const k = clamp(sp * 6) * amp;
    this.feet.forEach((f, i) => {
      const c = this.ph + i * Math.PI;
      f.position.z = Math.sin(c) * 0.017 * k;
      f.position.y = Math.max(0, Math.cos(c)) * 0.016 * k;
      f.rotation.x = -Math.cos(c) * 0.35 * k;
    });
    if (sp > 0.02 && Math.floor(o / Math.PI) !== Math.floor(this.ph / Math.PI)) {
      const s = Math.floor(this.ph / Math.PI) & 1 ? 1 : -1,
        c = Math.cos(this.yaw),
        n = Math.sin(this.yaw);
      if (Math.hypot(this.pos.x - POND.x, this.pos.z - POND.z) > POND.r)
        this.F.tracks.stamp(this.pos.x + c * s * 0.021, this.pos.z - n * s * 0.021, this.yaw);
    }
    return k;
  }
  loosen(k = 1) {
    this.dropTask();
    this.set('loose');
    this.v.set(rnd(-0.4, 0.4), rnd(0.3, 0.9) * k, rnd(-0.4, 0.4));
    this.w.set(rnd(-7, 7), rnd(-5, 5), rnd(-7, 7));
    this.q.setFromAxisAngle(UP, this.yaw);
    this.pos.y += 0.02;
    this.F.say(this, 'scream', 0.5);
  }

  update(dt) {
    const F = this.F,
      env = F.env,
      E = env.E,
      T = this.T,
      p = this.pos,
      S = this.state,
      mode = F.mode;
    this.t += dt;
    Object.assign(T, REST);
    this.flare = 0;
    let up = null,
      wig = 0;
    this.sp = 0;
    const ground = GROUND.has(S);
    // --- reactions to the outside world
    if (ground) {
      if (mode === 'alert' && !['alert', 'panic', 'duck', 'dizzy', 'help'].includes(S)) {
        this.delay += dt;
        if (this.delay > (this.i % 7) * 0.035) {
          this.keepTask = this.task;
          this.dropTask();
          this.set('alert');
          this.jumpHat(rnd(0.8, 1.2));
          this.delay = 0;
          F.say(this, 'gasp', 0.35);
        }
      } else if ((mode === 'panic' || mode === 'storm') && !['panic', 'duck', 'toHide', 'toCling'].includes(S)) {
        this.dropTask();
        if (this.high) {
          this.high = false;
          this.loosen(0.6);
        } else {
          this.set('panic', rnd(0.2, 0.6));
          this.jumpHat(1.1);
          const r = Math.random();
          if (r < 0.16) this.set('duck');
          else if (r < 0.34) {
            const h = F.pickHouse(this);
            if (h) {
              this.house = h;
              this.set('toHide');
            }
          } else if (r < 0.52) {
            const c = F.pickPole(this);
            if (c) {
              this.pole = c;
              this.set('toCling');
            }
          }
          F.say(this, 'eek', 0.55);
        }
      }
      if (env.K > this.e0 && !this.high && S !== 'toHide' && S !== 'toCling') {
        this.loosen();
        this.e0 = rnd(0.24, 0.5);
      }
      if (env.K > 0.62 && (S === 'toHide' || S === 'toCling')) this.loosen();
      // the floor is moving: everybody slides downhill
      const L = env.lat;
      this.slip.x = damp(this.slip.x, L.x * 0.085, 5, dt);
      this.slip.z = damp(this.slip.z, L.z * 0.085, 5, dt);
      const sl = this.slip.length();
      if (sl > 0.02) {
        p.x += this.slip.x * dt;
        p.z += this.slip.z * dt;
      }
    } else this.delay = 0;

    switch (this.state) {
      case 'idle': {
        T.oy = Math.sin(this.t * 0.8 + this.i) * 0.001;
        T.ox = Math.sin(this.t * 0.9 + this.i * 2) * 0.005;
        if (this.t > this.dur) F.nextTask(this);
        break;
      }
      case 'walk':
        if (this.go(this.gx, this.gz, 0.17, dt, 0.03) || this.jam > 2 || this.t > 16) this.set('idle', rnd(0.4, 2.4));
        break;
      case 'task':
        this.doTask(dt, T);
        break;
      case 'gather': {
        const g = this.gt;
        if (!g || this.t > 3 || this.go(g.x, g.z, 0.42, dt, 0.08) || this.jam > 1) {
          this.set('cheer', rnd(2.2, 3.4));
        }
        T.as0 = T.as1 = 1.6;
        T.ey = 1.15;
        break;
      }
      case 'cheer': {
        const g = F.cheerAt;
        if (g) this.yaw = dampAngle(this.yaw, Math.atan2(g.x - p.x, g.z - p.z), 9, dt);
        const k = Math.abs(Math.sin(this.t * 7 + this.i));
        this.lift = k * 0.045;
        T.as0 = T.as1 = 2.5 + Math.sin(this.t * 14 + this.i) * 0.35;
        T.sq = k * 0.12 - 0.05;
        T.ey = 0.55;
        T.ex = 1.12;
        if (Math.random() < dt * 0.8) {
          this.jumpHat(0.9);
          F.say(this, 'yay', 0.3);
        }
        if (this.t > this.dur) {
          this.lift = 0;
          this.set('idle', rnd(0.1, 1.2));
        }
        break;
      }
      case 'alert': {
        // everybody looks up at the giant
        this.yaw = dampAngle(this.yaw, F.camYaw(p), 10, dt);
        T.lean = -0.22;
        T.ex = 1.22;
        T.ey = 1.38;
        T.oy = 0.004;
        T.af0 = T.af1 = 0.5;
        T.as0 = T.as1 = 0.5;
        wig = 0.004;
        if (mode === 'calm' && this.t > rnd(0.7, 2.2)) this.set('idle', rnd(0.1, 0.8));
        break;
      }
      case 'panic': {
        if (this.t > this.dur) {
          this.t = 0;
          this.dur = rnd(0.25, 0.8);
          const an = rnd(0, TAU),
            r = Math.sqrt(Math.random()) * 0.7;
          this.gx = Math.cos(an) * r;
          this.gz = Math.sin(an) * r;
          if (Math.random() < 0.22) this.trip = 0.5;
          if (Math.random() < 0.3) F.say(this, 'eek', 0.4);
        }
        if (this.trip > 0) {
          this.trip -= dt;
          T.lean = 1.5;
          T.by = -0.016;
          T.as0 = T.as1 = 2.6;
          wig = 0.006;
        } else {
          if (this.go(this.gx, this.gz, 0.62, dt, 0.04)) this.dur = 0;
          T.lean = 0.28;
          T.af0 = T.af1 = 0.2;
          T.as0 = 2.55 + Math.sin(this.t * 31 + this.i) * 0.5;
          T.as1 = 2.55 + Math.cos(this.t * 29 + this.i) * 0.5;
          if (Math.random() < dt * 3) this.jumpHat(0.55);
        }
        T.ex = 1.25;
        T.ey = 1.42;
        if (mode === 'calm') this.set('idle', rnd(0.3, 1.4));
        break;
      }
      case 'flee': {
        // the biscuit bites back
        const f = this.from;
        let dx = p.x - f.x,
          dz = p.z - f.z;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const R = Math.hypot(p.x, p.z),
          k = sstep(0.5, 0.72, R) * 1.6,
          s = p.x * dz - p.z * dx > 0 ? 1 : -1;
        if (R > 0.01) {
          dx += ((-p.x / R) * 0.6 - (p.z / R) * s) * k;
          dz += ((-p.z / R) * 0.6 + (p.x / R) * s) * k;
        }
        this.go(p.x + dx * 0.3, p.z + dz * 0.3, 0.44, dt, 0.02);
        T.lean = 0.28;
        T.as0 = 2.55 + Math.sin(this.t * 31 + this.i) * 0.5;
        T.as1 = 2.55 + Math.cos(this.t * 29 + this.i) * 0.5;
        T.ex = 1.25;
        T.ey = 1.42;
        if (Math.random() < dt * 2) this.jumpHat(0.6);
        if ((this.t > this.dur && l > 0.26) || this.t > 5) this.set('idle', rnd(0.2, 0.9));
        break;
      }
      case 'duck':
        T.tuck = 1;
        T.ey = 0.8;
        wig = 0.0035;
        if (mode === 'calm' && this.t > 1.2) {
          this.set('idle', rnd(0.2, 1));
          this.jumpHat(0.7);
        }
        break; // "nobody here, just a hat"
      case 'toHide': {
        const h = this.house;
        h.obj.updateMatrixWorld();
        a.copy(h.obj.userData.door);
        h.toLocal(a);
        T.as0 = T.as1 = 2.5;
        T.ex = 1.2;
        T.ey = 1.35;
        if (h.b.state !== 'home') {
          this.set('panic', 0.3);
          break;
        }
        if (this.go(a.x, a.z, 0.75, dt, 0.055, h.b)) {
          this.set('hidden');
          this.F.puffs.burst(p.x, p.y + 0.03, p.z, 4, 0.12);
        }
        break;
      }
      case 'hidden': {
        this.vis = 0;
        if (E < 0.1 && this.h2 === undefined) this.h2 = rnd(0.4, 2.2);
        if (this.h2 !== undefined) {
          this.h2 -= dt;
          if (this.h2 < 0) {
            this.h2 = undefined;
            const h = this.house;
            a.copy(h.obj.userData.top);
            h.toLocal(a);
            p.copy(a);
            this.vis = 1;
            this.v.set(rnd(-0.35, 0.35), 1.15, rnd(0.1, 0.5));
            this.q.identity();
            this.set('chute');
            this.F.puffs.burst(p.x, p.y, p.z, 9, 0.3);
            F.audio.pop(0.5, 1.5);
            F.say(this, 'yay', 0.6);
          }
        }
        break;
      }
      case 'toCling': {
        const c = this.pole;
        T.as0 = T.as1 = 2.6;
        T.ex = 1.2;
        T.ey = 1.35;
        if (c.state !== 'home') {
          this.set('panic', 0.2);
          break;
        }
        if (this.go(c.obj.position.x, c.obj.position.z, 0.75, dt, 0.062, c)) {
          this.set('cling');
          this.dropAt = rnd(0.13, 0.2);
          this.ch = rnd(0.17, 0.32);
          this.w.set(0, 0, 0);
          a.set(0, 0, 1).applyAxisAngle(UP, this.yaw);
          this.v.copy(a).negate();
        }
        break;
      }
      case 'cling': {
        // flapping like a flag on a pencil
        const c = this.pole;
        c.obj.updateMatrix();
        b.set(0, this.ch * c.obj.scale.x, 0).applyMatrix4(c.obj.matrix);
        u.copy(env.g).multiplyScalar(1 / (env.g.length() || 1));
        env.flow(b, a);
        u.addScaledVector(a, 1.7);
        u.y += Math.sin(this.t * 17 + this.i) * 0.35;
        u.x += Math.cos(this.t * 13 + this.i) * 0.3;
        u.normalize();
        this.v.lerp(u, 1 - Math.exp(-9 * dt)).normalize(); // v = direction the body streams to
        const L = 0.062 * this.scale;
        p.copy(b).addScaledVector(this.v, L + 0.055 * this.scale);
        q0.setFromUnitVectors(UP, a.copy(this.v).negate());
        this.q.slerp(q0, 1 - Math.exp(-14 * dt));
        up = this.q;
        T.as0 = T.as1 = 2.95;
        T.af0 = T.af1 = 0.1;
        T.ex = 1.28;
        T.ey = 1.45;
        wig = 0.003;
        this.kick = 1;
        if (E < this.dropAt) {
          this.v.multiplyScalar(0.1);
          this.set('chute');
        }
        if (Math.random() < dt * 0.5) F.say(this, 'scream', 0.4);
        break;
      }
      case 'loose': {
        env.flow(p, u);
        const k = 1 - Math.exp(-(1.5 + 2.2 * E) * dt);
        this.v.lerp(u, k);
        this.v.addScaledVector(env.g, dt * 0.55);
        const vl = this.v.length();
        if (vl > 3.4) this.v.multiplyScalar(3.4 / vl);
        p.addScaledVector(this.v, dt);
        const f = E * 50 * dt;
        this.w.x += rnd(-f, f);
        this.w.y += rnd(-f, f);
        this.w.z += rnd(-f, f);
        this.w.multiplyScalar(Math.exp(-1.2 * dt));
        const wl = this.w.length();
        if (wl > 0.001) this.q.premultiply(q0.setFromAxisAngle(a.copy(this.w).divideScalar(wl), Math.min(wl, 13) * dt));
        this.bounce(0.35);
        up = this.q;
        T.as0 = 2.4 + Math.sin(this.t * 19 + this.i) * 0.8;
        T.as1 = 2.4 + Math.cos(this.t * 21 + this.i) * 0.8;
        T.af0 = Math.sin(this.t * 14) * 0.8;
        T.af1 = Math.cos(this.t * 15) * 0.8;
        T.ex = 1.28;
        T.ey = 1.45;
        this.kick = 1;
        this.hl = Math.max(this.hl, 0.004 + 0.012 * E);
        if (E < 0.33 && this.t > 0.5) {
          const alt = p.y - H(p.x, p.z);
          if (alt > 0.1) {
            this.up = Math.random() < 0.8;
            this.set('chute');
            if (this.up) F.say(this, 'whee', 0.35);
          } else this.land();
        }
        break;
      }
      case 'chute': {
        // hats make excellent parachutes
        env.flow(p, u);
        u.multiplyScalar(0.55);
        u.y -= 0.24;
        const k = 1 - Math.exp(-2.6 * dt);
        this.v.lerp(u, k);
        for (const o of F.obs) {
          const ex = p.x - o.x,
            ez = p.z - o.z,
            e = Math.hypot(ex, ez) || 1,
            R = o.r + 0.06;
          if (e < R && p.y - H(p.x, p.z) < 0.5) {
            this.v.x += (ex / e) * dt * 1.6;
            this.v.z += (ez / e) * dt * 1.6;
          }
        }
        p.addScaledVector(this.v, dt);
        this.bounce(0.1);
        const sw = Math.sin(this.t * 2.6 + this.i) * 0.38;
        q0.setFromAxisAngle(a.set(Math.cos(this.i), 0, Math.sin(this.i)), sw);
        if (this.up === false) q0.multiply(q1.setFromAxisAngle(a.set(1, 0, 0), Math.PI));
        this.q.slerp(q0, 1 - Math.exp(-5 * dt));
        up = this.q;
        this.flare = this.up === false ? 0 : 1;
        T.as0 = T.as1 = this.up === false ? 1.2 + Math.sin(this.t * 13) * 0.5 : 2.75;
        T.ey = this.up === false ? 1.35 : 0.75;
        this.kick = this.up === false ? 1 : 0.35;
        if (E > 0.45 && this.t > 0.3) this.set('loose');
        if (p.y - H(p.x, p.z) < 0.012) this.land();
        break;
      }
      case 'stuck': {
        // head first in a snowdrift
        q0.setFromAxisAngle(a.set(1, 0, 0), Math.PI + Math.sin(this.t * 9) * 0.1);
        up = this.q.copy(q0);
        p.y = H(p.x, p.z) + 0.098 * this.scale;
        this.kick = 1;
        T.as0 = T.as1 = 0.3;
        if (E > 0.4) {
          this.loosen();
          break;
        }
        if (this.t > this.dur) {
          this.up = true;
          this.v.set(0, 0.75, 0);
          this.w.set(9, 0, 0);
          this.set('flip');
          F.puffs.burst(p.x, p.y - 0.06, p.z, 10, 0.3);
          F.audio.pop(0.35, 1.2);
        }
        break;
      }
      case 'flip': {
        this.v.y -= 2.6 * dt;
        p.addScaledVector(this.v, dt);
        q0.setFromAxisAngle(a.set(1, 0, 0), Math.PI * (1 + clamp(this.t / 0.42)));
        up = this.q.copy(q0);
        T.as0 = T.as1 = 2.2;
        if (p.y < H(p.x, p.z) && this.v.y < 0) this.land(true);
        break;
      }
      case 'dizzy': {
        T.by = -0.012;
        T.roll = Math.sin(this.t * 4.2) * 0.26;
        T.lean = Math.cos(this.t * 4.2) * 0.16;
        T.ex = 1.05 + 0.25 * Math.sin(this.t * 9);
        T.ey = 1.05 - 0.35 * Math.sin(this.t * 9);
        T.as0 = T.as1 = 0.8;
        T.fl = 1;
        F.stars(this);
        if (this.t > this.dur) {
          this.set('shake', 0.45);
          F.puffs.burst(p.x, p.y + 0.09, p.z, 5, 0.16);
        }
        break;
      }
      case 'shake':
        T.roll = Math.sin(this.t * 48) * 0.3;
        T.as0 = T.as1 = 1.2;
        if (this.t > this.dur) {
          this.jumpHat(0.5);
          this.set('idle', rnd(0.05, 0.5));
        }
        break;
      case 'help': {
        const B = this.job;
        if (!B || (B.state === 'home' && !this.done)) {
          this.done = 1;
          this.t = 0;
        }
        if (this.done) {
          this.yaw = dampAngle(this.yaw, F.camYaw(p), 5, dt);
          T.as0 = T.as1 = 2.4 * (this.t < 0.7);
          this.lift = this.t < 0.6 ? Math.abs(Math.sin(this.t * 10)) * 0.03 : 0;
          if (this.t > 0.8) {
            this.done = 0;
            this.lift = 0;
            this.job = null;
            this.set('idle', rnd(0.1, 0.8));
          }
          break;
        }
        if (B.state === 'loose') {
          const o = B.obj.position,
            an = this.side * 1.3 + B.t0,
            R = B.ob * 0.7 + 0.05;
          const tx = clamp(o.x + Math.cos(an) * R, -0.76, 0.76),
            tz = clamp(o.z + Math.sin(an) * R, -0.76, 0.76);
          if (this.go(tx, tz, 0.46, dt, 0.03, B)) {
            B.ready = 1;
            this.yaw = dampAngle(this.yaw, Math.atan2(o.x - p.x, o.z - p.z), 12, dt);
            T.af0 = T.af1 = 1.5;
            T.as0 = T.as1 = 0.15;
            T.lean = 0.3;
            wig = 0.002;
          }
        } else {
          this.yaw = dampAngle(this.yaw, Math.atan2(B.home.x - p.x, B.home.z - p.z), 12, dt);
          T.af0 = T.af1 = 2.1;
          T.as0 = T.as1 = 0.1;
          T.lean = 0.34;
          T.ey = 0.5;
          wig = 0.003;
        }
        if (this.t > 9) {
          this.job = null;
          this.set('idle', 0.2);
        }
        break;
      }
    }
    this.pose(dt, up, wig);
  }
  bounce(e) {
    const p = this.pos,
      r = this.r,
      d = p.length(),
      lim = RIN - r - 0.03;
    if (d > lim) {
      p.multiplyScalar(lim / d);
      a.copy(p).divideScalar(lim);
      const vn = this.v.dot(a);
      if (vn > 0) {
        this.v.addScaledVector(a, -(1 + e) * vn);
        if (vn > 1.1 && this.F.env.E > 0.3) this.F.audio.tick(0.1);
      }
    }
    const g = H(p.x, p.z);
    if (p.y < g) {
      p.y = g;
      if (this.v.y < 0) this.v.y *= -e;
      this.v.x *= 0.97;
      this.v.z *= 0.97;
    }
  }
  land(soft) {
    const p = this.pos;
    if (this.up === false && this.F.stuckN() < 2) {
      this.up = true;
      this.set('stuck', rnd(2.4, 4.6));
      this.F.puffs.burst(p.x, p.y + 0.02, p.z, 8, 0.22);
      this.F.audio.puff(0.2);
      return;
    }
    this.up = true;
    p.y = H(p.x, p.z);
    this.yaw = Math.atan2(rnd(-1, 1), 1);
    this.set('dizzy', soft ? 0.5 : rnd(0.7, 1.5));
    this.P.sq = -0.38;
    this.F.puffs.burst(p.x, p.y + 0.01, p.z, 6, 0.2);
    this.jumpHat(0.45);
  }

  doTask(dt, T) {
    const F = this.F,
      k = this.task;
    if (!k) return this.set('idle', 0.3);
    const s = k.spot,
      p = this.pos;
    k.t += dt;
    const P = s.at ? s.at(this, F.time) : s;
    if (k.phase === 'go') {
      const gx = s.ax ?? P.x,
        gz = s.az ?? P.z;
      if (this.go(gx, gz, s.fast || 0.2, dt, s.stop || 0.025, s.body)) {
        if (s.hop) {
          k.phase = 'hop';
          k.h = 0;
          k.from = p.clone();
        } else {
          k.phase = 'do';
          k.t = 0;
        }
      }
      if (k.phase === 'go' && (k.t > 16 || this.jam > 3)) {
        this.dropTask();
        this.set('idle', 0.3);
      }
      return;
    }
    if (k.phase === 'hop' || k.phase === 'out') {
      k.h += dt / (s.hopT || 0.42);
      const f = clamp(k.h),
        to = k.phase === 'hop' ? P : k.to;
      p.lerpVectors(k.from, a.set(to.x, to.y ?? H(to.x, to.z), to.z), f);
      p.y += Math.sin(f * Math.PI) * (s.hopH || 0.13);
      this.high = true;
      T.as0 = T.as1 = 2.3;
      T.ey = 1.2;
      this.yaw = dampAngle(this.yaw, Math.atan2(to.x - k.from.x, to.z - k.from.z), 12, dt);
      if (f >= 1) {
        if (k.phase === 'hop') {
          k.phase = 'do';
          k.t = 0;
          s.onIn && s.onIn(this);
        } else {
          this.high = false;
          this.dropTask();
          this.set('idle', rnd(0.2, 1));
        }
      }
      return;
    }
    if (s.yaw !== undefined || P.yaw !== undefined) this.yaw = dampAngle(this.yaw, P.yaw ?? s.yaw, 8, dt);
    const t = k.t,
      i = this.i;
    if (s.hop) {
      p.set(P.x, P.y, P.z);
      this.high = true;
    }
    switch (s.anim) {
      case 'warm':
        T.by = -0.013;
        T.fl = 1;
        T.af0 = T.af1 = 1.35 + Math.sin(t * 2 + i) * 0.1;
        T.as0 = T.as1 = 0.12;
        T.ey = 0.5 + 0.5 * +(Math.sin(t * 0.6 + i) > 0.2);
        T.roll = Math.sin(t * 1.3 + i) * 0.05;
        break;
      case 'dance': {
        p.x = damp(p.x, P.x, 9, dt);
        p.z = damp(p.z, P.z, 9, dt);
        this.sp = 0.13;
        this.lift = Math.abs(Math.sin(t * 5.2)) * 0.024;
        T.as0 = T.as1 = 1.45;
        T.roll = Math.sin(t * 5.2) * 0.13;
        T.ey = 0.55;
        break;
      }
      case 'skate': {
        p.x = damp(p.x, P.x, 12, dt);
        p.z = damp(p.z, P.z, 12, dt);
        T.roll = P.roll;
        T.lean = 0.16;
        T.as0 = 1.5 + Math.sin(t * 3) * 0.25;
        T.as1 = 1.5 - Math.sin(t * 3) * 0.25;
        T.ey = 0.7;
        this.gl = 1;
        break;
      }
      case 'scout': {
        p.x = damp(p.x, P.x, 4, dt);
        p.z = damp(p.z, P.z, 4, dt);
        const h = Math.max(0, Math.sin(t * 6 + i * 2));
        this.lift = h > 0.3 && Math.sin(t * 0.9 + i) > -0.2 ? h * 0.035 : 0;
        T.af0 = i % 3 === 0 ? 1.55 : 0.5;
        T.as0 = i % 3 === 0 ? 0.1 : 1.0;
        T.af1 = 1.5 + Math.sin(t * 5 + i) * 0.15;
        T.as1 = 0.1;
        T.ex = 1.12;
        T.ey = 1.22;
        T.lean = 0.1;
        if (Math.random() < dt * 0.12) F.say(this, 'ooh', 0.16);
        break;
      }
      case 'knock': {
        // "hey! again! again!"
        const c = (t * 1.05 + i * 0.37) % 1.6;
        const hop = c > 0.62 ? Math.abs(Math.sin((c - 0.62) * 9.6)) : 0;
        this.lift = hop * 0.05;
        T.ex = 1.18;
        T.ey = hop > 0.3 ? 0.7 : 1.3;
        T.lean = c < 0.6 ? 0.12 : -0.1;
        if (c < 0.6) {
          T.af1 = 1.5 + Math.sin(t * 26) * 0.35;
          T.as1 = 0.25;
          T.af0 = 1.3;
          T.as0 = 0.35;
        } else {
          T.af0 = T.af1 = 0.2;
          T.as0 = 2.6 + Math.sin(t * 17) * 0.4;
          T.as1 = 2.6 - Math.sin(t * 17) * 0.4;
        }
        const q = c < 0.6 ? Math.floor(c / 0.15) : -1;
        if (q !== k.q) {
          k.q = q;
          if (q >= 0 && q < 4) {
            F.audio.tap();
            F.world.onKnock && F.world.onKnock();
          }
        }
        if (hop > 0.9 && Math.random() < dt * 3) F.say(this, 'yay', 0.3);
        break;
      }
      case 'chat': {
        const m = Math.sin(t * 1.1 + s.k * Math.PI) > 0;
        T.af0 = m ? 1.1 + Math.sin(t * 9) * 0.5 : 0.1;
        T.as1 = m ? 0.9 + Math.cos(t * 7) * 0.4 : 0.3;
        T.sq = m ? Math.sin(t * 11) * 0.035 : 0;
        T.lean = m ? 0.08 : 0;
        if (m && Math.random() < dt * 0.7) F.say(this, 'chat', 0.1);
        break;
      }
      case 'sweep':
        T.af0 = T.af1 = 0.8;
        T.as0 = 0.3 + Math.sin(t * 4) * 0.5;
        T.as1 = 0.3 - Math.sin(t * 4) * 0.5;
        T.roll = Math.sin(t * 4) * 0.12;
        T.lean = 0.2;
        if (Math.random() < dt * 2)
          F.puffs.emit(p.x + Math.sin(this.yaw) * 0.06, p.y + 0.01, p.z + Math.cos(this.yaw) * 0.06, {
            vx: rnd(-0.1, 0.1),
            vy: 0.08,
            life: 0.5,
            s0: 0.015,
            s1: 0.05,
            a: 0.4,
          });
        break;
      case 'throw': {
        const c = (t + s.k * 1.1) % 2.2;
        T.af1 = c < 0.5 ? -1.2 : c < 0.7 ? 2.4 : 0.3;
        T.as1 = c < 0.7 ? 0.3 : 0.4;
        T.lean = c < 0.5 ? -0.12 : c < 0.8 ? 0.25 : 0;
        T.ey = 1.1;
        if (c > 0.55 && k.lc <= 0.55 && s.pair.busy?.task?.phase === 'do') F.throwBall(this, s.pair.busy);
        k.lc = c;
        break;
      }
      case 'pat':
        T.af0 = 1.6 + Math.sin(t * 7) * 0.3;
        T.af1 = 1.6 - Math.sin(t * 7) * 0.3;
        T.as0 = T.as1 = 0.15;
        T.lean = 0.12;
        break;
      case 'bath':
        T.ey = 0.28 + 0.7 * +(Math.sin(t * 0.5 + i * 2) > 0.75);
        T.ex = 1.08;
        T.as0 = T.as1 = 1.35 + Math.sin(t * 1.4 + i) * 0.12;
        T.roll = Math.sin(t * 0.9 + i) * 0.08;
        this.lift = Math.sin(t * 1.6 + i) * 0.004;
        break;
      case 'ride':
        T.as0 = T.as1 = 2.3 + Math.sin(t * 6 + i) * 0.4;
        T.ey = 0.55;
        T.sq = Math.sin(t * 16) * 0.02;
        T.fl = 1;
        if (Math.random() < dt * 0.15) F.say(this, 'whee', 0.2);
        break;
      case 'sit':
        T.by = -0.013;
        T.fl = 1;
        T.as0 = T.as1 = 0.6;
        T.ey = 0.6 + 0.4 * +(Math.sin(t * 0.7 + i) > -0.4);
        T.roll = Math.sin(t * 2 + i) * 0.05;
        break;
      case 'chase': {
        this.go(P.x, P.z, 0.3, dt, 0.03);
        T.af0 = 1.5 + Math.sin(t * 12) * 0.4;
        T.af1 = 1.5 - Math.sin(t * 12) * 0.4;
        T.as0 = T.as1 = 0.2;
        T.lean = 0.2;
        break;
      }
      case 'pet':
        T.af1 = 1.9 + Math.sin(t * 5) * 0.35;
        T.as1 = 0.2;
        T.ey = 0.5;
        T.lean = 0.15;
        break;
      case 'gaze':
        T.lean = -0.18;
        T.oy = 0.004;
        T.ey = 1.15;
        T.as0 = T.as1 = 0.4;
        break;
      case 'bow': {
        const c = Math.sin(t * 2.4) > -0.2 ? 1 : 0;
        T.lean = c * 1.05;
        T.by = -0.006 * c;
        T.as0 = T.as1 = c ? 2.5 : 2.7;
        T.ey = c ? 0.4 : 1.1;
        break;
      }
      case 'shovel':
        T.af0 = T.af1 = 1 + Math.sin(t * 6) * 0.6;
        T.lean = 0.25;
        break;
    }
    if (t > k.dur && !s.hold) {
      if (s.hop) {
        k.phase = 'out';
        k.h = 0;
        k.from = p.clone();
        const an = rnd(0, TAU);
        k.to = s.ax !== undefined ? { x: s.ax, z: s.az } : { x: p.x + Math.cos(an) * 0.15, z: p.z + Math.sin(an) * 0.15 };
      } else {
        this.lift = 0;
        this.dropTask();
        this.set('idle', rnd(0.2, 1.4));
      }
    }
  }

  pose(dt, up, wig) {
    const P = this.P,
      T = this.T,
      k = 1 - Math.exp(-15 * dt),
      p = this.pos,
      r = this.root;
    for (const n in P) P[n] += (T[n] - P[n]) * (n === 'sq' ? 1 - Math.exp(-9 * dt) : k);
    const inTask = this.state === 'task',
      gnd = GROUND.has(this.state);
    if (gnd && !this.high) {
      const R = Math.hypot(p.x, p.z);
      if (R > RMAX) {
        p.x *= RMAX / R;
        p.z *= RMAX / R;
      }
      p.y = damp(p.y, H(p.x, p.z), 30, dt);
    }
    this.lift = this.lift || 0;
    if (!inTask && this.state !== 'cheer' && this.state !== 'help') this.lift = 0;
    r.position.copy(p);
    r.position.y += this.lift;
    if (up) r.quaternion.copy(up);
    else {
      r.quaternion.setFromAxisAngle(UP, this.yaw);
    }
    if (this.F.sepOn && gnd && !this.high)
      for (const o of this.F.hats)
        if (o !== this && GROUND.has(o.state) && !o.high) {
          const dx = p.x - o.pos.x,
            dz = p.z - o.pos.z,
            d = Math.hypot(dx, dz);
          const D = this.sep + o.sep;
          if (d < D && d > 1e-5) {
            const m = (D - d) * 6 * dt;
            p.x += (dx / d) * m;
            p.z += (dz / d) * m;
          }
        }
    const walkK = this.steps(dt);
    const bob = Math.abs(Math.sin(this.ph)) * walkK;
    if (this.kick) {
      const s = this.t * 17 + this.i;
      this.feet.forEach((f, i) => {
        const c = s + i * Math.PI;
        f.position.z = Math.sin(c) * 0.016 * this.kick;
        f.position.y = -0.004 + Math.cos(c) * 0.006;
        f.rotation.x = Math.sin(c) * 0.8 * this.kick;
      });
    } else if (P.fl > 0.02)
      this.feet.forEach((f) => {
        f.position.z = damp(f.position.z, 0.03 * P.fl, 12, dt);
        f.position.y = 0.004;
        f.rotation.x = -0.9 * P.fl;
      });
    const g = this.bodyG || (this.bodyG = this.root.children[0]);
    g.position.y = P.by + bob * 0.007 - P.tuck * 0.043;
    g.rotation.set(P.lean + (wig ? rnd(-wig, wig) * 14 : 0), 0, P.roll + Math.sin(this.ph) * 0.09 * walkK);
    const br = Math.sin(this.F.time * 2.2 + this.i) * 0.012;
    const sq = P.sq + br;
    g.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    // hat pops off the head when startled
    this.hv += (-this.hl * 190 - this.hv * 7) * dt * 1.0 - (this.hl > 0.001 ? 2.2 * dt : 0);
    this.hl += this.hv * dt;
    if (this.hl < -0.004) {
      this.hl = -0.004;
      this.hv = Math.abs(this.hv) * 0.25;
    }
    this.fr = damp(this.fr || 0, this.flare, 7, dt);
    this.hs.position.y = 0.0535 + Math.max(this.hl, -0.004) + bob * 0.004 + this.fr * 0.01;
    this.hs.scale.set(1 + this.fr * 0.42, 1 - this.fr * 0.12, 1 + this.fr * 0.42);
    this.hs.rotation.x = -0.1 + P.ht + clamp(this.hv, -0.3, 0.3) * 0.5;
    this.arms[0].rotation.set(-P.af0, 0, -P.as0);
    this.arms[1].rotation.set(-P.af1, 0, P.as1);
    this.blink -= dt;
    let bl = 1;
    if (this.blink < 0.11) bl = Math.max(0.08, Math.abs(this.blink - 0.055) / 0.055);
    if (this.blink < 0) this.blink = rnd(1.2, 5);
    this.eyes.scale.set(P.ex, Math.max(0.08, P.ey * bl), 1);
    this.eyes.position.set(P.ox, 0.0475 + P.oy, 0.0345 - Math.abs(P.ox) * 0.15);
    this.feet.forEach((f) => {
      f.visible = P.tuck < 0.5;
    });
    this.arms.forEach((m) => {
      m.visible = P.tuck < 0.6;
    });
    if (this.flaps)
      for (const f of this.flaps) f.rotation.z = f.userData.s * (0.12 + (up ? 0.9 + Math.sin(this.F.time * 22) * 0.5 : bob * 1.1) + this.fr * 1.2);
    if (this.pom) this.pom.rotation.z = Math.sin(this.ph * 2) * 0.2 * walkK;
    r.visible = this.vis > 0;
    this.kick = 0;
    this.gl = 0;
  }
}

export class Folk {
  constructor(world) {
    Object.assign(this, {
      world,
      env: world.env,
      puffs: world.puffs,
      tracks: world.tracks,
      audio: world.audio,
      mode: 'calm',
      time: 0,
      obs: [],
      nav: new Nav(RMAX),
      sepOn: true,
      spots: [],
      cheerAt: null,
    });
    this.camL = new V3(0, 1, 5);
    this.hats = CAST.map((d, i) => {
      const h = new Hat(d, i, this);
      world.root.add(h.root);
      return h;
    });
    this.hats.forEach((h, i) => {
      let x,
        z,
        n = 0;
      do {
        const an = rnd(0, TAU),
          r = Math.sqrt(Math.random()) * 0.72;
        x = Math.cos(an) * r;
        z = Math.sin(an) * r;
      } while (n++ < 40 && world.blocked(x, z, 0.05));
      h.place(x, z);
    });
    // stars circling above dizzy heads
    this.starM = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.0065, 0).scale(1, 1.3, 0.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.8, 0.5), toneMapped: false }),
      48,
    );
    this.starM.frustumCulled = false;
    this.starN = 0;
    world.root.add(this.starM);
    this.balls = [...Array(8)].map(() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.9 }));
      m.visible = false;
      m.castShadow = true;
      world.root.add(m);
      return { m, t: 9, v: new V3(), to: null };
    });
  }
  say(h, kind, p) {
    if (Math.random() < p && h.squeakT < this.time) {
      h.squeakT = this.time + 0.5;
      this.audio.voice(kind, h.def.s, h.pitch);
    }
  }
  camYaw(p) {
    return Math.atan2(this.camL.x - p.x, this.camL.z - p.z);
  }
  stuckN() {
    return this.hats.filter((h) => h.state === 'stuck').length;
  }
  stars(h) {
    for (let i = 0; i < 3; i++)
      if (this.starN < 48) {
        const an = this.time * 5 + (i * TAU) / 3,
          r = 0.055 * h.scale;
        m4.makeRotationY(-an);
        m4.setPosition(h.pos.x + Math.cos(an) * r, h.pos.y + 0.15 * h.scale + Math.sin(an * 2) * 0.006, h.pos.z + Math.sin(an) * r);
        this.starM.setMatrixAt(this.starN++, m4);
      }
  }
  throwBall(h, to) {
    const b = this.balls.find((b) => b.t > 2);
    if (!b) return;
    b.t = 0;
    b.m.visible = true;
    b.m.position.copy(h.pos);
    b.m.position.y += 0.09;
    const T = 0.5;
    b.T = T;
    b.to = to;
    b.v.set((to.pos.x - h.pos.x) / T, (to.pos.y + 0.07 - h.pos.y - 0.09) / T + 1.6 * T, (to.pos.z - h.pos.z) / T);
  }
  pickHouse(h) {
    const L = this.world.houses.filter((o) => o.b.state === 'home' && o.door !== false);
    if (!L.length) return null;
    L.sort((p, q) => Math.hypot(p.b.home.x - h.pos.x, p.b.home.z - h.pos.z) - Math.hypot(q.b.home.x - h.pos.x, q.b.home.z - h.pos.z));
    return L[0];
  }
  pickPole(h) {
    const L = this.world.poles.filter(
      (o) => o.state === 'home' && this.hats.filter((k) => k.pole === o && (k.state === 'cling' || k.state === 'toCling')).length < 2,
    );
    if (!L.length) return null;
    L.sort((p, q) => Math.hypot(p.home.x - h.pos.x, p.home.z - h.pos.z) - Math.hypot(q.home.x - h.pos.x, q.home.z - h.pos.z));
    return L[0];
  }
  nextTask(h) {
    if (this.mode !== 'calm' && this.mode !== 'settle') return h.set('idle', 0.3);
    if (this.world.repairing && this.world.assign(h)) return;
    const free = this.spots.filter((s) => !s.busy && (!s.on || s.on()) && (!s.who || s.who(h)));
    if (free.length && Math.random() < 0.86) {
      let w = 0;
      for (const s of free) w += s.w ?? 1;
      let r = Math.random() * w;
      for (const s of free) {
        r -= s.w ?? 1;
        if (r <= 0) return this.take(h, s);
      }
    }
    const an = rnd(0, TAU),
      r = Math.sqrt(Math.random()) * 0.74;
    h.gx = Math.cos(an) * r;
    h.gz = Math.sin(an) * r;
    if (this.world.blocked(h.gx, h.gz, 0.05)) return h.set('idle', 0.1);
    h.set('walk');
  }
  take(h, s) {
    h.dropTask();
    s.busy = h;
    h.task = { spot: s, phase: 'go', t: 0, dur: rnd(...(s.dur || [6, 13])), lc: 0 };
    h.set('task');
    return true;
  }
  /** everybody runs to admire the new loot */
  cheer(x, z, r) {
    this.cheerAt = { x, z };
    const L = this.hats.filter((h) => ['idle', 'walk', 'task', 'dizzy', 'shake', 'help'].includes(h.state) && !h.high);
    L.forEach((h, i) => {
      h.dropTask();
      h.job = null;
      h.done = 0;
      const an = Math.PI / 2 + 0.62 + ((i + 0.5) / L.length) * (TAU - 1.24) + rnd(-0.06, 0.06);
      let R = r + 0.07 + (i % 2) * 0.06,
        gx = x + Math.cos(an) * R,
        gz = z + Math.sin(an) * R;
      const l = Math.hypot(gx, gz);
      if (l > 0.78) {
        gx *= 0.78 / l;
        gz *= 0.78 / l;
      }
      h.gt = { x: gx, z: gz };
      h.set('gather');
    });
  }
  update(dt) {
    this.time += dt;
    this.starN = 0;
    for (const h of this.hats) h.update(dt);
    this.starM.count = this.starN;
    this.starM.instanceMatrix.needsUpdate = true;
    for (const b of this.balls) {
      if (b.t > 2) continue;
      b.t += dt;
      b.v.y -= 3.2 * dt;
      b.m.position.addScaledVector(b.v, dt);
      if (b.t > b.T) {
        b.t = 9;
        b.m.visible = false;
        this.puffs.burst(b.m.position.x, b.m.position.y, b.m.position.z, 6, 0.22, { life: 0.4 });
        if (b.to && GROUND.has(b.to.state)) {
          b.to.jumpHat(0.8);
          b.to.P.sq = -0.2;
          this.say(b.to, 'ooh', 0.3);
        }
        this.audio.puff(0.05);
      }
    }
  }
}
