// renderer, sky, time of day, lights and the post-processing chain
import { THREE, U, G, clamp, lerp, sat, damp, smooth, GLSL_BEND, GLSL_SKY, KMAX, bendify } from './core.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
// time-of-day keys: 0 golden hour, 1 sunset, 2 dusk, 3 night
const TOD = [
  { zen: C(0.10, 0.235, 0.50), hor: C(0.98, 0.60, 0.36), glow: C(1.15, 0.52, 0.17), sun: C(1.0, 0.70, 0.40), si: 5.6, el: 25, vis: 11, hs: C(0.40, 0.56, 0.95), hg: C(0.50, 0.36, 0.26), hi: 0.95, fog: 0.00095, lamp: 0.0, night: 0.12, stars: 0, exp: 0.92, wet: 0.10, env: 0.75 },
  { zen: C(0.085, 0.10, 0.34), hor: C(0.98, 0.33, 0.30), glow: C(1.2, 0.30, 0.16), sun: C(1.0, 0.44, 0.28), si: 3.5, el: 19, vis: 5, hs: C(0.46, 0.42, 0.90), hg: C(0.46, 0.27, 0.30), hi: 0.95, fog: 0.0012, lamp: 0.55, night: 0.6, stars: 0.12, exp: 1.0, wet: 0.35, env: 0.8 },
  { zen: C(0.022, 0.042, 0.17), hor: C(0.40, 0.15, 0.36), glow: C(0.72, 0.18, 0.26), sun: C(0.42, 0.46, 0.95), si: 0.85, el: 38, vis: -2, hs: C(0.22, 0.27, 0.72), hg: C(0.20, 0.12, 0.24), hi: 1.0, fog: 0.0014, lamp: 1.0, night: 1.0, stars: 0.6, exp: 1.12, wet: 0.65, env: 0.9 },
  { zen: C(0.008, 0.016, 0.068), hor: C(0.085, 0.062, 0.19), glow: C(0.30, 0.08, 0.22), sun: C(0.34, 0.44, 0.95), si: 0.75, el: 46, vis: -6, hs: C(0.14, 0.19, 0.55), hg: C(0.10, 0.07, 0.17), hi: 0.85, fog: 0.0011, lamp: 1.1, night: 1.0, stars: 1, exp: 1.22, wet: 0.8, env: 1.0 },
];

