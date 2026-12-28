// The plot: every proper shake, the hats "find" one more thing from your table.
import * as THREE from 'three';
import { shuffle, TAU, clamp, lerp, damp, sstep, rnd, pick, easeOutBack, mesh, merge, part, tube, lathe, latheS, C, scrap } from './util.js';
import * as P from './props.js';
import { H, POND, GY, RIN, BULBS, smallFir } from './village.js';
import { paint, plain, halo, glow, Puffs, softTex, outdoors } from './mats.js';
import { Body } from './physics.js';
import { makeHat, CAST } from './hats.js';

const v1 = new THREE.Vector3(),
  v2 = new THREE.Vector3(),
  v3 = new THREE.Vector3(),
  q1 = new THREE.Quaternion(),
  e1 = new THREE.Euler(),
  m1 = new THREE.Matrix4(),
  UP = new THREE.Vector3(0, 1, 0);

const MS = 0.82; // size of the hats' own snow globe

/** Something standing on the real table: rattles, gets stolen, falls back from the sky. */
class Item {
  constructor(S, name, obj, x, z, yaw = 0, o = {}) {
    Object.assign(
      this,
      {
        S,
        name,
        obj,
        x,
        z,
        yaw,
        y: 0,
        vy: 0,
        tx: 0,
        tz: 0,
        wx: 0,
        wz: 0,
        here: true,
        k: 1,
        rx: 0,
        rz: 0,
        ry: 0,
        cx: 0,
        cz: 0,
        st: 'rest',
        t: 0,
        drop: 0,
        big: 1,
      },
      o,
    );
    S.scene.add(outdoors(obj));
    this.s0 = obj.scale.x;
    this.a = Math.atan2(x, z);
  }
  jolt(v) {
    if (this.st === 'rest' && this.here && !this.rail) {
      this.vy += (v * rnd(0.5, 1)) / this.big;
      this.wx += (rnd(-1, 1) * v * 1.4) / this.big;
      this.wz += (rnd(-1, 1) * v * 1.4) / this.big;
    }
  }
  steal() {
    this.st = 'steal';
    this.t = 0;
    this.from = this.obj.position.clone();
  }
  back(delay = 0) {
    this.st = 'wait';
    this.t = -delay;
    this.y = 5;
    this.vy = 0;
    this.k = 1;
  }
  update(dt) {
    const o = this.obj;
    this.t += dt;
    if (this.st === 'steal') {
      const k = clamp(this.t / 0.34),
        e = k * k;
      v1.copy(this.S.globe.position);
      o.position.lerpVectors(this.from, v1, e);
      o.position.y += Math.sin(k * Math.PI) * 0.55;
      o.rotation.y = this.yaw + e * 9;
      const s = this.s0 * (k < 0.2 ? 1 + k * 0.9 : 1.18 * (1 - e * 0.94));
      o.scale.setScalar(s);
      if (Math.random() < 0.7)
        this.S.out.emit(o.position.x, o.position.y + 0.2, o.position.z, {
          vx: rnd(-0.3, 0.3),
          vy: rnd(-0.1, 0.4),
          vz: rnd(-0.3, 0.3),
          life: 0.7,
          s0: 0.03,
          s1: 0.15,
          a: 0.6,
        });
      if (k >= 1) {
        this.here = false;
        this.st = 'gone';
        o.visible = false;
        this.S.enter(this);
      }
      return;
    }
    if (this.st === 'gone') return;
    if (this.st === 'wait') {
      if (this.t < 0) return;
      this.st = 'rest';
      this.here = true;
      o.visible = true;
      o.scale.setScalar(this.s0);
      if (this.rail) {
        o.position.set(0, 0, 0);
        o.rotation.set(0, 0, 0);
      }
      this.mark && this.mark();
      this.y = 3.6;
      this.vy = -1;
      this.wx = rnd(-3, 3);
      this.wz = rnd(-3, 3);
      this.tx = rnd(-0.5, 0.5);
      this.tz = rnd(-0.5, 0.5);
    }
    if (this.y > 0 || this.vy > 0) {
      this.vy -= 13 * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        if (this.vy < -0.5) {
          this.S.audio.thunk(clamp(-this.vy * 0.12) * 0.8);
          if (this.vy < -3) this.S.out.burst(this.x, 0.05, this.z, 9, 1.2, { life: 0.7, s0: 0.05, s1: 0.25 });
          this.vy *= -0.28;
          this.wx *= 0.6;
          this.wz *= 0.6;
        } else this.vy = 0;
      }
    }
    this.wx += (-this.tx * 260 - this.wx * 9) * dt;
    this.wz += (-this.tz * 260 - this.wz * 9) * dt;
    this.tx += this.wx * dt;
    this.tz += this.wz * dt;
    if (this.rail) return;
    o.position.set(this.x, this.y, this.z);
    o.rotation.set(this.rx + this.tx, this.yaw, this.rz + this.tz);
  }
}

