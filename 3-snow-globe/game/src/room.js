// The room outside the globe: bokeh backdrop, table, lights and the turned wooden base.
import * as THREE from 'three';
import bgOn from './img/bg_on.jpg';
import bgOff from './img/bg_off.jpg';
import envImg from './img/env.jpg';
import wDiff from './img/wood_diff.jpg';
import wNor from './img/wood_nor_gl.jpg';
import wRough from './img/wood_rough.jpg';
import { loadImage, mesh, latheS, lathe, merge, part, C, tube } from './util.js';
import { NOISE } from './engine.js';

const tex = (img, srgb, rep) => {
  const t = new THREE.Texture(img);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(...rep);
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
};
export const BASE_H = 0.86; // globe centre above the table when at rest

export async function buildRoom(engine, scene) {
  const [iOn, iOff, iEnv, iD, iN, iR] = await Promise.all([bgOn, bgOff, envImg, wDiff, wNor, wRough].map(loadImage));
  const room = { on: 1, lamp: 1 };
  // --- reflections / image based light: decode the soft-HDR jpg into half floats
  const c = document.createElement('canvas');
  c.width = iEnv.width;
  c.height = iEnv.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(iEnv, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data,
    W = c.width,
    H = c.height,
    hf = new Uint16Array(W * H * 4),
    lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = Math.min(Math.pow(i / 255, 2.2), 0.992);
    lut[i] = v / (1 - v);
  }
  const one = THREE.DataUtils.toHalfFloat(1);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const s = (j * W + i) * 4,
        t = ((H - 1 - j) * W + i) * 4;
      for (let k = 0; k < 3; k++) hf[t + k] = THREE.DataUtils.toHalfFloat(lut[d[s + k]]);
      hf[t + 3] = one;
    }
  const env = new THREE.DataTexture(hf, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.magFilter = THREE.LinearFilter;
  env.minFilter = THREE.LinearMipmapLinearFilter;
  env.generateMipmaps = true;
  env.wrapS = THREE.RepeatWrapping;
  env.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(engine.renderer);
  scene.environment = pm.fromEquirectangular(env).texture;
  engine.glass.uniforms.tEnv.value = env;
  room.envA = 2.2;
  scene.environmentRotation = new THREE.Euler(0, room.envA, 0);
  engine.glass.uniforms.uEnvA.value = room.envA;

  // --- backdrop
  const bm = (room.bg = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      tA: { value: tex(iOn, false) },
      tB: { value: tex(iOff, false) },
      uOn: { value: 1 },
      uT: { value: 0 },
      uAsp: { value: 1.78 },
      uOff: { value: new THREE.Vector2() },
      uZ: { value: 1 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tA,tB; uniform float uOn,uT,uAsp,uZ; uniform vec2 uOff; ${NOISE}
      vec3 dec(vec3 v){ v=pow(v,vec3(2.2)); v=min(v,vec3(.985)); return v/(1.-v); }
      void main(){ vec2 u=vUv-.5; float a=uAsp/1.7778; u*=a>1.?vec2(1.,1./a):vec2(a,1.); u=clamp(u*.86/uZ+.5+uOff,vec2(.004),vec2(.996)); vec3 A=dec(texture2D(tA,u).rgb),B=dec(texture2D(tB,u).rgb); vec3 L=max(A-B,0.); float l=dot(L,vec3(.33));
        float tw=.72+.62*vn(vec3(u*vec2(46.,26.),uT*.9)); L*=mix(1.,tw,smoothstep(.35,1.6,l)); L*=.40; float cut=smoothstep(0.,1.,uOn*1.6-.6*vn(vec3(u*vec2(30.,17.),3.))); gl_FragColor=vec4(B*.55+L*cut,1.); }`,
  }));
  const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bm);
  bq.frustumCulled = false;
  bq.renderOrder = -1000;
  scene.add(bq);

  // --- table
  const tg = new THREE.PlaneGeometry(16, 7.2);
  tg.rotateX(-Math.PI / 2);
  const rep = [16 / 4.4, 7.2 / 4.4],
    tm = new THREE.MeshPhysicalMaterial({
      map: tex(iD, true, rep),
      normalMap: tex(iN, false, rep),
      roughnessMap: tex(iR, false, rep),
      roughness: 0.62,
      normalScale: new THREE.Vector2(0.5, 0.5),
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
      color: new THREE.Color(0.56, 0.49, 0.4),
      envMapIntensity: 0.8,
    });
  tm.transparent = true;
  tm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTz=position.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTz;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.a*=smoothstep(-3.58,-3.05,vTz); diffuseColor.rgb*=mix(.55,1.,smoothstep(-3.4,-1.6,vTz));',
      );
  };
  const table = mesh(tg, tm, false, true);
  table.renderOrder = -10;
  table.position.set(0, 0, 0.72);
  scene.add(table);
  room.table = table;

  // --- lights
  const key = (room.key = new THREE.DirectionalLight(0xffdcb4, 2.7));
  key.position.set(-3.6, 6.2, 4.4);
  key.target.position.set(0, 0.4, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  const sc = key.shadow.camera;
  sc.left = -3.9;
  sc.right = 3.9;
  sc.top = 3.2;
  sc.bottom = -3.4;
  sc.near = 1;
  sc.far = 15;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 3.2;
  scene.add(key, key.target);
  const rim = (room.rim = new THREE.DirectionalLight(0xa9c0ff, 0.9));
  rim.position.set(3.4, 3.2, -4.5);
  scene.add(rim);
  const fill = (room.fill = new THREE.HemisphereLight(0xbfd0ff, 0x6a3b1c, 0.35));
  scene.add(fill);
  room.woodTex = { map: tex(iD, true, [3, 1]), normalMap: tex(iN, false, [3, 1]), roughnessMap: tex(iR, false, [3, 1]) };

  room.update = (t, dt, cam) => {
    bm.uniforms.uT.value = t;
    bm.uniforms.uOn.value = room.on;
    const o = 0.12 + 0.88 * room.on;
    scene.environmentIntensity = 0.62 * o;
    key.intensity = 2.7 * (0.16 + 0.84 * room.on);
    key.color.setRGB(1, 0.8 + 0.02 * room.on, 0.72 - 0.1 * room.on).lerp(COOL, 1 - room.on);
    rim.intensity = 0.85 * (0.7 + 0.3 * room.on);
    fill.intensity = 0.35 * (0.5 + 0.5 * room.on);
    engine.glass.uniforms.uRoom.value = room.on;
  };
  return room;
}
const COOL = new THREE.Color(0.55, 0.68, 1);

/** Turned walnut foot with brass, plus the little wind-up key that turns with the music. */
export function buildBase(room) {
  const g = new THREE.Group();
  const wood = new THREE.MeshPhysicalMaterial({
    ...room.woodTex,
    color: 0x9a6a50,
    roughness: 0.55,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.26 });
  g.add(
    mesh(
      latheS(
        [
          [0.94, -0.86],
          [0.955, -0.85],
          [0.958, -0.815],
          [0.945, -0.775],
          [0.905, -0.72],
          [0.875, -0.675],
          [0.868, -0.64],
          [0.885, -0.61],
          [0.925, -0.575],
          [0.935, -0.535],
          [0.915, -0.495],
          [0.88, -0.472],
          [0.86, -0.47],
        ],
        128,
        70,
      ),
      wood,
    ),
  );
  const ring = mesh(
    lathe(
      [
        [0.905, -0.498],
        [0.908, -0.47],
        [0.898, -0.452],
        [0.884, -0.446],
        [0.87, -0.45],
        [0.862, -0.468],
        [0.862, -0.5],
      ],
      128,
    ),
    brass,
  );
  g.add(ring);
  const r2 = mesh(new THREE.TorusGeometry(0.872, 0.011, 12, 128), brass);
  r2.rotation.x = Math.PI / 2;
  r2.position.y = -0.643;
  g.add(r2);
  const r3 = mesh(new THREE.TorusGeometry(0.952, 0.014, 12, 128), brass);
  r3.rotation.x = Math.PI / 2;
  r3.position.y = -0.828;
  g.add(r3);
  g.add(mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.02, 48).translate(0, -0.6, 0), new THREE.MeshStandardMaterial({ color: 0x20130c }), false));
  // engraved brass badge: a hat with two eyes
  const badge = new THREE.Group();
  const pl = mesh(new THREE.CylinderGeometry(0.115, 0.12, 0.02, 48), Object.assign(brass.clone(), { roughness: 0.46, envMapIntensity: 0.9 }));
  pl.rotation.x = Math.PI / 2;
  badge.add(pl);
  const dk = new THREE.MeshStandardMaterial({ color: 0x3a2208, roughness: 0.7, metalness: 0.4 });
  const s = new THREE.Shape();
  s.moveTo(-0.066, 0.008);
  s.bezierCurveTo(-0.068, 0.052, -0.04, 0.064, 0, 0.064);
  s.bezierCurveTo(0.04, 0.064, 0.068, 0.052, 0.066, 0.008);
  s.closePath();
  const hat = new THREE.Mesh(new THREE.ShapeGeometry(s, 12), dk);
  hat.position.z = 0.0112;
  badge.add(hat);
  for (const [w, h, px, py] of [[0.15, 0.024, 0, -0.008]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dk);
    m.position.set(px, py, 0.0114);
    badge.add(m);
  }
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 20).scale(1, 1.35, 1), dk);
    m.position.set(sx * 0.024, -0.046, 0.0114);
    badge.add(m);
  }
  const pom = new THREE.Mesh(new THREE.CircleGeometry(0.0225, 9), dk);
  pom.position.set(0, 0.08, 0.0112);
  badge.add(pom);
  badge.position.set(0, -0.722, 0.925);
  badge.rotation.x = -0.62;
  g.add(badge);
  badge.traverse((o) => {
    o.castShadow = false;
  });
  const key = new THREE.Group();
  const sh = new THREE.Shape();
  sh.absellipse(0, 0.075, 0.062, 0.07, 0, 7);
  const ho = new THREE.Path();
  ho.absellipse(0, 0.08, 0.03, 0.036, 0, 7);
  sh.holes.push(ho);
  const wing = new THREE.ExtrudeGeometry(sh, {
    depth: 0.016,
    bevelEnabled: true,
    bevelSize: 0.007,
    bevelThickness: 0.007,
    bevelSegments: 3,
    curveSegments: 24,
  });
  wing.translate(0, 0, -0.008);
  key.add(
    mesh(
      merge([
        part(wing, 0xffffff),
        part(wing, 0xffffff, { r: [0, 0, Math.PI] }),
        part(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 16), 0xffffff, { p: [0, 0, -0.1], r: [Math.PI / 2, 0, 0] }),
        part(new THREE.SphereGeometry(0.03, 16, 12), 0xffffff),
      ]),
      brass,
    ),
  );
  const kh = new THREE.Group();
  kh.position.set(1.0, -0.7, 0.1);
  kh.rotation.y = Math.PI / 2 - 0.12;
  kh.add(key);
  g.add(kh);
  g.userData.key = key;
  return g;
}