export function initGfx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false; renderer.setClearColor(0, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.12, 5200); camera.position.set(-440, 12, 30);
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(3072, 3072); const sc = sun.shadow.camera; sc.left = -105; sc.right = 105; sc.top = 105; sc.bottom = -105; sc.near = 1; sc.far = 560; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.09; sun.shadow.radius = 1.6; scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); scene.add(hemi);
  // dynamic light pool (constant count so shaders never recompile)
  const pts = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 34, 1.6); scene.add(l); return l; });
  const head = new THREE.SpotLight(0xfff0d8, 0, 62, 0.5, 0.65, 1.1); scene.add(head, head.target);
  const search = new THREE.SpotLight(0xe8f2ff, 0, 160, 0.14, 0.5, 0.9); scene.add(search, search.target);
  // sky dome
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...U, uVis: { value: new THREE.Vector3(0, 0.1, 1) } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; uniform float uStars; uniform vec3 uVis; uniform float uBend; ${GLSL_SKY}
    void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float h=max(d.y,0.);
      float s=dot(d,uVis); float disc=smoothstep(.99935,.9996,s); c+=(uGlow*9.+vec3(1.2,.7,.4)*step(.2,uGlow.r))*disc*smoothstep(-.005,.02,d.y)*step(-.03,uVis.y);
      if(d.y>.01){ vec2 q=d.xz/(d.y+.12)*1.15+vec2(uTime*.004,uTime*.0016); float f=fbm(q*1.3+fbm(q*2.1)*.9); float cl=smoothstep(.43,.78,f)*smoothstep(.0,.16,d.y); float lit=pow(max(dot(d,uVis),0.),2.)*1.4+.25; vec3 cc=mix(uZen*1.6+uHor*.22,uHor*1.05+uGlow*.55,clamp(lit*(1.2-f),0.,1.)); c=mix(c,cc,cl*.72);
        vec2 st=d.xz/(d.y+.4)*90.; vec2 id=floor(st); float r=h21(id); vec2 o=h22(id)-.5; float tw=.6+.4*sin(uTime*2.+r*40.); c+=vec3(.9,.95,1.)*step(.965,r)*smoothstep(.11,.0,length(fract(st)-.5-o*.6))*tw*uStars*(1.-cl)*smoothstep(.02,.25,d.y)*1.6; }
      gl_FragColor=vec4(c,1.); }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  // environment map comes from the same sky so reflections always match
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(sky.geometry, new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: skyMat.uniforms, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 vD; uniform float uTime; ${GLSL_SKY} void main(){ vec3 d=normalize(vD); vec3 c=skyBase(vec3(d.x,abs(d.y),d.z)); if(d.y<0.) c=mix(c*.35,uHor*.16+vec3(.012),smoothstep(0.,-.35,d.y)); float b=step(d.y,.16+.12*h11(floor(atan(d.x,d.z)*9.)))*step(0.,d.y); c=mix(c,c*.28+uNight*vec3(.35,.2,.1)*step(.6,h21(floor(vec2(atan(d.x,d.z)*60.,d.y*60.)))),b*.8); gl_FragColor=vec4(c,1.); }` })));
  let envRT = null, envT = -9;
  const g = { renderer, scene, camera, sun, hemi, pts, head, search, sky, tod: 0, todTarget: 0, todSpeed: 0.02, post: null, shake: 0, focus: new THREE.Vector3(), quality: 1, fx: { blur: 0, ca: 0, flash: 0, fade: 1, sat: 1, desat: 0 } };

  const cur = { zen: C(0, 0, 0), hor: C(0, 0, 0), glow: C(0, 0, 0), sun: C(0, 0, 0), hs: C(0, 0, 0), hg: C(0, 0, 0) };
  g.updateTod = (dt, force) => {
    if (g.tod !== g.todTarget) { const s = g.todSpeed * dt; g.tod = Math.abs(g.todTarget - g.tod) < s ? g.todTarget : g.tod + Math.sign(g.todTarget - g.tod) * s; }
    const t = clamp(g.tod, 0, 3), i = Math.min(2, Math.floor(t)), f = t - i, a = TOD[i], b = TOD[i + 1], N = (k) => lerp(a[k], b[k], f);
    for (const k in cur) cur[k].copy(a[k]).lerp(b[k], f);
    U.uZen.value.copy(cur.zen); U.uHor.value.copy(cur.hor); U.uGlow.value.copy(cur.glow); U.uFogD.value = N('fog') * (1 - 0.28 * (U.uBend.value / KMAX)); U.uNight.value = N('night'); U.uStars.value = N('stars'); U.uLamp.value = N('lamp'); U.uWet.value = N('wet'); g.exposure = N('exp');
    const az = 0.36, el = THREE.MathUtils.degToRad(N('el')), ve = THREE.MathUtils.degToRad(N('vis')); g.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); skyMat.uniforms.uVis.value.set(Math.sin(az) * Math.cos(ve), Math.sin(ve), Math.cos(az) * Math.cos(ve)); U.uSunDir.value.set(Math.sin(az) * Math.cos(ve * 0.7), Math.max(0.01, Math.sin(ve)), Math.cos(az) * Math.cos(ve * 0.7)).normalize();
    // hide the sun -> moon hand-over
    const dip = 1 - 0.75 * smooth(0.25, 0.5, f) * (1 - smooth(0.5, 0.8, f)) * (i === 1 ? 1 : 0); sun.color.copy(cur.sun); sun.intensity = N('si') * dip; hemi.color.copy(cur.hs); hemi.groundColor.copy(cur.hg); hemi.intensity = N('hi'); scene.environmentIntensity = N('env');
    if (force || Math.abs(envT - t) > 0.06) { envT = t; const old = envRT; envRT = pm.fromScene(envScene, 0.02, 0.1, 200); scene.environment = envRT.texture; if (old) old.dispose(); }
  };
  const tmp = new THREE.Vector3();
  g.updateShadow = (fx, fz, fy = 0) => { // texel-snapped shadow frustum around the focus point
    const d = g.sunDir, texel = 210 / sun.shadow.mapSize.x; const right = tmp.set(d.z, 0, -d.x).normalize().clone(), up = new THREE.Vector3().crossVectors(d, right); const p = new THREE.Vector3(fx, fy, fz); const a = Math.round(p.dot(right) / texel) * texel, b = Math.round(p.dot(up) / texel) * texel, c = p.dot(d); p.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(d, c); sun.target.position.copy(p); sun.position.copy(p).addScaledVector(d, 300); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  };

  // ---------------- post
  const mk = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false });
  const P = { rt: null, mips: [], ao: null };
  const down = mat(`uniform sampler2D t; uniform vec2 px; uniform float first; void main(){ vec3 a=texture2D(t,vUv+px*vec2(-1,-1)).rgb,b=texture2D(t,vUv+px*vec2(1,-1)).rgb,c=texture2D(t,vUv+px*vec2(-1,1)).rgb,d=texture2D(t,vUv+px*vec2(1,1)).rgb,e=texture2D(t,vUv).rgb; vec3 s=max(e*.25+(a+b+c+d)*.1875,vec3(0.)); if(first>.5){ s=min(s,vec3(24.)); float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.75,2.2,l); } gl_FragColor=vec4(s,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = mat(`uniform sampler2D t; uniform sampler2D b; uniform vec2 px; uniform float k; void main(){ vec3 s=texture2D(t,vUv).rgb*4.+(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*2.+texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb; gl_FragColor=vec4(texture2D(b,vUv).rgb+s/16.*k,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
  const DEPTH = `uniform sampler2D tD; uniform mat4 iP; uniform mat4 pM; uniform vec2 res; uniform float near; uniform float far; vec3 vp(vec2 u){ float z=texture2D(tD,u).x; vec4 p=iP*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }`;
  const ao = mat(`${DEPTH} float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
    void main(){ vec3 p=vp(vUv); if(-p.z>240.){ gl_FragColor=vec4(1.); return; } vec2 e=1./res; vec3 r=vp(vUv+vec2(e.x,0.)),l=vp(vUv-vec2(e.x,0.)),t=vp(vUv+vec2(0.,e.y)),b=vp(vUv-vec2(0.,e.y)); vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l, dy=abs(t.z-p.z)<abs(p.z-b.z)?t-p:p-b; vec3 n=normalize(cross(dx,dy));
      float a=ign(gl_FragCoord.xy)*6.283, o=0.; float R=clamp(-p.z*.05,.55,2.6); float sr=R*pM[1][1]*.5/-p.z; for(int i=0;i<10;i++){ float f=(float(i)+.5)/10.; float an=a+float(i)*2.4; vec2 u=vUv+vec2(cos(an)*res.y/res.x,sin(an))*sr*sqrt(f); vec3 q=vp(u)-p; float d2=dot(q,q); o+=max(dot(q,n)-.02*-p.z*.05-.012,0.)/(d2+.06)*smoothstep(R*R*1.6,0.,d2); } gl_FragColor=vec4(vec3(clamp(1.-o*R*.34,0.,1.)),1.); }`, { tD: { value: null }, iP: { value: new THREE.Matrix4() }, pM: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1000 } });
  const aoBlur = mat('uniform sampler2D t; uniform vec2 px; void main(){ float s=0.; for(int x=-1;x<=2;x++) for(int y=-1;y<=2;y++) s+=texture2D(t,vUv+(vec2(x,y)-.5)*px).r; gl_FragColor=vec4(vec3(s/16.),1.); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
  // wet-road reflections: marched at half size, then smeared mostly downwards, the way wet asphalt does it
  const ssrP = mat(`uniform sampler2D t; uniform sampler2D tS; ${DEPTH} uniform mat4 iV; uniform mat4 vM; uniform vec3 camP; uniform float uBend; uniform float two;
    float ign2(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
    vec4 refl(vec2 uv, float mask, float jt){ vec3 p=vp(uv); vec3 w=(iV*vec4(p,1.)).xyz; vec3 up=vec3(0.,1.,0.); if(uBend>1e-6){ up=normalize(vec3(camP.x-w.x,1./uBend-w.y,0.)); } float rp=sin(w.x*2.3+w.z*1.7)*.5+sin(w.x*5.1-w.z*4.3)*.5; up=normalize(up+vec3(rp*.006,0.,cos(w.z*3.1+w.x*1.3)*.006)); vec3 n=normalize((vM*vec4(up,0.)).xyz), v=normalize(p), r=reflect(v,n); if(r.z>.25) return vec4(0.); float st=.30*(1.+jt*.165); vec3 q=p; float dt=st, was=-1.; for(int i=0;i<30;i++){ q+=r*dt; dt*=1.165; vec4 c=pM*vec4(q,1.); vec2 u=c.xy/c.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.||q.z>-.1) break; float dz=vp(u).z-q.z; if(dz>0.&&was<=0.){ vec3 lo=q-r*dt/1.165, hi=q; float rz=dz; for(int k=0;k<5;k++){ vec3 md=(lo+hi)*.5; vec4 cc=pM*vec4(md,1.); vec2 uu=cc.xy/cc.w*.5+.5; float mz=vp(uu).z-md.z; if(mz>0.) { hi=md; u=uu; rz=mz; } else lo=md; } if(rz<.3+dt*.3){ vec3 col=texture2D(tS,u).rgb*.5+(texture2D(tS,u+vec2(0.,.012)).rgb+texture2D(tS,u-vec2(0.,.012)).rgb)*.25; float ed=smoothstep(0.,.1,min(min(u.x,1.-u.x),min(u.y,1.-u.y))); float lm=max(col.r,max(col.g,col.b)); return vec4(min(col/(1.+max(0.,lm-1.)*.4),vec3(24.)),ed); } } was=dz; } return vec4(0.); }
    void main(){ float mask=1.-texture2D(t,vUv).a; if(mask<.02){ gl_FragColor=vec4(0.,0.,0.,-1.); return; } vec3 p=vp(vUv); if(-p.z>130.){ gl_FragColor=vec4(0.); return; } float j=ign2(gl_FragCoord.xy); vec4 a=refl(vUv,mask,j), o=vec4(a.rgb*a.a,a.a); if(two>.5){ vec4 b=refl(vUv,mask,fract(j+.5)); o=(o+vec4(b.rgb*b.a,b.a))*.5; } gl_FragColor=o*smoothstep(130.,80.,-p.z); }`,
    { t: { value: null }, tS: { value: null }, tD: { value: null }, iP: { value: new THREE.Matrix4() }, pM: { value: new THREE.Matrix4() }, iV: { value: new THREE.Matrix4() }, vM: { value: new THREE.Matrix4() }, camP: { value: new THREE.Vector3() }, res: { value: new THREE.Vector2() }, near: { value: 0 }, far: { value: 0 }, uBend: U.uBend, two: { value: 1 } });
  const ssrB = mat('uniform sampler2D t; uniform vec2 px; void main(){ vec4 s=vec4(0.); float n=0.; for(int x=-2;x<2;x++) for(int y=-3;y<4;y++){ vec4 q=texture2D(t,vUv+vec2(x,y)*px); if(q.a>=0.){ float w=1.-abs(float(y))*.16; s+=q*w; n+=w; } } gl_FragColor=s/max(n,.001); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
  const comp = mat(`uniform sampler2D t; uniform sampler2D tB; uniform sampler2D tAO; uniform float aoK; uniform sampler2D tM; uniform sampler2D tS; ${DEPTH} uniform mat4 iV; uniform mat4 vM; uniform vec3 camP; uniform float uBend; uniform float uWet; uniform float expo; uniform float time; uniform float blur; uniform float ca; uniform float flash; uniform float fade; uniform float nightK; uniform float desat; uniform float ssr; uniform sampler2D tR; uniform vec3 paper;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec3 aces(vec3 x){ x*=.72; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec2 uv=vUv, c=uv-.5; vec3 col; float r2=dot(c,c);
      vec2 off=c*r2*ca; col.r=texture2D(t,uv+off).r; vec4 mid=texture2D(t,uv); col.g=mid.g; col.b=texture2D(t,uv-off).b; col=max(col,vec3(0.));
      if(blur>.001){ vec3 s=col; for(int i=1;i<7;i++){ s+=texture2D(t,uv-c*float(i)*blur*r2*.16).rgb; } col=mix(col,s/7.,smoothstep(.02,.2,r2)); }
      float a=mix(1.,texture2D(tAO,uv).r,aoK); float lum=dot(col,vec3(.3,.6,.1)); col*=mix(a,1.,smoothstep(.8,3.,lum));
      float mask=1.-mid.a; if(ssr>.5&&mask>.02){ vec4 rr=texture2D(tR,uv); if(rr.a>.002){ vec3 v=normalize(vp(uv)); float fr=.12+.88*pow(1.-abs(dot(v,normalize((vM*vec4(0.,1.,0.,0.)).xyz))),4.); col=mix(col,rr.rgb/rr.a,clamp(mask*fr,0.,.85)*min(rr.a,1.)); } }
      col+=texture2D(tB,uv).rgb*(.075+.045*nightK); col*=expo; col=aces(col);
      float l=dot(col,vec3(.299,.587,.114)); vec3 sh=mix(vec3(.97,1.0,1.06),vec3(.92,.98,1.16),nightK), hi=vec3(1.05,1.0,.94); col=mix(col*sh,col*hi,smoothstep(.1,.75,l)); col=mix(vec3(l),col,1.16-desat); col=pow(col,vec3(1./2.2)); col=mix(col,col*col*(3.-2.*col),.28);
      col*=1.-r2*.62; col+=(h(uv*971.+fract(time)*13.)-.5)*.022; col=mix(col,vec3(1.,.98,.92),flash); col=mix(col,paper,0.); col*=fade; gl_FragColor=vec4(col,1.); }`,
    { t: { value: null }, tB: { value: null }, tAO: { value: null }, aoK: { value: 1 }, tM: { value: null }, tS: { value: null }, tD: { value: null }, iP: { value: new THREE.Matrix4() }, pM: { value: new THREE.Matrix4() }, iV: { value: new THREE.Matrix4() }, vM: { value: new THREE.Matrix4() }, camP: { value: new THREE.Vector3() }, res: { value: new THREE.Vector2() }, near: { value: 0 }, far: { value: 0 }, uBend: U.uBend, uWet: U.uWet, expo: { value: 1 }, time: { value: 0 }, blur: { value: 0 }, ca: { value: 0 }, flash: { value: 0 }, fade: { value: 1 }, nightK: { value: 0 }, desat: { value: 0 }, ssr: { value: 1 }, tR: { value: null }, paper: { value: new THREE.Vector3() } });
  const fsq = new FullScreenQuad(); const pass = (m, to) => { fsq.material = m; renderer.setRenderTarget(to); fsq.render(renderer); };
  g.comp = comp;
  g.resize = () => {
    const w = window.innerWidth, h = window.innerHeight, pr = Math.min(window.devicePixelRatio || 1, 1.5) * g.quality; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const W = Math.floor(w * pr), H = Math.floor(h * pr);
    if (P.rt) { P.rt.depthTexture.dispose(); P.rt.dispose(); P.mips.forEach((m) => { m.a.dispose(); m.b.dispose(); }); P.ao.dispose(); P.ao2.dispose(); }
    const dt = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); P.rt = mk(W, H, { depthBuffer: true, depthTexture: dt, samples: g.msaa ?? 4 }); P.mips = []; let mw = W, mh = H; for (let i = 0; i < 6; i++) { mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); P.mips.push({ a: mk(mw, mh), b: mk(mw, mh), w: mw, h: mh }); }
    P.ao = mk(W / 2, H / 2, { type: THREE.UnsignedByteType }); P.ao2 = mk(W / 2, H / 2, { type: THREE.UnsignedByteType }); P.s1?.dispose(); P.s2?.dispose(); P.s1 = mk(W / 2, H / 2); P.s2 = mk(W / 4, H / 4); P.r1?.dispose(); P.r2?.dispose(); P.r1 = mk(W / 2, H / 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); P.r2 = mk(W / 2, H / 2); P.W = W; P.H = H;
  };
  g.render = (time) => {
    renderer.info.reset(); renderer.setRenderTarget(P.rt); renderer.clear(); renderer.render(scene, camera);
    const f = g.fx;
    if (g.aoOn !== false) { ao.uniforms.tD.value = P.rt.depthTexture; ao.uniforms.iP.value.copy(camera.projectionMatrixInverse); ao.uniforms.pM.value.copy(camera.projectionMatrix); ao.uniforms.res.value.set(P.W / 2, P.H / 2); pass(ao, P.ao); aoBlur.uniforms.t.value = P.ao.texture; aoBlur.uniforms.px.value.set(2 / P.W, 2 / P.H); pass(aoBlur, P.ao2); }
    down.uniforms.first.value = 0; down.uniforms.t.value = P.rt.texture; down.uniforms.px.value.set(1 / P.W, 1 / P.H); pass(down, P.s1); down.uniforms.t.value = P.s1.texture; down.uniforms.px.value.set(2 / P.W, 2 / P.H); pass(down, P.s2); comp.uniforms.tS.value = P.s2.texture;
    let src = P.rt.texture, sw = P.W, sh = P.H; P.mips.forEach((m, i) => { down.uniforms.t.value = src; down.uniforms.px.value.set(1 / sw, 1 / sh); down.uniforms.first.value = i === 0 ? 1 : 0; pass(down, m.a); src = m.a.texture; sw = m.w; sh = m.h; });
    let acc = P.mips[5].a.texture; for (let i = 4; i >= 0; i--) { const m = P.mips[i], n = P.mips[i + 1]; up.uniforms.t.value = acc; up.uniforms.b.value = m.a.texture; up.uniforms.px.value.set(1 / n.w, 1 / n.h); up.uniforms.k.value = 1.0; pass(up, m.b); acc = m.b.texture; }
    if (comp.uniforms.ssr.value > .5 && U.uWet.value > .02) { const q = ssrP.uniforms; q.t.value = P.rt.texture; q.tS.value = P.s2.texture; q.tD.value = P.rt.depthTexture; q.iP.value.copy(camera.projectionMatrixInverse); q.pM.value.copy(camera.projectionMatrix); q.iV.value.copy(camera.matrixWorld); q.vM.value.copy(camera.matrixWorldInverse); q.camP.value.set(U.uCamX.value, camera.position.y, camera.position.z); q.two.value = comp.uniforms.ssr.value > .9 ? 1 : 0; pass(ssrP, P.r1); ssrB.uniforms.t.value = P.r1.texture; ssrB.uniforms.px.value.set(1 / P.r1.width, 1 / P.r1.height); pass(ssrB, P.r2); }
    const u = comp.uniforms; u.tR.value = P.r2.texture; u.t.value = P.rt.texture; u.tB.value = acc; u.tM.value = P.mips[0].a.texture; u.tAO.value = P.ao2.texture; u.aoK.value = g.aoOn === false ? 0 : 1; u.tD.value = P.rt.depthTexture; u.iP.value.copy(camera.projectionMatrixInverse); u.pM.value.copy(camera.projectionMatrix); u.iV.value.copy(camera.matrixWorld); u.vM.value.copy(camera.matrixWorldInverse); u.camP.value.set(U.uCamX.value, camera.position.y, camera.position.z); u.res.value.set(P.W, P.H); u.expo.value = g.exposure; u.time.value = time % 100; u.blur.value = f.blur; u.ca.value = 0.0035 + f.ca; u.flash.value = f.flash; u.fade.value = f.fade; u.nightK.value = U.uNight.value; u.desat.value = f.desat; pass(comp, null);
  };
  g.updateTod(0, true); return (G.gfx = g);
}
