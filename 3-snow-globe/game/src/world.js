// The living diorama: owns bodies, repairs, lamps, smoke, snow and the hats.
import * as THREE from 'three';
import { TAU, clamp, lerp, damp, sstep, rnd, pick, shuffle, C } from './util.js';
import * as V from './village.js';
import { H, POND, GY, RIN } from './village.js';
import { Puffs, U, halo, glow } from './mats.js';
import { Env, Body, Physics } from './physics.js';
import { Snow } from './snow.js';
import { Folk } from './folk.js';

const m4 = new THREE.Matrix4(),
  va = new THREE.Vector3(),
  vb = new THREE.Vector3(),
  vc = new THREE.Vector3(),
  qa = new THREE.Quaternion(),
  sc = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0),
  col = new THREE.Color();

export class World {
  constructor(root, audio) {
    this.root = root;
    this.audio = audio;
    const env = (this.env = new Env());
    this.puffs = new Puffs(root, 140);
    this.tracks = new V.Tracks();
    this.phys = new Physics(env);
    this.t = 0;
    this.power = 1;
    this.loot = [];
    this.updaters = [];
    this.fireOn = 1;
    this.settleT = 9;
    root.add(V.buildTerrain(this.tracks), V.buildPond());
    const B = this.phys.bodies;
    this.phys.onHit = (b, v) => {
      audio.knock(clamp(v * 0.22, 0.03, 0.3) * (0.4 + 0.6 * clamp(b.m / 3)));
    };
    const add = (obj, x, z, yaw, o) => {
      root.add(obj);
      const b = this.phys.add(new Body(obj, { home: { x, z, yaw }, ...o }));
      return b;
    };
    this.tree = add(V.christmasTree(), 0.02, -0.36, 0, {
      name: 'tree',
      m: 3,
      com: [0, 0.24, 0],
      sph: [
        [0, 0.05, 0, 0.05],
        [0, 0.2, 0, 0.155],
        [0, 0.4, 0, 0.1],
        [0, 0.66, 0, 0.045],
      ],
      tip: 0.4,
      k: 85,
      sway: 0.034,
      ob: 0.135,
      e0: 0.26,
      e1: 0.42,
    });
    this.boot = add(V.bootHouse(), -0.42, -0.235, -0.72, {
      name: 'boot',
      m: 5,
      com: [0, 0.2, 0.03],
      sph: [
        [0, 0.09, -0.02, 0.088],
        [0, 0.085, 0.16, 0.085],
        [0, 0.3, 0, 0.1],
        [0, 0.52, 0, 0.065],
      ],
      tip: 0.44,
      k: 120,
      sway: 0.03,
      ob: 0.165,
      e0: 0.34,
      e1: 0.5,
    });
    this.pot = add(V.teapotHouse(), 0.47, -0.25, -0.22, {
      name: 'pot',
      m: 5,
      com: [0, 0.1, 0],
      sph: [
        [0, 0.125, 0, 0.145],
        [0.22, 0.16, 0, 0.035],
        [-0.2, 0.15, 0, 0.035],
      ],
      tip: 0.5,
      k: 130,
      sway: 0.026,
      ob: 0.185,
      e0: 0.36,
      e1: 0.52,
    });
    this.poles = [
      [-0.235, 0.13, 0xf2b632],
      [0.235, 0.085, 0x2f7fd0],
      [-0.655, -0.02, 0xc8202f],
      [0.655, -0.045, 0x2fa36b],
    ].map(([x, z, c], i) =>
      add(V.pencilPost(c, 0.43), x, z, i, {
        name: 'pole',
        m: 0.7,
        com: [0, 0.19, 0],
        sph: [
          [0, 0.014, 0, 0.014],
          [0, 0.21, 0, 0.014],
          [0, 0.41, 0, 0.016],
        ],
        tip: 0.34,
        k: 95,
        sway: 0.05,
        ob: 0.02,
        e0: 0.22,
        e1: 0.4,
        drag: 2.2,
      }),
    );
    this.firs = [
      [-0.2, -0.6, 0.34, 1],
      [0.265, -0.585, 0.29, 2],
      [-0.69, -0.53, 0.2, 3],
      [0.7, -0.52, 0.18, 4],
      [-0.845, 0.21, 0.17, 6],
      [-0.29, -0.825, 0.22, 7],
      [0.34, -0.805, 0.2, 8],
    ].map(([x, z, h, s]) =>
      add(V.smallFir(h, s), x, z, s, {
        name: 'fir',
        m: 1,
        com: [0, h * 0.34, 0],
        sph: [
          [0, h * 0.1, 0, h * 0.12],
          [0, h * 0.35, 0, h * 0.24],
          [0, h * 0.85, 0, h * 0.06],
        ],
        tip: 0.42,
        k: 80,
        sway: 0.05,
        ob: h * 0.28,
        e0: 0.24,
        e1: 0.42,
        drag: 2.2,
      }),
    );
    this.gifts = [
      [-0.115, -0.17, [0.07, 0.06, 0.06], 0xf2b632, 0xb8242a],
      [0.13, -0.155, [0.055, 0.075, 0.055], 0x2f7fd0, 0xfbf3e4],
      [0.185, -0.21, [0.05, 0.04, 0.06], 0xb8242a, 0xf2b632],
      [-0.05, -0.145, [0.045, 0.045, 0.045], 0x8a4fbf, 0xfbf3e4],
    ].map(([x, z, s, a, b], i) =>
      add(V.gift(s, a, b), x, z, 0.4 + i, {
        name: 'gift',
        m: 0.5,
        com: [0, s[1] / 2, 0],
        sph: [[0, s[1] / 2, 0, s[1] * 0.55]],
        tip: 0.6,
        k: 200,
        sway: 0.02,
        ob: s[0] * 0.6,
        e0: 0.2,
        e1: 0.3,
        drag: 2,
      }),
    );
    this.man = V.snowmanParts().map((p, i) =>
      add(p, -0.545, 0.16, 0.55, {
        name: 'snowball',
        m: 0.8,
        com: [0, [0.066, 0.05, 0.037][i], 0],
        sph: [[0, [0.066, 0.05, 0.037][i], 0, [0.066, 0.05, 0.037][i]]],
        tip: [9, 0.42, 0.35][i],
        k: 90,
        sway: 0.04,
        ob: i ? 0.001 : 0.065,
        e0: [0.3, 0.2, 0.14][i],
        e1: [0.45, 0.3, 0.22][i],
        lvl: i,
        drag: 1.8,
      }),
    );
    this.manR = [0.066, 0.05, 0.037];
    this.stackMan([0, 1, 2]);
    this.man.forEach((b) => b.goHome());
    this.fire = V.campfire();
    this.fire.position.set(0.02, H(0.02, 0.22), 0.22);
    root.add(this.fire);
    this.fireOb = { x: 0.02, z: 0.22, r: 0.062 };
    this.houses = [
      { b: this.boot, obj: this.boot.obj, toLocal: (v) => this.toLocal(this.boot, v) },
      { b: this.pot, obj: this.pot.obj, toLocal: (v) => this.toLocal(this.pot, v) },
    ];
    // lamps inside the globe (fixed count, so shaders never recompile)
    this.L = [
      [0xff8f36, 2.0],
      [0xffc878, 2.2],
      [0xffa040, 2.6],
      [0xff5fa8, 2.0],
    ].map(([c, d]) => {
      const l = new THREE.PointLight(c, 0, d, 1.7);
      root.add(l);
      return l;
    });
    this.L[0].position.set(0.02, H(0.02, 0.22) + 0.12, 0.22);
    this.L[1].position.set(0.02, 0.12, -0.12);
    this.buildStrings();
    this.snow = new Snow(root);
    this.folk = new Folk(this);
    this.spots();
    this.mode = 'calm';
    this.cam = new THREE.Vector3(0, 0.4, 5);
    this.wish = null;
    for (const h of this.folk.hats) {
      h.dur = rnd(0, 1.2);
    }
  }
  toLocal(b, v) {
    b.obj.updateMatrix();
    return v.applyMatrix4(b.obj.matrix);
  }
  stackMan(order) {
    let y = H(this.man[0].home.x, this.man[0].home.z) - 0.012;
    order.forEach((i, k) => {
      const b = this.man[i];
      b.home.y = y;
      b.lvl = k;
      y += this.manR[i] * 1.72;
      b.tip = k ? 0.42 : 9;
    });
    this.manOrder = order;
  }
  blocked(x, z, r) {
    for (const b of this.phys.bodies) if (b.ob > 0.01 && Math.hypot(b.home.x - x, b.home.z - z) < b.ob + r) return true;
    if (Math.hypot(x - this.fireOb.x, z - this.fireOb.z) < 0.1 + r) return true;
    return Math.hypot(x - POND.x, z - POND.z) < POND.r + r;
  }
  spots() {
    const F = this.folk,
      S = F.spots,
      f = this.fireOb;
    for (const a of [-2.7, -1.9, 0.15, 1.05, 3.0]) {
      const x = f.x + Math.cos(a) * 0.115,
        z = f.z + Math.sin(a) * 0.115;
      S.push({ x, z, yaw: Math.atan2(f.x - x, f.z - z), anim: 'warm', w: 0.8, dur: [9, 20], on: () => this.fireOn > 0.5 });
    }
    const TR = this.tree.home;
    for (let k = 0; k < 5; k++)
      S.push({
        anim: 'dance',
        w: 1.5,
        dur: [14, 26],
        fast: 0.3,
        stop: 0.07,
        at: (h, t) => {
          const a = t * 0.45 + (k * TAU) / 5,
            R = 0.262;
          return { x: TR.x + Math.cos(a) * R, z: TR.z + Math.sin(a) * R, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
        },
        on: () => this.tree.state === 'home',
      });
    for (let k = 0; k < 2; k++)
      S.push({
        anim: 'skate',
        w: 1.6,
        dur: [12, 24],
        stop: 0.07,
        fast: 0.3,
        at: (h, t) => {
          const a = (k ? -1 : 1) * t * (1.25 + k * 0.3) + k * 2,
            R = POND.r * (0.72 - k * 0.28);
          return {
            x: POND.x + Math.cos(a) * R,
            z: POND.z + Math.sin(a) * R * 0.92,
            yaw: Math.atan2(-Math.sin(a) * (k ? -1 : 1), Math.cos(a) * (k ? -1 : 1)),
            roll: (k ? 1 : -1) * 0.26,
          };
        },
      });
    for (const [x, z, a] of [
      [-0.36, 0.02, 0.4],
      [0.4, 0.06, 2.0],
      [-0.14, 0.52, 0],
    ]) {
      const d = 0.055,
        A = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, anim: 'chat', k: 0, dur: [6, 13] },
        Bb = { x: x - Math.cos(a) * d, z: z - Math.sin(a) * d, anim: 'chat', k: 1, dur: [6, 13], w: 1 };
      A.yaw = Math.atan2(Bb.x - A.x, Bb.z - A.z);
      Bb.yaw = A.yaw + Math.PI;
      A.on = () => !this.taken(A.x, A.z);
      Bb.on = A.on;
      S.push(A, Bb);
    }
    const t1 = { x: -0.5, z: 0.44, k: 0, anim: 'throw', dur: [9, 16], w: 0.9 },
      t2 = { x: -0.1, z: 0.6, k: 1, anim: 'throw', dur: [9, 16], w: 0.9 };
    t1.pair = t2;
    t2.pair = t1;
    t1.yaw = Math.atan2(t2.x - t1.x, t2.z - t1.z);
    t2.yaw = t1.yaw + Math.PI;
    S.push(t1, t2);
    S.push({
      x: -0.46,
      z: 0.235,
      yaw: Math.atan2(-0.085, -0.075),
      anim: 'pat',
      dur: [5, 9],
      w: 0.6,
      on: () => this.man.every((b) => b.state === 'home'),
    });
    S.push({ x: 0.42, z: 0.0, yaw: 2.6, anim: 'sweep', dur: [6, 12], w: 0.5 });
    for (let k = 0; k < 4; k++)
      S.push({
        anim: 'scout',
        w: 7,
        dur: [9, 18],
        stop: 0.05,
        scout: 1,
        on: () => !!this.wish,
        at: () => {
          const w = this.wish?.a ?? 0,
            a = w * 0.7 + (k - 1.5) * 0.17,
            R = this.scoutR || 0.8;
          return { x: Math.sin(a) * R, z: Math.cos(a) * R, yaw: (this.wish?.a ?? 0) + (k - 1.5) * 0.05 };
        },
      });
    // bored? then they come to the glass and ask for more
    for (let k = 0; k < 3; k++)
      S.push({
        anim: 'knock',
        w: 16,
        dur: [5, 8],
        stop: 0.05,
        fast: 0.34,
        on: () => this.bored && !this.knockN(k),
        at: () => {
          const a = this.camA + (k - 1) * 0.27,
            R = (this.scoutR || 0.8) + 0.005;
          return { x: Math.sin(a) * R, z: Math.cos(a) * R, yaw: this.camA + (k - 1) * 0.12 };
        },
      });
  }
  knockN(k) {
    return k > 0 && !this.shaken && this.settleT < 9;
  }
  taken(x, z) {
    return this.loot.some((l) => l.ob && Math.hypot(l.ob.x - x, l.ob.z - z) < l.ob.r + 0.05);
  }
  buildStrings() {
    const tip = (b) => () => this.toLocal(b, va.copy(b.obj.userData.tip)).clone(),
      P = this.poles.map(tip),
      bt = () => this.toLocal(this.boot, new THREE.Vector3(0.07, 0.43, 0.04)),
      pt = () => this.toLocal(this.pot, new THREE.Vector3(0, 0.235, 0));
    this.str = [
      [P[2], P[0], 0.1],
      [P[0], P[1], 0.085],
      [P[1], P[3], 0.1],
      [bt, P[0], 0.05],
      [pt, P[1], 0.05],
    ];
    const n = this.str.length * 14,
      wire = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 4);
    this.wire = new THREE.InstancedMesh(wire, new THREE.MeshStandardMaterial({ color: 0x1c2a22, roughness: 0.8 }), n);
    this.bulb = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0088, 10, 8).scale(1, 1.25, 1),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      n,
    );
    for (const m of [this.wire, this.bulb]) {
      m.frustumCulled = false;
      m.castShadow = false;
      this.root.add(m);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    for (let i = 0; i < n; i++) this.bulb.setColorAt(i, col.set(0xffffff));
    this.sagX = this.sagZ = 0;
  }
  drawStrings(t) {
    let w = 0,
      b = 0;
    const L = this.env.lat;
    this.sagX = lerp(this.sagX, clamp(L.x * 0.02, -0.12, 0.12), 0.15);
    this.sagZ = lerp(this.sagZ, clamp(L.z * 0.02, -0.12, 0.12), 0.15);
    const N = 14;
    this.str.forEach(([A, B2, sag], k) => {
      const p = A(),
        q = B2();
      let px = p.x,
        py = p.y,
        pz = p.z;
      for (let i = 1; i <= N; i++) {
        const f = i / N,
          s = 4 * f * (1 - f),
          x = lerp(p.x, q.x, f) + s * this.sagX,
          y = lerp(p.y, q.y, f) - s * sag,
          z = lerp(p.z, q.z, f) + s * this.sagZ;
        va.set(x - px, y - py, z - pz);
        const l = va.length() || 1e-4;
        qa.setFromUnitVectors(UP, va.divideScalar(l));
        m4.compose(vb.set((x + px) / 2, (y + py) / 2, (z + pz) / 2), qa, sc.set(1, l, 1));
        this.wire.setMatrixAt(w++, m4);
        if (i < N && i % 2 === 1) {
          m4.makeTranslation(x, y - 0.011, z);
          this.bulb.setMatrixAt(b, m4);
          const on = this.power * (0.55 + 0.45 * Math.sin(t * 2.1 + i + k * 1.7)) * (this.env.E > 0.1 && Math.random() < this.env.E * 0.5 ? 0.15 : 1);
          this.bulb.setColorAt(b, col.set(V.BULBS[((i + k * 2) % 6) | 0]).multiplyScalar(0.1 + 3.0 * on));
          b++;
        }
        px = x;
        py = y;
        pz = z;
      }
    });
    this.wire.count = w;
    this.bulb.count = b;
    this.wire.instanceMatrix.needsUpdate = this.bulb.instanceMatrix.needsUpdate = true;
    this.bulb.instanceColor.needsUpdate = true;
  }
  /** give an idle hat something to lift */
  assign(h) {
    let best = null,
      bd = 9;
    for (const b of this.phys.bodies) {
      if (b.state !== 'loose' || b.self || !b.need || (b.hands || 0) >= (b.m > 1.5 ? 2 : 1)) continue;
      const d = Math.hypot(b.p.x - h.pos.x, b.p.z - h.pos.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (!best) return false;
    h.dropTask();
    h.job = best;
    h.done = 0;
    h.side = best.hands ? -1 : 1;
    best.hands = (best.hands || 0) + 1;
    h.set('help');
    return true;
  }
  update(dt, held) {
    const env = this.env,
      E = env.E,
      F = this.folk;
    this.t += dt;
    env.time += dt;
    env.K = damp(env.K, E, E > env.K ? 3.1 : 14, dt);
    const jolt = (this.jolt = damp(this.jolt || 0, env.lat.length(), 8, dt));
    this.still = held && E < 0.08 && jolt < 0.9 ? (this.still || 0) + dt : 0;
    let mode =
      E > 0.3
        ? 'storm'
        : (jolt > 1.5 && held) || (E > 0.05 && held && !this.still)
          ? 'panic'
          : E > 0.085
            ? 'settle'
            : held && this.still < 3
              ? 'alert'
              : 'calm';
    if (mode === 'panic') this.panicT = 0.7;
    else if ((this.panicT = (this.panicT || 0) - dt) > 0 && mode !== 'storm') mode = 'panic';
    this.mode = F.mode = mode;
    this.settleT = E > 0.085 || held ? 0 : this.settleT + dt;
    if (E > 0.5) this.shaken = true;
    this.camA = Math.atan2(this.cam.x, this.cam.z);
    const bT = this.shaken ? 17 : 13;
    this.bored = mode === 'calm' && this.settleT > bT && (this.settleT - bT) % 21 < 6;
    this.phys.update(dt);
    const B = this.phys.bodies,
      obs = F.obs;
    obs.length = 0;
    obs.push(this.fireOb);
    for (const b of B) {
      if (b.ob < 0.005) continue;
      if (b.state === 'home' || b.state === 'raise') obs.push({ x: b.home.x, z: b.home.z, r: b.ob, b });
      else if (b.state === 'loose' && b.rest > 0.1) obs.push({ x: b.p.x, z: b.p.z, r: b.ob * 0.8, b });
    }
    F.nav.map(obs, dt);
    // --- putting the village back on its feet
    let loose = 0,
      raising = 0;
    for (const b of B) {
      if (b.state === 'loose') loose++;
      else if (b.state === 'raise') raising++;
    }
    this.repairing = loose > 0 && E < 0.12;
    this.broken = loose + raising;
    if (E < 0.11)
      for (const b of B) {
        if (b.state !== 'loose') {
          b.need = false;
          b.hands = 0;
          b.wait = 0;
          b.ready = 0;
          continue;
        }
        if (b.name === 'snowball' && b.lvl > 0 && this.man[this.manOrder[b.lvl - 1]].state !== 'home') continue;
        if (b.name === 'cat' && this.pot.state !== 'home') continue;
        if (b.loot) {
          const last = b.name === 'finale';
          if (this.broken > (last ? 1 : 3) && this.settleT < (last ? 5 : 2)) continue;
        }
        if (b.rest > 0.1 || this.settleT > 1.6) {
          b.need = true;
          b.t0 = b.t0 ?? rnd(0, TAU);
          b.wait = (b.wait || 0) + dt;
          if (((b.self && b.wait > 0.5) || (b.ready && b.wait > 0.25) || b.wait > (b.loot ? 1 : 2.2)) && raising < 9) {
            raising++;
            b.startRaise(b.m > 2 ? 0.95 : 0.7);
            b.ready = 0;
            b.t0 = undefined;
            this.audio.puff(0.12);
          }
        }
      }
    else
      for (const b of B) {
        b.need = false;
        b.hands = 0;
        b.wait = 0;
        b.ready = 0;
      }
    if (E > 0.5) {
      if (!this.scr) {
        this.scr = 1;
        this.scramble && this.scramble();
        const o = pick([
          [0, 1, 2],
          [1, 0, 2],
          [0, 2, 1],
          [2, 1, 0],
          [0, 1, 2],
          [1, 2, 0],
        ]);
        this.stackMan(o);
        const f = this.man[2].obj.userData;
        f.face.rotation.z = pick([0, 0, Math.PI, 0.5, -0.6, 1.57]);
        f.hat.position.y = 0.066;
        f.car.scale.setScalar(rnd(0.7, 1.7));
        f.face.rotation.y = pick([0, 0, 0, 0.8, -0.7]);
      }
    } else if (E < 0.1) this.scr = 0;
    // --- fire, windows, tree
    const lit = E > 0.12 ? 0 : 1;
    this.fireOn = damp(this.fireOn, lit, lit ? 1.3 : 9, dt);
    this.fire.userData.update(this.t, this.fireOn);
    const fl = 0.9 + 0.1 * Math.sin(this.t * 13) * Math.sin(this.t * 7.7);
    const pw = this.power * (E > 0.15 ? (Math.random() < E * 0.6 ? 0.25 : 1) : 1);
    this.tree.obj.userData.update(this.t, pw);
    this.L[0].intensity = 0.34 * this.fireOn * fl;
    const ts = this.tree.obj;
    this.L[1].position.set(0, 0.34, 0.1).applyMatrix4((ts.updateMatrix(), ts.matrix));
    this.L[1].intensity = 0.2 * pw;
    for (const h of this.houses)
      if (h.obj.userData.panes)
        h.obj.userData.panes.forEach((p, i) => {
          p.material.emissiveIntensity = 2.6 * pw * (0.86 + 0.14 * Math.sin(this.t * (2 + i) + i * 4));
        });
    F.camL.copy(this.cam);
    this.audio.fireV = this.fireOn;
    F.update(dt);
    this.drawStrings(this.t);
    for (const u of this.updaters) u(dt, this.t, E);
    if (E < 0.2) {
      this.sm = (this.sm || 0) + dt;
      if (this.sm > 0.16) {
        this.sm = 0;
        for (const [b, w] of [
          [this.boot, 0],
          [this.pot, 0.25],
        ])
          if (b.state === 'home') {
            va.copy(b.obj.userData.smoke);
            this.toLocal(b, va);
            this.puffs.emit(va.x, va.y, va.z, {
              vx: rnd(0.005, 0.035),
              vy: 0.1,
              vz: rnd(-0.01, 0.01),
              life: 2.4,
              s0: 0.022,
              s1: 0.13,
              a: 0.24,
              drag: 0.3,
              dark: 0.35 - w,
            });
          }
        if (Math.random() < 0.35 && this.fireOn > 0.5)
          this.puffs.emit(0.02, this.fireOb.y || this.fire.position.y + 0.1, 0.22, {
            vx: rnd(-0.02, 0.02),
            vy: rnd(0.12, 0.22),
            life: 0.9,
            s0: 0.007,
            s1: 0.002,
            a: 0.9,
            warm: 1,
            drag: 0.2,
          });
      }
    }
    this.puffs.update(dt, this.pxH || 720);
    this.snow.update(dt, env);
    this.tracks.update(dt, E > 0.12 ? 0.35 : this.settleT < 3 ? 0.1 : 0.0035);
    const un = this.snow.mat.uniforms;
    this.L.forEach((l, i) => {
      un.uL.value[i].set(l.position.x, l.position.y, l.position.z, l.intensity * 0.3);
      un.uC.value[i].set(l.color.r, l.color.g, l.color.b);
    });
    const cover = E > 0.22 ? 0 : 1;
    U.uSnow.value = cover ? Math.min(1, U.uSnow.value + dt * 0.125) : Math.max(0, U.uSnow.value - dt * 1.5 * E);
  }
}
