// A snow globe full of lost hats. Grab it. Shake it. Mind your belongings.
import * as THREE from 'three';
import { Engine } from './engine.js';
import { buildRoom, buildBase, BASE_H } from './room.js';
import { U } from './mats.js';
import { World } from './world.js';
import { Story } from './story.js';
import { Audio } from './audio.js';
import { makeMitten } from './props.js';
import { clamp, lerp, damp, sstep, rnd } from './util.js';

const V3 = THREE.Vector3,
  UP = new V3(0, 1, 0);
(async () => {
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40))); // let the loader paint first
  const canvas = document.getElementById('c'),
    engine = new Engine(canvas),
    scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(30, 1.78, 0.5, 40),
    audio = new Audio();
  const mk =
    location.hash === '#dev'
      ? (n) => {
          const t = performance.now();
          mk.l.push([n, Math.round(t - mk.t)]);
          mk.t = t;
        }
      : () => {};
  mk.l = [];
  mk.t = performance.now();
  mk('script');
  const room = await buildRoom(engine, scene),
    globe = new THREE.Group();
  scene.add(globe);
  const base = buildBase(room);
  globe.add(base);
  const inner = new THREE.Group();
  globe.add(inner);
  mk('room');
  const world = new World(inner, audio);
  mk('world');
  // the candle's real light is one lamp that simply changes sides; every lamp must exist before shaders are compiled
  const cl = new THREE.PointLight(0xff9a45, 0, 6, 1.6);
  scene.add(cl);
  engine.renderer.compile(scene, cam); // runs in the background while the table is being laid
  const story = new Story({ scene, world, room, audio, engine, globe, cl });

  mk('story');

  // ------------------------------------------------ the globe in your hand
  const G = {
    o: new V3(),
    v: new V3(),
    a: new V3(),
    as: new V3(),
    r: new V3(),
    rv: new V3(),
    held: false,
    tgt: new V3(),
    p0: new V3(),
    plane: new THREE.Plane(),
    E: 0,
    S: 0,
    armed: true,
    press: 0,
    pl: new V3(),
    auto: 0,
    rel: 0,
  };
  const ray = new THREE.Raycaster(),
    ptr = new THREE.Vector2(0, -0.2),
    pp = new THREE.Vector2(0, 0),
    hit = new V3(),
    tmp = new V3(),
    tmp2 = new V3(),
    qi = new THREE.Quaternion(),
    eu = new THREE.Euler(),
    sph = new THREE.Sphere(new V3(), 1.0),
    basS = new THREE.Sphere(new V3(), 0.92);
  let seen = false,
    over = false,
    touch = false,
    moved = 0;
  const setPtr = (e) => {
    ptr.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    seen = true;
  };
  const pickGlobe = () => {
    ray.setFromCamera(ptr, cam);
    sph.center.copy(globe.position);
    if (ray.ray.intersectSphere(sph, hit)) return true;
    basS.center.copy(globe.position);
    basS.center.y -= 0.55;
    return !!ray.ray.intersectSphere(basS, hit);
  };
  const locked = () => story.fin && story.fin.t > 2.5;
  const grab = (e) => {
    setPtr(e);
    audio.init();
    if (locked() || !pickGlobe()) {
      orbit.on = true;
      orbit.x = e.clientX;
      orbit.y = e.clientY;
      return;
    }
    G.held = true;
    G.auto = 0;
    G.p0.copy(hit).sub(G.o);
    G.pl.copy(hit);
    G.plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(tmp).negate(), hit);
    G.tgt.copy(G.o);
    story.audio.tick(0.25);
  };
  const orbit = { on: false, x: 0, y: 0, az: 0, el: 0, taz: 0, tel: 0, z: 1, tz: 1 };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    touch = e.pointerType === 'touch';
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    grab(e);
  });
  addEventListener('pointermove', (e) => {
    setPtr(e);
    moved = performance.now();
    if (orbit.on) {
      orbit.taz = clamp(orbit.taz - (e.clientX - orbit.x) * 0.0035, -0.75, 0.75);
      orbit.tel = clamp(orbit.tel + (e.clientY - orbit.y) * 0.0025, -0.14, 0.5);
      orbit.x = e.clientX;
      orbit.y = e.clientY;
    }
  });
  const drop = () => {
    G.held = false;
    orbit.on = false;
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  addEventListener('blur', drop);
  document.addEventListener('pointerleave', () => {
    if (!G.held) seen = false;
  });
  addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      orbit.tz = clamp(orbit.tz * Math.exp(e.deltaY * 0.0011), 0.46, 1.25);
    },
    { passive: false },
  );
  addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (audio.ready) document.hidden ? audio.ctx.suspend() : audio.ctx.resume();
  });
  const snd = document.getElementById('snd');
  const tog = () => {
    audio.init();
    snd.classList.toggle('off', !audio.toggle());
  };
  snd.addEventListener('click', tog);
  addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      audio.init();
      if (!G.held && G.auto <= 0 && !locked()) G.auto = 1.9;
    }
    if (e.code === 'KeyM') tog();
  });

  // ------------------------------------------------ the mitten is the cursor
  const HS = 0.8,
    hand = new THREE.Group(),
    open = makeMitten(false),
    grip = makeMitten(true);
  hand.add(open, grip);
  hand.scale.setScalar(HS);
  scene.add(hand);
  const hp = new V3(0, 0.5, 1.6),
    hv = new V3();
  let hk = 0,
    hg = 0,
    hout = 0;
  const moveHand = (dt) => {
    // it also steps aside after a moment, so you can watch
    const gone = !story.mitten.here,
      want = !gone && seen && !orbit.on && (!touch || G.held) && (G.held || performance.now() - moved < (over ? 1400 : 6000)) ? 1 : 0;
    hk = damp(hk, want, 12, dt);
    if (story.mitBack) {
      story.mitBack = 0;
      hk = 0;
    }
    hand.visible = hk > 0.02;
    canvas.style.cursor = gone ? (G.held ? 'grabbing' : over ? 'grab' : 'default') : seen ? 'none' : 'default';
    ray.setFromCamera(ptr, cam);
    const f = cam.getWorldDirection(tmp);
    let d;
    over = false;
    sph.center.copy(globe.position);
    if (G.held) {
      tmp2.copy(G.pl).sub(globe.position);
      ray.ray.intersectPlane(G.plane, hit);
      over = true;
    } else if (pickGlobe()) {
      over = true;
      hit.addScaledVector(ray.ray.direction, -0.2);
    } else {
      const den = ray.ray.direction.y,
        tt = den < -0.01 ? (ray.ray.origin.y - 0.12) / -den : 99,
        t2 = 5.0;
      hit.copy(ray.ray.origin).addScaledVector(ray.ray.direction, Math.min(tt, t2));
    }
    const k = 1 - Math.exp(-(G.held ? 60 : 34) * dt);
    hv.copy(hp);
    hp.lerp(hit, k);
    hv.sub(hp).multiplyScalar(-1 / Math.max(dt, 0.004));
    hg = damp(hg, G.held ? 1 : 0, 18, dt);
    open.visible = hg < 0.5;
    grip.visible = !open.visible;
    hand.position.copy(hp);
    hand.quaternion.copy(cam.quaternion);
    eu.set(-0.42 + 0.1 * hg - clamp(hv.y * 0.035, -0.3, 0.3), 0.25, 0.16 - clamp(hv.x * 0.06, -0.5, 0.5));
    hand.quaternion.multiply(qi.setFromEuler(eu));
    hand.translateY(-0.2 * hand.scale.x * 1.0);
    hand.translateX(-0.03);
    hand.translateY(-(1 - hk) * 0.9);
    hand.scale.setScalar(HS * (0.55 + 0.45 * hk) * (1 - 0.1 * Math.sin(Math.min(1, hg) * Math.PI)));
  };

  // ------------------------------------------------ rigid motion of the globe
  const tick = (dt) => {
    const n = Math.max(1, Math.ceil(dt / (1 / 240))),
      h = dt / n;
    G.a.set(0, 0, 0);
    const rv0 = G.rv.clone();
    if (G.held) {
      ray.setFromCamera(ptr, cam);
      if (ray.ray.intersectPlane(G.plane, hit)) {
        G.tgt.copy(hit).sub(G.p0);
        G.tgt.x = clamp(G.tgt.x, -1.75, 1.75);
        G.tgt.y = clamp(G.tgt.y + 0.16, 0.1, 1.15);
        G.tgt.z = clamp(G.tgt.z, -0.7, 0.5);
      }
    } else if (G.auto > 0) {
      G.auto -= dt;
      const p = G.auto * 21;
      G.tgt.set(Math.sin(p) * 0.62, 0.38 + Math.sin(p * 1.31) * 0.16, Math.cos(p * 0.7) * 0.12);
    }
    const hold = G.held || G.auto > 0;
    for (let i = 0; i < n; i++) {
      if (hold) {
        const k = 430,
          c = 27;
        tmp.copy(G.tgt).sub(G.o).multiplyScalar(k).addScaledVector(G.v, -c);
      } else {
        tmp.set(-G.o.x * 95 - G.v.x * 17, G.o.y > 0.0005 ? -15 : 0, -G.o.z * 95 - G.v.z * 17);
      }
      if (story.quake > 0 && !hold) {
        const t = performance.now() / 1000;
        tmp.x += Math.sin(t * 26) * 150 * story.quake;
        if (G.o.y < 0.01 && Math.random() < 0.03) G.v.y = rnd(0.6, 1.5) * story.quake;
      }
      G.v.addScaledVector(tmp, h);
      G.a.addScaledVector(tmp, 1 / n);
      G.o.addScaledVector(G.v, h);
      if (G.o.y < 0) {
        G.o.y = 0;
        if (G.v.y < -0.35) {
          const v = -G.v.y;
          audio.thunk(clamp(v * 0.16, 0.12, 1));
          for (const it of story.items) it.jolt(clamp(v * 0.32, 0, 1.1));
          G.a.y += v * 34;
          if (v > 1.6) story.out.burst(0, 0.03, 0.95, 5, 0.9, { s0: 0.04, s1: 0.2, a: 0.3 });
          G.v.y = v > 0.9 ? v * 0.24 : 0;
          G.rv.x += rnd(-0.8, 0.8) * v * 0.3;
          G.rv.z += rnd(-0.8, 0.8) * v * 0.3;
        } else if (G.v.y < 0) G.v.y = 0;
      }
      const tz = hold ? clamp(-G.v.x * 0.105 - G.o.x * 0.1, -1.15, 1.15) : 0,
        tx = hold ? clamp(G.v.y * 0.055 + G.v.z * 0.1 + 0.05, -0.6, 0.6) : 0,
        ty = hold ? clamp(G.v.x * 0.03, -0.5, 0.5) : 0,
        kr = hold ? 210 : 260,
        cr = hold ? 17 : 15;
      G.rv.x += ((tx - G.r.x) * kr - G.rv.x * cr) * h;
      G.rv.y += ((ty - G.r.y) * kr - G.rv.y * cr) * h;
      G.rv.z += ((tz - G.r.z) * kr - G.rv.z * cr) * h;
      G.r.addScaledVector(G.rv, h);
    }
    const tilt = Math.hypot(G.r.x, G.r.z),
      lift = Math.max(0, Math.sin(Math.min(tilt, 1.5)) * 0.95 - G.o.y);
    eu.set(G.r.x, G.r.y, G.r.z, 'ZXY');
    globe.quaternion.setFromEuler(eu);
    globe.position.set(G.o.x, BASE_H + G.o.y + lift, G.o.z);
    // translate all that into what the villagers feel
    const env = world.env;
    G.as.lerp(G.a, 1 - Math.exp(-26 * dt));
    qi.copy(globe.quaternion).invert();
    const am = G.as.length(),
      sc = Math.min(0.075, 13 / Math.max(am, 1));
    env.g.set(0, -3, 0).addScaledVector(G.as, -sc).applyQuaternion(qi);
    env.lat.set(env.g.x, 0, env.g.z);
    tmp.copy(G.rv).sub(rv0).applyQuaternion(qi);
    env.W.addScaledVector(tmp, -0.5);
    env.W.multiplyScalar(Math.exp(-0.62 * dt));
    env.W.y += (G.v.x * G.as.y - G.v.y * G.as.x) * 0.0045 * dt;
    env.W.y += Math.sign(env.W.y || 1) * G.E * 2.6 * dt;
    if (env.W.length() > 4.6) env.W.setLength(4.6);
    const push = clamp((am - 13) / 56, 0, 1.25);
    G.E = clamp(G.E + (push * 3.4 - G.E * (hold ? 0.34 : 0.52) - (G.E < 0.35 ? 0.045 : 0)) * dt);
    env.E = G.E;
    if (push > 0.1) audio.jingle(clamp(push * 0.5));
    if (push > 0.5 && Math.random() < dt * 14) audio.knock(0.1);
    // one honest shake = one missing thing
    if (story.fin) {
      G.S = 0;
      G.armed = false;
    }
    G.rel = hold ? 0 : G.rel + dt;
    if (hold && G.E > 0.4) G.S += dt;
    if (G.armed && G.S > 0.26 && !story.fin) {
      G.armed = false;
      G.S = 0;
      story.steal();
    }
    if (G.E < 0.16 || (G.rel > 0.5 && G.E < 0.75)) {
      G.S = 0;
      G.armed = true;
    }
    if (story.fin && story.fin.t < 2.6 && (G.E > 0.1 || G.held)) story.fin.t = Math.min(story.fin.t, 2.2); // they wait for calm
    G.press = damp(G.press, G.held ? 1 : 0, G.held ? 2.2 : 0.55, dt);
  };

  world.onKnock = () => {
    G.rv.x += rnd(-0.1, 0.02);
    G.rv.z += rnd(-0.14, 0.14);
  };

  // ------------------------------------------------ camera: leans in when something has changed
  const view = { d: 5.1, el: 0.262, az: 0, ty: 0.765, k: 0, sh: new V3() };
  let push = 0,
    pushT = 0,
    look = 0;
  const camera = (dt, t) => {
    cam.aspect = innerWidth / innerHeight;
    pp.lerp(G.held ? tmp.set(pp.x, pp.y, 0) : seen ? ptr : tmp.set(0, 0, 0), 1 - Math.exp(-2.4 * dt));
    if (story.reveal) {
      story.reveal = 0;
      pushT = 4.2;
    }
    pushT -= dt;
    push = damp(push, pushT > 0 && !G.held ? 1 : 0, pushT > 0 ? 1.5 : 1.1, dt);
    look = damp(look, story.fin && story.fin.t < 5.0 ? 1 : 0, story.fin && story.fin.t < 5.0 ? 1.7 : 4, dt);
    orbit.az = damp(orbit.az, orbit.taz, 7, dt);
    orbit.el = damp(orbit.el, orbit.tel, 7, dt);
    orbit.z = damp(orbit.z, orbit.tz, 7, dt);
    const wide = cam.aspect < 1.5 ? lerp(1.5 / cam.aspect, 1, 0.35) : 1,
      d = view.d * wide * orbit.z * (1 - 0.24 * push) * (1 - 0.36 * look),
      az = pp.x * 0.085 + orbit.az,
      el = view.el - pp.y * 0.035 + orbit.el + push * 0.02,
      ty = lerp(lerp(view.ty, 0.88, push), 0.8, sstep(1, 0.46, orbit.z));
    view.sh.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(story.quake * 0.035);
    cam.position.set(Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d).add(view.sh);
    cam.lookAt(view.sh.x * 0.5 + look * 0.13, ty + view.sh.y - look * 0.1, look * 0.1);
    cam.rotateZ(story.quake * Math.sin(t * 23) * 0.012);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    room.bg.uniforms.uAsp.value = cam.aspect;
    room.bg.uniforms.uOff.value.set(-az * 0.1 + view.sh.x * 0.1, -0.075 + (el - view.el) * 0.18 + view.sh.y * 0.1);
    room.bg.uniforms.uZ.value = lerp(1.1, 1, clamp(d / view.d));
    engine.dof.uniforms.uF.value = d;
  };

  if (location.hash === '#dev') Object.assign(window, { DEV: { mk, G, engine, scene, cam, globe, world, story, room, view, orbit, THREE, audio } });
  let last = performance.now(),
    T = 0,
    frames = 0;
  const loop = (now) => {
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    T += dt;
    frames++;
    tick(dt);
    camera(dt, T);
    globe.updateMatrixWorld();
    qi.copy(globe.quaternion).invert();
    U.uUp.value.set(0, 1, 0).applyQuaternion(globe.quaternion);
    world.cam.copy(cam.position);
    globe.worldToLocal(world.cam);
    world.pxH = engine.H;
    const look = tmp2.copy(hp);
    globe.worldToLocal(look);
    moveHand(dt);
    world.update(dt, G.held || G.auto > 0);
    story.update(dt, T, { globe: globe.position, shake: G.E, held: G.held, look, hover: over, wind: clamp(-G.v.x * 0.1, -0.8, 0.8), pxH: engine.H });
    base.userData.key.rotation.z -= dt * 1.7 * (audio.ready ? audio.wind : 1) * (G.E < 0.3 ? 1 : 0);
    audio.update(dt, G.E, world.env.W.length(), G.held);
    room.update(T, dt, cam);
    const g = engine.glass.uniforms;
    g.uC.value.copy(globe.position);
    g.uTime.value = T;
    const K = world.env.K;
    g.uStorm.value = Math.pow(sstep(0.16, 0.95, K), 1.15) * 1.9;
    g.uTop.value = lerp(-0.2, 1.2, sstep(0.1, 0.6, K));
    g.uGlow.value = 0.55 + 0.45 * world.fireOn;
    g.uGRot.value.setFromMatrix4(tmpM.makeRotationFromQuaternion(qi));
    g.uPress.value = G.press;
    if (G.held) {
      G.pl.copy(G.p0).add(globe.position);
      G.pl.y -= BASE_H;
    }
    g.uPressP.value.copy(G.pl);
    g.uStormCol.value.set(0.2 + 0.34 * room.on, 0.25 + 0.36 * room.on, 0.38 + 0.32 * room.on);
    world.snow.mat.uniforms.uAmb.value.set(0.5 + 0.75 * room.on, 0.58 + 0.7 * room.on, 0.8 + 0.58 * room.on);
    engine.final.uniforms.uTime.value = T;
    engine.final.uniforms.uFade.value = Math.min(1, T * 1.4);
    engine.setSize();
    const sm = world.snow.mat.uniforms;
    sm.uC0.value.copy(globe.position);
    sm.uFog.value = g.uStorm.value;
    engine.render(scene, cam, dt, world.snow);
    if (window.DEV) window.DEV.frames = frames;
    requestAnimationFrame(loop);
  };
  const tmpM = new THREE.Matrix4();
  mk('hand');
  await engine.warm(scene, cam, world.snow.scene);
  mk('shaders');
  requestAnimationFrame((n) => {
    last = n;
    loop(n);
    document.body.classList.add('ready');
    mk('first frame');
  });
})().catch((e) => {
  console.error(e);
  document.body.classList.add('fail');
});