export class Story {
  constructor(o) {
    Object.assign(this, o);
    this.i = 0;
    this.items = [];
    this.out = new Puffs(this.scene, 160);
    this.in = [];
    this.fin = null;
    this.loop = 0;
    this.quake = 0;
    this.res = {};
    this.lodgers = [];
    this.build();
  }
  build() {
    const S = this,
      W = this.world,
      it = (...a) => {
        const i = new Item(S, ...a);
        S.items.push(i);
        return i;
      };
    this.mug = it('mug', P.makeMug(), -1.66, 0.3, 2.4, { big: 1.2 });
    this.candle = it('candle', P.makeCandle(), 1.6, 0.74, 0.5, { big: 1.1 });
    const ck = P.makeCookie(0);
    ck.scale.setScalar(0.6);
    this.cookie = it('cookie', ck, -1.8, 0.73, 0.2, { rx: -0.17 });
    this.cookie.leans = true;
    const tg = new THREE.Group();
    this.cars = P.makeTrain();
    this.cars.forEach((c) => {
      c.scale.setScalar(0.92);
      tg.add(c);
    });
    this.train = it('train', tg, 0, 0, 0, { rail: true });
    this.train.a = 0.55;
    this.ta = 1.2;
    this.rails = outdoors(P.makeRails(1.17, 0.92));
    this.scene.add(this.rails);
    const cat = P.makeCat();
    cat.scale.setScalar(1.16);
    this.cat = it('cat', cat, 1.98, -1.18, -0.62, { big: 6 });
    this.lights = { name: 'lights', a: -2.4, here: true };
    this.mitten = { name: 'mitten', a: 0.15, here: true };
    this.seq = [this.mug, this.candle, this.cookie, this.train, this.cat, this.lights, this.mitten, { name: 'finale', a: 0 }];
    for (let b = 1; b < 4; b++) P.makeCookie(b); // bake the bites now, so nothing stutters later
    // likewise the glass of the villagers' own globe: a hidden swatch gets its shader compiled at load
    this.miniGlass = new THREE.MeshPhysicalMaterial({
      color: 0xcfe6ff,
      roughness: 0.04,
      transparent: true,
      opacity: 0.28,
      clearcoat: 1,
      envMapIntensity: 2.2,
      depthWrite: false,
    });
    const swatch = new THREE.Mesh(new THREE.SphereGeometry(0.01, 4, 3), this.miniGlass);
    swatch.visible = false;
    this.scene.add(swatch);
    // traces left behind on the varnish
    const tex = (d) => {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        d(c.getContext('2d'));
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      },
      dec = (t, x, z, s, o = 0.8) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2),
          new THREE.MeshStandardMaterial({
            map: t,
            transparent: true,
            depthWrite: false,
            opacity: 0,
            roughness: 0.35,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          }),
        );
        m.position.set(x, 0.002, z);
        m.receiveShadow = true;
        m.renderOrder = 1;
        m.userData.o = o;
        this.scene.add(m);
        return m;
      };
    this.mug.trace = dec(
      tex((x) => {
        x.strokeStyle = 'rgba(38,14,4,.85)';
        for (let i = 0; i < 26; i++) {
          x.lineWidth = rnd(1, 5);
          x.globalAlpha = rnd(0.2, 0.7);
          x.beginPath();
          x.arc(128 + rnd(-1.5, 1.5), 128 + rnd(-1.5, 1.5), 98 + rnd(-3, 3), rnd(0, 6), rnd(2, 6));
          x.stroke();
        }
        x.globalAlpha = 0.7;
        x.fillStyle = 'rgba(38,14,4,1)';
        for (let i = 0; i < 6; i++) {
          x.beginPath();
          x.arc(228 - i * 3, 190 + rnd(-30, 30), rnd(2, 5), 0, 7);
          x.fill();
        }
      }),
      -1.66,
      0.3,
      0.74,
    );
    this.candle.trace = dec(
      tex((x) => {
        x.fillStyle = 'rgba(246,232,204,1)';
        for (const [a, b, r] of [
          [128, 128, 13],
          [150, 112, 8],
          [96, 150, 6],
          [172, 158, 10],
          [110, 92, 5],
        ]) {
          x.beginPath();
          x.ellipse(a, b, r, r * 0.85, 0.4, 0, 7);
          x.fill();
        }
      }),
      1.6,
      0.74,
      0.7,
      0.95,
    );
    this.cookie.trace = dec(
      tex((x) => {
        for (let i = 0; i < 70; i++) {
          x.fillStyle = pick(['#7a3d16', '#a9672f', '#c98a4a', '#fff6e8']);
          const a = rnd(0, 6.3),
            r = Math.pow(Math.random(), 0.7) * 90;
          x.save();
          x.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.7);
          x.rotate(rnd(0, 6));
          x.fillRect(-2, -2, rnd(2, 8), rnd(2, 6));
          x.restore();
        }
      }),
      -1.8,
      0.75,
      0.6,
      1,
    );
    for (const n of [this.mug, this.candle, this.cookie]) n.trace.visible = false;
    this.scene.traverse((o) => {
      if (o.isMesh) o.updateMatrix();
    });
  }
  get next() {
    return this.seq[this.i % this.seq.length];
  }
  /** angle (seen from the globe) of whatever they are coveting right now */
  wish() {
    const n = this.next;
    return n && n.name !== 'finale' && !this.fin ? { a: n === this.train ? 0.3 : n.a } : null;
  }
  steal() {
    if (this.fin || this.finL) return false;
    const n = this.next;
    this.audio.newTune();
    this.audio.steal();
    this.i++;
    if (n === this.mug && this.cookie.here) {
      this.cookie.tip = 1;
    }
    if (n.name === 'lights') {
      this.lights.here = false;
      this.lightsIn();
    } else if (n.name === 'mitten') {
      this.mitten.here = false;
      this.mittenIn();
    } else if (n.name === 'finale') this.finaleIn();
    else n.steal();
    return true;
  }
  enter(it) {
    ({ mug: () => this.mugIn(), candle: () => this.candleIn(), cookie: () => this.cookieIn(), train: () => this.trainIn(), cat: () => this.catIn() })[
      it.name
    ]();
    this.audio.pop(0.6, 0.7);
  }
  /** drop a stolen thing into the blizzard */
  loot(name, obj, scale, home, o) {
    const W = this.world;
    obj.scale.setScalar(scale);
    W.root.add(obj);
    const b = W.phys.add(new Body(obj, { home, self: false, ...o, name }));
    b.loot = true;
    const n = this.seq.find((s) => s.name === name),
      a = n ? n.a : 0;
    obj.position.set(Math.sin(a) * 0.55, 0.3, Math.cos(a) * 0.55 - 0.1);
    b.loosen(1);
    b.v.set(-Math.sin(a) * 0.9, 0.2, -Math.cos(a) * 0.9);
    b.born = 0;
    b.s1 = scale;
    const L = { name, b, ob: { x: home.x, z: home.z, r: b.ob }, spots: [], ups: [], active: false };
    W.loot.push(L);
    this.in.push(L);
    b.onHome = () => {
      if (!L.active) {
        L.active = true;
        o.onActive && o.onActive(L);
        W.folk.cheer(b.home.x, b.home.z, o.cheerR || Math.max(b.ob, 0.1));
        this.audio.tada();
        this.reveal = 1;
      }
      o.onUp && o.onUp(L);
    };
    b.onLoose = () => {
      o.onDown && o.onDown(L);
    };
    const S = W.folk.spots,
      on = () => L.active && b.state === 'home' && !L.gone;
    L.spot = (s) => {
      s.on = s.on2 ? () => on() && s.on2() : on;
      s.body = b;
      s.w = s.w ?? 5;
      S.push(s);
      L.spots.push(s);
      return s;
    };
    L.up = (f) => {
      W.updaters.push(f);
      L.ups.push(f);
    };
    L.up((dt) => {
      if (b.born !== undefined && b.born < 1) {
        b.born = Math.min(1, b.born + dt * 4);
        obj.scale.setScalar(b.s1 * easeOutBack(b.born));
      }
    });
    return L;
  }
  remove(L) {
    const W = this.world;
    if (!L || L.gone) return;
    L.gone = true;
    for (const s of L.spots) {
      if (s.busy) {
        const h = s.busy;
        h.dropTask();
        if (h.high) {
          h.high = false;
          h.loosen(0.6);
        }
      }
      const i = W.folk.spots.indexOf(s);
      if (i >= 0) W.folk.spots.splice(i, 1);
    }
    for (const f of L.ups) {
      const i = W.updaters.indexOf(f);
      if (i >= 0) W.updaters.splice(i, 1);
    }
    for (const b of L.bodies || [L.b]) {
      const i = W.phys.bodies.indexOf(b);
      if (i >= 0) W.phys.bodies.splice(i, 1);
      W.root.remove(b.obj);
      scrap(b.obj);
    }
    for (const o of L.extra || []) {
      W.root.remove(o);
      scrap(o);
    }
    this.lodgers = this.lodgers.filter((h) => h.L !== L);
    W.loot.splice(W.loot.indexOf(L), 1);
    this.in.splice(this.in.indexOf(L), 1);
    L.end && L.end();
  }

  // ---------------------------------------------------------------- 1. mug -> hot tub
  mugIn() {
    const W = this.world,
      g = P.makeMug(),
      s = 0.355,
      hx = -0.285,
      hz = 0.4,
      lad = [];
    for (const k of [-1, 1])
      lad.push(
        part(new THREE.BoxGeometry(0.022, 0.86, 0.022), 0xe2bd83, { p: [k * 0.075, 0.4, 0] }),
        part(new THREE.SphereGeometry(0.021, 10, 8), 0xb8242a, { p: [k * 0.075, 0.83, 0], s: [1, 1.3, 1] }),
      );
    for (let i = 0; i < 5; i++) lad.push(part(new THREE.BoxGeometry(0.17, 0.018, 0.018), 0xe2bd83, { p: [0, 0.1 + i * 0.15, 0] }));
    const ladder = mesh(merge(lad), paint({ roughness: 0.8 }, { lo: 0.8, hi: 1.1 }));
    ladder.position.set(0.2, 0, 0.42);
    ladder.rotation.set(-0.26, 0.45, 0, 'YXZ');
    ladder.visible = false;
    g.add(ladder);
    const L = this.loot(
      'mug',
      g,
      s,
      { x: hx, z: hz, yaw: 2.75 },
      {
        m: 4,
        com: [0, 0.33, 0],
        sph: [
          [0, 0.2, 0, 0.3],
          [0, 0.48, 0, 0.3],
          [0.46, 0.36, 0, 0.06],
        ],
        tip: 0.5,
        k: 130,
        sway: 0.03,
        ob: 0.13,
        e0: 0.36,
        e1: 0.5,
        onActive: () => {
          ladder.visible = true;
        },
      },
    );
    ladder.rotation.y = 0.45 - 2.75;
    ladder.position.set(Math.sin(0.45 - 2.75) * 0.44, 0, Math.cos(0.45 - 2.75) * 0.44);
    this.lodge('mug', g, L);
    [
      [-0.04, 0.012],
      [0.046, 0.018],
      [0.006, -0.044],
    ]
      .slice(0, this.res.mug ? 2 : 3)
      .forEach(([dx, dz], k) =>
        L.spot({
          x: hx + dx,
          z: hz + dz,
          y: L.b.homeY() + 0.7 * s - 0.053,
          ax: hx + 0.1 + k * 0.02,
          az: hz + 0.165 - k * 0.02,
          yaw: [-0.45, 0.45, 0.1][k],
          hop: true,
          hopH: 0.24,
          hopT: 0.5,
          anim: 'bath',
          dur: [22, 48],
          w: 9,
          who: (h) => !['straw', 'cowboy', 'tophat'].includes(h.def.k),
          onIn: (h) => {
            W.puffs.burst(h.pos.x, h.pos.y + 0.06, h.pos.z, 6, 0.2);
            this.audio.puff(0.12);
          },
        }),
      );
    let a = 0;
    L.up((dt, t, E) => {
      if (L.b.state !== 'home' || E > 0.2) return;
      a += dt;
      if (a > 0.11) {
        a = 0;
        v1.set(rnd(-0.2, 0.2), 0.68, rnd(-0.2, 0.2));
        W.toLocal(L.b, v1);
        W.puffs.emit(v1.x, v1.y, v1.z, { vx: rnd(-0.02, 0.03), vy: rnd(0.07, 0.14), life: 1.9, s0: 0.03, s1: 0.13, a: 0.2, drag: 0.3 });
      }
    });
  }
  // ---------------------------------------------------------------- 2. candle -> lighthouse / giant bonfire
  candleIn() {
    const W = this.world,
      g = P.makeCandle(),
      s = 0.4,
      hx = 0.585,
      hz = 0.125;
    let on = 0;
    const L = this.loot(
      'candle',
      g,
      s,
      { x: hx, z: hz, yaw: -0.6 },
      {
        m: 3.5,
        com: [0, 0.24, 0],
        sph: [
          [0, 0.1, 0, 0.17],
          [0, 0.42, 0, 0.15],
          [0.26, 0.05, 0, 0.06],
          [-0.26, 0.05, 0, 0.06],
        ],
        tip: 0.46,
        k: 120,
        sway: 0.035,
        ob: 0.125,
        e0: 0.33,
        e1: 0.5,
      },
    );
    [
      [2.6, 0.185],
      [3.3, 0.185],
      [-2.35, 0.185],
      [1.75, 0.185],
    ].forEach(([a, r]) => {
      const x = hx + Math.cos(a) * r,
        z = hz + Math.sin(a) * r;
      if (Math.hypot(x - POND.x, z - POND.z) > POND.r + 0.01) L.spot({ x, z, yaw: Math.atan2(hx - x, hz - z), anim: 'warm', dur: [14, 30], w: 4 });
    });
    L.up((dt, t, E) => {
      const want = L.b.state === 'home' && E < 0.14 && L.active ? 1 : 0;
      on = damp(on, want, want ? 2.2 : 12, dt);
      const f = g.userData.update(t, on, W.env.lat.x * 0.25);
      v1.copy(g.userData.top);
      W.toLocal(L.b, v1);
      W.L[2].position.copy(v1);
      W.L[2].intensity = 0.4 * f;
      g.userData.hl.material.opacity = f * 0.42;
    });
    L.end = () => {
      W.L[2].intensity = 0;
    };
  }
  // ---------------------------------------------------------------- 3. gingerbread man -> alive, hunted, nibbled
  cookieIn() {
    const W = this.world;
    let bites = this.nib || 0,
      g = P.makeCookie(bites);
    const s = 0.335,
      st = { x: -0.1, z: 0.56, yaw: 0.3, gx: 0.1, gz: 0.5, t: 0, ph: 0, sp: 0, was: 0, jx: 9, jz: 9, jt: 0, rest: 0 };
    const L = this.loot(
      'cookie',
      g,
      s,
      { x: -0.02, z: 0.54, yaw: 0.1 },
      {
        m: 1.6,
        com: [0, 0.45, 0],
        sph: [
          [0, 0.8, 0, 0.14],
          [0, 0.42, 0, 0.12],
          [-0.15, 0.1, 0, 0.08],
          [0.15, 0.1, 0, 0.08],
        ],
        tip: 0.9,
        k: 90,
        sway: 0.03,
        ob: 0.05,
        e0: 0.22,
        e1: 0.34,
        drag: 2,
        self: true,
        onUp: () => {
          L.b.state = 'actor';
          st.x = L.b.home.x;
          st.z = L.b.home.z;
          st.yaw = L.b.home.yaw;
          st.t = 0;
        },
      },
    );
    L.actor = st;
    const angry = bites >= 3; // once bitten...
    L.bite = () => {
      if (bites >= 3) return;
      bites++;
      const n = P.makeCookie(bites);
      while (g.children.length) g.remove(g.children[0]);
      while (n.children.length) g.add(n.children[0]);
    };
    for (let k = 0; k < 3; k++)
      L.spot({
        anim: 'chase',
        w: 6,
        dur: [10, 20],
        stop: 0.09,
        fast: 0.3,
        on2: null,
        at: () => ({
          x: st.x - Math.sin(st.yaw) * (0.11 + k * 0.085) + Math.cos(st.yaw) * (k - 1) * 0.035,
          z: st.z - Math.cos(st.yaw) * (0.11 + k * 0.085) - Math.sin(st.yaw) * (k - 1) * 0.035,
        }),
      });
    for (const sp of L.spots) sp.on = () => !angry && L.active && L.b.state === 'actor' && !L.gone;
    L.up((dt, t, E) => {
      const b = L.b;
      if (E > 0.5 && !st.was) {
        st.was = 1;
        if (L.active) L.seen = (L.seen || 0) + 1;
        if (L.seen) L.bite();
      }
      if (E < 0.1) st.was = 0;
      if (b.state !== 'actor') {
        if (b.state === 'loose' && E < 0.1) {
          b.home.x = clamp(b.p.x, -0.5, 0.5);
          b.home.z = clamp(b.p.z, 0.1, 0.62);
        }
        return;
      }
      const panic = W.mode === 'panic' || W.mode === 'storm';
      if (W.env.K > b.looseE) {
        b.obj.position.set(st.x, H(st.x, st.z), st.z);
        b.obj.rotation.set(0, st.yaw, 0);
        b.loosen();
        return;
      }
      st.t -= dt;
      const hunt = angry && W.mode === 'calm' && W.settleT > 4 && st.rest <= 0;
      if (hunt) {
        let bd = 9;
        for (const h of W.folk.hats) {
          if (h.high || !['idle', 'walk', 'task', 'gather', 'cheer', 'flee', 'dizzy'].includes(h.state)) continue;
          const q = Math.hypot(h.pos.x - st.x, h.pos.z - st.z);
          if (q < bd && h.pos.z > -0.12) {
            bd = q;
            st.gx = h.pos.x;
            st.gz = h.pos.z;
            st.t = 1;
          }
          if (q < 0.23 && h.state !== 'flee') {
            h.dropTask();
            h.lift = 0;
            h.from = st;
            h.set('flee', rnd(0.8, 1.7));
            h.jumpHat(1);
            W.folk.say(h, 'eek', 0.5);
          }
        }
      }
      const d = Math.hypot(st.gx - st.x, st.gz - st.z);
      if (d < 0.05 || st.t < 0) {
        st.t = panic ? 0.6 : rnd(3, 6);
        for (let i = 0; i < 20; i++) {
          const a = rnd(0, TAU),
            r = Math.sqrt(Math.random()) * 0.62;
          st.gx = Math.cos(a) * r;
          st.gz = Math.sin(a) * r;
          if (st.gz > -0.02 && !W.blocked(st.gx, st.gz, 0.09)) break;
        }
      }
      const c = W.folk.nav.next(st, st, st.gx, st.gz, b, dt);
      let dx = c.x - st.x,
        dz = c.z - st.z,
        l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      for (const o of W.folk.obs) {
        if (o.b === b) continue;
        const ex = st.x - o.x,
          ez = st.z - o.z,
          e = Math.hypot(ex, ez) || 1,
          R = o.r + 0.11;
        if (e < R) {
          dx += (((ex / e) * (R - e)) / R) * 5;
          dz += (((ez / e) * (R - e)) / R) * 5;
        }
      }
      l = Math.hypot(dx, dz) || 1;
      const chased = L.spots.some((q) => q.busy),
        sp = panic ? 0.5 : hunt ? 0.235 : chased ? 0.2 : 0.11;
      st.sp = damp(st.sp, sp, 5, dt);
      st.x += (dx / l) * st.sp * dt;
      st.z += (dz / l) * st.sp * dt;
      const R = Math.hypot(st.x, st.z);
      if (R > 0.64) {
        st.x *= 0.64 / R;
        st.z *= 0.64 / R;
      }
      // too fat for that gap? think of somewhere else to be
      if ((st.jt += dt) > 0.5) {
        if (Math.hypot(st.x - st.jx, st.z - st.jz) < st.sp * 0.12) {
          st.t = 0;
          st.rest = 1.5;
        }
        st.jx = st.x;
        st.jz = st.z;
        st.jt = 0;
      }
      st.rest -= dt;
      let dy = Math.atan2(dx, dz) - st.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      st.yaw += dy * (1 - Math.exp(-6 * dt));
      const o = st.ph;
      st.ph += st.sp * dt * 46;
      const w = Math.sin(st.ph);
      b.obj.position.set(st.x, H(st.x, st.z) + Math.abs(Math.cos(st.ph)) * 0.012, st.z);
      b.obj.rotation.set(panic ? 0.16 : 0.04, st.yaw + w * 0.18, w * (panic ? 0.24 : 0.15), 'YXZ');
      b.home.x = st.x;
      b.home.z = st.z;
      b.home.yaw = st.yaw;
      L.ob.x = st.x;
      L.ob.z = st.z;
      L.ob.r = 0.04;
      if (Math.floor(o / Math.PI) !== Math.floor(st.ph / Math.PI)) {
        const k = Math.floor(st.ph / Math.PI) & 1 ? 1 : -1;
        W.tracks.stamp(st.x + Math.cos(st.yaw) * k * 0.05, st.z - Math.sin(st.yaw) * k * 0.05, st.yaw, 0.02, 0.017, 0.4);
      }
    });
  }
  // ---------------------------------------------------------------- 4. toy train -> village railway
  trainIn() {
    const W = this.world,
      R = 0.782,
      sc = 0.5,
      cars = P.makeTrain(),
      rails = P.makeRails(R, sc, H);
    W.root.add(rails);
    rails.visible = false;
    let a = -0.6,
      run = 0;
    const off = [0, (0.42 * sc) / R, (0.8 * sc) / R + 0.015],
      at = (o, i, ang) => {
        const y = H(Math.cos(ang) * R, Math.sin(ang) * R) + 0.02 * sc,
          d = 0.09,
          y1 = H(Math.cos(ang + d) * R, Math.sin(ang + d) * R),
          y0 = H(Math.cos(ang - d) * R, Math.sin(ang - d) * R);
        o.position.set(Math.cos(ang) * R, y, Math.sin(ang) * R);
        o.rotation.set(0, Math.atan2(-Math.cos(ang), -Math.sin(ang)), Math.atan2(y1 - y0, 2 * d * R), 'YZX');
      };
    const homes = (i) => {
      const g = a - off[i];
      return { x: Math.cos(g) * R, z: Math.sin(g) * R, yaw: Math.atan2(-Math.cos(g), -Math.sin(g)) };
    };
    const L = this.loot('train', cars[0], sc, homes(0), {
      m: 2.4,
      com: [0, 0.16, 0],
      sph: [
        [0.12, 0.15, 0, 0.09],
        [-0.12, 0.16, 0, 0.1],
      ],
      tip: 0.8,
      k: 200,
      sway: 0.02,
      ob: 0.05,
      e0: 0.3,
      e1: 0.42,
    });
    L.bodies = [L.b];
    L.extra = [rails];
    L.ob.r = 0;
    for (const i of [1, 2]) {
      const w = cars[i];
      w.scale.setScalar(sc);
      W.root.add(w);
      const b = W.phys.add(
        new Body(w, {
          name: 'wagon',
          m: 1.4,
          com: [0, 0.12, 0],
          sph: [
            [0.09, 0.12, 0, 0.08],
            [-0.09, 0.12, 0, 0.08],
          ],
          tip: 0.8,
          k: 200,
          sway: 0.02,
          ob: 0.05,
          e0: 0.28,
          e1: 0.4,
          home: homes(i),
        }),
      );
      w.position.set(rnd(-0.3, 0.3), rnd(0.1, 0.4), rnd(-0.3, 0.3));
      b.loosen(1);
      L.bodies.push(b);
    }
    const first = L.b.onHome;
    L.b.onHome = null;
    for (const b of L.bodies)
      b.onHome = () => {
        if (L.bodies.every((q) => q.state === 'home')) {
          rails.visible = true;
          run = 0.001;
          L.ready = 1;
          L.bodies.forEach((q) => {
            q.state = 'actor';
          });
          if (!L.active) {
            first();
            W.scoutR = 0.655;
          }
          this.audio.toot();
        }
      };
    const lodger = this.lodge('train', cars, L);
    for (const i of lodger ? [2] : [1, 2]) {
      const s = L.spot({
        anim: 'ride',
        w: 8,
        dur: [16, 34],
        hop: true,
        hopH: 0.1,
        hopT: 0.4,
        stop: 0.08,
        fast: 0.4,
        at: () => {
          const g = a - off[i],
            y = H(Math.cos(g) * R, Math.sin(g) * R);
          return { x: Math.cos(g) * R, z: Math.sin(g) * R, y: y + 0.052, yaw: Math.atan2(-Math.sin(g), Math.cos(g)) };
        },
      });
      s.on = () => L.ready && !L.gone && run > 0.9;
    }
    let sm = 0;
    L.up((dt, t, E) => {
      if (L.bodies[0].state !== 'actor') return;
      if (W.env.K > 0.27) {
        L.ready = 0;
        run = 0;
        L.bodies.forEach((b, i) => {
          b.home = homes(i);
          b.loosen(0.8);
        });
        return;
      }
      run = damp(run, W.mode === 'calm' || W.mode === 'settle' ? 1 : 0.25, 1.2, dt);
      a += run * 0.34 * dt;
      L.bodies.forEach((b, i) => {
        at(b.obj, i, a - off[i]);
        b.home = homes(i);
        for (const w of b.obj.userData.wheels) w.m.rotation.z -= (run * 0.34 * R * dt) / (w.r * sc);
      });
      sm += dt * run;
      if (sm > 0.13) {
        sm = 0;
        v1.copy(cars[0].userData.stack);
        W.toLocal(L.b, v1);
        W.puffs.emit(v1.x, v1.y, v1.z, { vy: 0.13, vx: rnd(-0.02, 0.02), life: 1.3, s0: 0.02, s1: 0.1, a: 0.42, drag: 0.6 });
      }
      if (Math.random() < dt * 0.05) this.audio.toot();
      for (const h of W.folk.hats) {
        if (h.high || !['idle', 'walk', 'task', 'cheer', 'gather', 'dizzy'].includes(h.state)) continue;
        const r = Math.hypot(h.pos.x, h.pos.z);
        if (Math.abs(r - R) > 0.085) continue;
        let d = Math.atan2(h.pos.z, h.pos.x) - a;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (d > -0.8 && d < 0.42) {
          const k = (r > R ? 1 : -1) * dt * 0.5;
          h.pos.x += (h.pos.x / r) * k;
          h.pos.z += (h.pos.z / r) * k;
          if (d > 0 && Math.random() < dt * 6) h.jumpHat(0.8);
        }
      }
    });
    L.end = () => {
      W.scoutR = 0.8;
    };
  }
  // ---------------------------------------------------------------- 5. the cat
  catIn() {
    const W = this.world,
      c = P.makeCat(),
      s = 0.46,
      yaw = -0.34,
      hx = W.pot.home.x - 0.012,
      hz = W.pot.home.z + 0.035;
    c.userData.hang = 1; // cats always end up on the roof
    const L = this.loot(
      'cat',
      c,
      s,
      { x: hx, z: hz, yaw, y: H(hx, hz) + 0.15 },
      {
        m: 4,
        com: [0, 0.3, -0.15],
        sph: [
          [0, 0.3, -0.5, 0.28],
          [0, 0.3, 0.05, 0.26],
          [0, 0.7, 0.25, 0.19],
        ],
        tip: 1.2,
        k: 200,
        sway: 0.015,
        ob: 0.002,
        cheerR: 0.2,
        e0: 0.34,
        e1: 0.46,
        self: true,
        onActive: () => this.audio.meow(0.8),
      },
    );
    const pt = (x, y, z) => {
      v1.set(x, y, z);
      W.toLocal(L.b, v1);
      return { x: v1.x, y: v1.y, z: v1.z };
    };
    const onHead = () => {
      v1.set(0, 0.172, -0.02);
      c.userData.head.updateMatrix();
      v1.applyMatrix4(c.userData.head.matrix);
      W.toLocal(L.b, v1);
      return { x: v1.x, y: v1.y, z: v1.z, yaw: yaw + c.userData.st.yaw };
    };
    if (!this.lodge('cat', c, L))
      L.spot({ anim: 'ride', w: 12, dur: [18, 40], hop: true, hopH: 0.26, hopT: 0.75, ax: 0.315, az: -0.03, who: (h) => h.def.s <= 1, at: onHead });
    L.spot({
      anim: 'sit',
      w: 7,
      dur: [16, 34],
      hop: true,
      hopH: 0.26,
      hopT: 0.7,
      ax: 0.44,
      az: 0.0,
      at: () => {
        const q = pt(0, 0.575, -0.32);
        q.yaw = yaw;
        return q;
      },
    });
    for (const [x, z] of [
      [0.285, -0.055],
      [0.445, 0.005],
      [0.12, -0.09],
    ])
      L.spot({ x, z, yaw: Math.atan2(hx - x, hz - z), anim: 'gaze', dur: [6, 13], w: 2.5 });
    L.up((dt, t, E) => {
      const loose = L.b.state === 'loose';
      if (W.pot.state === 'loose' && L.b.state === 'home') L.b.loosen(0.5);
      const look = v2.copy((this.hover || this.held) && this.look ? this.look : W.cam);
      v3.copy(look);
      L.b.obj.updateMatrix();
      m1.copy(L.b.obj.matrix).invert();
      v3.applyMatrix4(m1);
      v3.x = clamp(v3.x, -3, 3);
      c.userData.update(t, dt, v3, loose || W.mode === 'panic' ? 1 : this.hover ? 0.6 : 0.34 + 0.2 * Math.sin(t * 0.5));
      this.audio.purr(L.b.state === 'home' && E < 0.05 ? 0.5 : 0);
      if (E > 0.4 && !L.y) {
        L.y = 1;
        this.audio.meow(1);
      }
      if (E < 0.1) L.y = 0;
    });
    L.end = () => this.audio.purr(0);
  }
  // ---------------------------------------------------------------- 6. every light in the room -> a canopy of light
  lightsIn() {
    const W = this.world,
      n = 6 * 13,
      bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0175, 14, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), n),
      wire = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0017, 0.0017, 1, 4), new THREE.MeshStandardMaterial({ color: 0x15201a }), n * 2);
    for (const m of [bulb, wire]) {
      m.frustumCulled = false;
      W.root.add(m);
    }
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) bulb.setColorAt(i, col);
    const ends = [2.75, 2.05, 1.2, 0.42, -0.42, -2.65].map((a) => {
      const r = 0.8;
      return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    });
    for (const e of ends) e.y = H(e.x, e.z) + 0.015;
    let k = 0;
    const L = { name: 'lights', bodies: [], extra: [bulb, wire], spots: [], ups: [], active: true };
    W.loot.push(L);
    this.in.push(L);
    L.up = (f) => {
      W.updaters.push(f);
      L.ups.push(f);
    };
    let cheered = false;
    L.up((dt, t, E) => {
      const up = W.tree.state === 'home' && E < 0.12 ? 1 : 0.0;
      k = damp(k, up, up ? 1.1 : 6, dt);
      if (up && k > 0.5 && !cheered) {
        cheered = true;
        W.folk.cheer(0.0, -0.1, 0.3);
        this.audio.tada();
        this.reveal = 1;
      }
      const top = W.toLocal(W.tree, v1.set(0, 0.755, 0)).clone();
      let b = 0,
        w = 0;
      const Q = new THREE.Vector3(),
        sl = W.env.lat;
      for (let j = 0; j < 6; j++) {
        const e = ends[j];
        let px = top.x,
          py = top.y,
          pz = top.z;
        for (let i = 1; i <= 13; i++) {
          const f = i / 13,
            sg = 4 * f * (1 - f),
            x = lerp(top.x, e.x, f) + sg * W.sagX,
            y = lerp(top.y, e.y, f) - sg * (0.1 + 0.02 * Math.sin(t + j)),
            z = lerp(top.z, e.z, f) + sg * W.sagZ;
          const len = Math.hypot(x - px, y - py, z - pz) || 1e-4;
          q1.setFromUnitVectors(UP, Q.set(x - px, y - py, z - pz).divideScalar(len));
          m1.compose(v2.set((x + px) / 2, (y + py) / 2, (z + pz) / 2), q1, v3.set(k > 0.02 ? 1 : 0, len, k > 0.02 ? 1 : 0));
          wire.setMatrixAt(w++, m1);
          if (i < 13) {
            m1.makeScale(k, k * 1.15, k);
            m1.setPosition(x, y - 0.018, z);
            bulb.setMatrixAt(b, m1);
            const tw = 0.55 + 0.45 * Math.sin(t * 2.4 + i * 1.1 + j * 2);
            bulb.setColorAt(
              b,
              col
                .set(BULBS[(i + j) % 6])
                .lerp(new THREE.Color(0xffb14a), 0.35)
                .multiplyScalar((0.5 + 2.6 * tw) * k),
            );
            b++;
          }
          px = x;
          py = y;
          pz = z;
        }
      }
      bulb.count = b;
      wire.count = w;
      bulb.instanceMatrix.needsUpdate = wire.instanceMatrix.needsUpdate = true;
      bulb.instanceColor.needsUpdate = true;
      W.L[3].position.set(0, 0.22, 0.3);
      W.L[3].color.setHSL((t * 0.03) % 1, 0.55, 0.62);
      W.L[3].intensity = 0.3 + 0.62 * k;
    });
    L.end = () => {
      W.L[3].intensity = 0;
    };
  }
  // ---------------------------------------------------------------- 7. your own hand, Gulliver style
  mittenIn() {
    const W = this.world,
      m = P.makeMitten(false),
      g = new THREE.Group(),
      s = 0.7;
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.position.set(0, 0.075, 0.2);
    g.add(m);
    const ropes = new THREE.Group();
    ropes.visible = false;
    g.add(ropes);
    const rp = [],
      pg = [];
    for (const [z, w, h] of [
      [-0.27, 0.2, 0.165],
      [-0.13, 0.235, 0.165],
      [0.02, 0.235, 0.16],
      [0.16, 0.2, 0.17],
      [0.27, 0.2, 0.16],
    ]) {
      const P2 = [];
      for (let i = 0; i <= 10; i++) {
        const a = (Math.PI * i) / 10;
        P2.push([Math.cos(a) * w + (z < 0 && z > -0.2 ? 0.02 : 0), Math.sin(a) * h - 0.005, z]);
      }
      rp.push(part(tube(P2, 0.0095, 30, 6), 0xe9d3a0));
      for (const k of [-1, 1])
        pg.push(part(new THREE.CylinderGeometry(0.013, 0.007, 0.14, 8), 0x8a5a2f, { p: [k * (w + 0.01), 0.03, z], r: [0, 0, -k * 0.35] }));
    }
    ropes.add(mesh(merge([...rp, ...pg]), plain({ roughness: 0.9 })));
    const flag = new THREE.Group();
    const fp = new THREE.PlaneGeometry(0.2, 0.13, 10, 4).translate(0.1, 0, 0),
      fm = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.8, side: THREE.DoubleSide });
    const fl = mesh(fp, fm);
    fl.position.y = 0.4;
    const base = fp.attributes.position.array.slice();
    flag.add(fl, mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 8).translate(0, 0.23, 0), new THREE.MeshStandardMaterial({ color: 0x8a5a2f })));
    flag.position.set(-0.02, 0.14, 0.02);
    ropes.add(flag);
    this.gull = { m, ropes, g };
    const hx = 0.035,
      hz = 0.515,
      L = this.loot(
        'mitten',
        g,
        s,
        { x: hx, z: hz, yaw: 1.32 },
        {
          m: 2,
          com: [0, 0.08, 0],
          sph: [
            [0, 0.08, -0.22, 0.09],
            [0, 0.08, 0, 0.1],
            [0, 0.08, 0.22, 0.09],
            [0.2, 0.07, -0.05, 0.06],
          ],
          tip: 2,
          k: 200,
          sway: 0.01,
          ob: 0.15,
          e0: 0.3,
          e1: 0.42,
          onActive: () => {
            ropes.visible = true;
          },
          onUp: () => {
            ropes.visible = true;
          },
        },
      );
    for (const [x, z, k] of [
      [0.02, 0.17, 0],
      [0.0, -0.16, 1],
    ])
      L.spot({
        anim: k ? 'sit' : 'ride',
        w: 8,
        dur: [14, 30],
        hop: true,
        hopH: 0.16,
        hopT: 0.45,
        ax: hx + 0.06,
        az: hz + 0.17,
        at: () => {
          v1.set(x, 0.145, z);
          W.toLocal(L.b, v1);
          return { x: v1.x, y: v1.y, z: v1.z, yaw: 0 };
        },
      });
    L.up((dt, t) => {
      const p = fp.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3];
        p.setZ(i, ((Math.sin(x * 26 - t * 7) * 0.022 * x) / 0.2) * 2);
      }
      p.needsUpdate = true;
      fp.computeVertexNormals();
    });
  }
  // ---------------------------------------------------------------- 8. they get a globe of their own
  finaleIn() {
    const W = this.world,
      g = new THREE.Group(),
      mk = (o) => {
        const q = new THREE.Group();
        q.add(o);
        return q;
      };
    const stump = mesh(
      merge([
        part(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 20), 0x6b4226, { p: [0, 0.1, 0] }),
        part(new THREE.CylinderGeometry(0.145, 0.145, 0.006, 20), 0xd9b27a, { p: [0, 0.202, 0] }),
      ]),
      paint({ roughness: 0.9 }, { lo: 0.9, hi: 1.2 }),
    );
    g.add(stump);
    const mini = new THREE.Group();
    mini.add(
      mesh(
        latheS(
          [
            [0.12, 0],
            [0.125, 0.02],
            [0.1, 0.05],
            [0.085, 0.065],
            [0.0, 0.065],
          ],
          32,
          24,
        ),
        new THREE.MeshPhysicalMaterial({ color: 0x8a5035, roughness: 0.4, clearcoat: 1 }),
      ),
    );
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 24), this.miniGlass);
    gl.position.y = 0.155;
    mini.add(gl);
    mini.add(
      mesh(
        new THREE.SphereGeometry(0.105, 24, 12, 0, TAU, Math.PI * 0.62, Math.PI * 0.38).translate(0, 0.155, 0),
        new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.9 }),
      ),
    );
    const tr = smallFir(0.13, 2);
    tr.position.set(0.0, 0.112, 0);
    mini.add(tr);
    const hl = halo(0xffc070, 0.8, 0.34);
    hl.position.y = 0.16;
    mini.add(hl);
    const fk = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0038, 6, 4), glow(0xffffff, 1.1), 60);
    mini.add(fk);
    mini.position.y = 0.206;
    g.add(mini);
    const L = this.loot(
      'finale',
      g,
      MS,
      { x: 0.225, z: 0.275, yaw: 0 },
      {
        m: 2,
        com: [0, 0.2, 0],
        sph: [
          [0, 0.1, 0, 0.14],
          [0, 0.36, 0, 0.13],
        ],
        tip: 0.8,
        k: 200,
        sway: 0.01,
        ob: 0.1,
        e0: 0.3,
        e1: 0.42,
        onActive: () => {
          this.fin = { t: 0, L, mini, fk, hl };
        },
        onDown: () => {
          // knocked over? they simply start again
          if (this.fin && this.fin.t < 2.6) {
            this.fin = null;
            L.active = false;
          }
        },
      },
    );
    this.finL = L;
    // flakes of their own, stirred when the mitten shakes it
    const f0 = [...Array(60)].map(() => {
      const a = rnd(0, TAU),
        b = Math.acos(rnd(-1, 1)),
        r = Math.cbrt(Math.random()) * 0.1;
      return [Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r, rnd(0, 6)];
    });
    L.up((dt, t) => {
      const e = this.fin && this.fin.sh ? 1 : 0.12;
      f0.forEach((p, i) => {
        p[0] += Math.sin(t * 9 + p[3]) * e * dt * 0.5;
        p[1] += (Math.cos(t * 11 + p[3] * 2) * e - 0.1) * dt * 0.3;
        p[2] += Math.cos(t * 8 + p[3]) * e * dt * 0.5;
        const l = Math.hypot(p[0], p[1], p[2]);
        if (l > 0.105) {
          p[0] *= 0.1 / l;
          p[1] *= 0.1 / l;
          p[2] *= 0.1 / l;
        }
        if (p[1] < -0.035) p[1] = rnd(-0.03, 0.09);
        m1.makeTranslation(p[0], p[1] + 0.155, p[2]);
        fk.setMatrixAt(i, m1);
      });
      fk.instanceMatrix.needsUpdate = true;
    });
  }
  updateFinale(dt) {
    const F = this.fin;
    if (!F) return;
    const W = this.world,
      o = F.t;
    F.t += dt;
    const t = F.t,
      G = this.gull,
      ML = this.in.find((l) => l.name === 'mitten');
    if (o < 2.6 && t >= 2.6 && G) {
      G.ropes.visible = false;
      this.audio.pop(0.7, 1.2);
      if (ML)
        for (const s of ML.spots) {
          if (s.busy) {
            const h = s.busy;
            h.dropTask();
            h.high = false;
            h.v.set(rnd(-0.4, 0.4), 0.9, 0.4);
            h.up = true;
            h.q.identity();
            h.set('chute');
          }
          s.on = () => false;
        }
      if (ML) {
        ML.b.state = 'actor';
        W.puffs.burst(ML.b.home.x, H(ML.b.home.x, ML.b.home.z) + 0.1, ML.b.home.z, 14, 0.4);
        F.p0 = G.g.position.clone();
        F.q0 = G.g.quaternion.clone();
      }
      for (const h of W.folk.hats)
        if (!h.high && h.state !== 'help') {
          h.dropTask();
          h.set('alert');
        }
    }
    // the hand rises on its own and picks up their globe
    const Lb = F.L.b,
      hx = Lb.home.x,
      hz = Lb.home.z,
      gy = H(hx, hz);
    if (G && ML && t > 2.6) {
      const k = sstep(2.6, 4.2, t),
        sh = t > 4.7 && t < 8.2 ? sstep(4.7, 5.3, t) * sstep(8.2, 7.6, t) : 0;
      F.sh = sh > 0.05;
      const sx = Math.sin(t * 26) * 0.085 * sh,
        sy = Math.abs(Math.sin(t * 26 + 0.6)) * 0.03 * sh,
        lift = 0.11 * sstep(4.25, 4.7, t);
      if (!F.grip && t > 4.2) {
        F.grip = P.makeMitten(true);
        F.grip.scale.setScalar(1);
        G.g.remove(G.m);
        G.g.add(F.grip);
        F.grip.rotation.set(Math.PI + 0.35, 0, 0);
        F.grip.position.set(0, 0.315, -0.07);
        this.audio.knock(0.3);
      }
      v1.set(hx + sx, gy + 0.4 + lift + sy - 0.02 * k, hz + 0.01);
      G.g.position.lerpVectors(F.p0, v1, k);
      G.g.position.y += Math.sin(k * Math.PI) * 0.16;
      e1.set(0.15, 0, -sx * 3.2);
      q1.setFromEuler(e1);
      G.g.quaternion.slerpQuaternions(F.q0, q1, k);
      F.mini.position.set(sx / MS, 0.206 + (lift + sy) / MS, 0);
      F.mini.rotation.z = -sx * 3.2;
      this.quake = sh;
      if (sh > 0.05) {
        this.audio.rumble(0.22 * sh);
        this.audio.jingle(0.35 * sh);
      }
    }
    if (o < 5.1 && t >= 5.1) this.roomSnow = 1;
    if (o < 6.4 && t >= 6.4) {
      // their quake shakes everything you own loose again
      for (const L of [...this.in]) this.remove(L);
      this.gull = null;
      this.finL = null;
      let d = 0.1;
      for (const it of [this.mug, this.candle, this.cookie, this.train, this.cat]) {
        it.back(d);
        d += 0.42;
      }
      this.marks();
      this.cookie.tip = 0;
      this.cookie.lay = 0;
      const s = this.cookie.obj;
      this.lights.here = true;
      this.mitten.here = true;
      this.mitBack = 1;
      this.ta = 1.2;
    }
    if (t > 8.4) {
      this.quake = 0;
      this.fin = null;
      this.i = 0;
      this.loop++;
      this.roomSnow = 0;
      this.adopt();
      this.seq = [...shuffle([this.mug, this.candle, this.cookie, this.train, this.cat]), ...this.seq.slice(5)];
    }
  }
  /** nothing comes back quite the way it left */
  marks() {
    const S = this;
    this.mug.mark = () => {
      const u = S.mug.obj.userData;
      if (u.ladder) return;
      u.marsh.forEach((m, i) => {
        m.visible = i === 1;
      });
      const L = [];
      for (const k of [-1, 1])
        L.push(
          part(new THREE.BoxGeometry(0.022, 0.86, 0.022), 0xe2bd83, { p: [k * 0.075, 0.4, 0] }),
          part(new THREE.SphereGeometry(0.021, 10, 8), 0xb8242a, { p: [k * 0.075, 0.83, 0], s: [1, 1.3, 1] }),
        );
      for (let i = 0; i < 5; i++) L.push(part(new THREE.BoxGeometry(0.17, 0.018, 0.018), 0xe2bd83, { p: [0, 0.1 + i * 0.15, 0] }));
      const l = (u.ladder = mesh(merge(L), plain({ roughness: 0.8 })));
      const a = 0.75 - S.mug.yaw;
      l.position.set(Math.sin(a) * 0.47, 0, Math.cos(a) * 0.47);
      l.rotation.set(-0.26, a, 0, 'YXZ');
      S.mug.obj.add(l);
    };
    this.candle.mark = () => {
      const c = S.candle.obj;
      if (!c.userData.short) {
        c.userData.short = 1;
        for (const k of c.children.slice(2, 5)) {
          k.position.y -= 0.2;
        }
        const m = c.children[2];
        m.scale.y = 0.66;
        m.position.y = 0.0;
        c.children[3].position.y = -0.2;
        c.children[4].position.y = 0.428;
        c.children[5].position.y = 0.48;
      }
    };
    this.cookie.mark = () => {
      const o = S.cookie.obj,
        n = outdoors(P.makeCookie(3));
      while (o.children.length) o.remove(o.children[0]);
      while (n.children.length) o.add(n.children[0]);
      S.nib = 3;
    };
    this.train.mark = () => {
      const w = S.cars[2];
      if (w.userData.fir) return;
      const f = (w.userData.fir = outdoors(smallFir(0.3, 5)));
      f.position.set(0.06, 0.1, 0);
      w.add(f);
    };
  }
  /** every time round one of them stays out here for good: on the cat, in your cocoa, on the train */
  adopt() {
    const F = this.world.folk,
      p = [
        ['cat', CAST[2]],
        ['mug', CAST[5]],
        ['train', CAST[10]],
      ].find(([n]) => !this.res[n]);
    if (!p) return;
    const k = F.hats.find((h) => h.def === p[1]);
    if (!k) return;
    k.dropTask();
    F.hats.splice(F.hats.indexOf(k), 1);
    this.world.root.remove(k.root);
    this.res[p[0]] = p[1];
    this.lodge(p[0], p[0] === 'train' ? this.cars : this[p[0]].obj);
  }
  lodge(name, o, L) {
    const def = this.res[name];
    if (!def) return null;
    const h = makeHat({ ...def, s: name === 'train' ? 1.05 : 1.45 }),
      r = h.root;
    h.bl = 2;
    h.L = L;
    h.kind = name;
    if (name === 'cat') {
      r.position.set(0, 0.155, -0.015);
      r.rotation.x = -0.12;
      o.userData.head.add(r);
    } else if (name === 'mug') {
      r.position.set(-0.03, 0.575, 0.02);
      r.rotation.y = 0.62 - (L ? 2.75 : this.mug.yaw);
      o.add(r);
    } else {
      r.position.set(0.055, 0.115, 0);
      r.rotation.y = Math.PI / 2;
      o[1].add(r);
    }
    this.lodgers.push(h);
    return h;
  }

  update(dt, t, ctx) {
    this.look = ctx.look;
    this.hover = ctx.hover;
    this.held = ctx.held;
    const W = this.world,
      A = this.audio;
    for (const i of this.items) i.update(dt);
    this.updateFinale(dt);
    // decals fade in where things used to stand
    for (const i of [this.mug, this.candle, this.cookie]) {
      const m = i.trace.material;
      m.opacity = damp(m.opacity, i.here ? 0 : i.trace.userData.o, i.here ? 9 : 5, dt);
      i.trace.visible = m.opacity > 0.01;
    }
    if (this.mug.here && this.mug.st === 'rest' && this.mug.y < 0.1) {
      this.ms = (this.ms || 0) + dt;
      if (this.ms > 0.13) {
        this.ms = 0;
        this.out.emit(this.mug.x + rnd(-0.16, 0.16), 0.72, this.mug.z + rnd(-0.16, 0.16), {
          vx: rnd(-0.03, 0.05),
          vy: rnd(0.16, 0.3),
          life: 2.4,
          s0: 0.07,
          s1: 0.36,
          a: 0.13,
          drag: 0.25,
        });
      }
    }
    // when the mug goes, its neighbour loses his balance
    const c = this.cookie;
    if (c.tip && c.here && c.st === 'rest') {
      c.lay = c.lay || 0;
      c.lv = (c.lv || 0) + (4 + c.lay * 16) * dt;
      c.lay += c.lv * dt;
      const lim = Math.PI / 2 - 0.17 - 0.02;
      if (c.lay > lim) {
        c.lay = lim;
        if (c.lv > 1) {
          A.knock(0.4);
          this.out.burst(c.x, 0.04, c.z - 0.3, 6, 0.4);
        }
        c.lv *= -0.25;
        if (Math.abs(c.lv) < 0.3) {
          c.lv = 0;
          c.tip = 0;
          c.flat = 1;
        }
      }
    }
    if (!c.here) {
      c.flat = 0;
    }
    const lay = c.here ? (c.tip || c.flat ? c.lay || 0 : 0) : 0;
    if (c.st === 'rest' && lay) {
      c.obj.rotation.x = -0.17 - lay + c.tx;
      c.obj.position.y = c.y + 0.035 * Math.min(1, lay);
    }
    const lit = this.candle.here && this.candle.st !== 'wait' ? 1 : 0,
      f = this.candle.obj.userData.update(t, lit, ctx.wind || 0);
    this.cl.intensity = 1.5 * f;
    this.cl.position.copy(this.candle.obj.position);
    this.cl.position.y += 0.8;
    if (this.train.here && this.train.st !== 'wait') {
      const run = (this.trRun = damp(this.trRun ?? 1, ctx.shake > 0.25 ? 0.15 : 1, 2, dt)),
        R = 1.17,
        off = [0, 0.4 / R, 0.76 / R];
      this.ta += dt * 0.3 * run;
      if (this.train.st === 'rest')
        this.cars.forEach((w, i) => {
          const g = this.ta - off[i] * 0.95;
          w.position.set(
            Math.cos(g) * R,
            0.018 + (this.train.y > 0 ? this.train.y * (1 + i * 0.2) : 0) + (ctx.shake > 0.2 ? Math.random() * 0.012 * ctx.shake : 0),
            Math.sin(g) * R,
          );
          w.rotation.set(0, Math.atan2(-Math.cos(g), -Math.sin(g)), this.train.tz * 0.3);
          for (const k of w.userData.wheels) k.m.rotation.z -= (dt * 0.3 * run * R) / (k.r * 0.92);
        });
      this.ts = (this.ts || 0) + dt * run;
      if (this.ts > 0.15 && this.train.st === 'rest') {
        this.ts = 0;
        v1.copy(this.cars[0].userData.stack);
        this.cars[0].localToWorld(v1);
        this.out.emit(v1.x, v1.y, v1.z, { vy: 0.28, vx: rnd(-0.04, 0.04), life: 1.5, s0: 0.05, s1: 0.26, a: 0.3, drag: 0.6 });
      }
    }
    if (this.cat.here) {
      v2.copy(ctx.globe);
      this.cat.obj.updateMatrixWorld();
      const cl2 = this.cat.obj.worldToLocal(v2);
      this.cat.obj.userData.update(t, dt, cl2, clamp(ctx.shake * 1.6 + (ctx.held ? 0.35 : 0) + (this.cat.y > 0 ? 1 : 0)));
      if (ctx.shake > 0.6 && !this.cy) {
        this.cy = 1;
        if (Math.random() < 0.5) A.meow(0.5);
      }
      if (ctx.shake < 0.1) this.cy = 0;
    }
    for (const h of this.lodgers) {
      h.bl -= dt;
      if (h.bl < 0) h.bl = rnd(1.5, 5);
      h.eyes.scale.y = h.bl < 0.12 ? 0.1 : 1 + 0.3 * clamp(ctx.shake * 2);
      h.body.position.y = Math.abs(Math.sin(t * 2)) * 0.002;
      h.arms.forEach((a, i) => {
        const s = i ? 1 : -1;
        a.rotation.set(
          0,
          0,
          s * (ctx.shake > 0.2 ? 2.6 + Math.sin(t * 25 + i) * 0.4 : i ? 1.9 + Math.sin(t * 6) * 0.5 * +(Math.sin(t * 0.7) > 0.3) : 0.4),
        );
      });
      h.feet.forEach((f) => {
        f.position.z = 0.03;
        f.rotation.x = -0.8;
      });
    }
    const lt = this.lights.here ? 1 : 0;
    this.room.on = damp(this.room.on, this.fin && this.fin.t > 6.4 ? (Math.random() < 0.25 ? 0.2 : 1) : lt, 3.2, dt);
    if (Math.abs(this.room.on - lt) < 0.003) this.room.on = lt;
    W.wish = W.mode === 'calm' && this.wish() ? this.wish() : null;
    if (this.roomSnow)
      for (let i = 0; i < 3; i++)
        this.out.emit(rnd(-3, 3), rnd(2.4, 3), rnd(-2, 2.4), {
          vy: rnd(-1.5, -0.8),
          vx: rnd(-0.4, 0.4),
          life: 1.9,
          s0: 0.035,
          s1: 0.045,
          a: 1,
          drag: 0.05,
        });
    this.out.update(dt, ctx.pxH);
  }
}
