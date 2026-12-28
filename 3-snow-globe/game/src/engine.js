// Renderer + post pipeline: HDR scene -> AO -> ray-traced glass globe -> depth of field -> bloom -> film grade.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
export const NOISE = `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

const AO_FS = `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uProj,uInv; uniform vec2 uRes; uniform float uRad;
vec3 vp(vec2 uv){ float d=T0(tDepth,uv).x; vec4 p=uInv*vec4(vec3(uv,d)*2.-1.,1.); return p.xyz/p.w; }
void main(){
  float d0=T0(tDepth,vUv).x; if(d0>=.99999){ gl_FragColor=vec4(1.); return; }
  vec3 p=vp(vUv); vec2 px=1./uRes;
  vec3 a=vp(vUv+vec2(px.x,0.))-p,b=p-vp(vUv-vec2(px.x,0.)),c=vp(vUv+vec2(0.,px.y))-p,e=p-vp(vUv-vec2(0.,px.y));
  vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(e.z)?c:e));
  float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831;
  float r=uRad*uProj[1][1]*.5/-p.z, o=0.; float asp=uRes.y/uRes.x;
  for(int i=0;i<14;i++){ float f=(float(i)+.5)/14.; float an=rot+float(i)*2.399963; vec2 q=vUv+vec2(cos(an)*asp,sin(an))*r*sqrt(f);
    vec3 v=vp(q)-p; float l2=dot(v,v); float s=max(0.,dot(v,n)-.004-.0012*-p.z)/(l2+.0008); o+=s*smoothstep(uRad*uRad*2.2,uRad*uRad*.2,l2); }
  float ao=max(0.,1.-o*uRad*.24); gl_FragColor=vec4(ao); }`;
const AOBLUR_FS = `
varying vec2 vUv; uniform sampler2D tAO,tDepth; uniform vec2 uRes; uniform vec2 uNF;
float lz(vec2 u){ float d=T0(tDepth,u).x*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x)); }
void main(){ float z=lz(vUv),s=0.,w=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 q=vUv+vec2(x,y)/uRes; float k=exp(-abs(lz(q)-z)*22.); s+=T0(tAO,q).x*k; w+=k; } gl_FragColor=vec4(s/w); }`;

const GLASS_FS = `
varying vec2 vUv;
uniform sampler2D tScene,tDepth,tEnv,tAO; uniform mat4 uInv,uCamW; uniform vec3 uCam,uC,uUp; uniform float uR,uTime,uStorm,uTop,uRoom,uGlow,uPress; uniform mat3 uGRot; uniform float uEnvA; uniform vec3 uPressP; uniform vec2 uRes; uniform vec3 uStormCol;
${NOISE}
vec3 envS(vec3 d,float lod){ float c=cos(uEnvA),s=sin(uEnvA); d=vec3(c*d.x+s*d.z,d.y,-s*d.x+c*d.z); return min(textureLod(tEnv,vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5),lod).rgb,vec3(2.6)); }
vec3 rayD(vec2 uv){ vec4 p=uInv*vec4(uv*2.-1.,1.,1.); return normalize((uCamW*vec4(p.xyz/p.w,0.)).xyz); }
float dist(vec2 uv,vec3 rd){ float d=T0(tDepth,uv).x; if(d>=.99999) return 1e4; vec4 p=uInv*vec4(vec3(uv,d)*2.-1.,1.); return length(p.xyz/p.w); }
vec3 scene(vec2 uv){ uv=clamp(uv,vec2(.001),vec2(.999)); vec3 c=T0(tScene,uv).rgb; float ao=T0(tAO,uv).x; float l=dot(c,vec3(.3,.6,.1)); return c*mix(1.,mix(ao*ao,1.,smoothstep(1.2,4.,l)),.9); }
// slab window light: gives the glass its classic toy-shop highlight
float softbox(vec3 r,vec3 dir,vec3 rx,vec2 sz){ float t=dot(r,dir); if(t<=0.) return 0.; vec3 ry=cross(dir,rx); vec2 q=vec2(dot(r,rx),dot(r,ry))/t; q+=.0; vec2 a=abs(q)/sz; float w=smoothstep(1.,.93,max(a.x,a.y)); w*=smoothstep(.03,.055,abs(q.x)/sz.x)*smoothstep(.03,.055,abs(q.y)/sz.y); return w; }
void main(){
  vec3 rd=rayD(vUv), oc=uCam-uC; float b=dot(oc,rd), c=dot(oc,oc)-uR*uR, h=b*b-c; vec3 col;
  float rho=sqrt(max(0.,dot(oc,oc)-b*b))/uR; float aa=fwidth(rho)*1.2;
  if(rho>1.+aa){ gl_FragColor=vec4(scene(vUv),1.); return; }
  float sd=dist(vUv,rd); float hs=sqrt(max(h,0.)); float t1=-b-hs,t2=-b+hs;
  if(sd<t1){ gl_FragColor=vec4(scene(vUv),1.); return; }
  vec3 P1=uCam+rd*t1, N=normalize(P1-uC); vec3 P2=uCam+rd*t2, N2=-normalize(P2-uC);
  // refraction: liquid-filled ball pulls the picture in towards the rim
  vec4 cs=vec4(0.); vec3 toC=normalize(uC-uCam-rd*dot(uC-uCam,rd)+1e-5);
  float bend=pow(rho,9.)*.11+pow(rho,34.)*.34;
  vec3 rdr=normalize(rd+toC*bend*uR/length(oc));
  mat3 iv=transpose(mat3(uCamW)); vec3 vd=iv*rdr; vec4 cp=inverse(uInv)*vec4(vd,1.); vec2 uvr=cp.xy/cp.w*.5+.5;
  float sdr=dist(uvr,rdr); if(sdr<t1) uvr=vUv;
  float ca=pow(rho,14.)*.0022; col=vec3(scene(uvr+vec2(ca,0.)).r,scene(uvr).g,scene(uvr-vec2(ca,0.)).b);
  // blizzard: a few volumetric steps through the ball
  if(uStorm>.004){ float te=min(t2,max(sd,t1+.02)), n=8.; float ds=(te-t1)/n, T=1.; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))+uTime*7.);
    vec3 fog=vec3(0.); for(float i=0.;i<n;i++){ vec3 q=uCam+rd*(t1+ds*(i+j))-uC; vec3 l=uGRot*q; float hh=l.y; float m=vn(l*3.1+vec3(uTime*.9,-uTime*.5,uTime*.6))*.65+vn(l*7.3-vec3(uTime*1.7,uTime*.3,0.))*.35;
      float dn=uStorm*(.10+2.0*smoothstep(.42,.80,m))*smoothstep(uTop+.35,uTop-.45,hh); float a=1.-exp(-dn*ds*1.35); vec3 lc=uStormCol*(.62+.38*hh+.35*m)+vec3(1.,.62,.3)*uGlow*.35/(.35+dot(l-vec3(0.,-.25,0.),l-vec3(0.,-.25,0.))*5.); fog+=T*a*lc; T*=1.-a; }
    col=col*T+fog; }
  float ndv=clamp(dot(N,-rd),0.,1.), F=.035+.965*pow(1.-ndv,5.);
  vec3 R=reflect(rd,N), R2=reflect(rd,N2);
  vec3 kx=normalize(cross(vec3(0.,1.,0.),vec3(-.62,.62,.48))); 
  vec3 kd=normalize(vec3(-.93,.74,-.10)); kx=normalize(cross(vec3(0.,1.,0.),kd)); float sb=softbox(R,kd,kx,vec2(.25,.36)), sb2=softbox(R2,normalize(vec3(.35,.5,.8)),normalize(cross(vec3(0.,1.,0.),vec3(.35,.5,.8))),vec2(.3,.4));
  float rk=smoothstep(.66,.95,rho); vec3 refl=min(envS(R,mix(4.4,2.2,rk)),vec3(mix(.42,2.6,rk)))*(.16+.84*uRoom)+vec3(1.,.94,.86)*sb*(.5+uRoom*1.35);
  vec3 back=envS(R2,2.)*(.16+.84*uRoom)*.55+vec3(1.,.9,.8)*sb2*.5;
  float rimD=smoothstep(.80,1.,rho);
  col*=mix(1.,.52,rimD*rimD);
  col+=back*.030; col=mix(col,refl,min(F*.92+.012,1.));
  // bright liquid edge
  float e1=smoothstep(.955,.982,rho)*smoothstep(1.002,.985,rho); col+=vec3(.75,.85,1.)*e1*(.05+.13*uRoom)*(.45+.55*N.y);
  col+=vec3(1.,.66,.34)*uGlow*.035*pow(rho,7.);
  // warm breath of the hand on the glass
  if(uPress>.003){ float g=length(P1-uPressP); float fg=exp(-g*g*26.)*uPress; col=mix(col,vec3(.62,.66,.72)*(.35+.5*uRoom),fg*.42*(.75+.25*vn(P1*40.))); }
  col=mix(col,scene(vUv),smoothstep(1.-aa,1.+aa,rho));
  gl_FragColor=vec4(col,1.); }`;

const DOF_FS = `
varying vec2 vUv; uniform sampler2D tCol,tDepth; uniform vec2 uRes,uNF; uniform float uF,uK;
float lz(vec2 u){ float d=T0(tDepth,u).x; if(d>=.99999) return -1.; d=d*2.-1.; return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x)); }
float coc(float z){ if(z<0.) return 0.; float d=z-uF; float m=d>0.?max(0.,d-1.05):max(0.,-d-1.55); return clamp(m*uK*(d>0.?1.:1.5),0.,1.)*uRes.y*.0085; }
void main(){ float r0=coc(lz(vUv)); vec3 s=T0(tCol,vUv).rgb; float w=1.; 
  if(r0>.45){ for(int i=1;i<34;i++){ float f=float(i)/34.; float a=float(i)*2.399963; vec2 o=vec2(cos(a),sin(a))*sqrt(f)*r0; vec2 q=vUv+o/uRes; float r=coc(lz(q)); float k=smoothstep(0.,1.5,r+.6-length(o)*.55); s+=T0(tCol,q).rgb*k; w+=k; } }
  gl_FragColor=vec4(s/w,1.); }`;

const DOWN_FS = `
varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx; uniform float uFirst;
vec3 t(vec2 o){ vec3 c=min(T0(tCol,vUv+o*uPx).rgb,vec3(40.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); c/=1.+l*.06; } return c; }
void main(){ vec3 a=t(vec2(-1,-1))+t(vec2(1,-1))+t(vec2(-1,1))+t(vec2(1,1)); vec3 b=t(vec2(-2,-2))+t(vec2(2,-2))+t(vec2(-2,2))+t(vec2(2,2)); vec3 d=t(vec2(0,-2))+t(vec2(0,2))+t(vec2(-2,0))+t(vec2(2,0));
 gl_FragColor=vec4(a*.125+b*.03125+d*.0625+t(vec2(0))*.125,1.); }`;
const UP_FS = `
varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx; uniform float uAmt;
void main(){ vec3 s=vec3(0.); s+=T0(tCol,vUv).rgb*4.; vec2 p=uPx;
 s+=(T0(tCol,vUv+vec2(p.x,0.)).rgb+T0(tCol,vUv-vec2(p.x,0.)).rgb+T0(tCol,vUv+vec2(0.,p.y)).rgb+T0(tCol,vUv-vec2(0.,p.y)).rgb)*2.;
 s+=T0(tCol,vUv+p).rgb+T0(tCol,vUv-p).rgb+T0(tCol,vUv+vec2(p.x,-p.y)).rgb+T0(tCol,vUv+vec2(-p.x,p.y)).rgb;
 gl_FragColor=vec4(s/16.*uAmt,1.); }`;
const FINAL_FS = `
varying vec2 vUv; uniform sampler2D tCol,tBloom; uniform float uTime,uExp,uFade,uBloom; uniform vec2 uRes;
vec3 aces(vec3 c){ mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 c=A*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; return clamp(B*(a/b),0.,1.); }
void main(){ vec2 q=vUv-.5; vec3 c=T0(tCol,vUv).rgb+T0(tBloom,vUv).rgb*uBloom;
 float v=dot(q*vec2(1.,.92),q*vec2(1.,.92)); c*=mix(1.,.36,smoothstep(.10,.55,v)); c=aces(c*uExp*1.55);
 c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.07); c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
 float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.7,vec2(12.9898,78.233)))*43758.5453); c+=(g-.5)*.022; gl_FragColor=vec4(c*uFade,1.); }`;

export class Engine {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      depth: false,
      powerPreference: 'high-performance',
    }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    r.debug.checkShaderErrors = location.hash === '#dev'; // asking for logs makes the driver compile one by one
    this.scale = 1;
    this.slow = 0;
    this.ms = 0.0167;
    this.canvas = canvas;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    this.qs = new THREE.Scene();
    this.qs.add(this.quad);
    const M = (fs, u) =>
      new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: '#define T0(s,u) textureLod(s,u,0.)\n' + fs,
        uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])),
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
    const V2 = () => new THREE.Vector2(),
      V3 = () => new THREE.Vector3(),
      M4 = () => new THREE.Matrix4();
    this.ao = M(AO_FS, { tDepth: null, uProj: M4(), uInv: M4(), uRes: V2(), uRad: 0.13 });
    this.aob = M(AOBLUR_FS, { tAO: null, tDepth: null, uRes: V2(), uNF: V2() });
    this.glass = M(GLASS_FS, {
      tScene: null,
      tDepth: null,
      tEnv: null,
      tAO: null,
      uInv: M4(),
      uCamW: M4(),
      uCam: V3(),
      uC: V3(),
      uUp: new THREE.Vector3(0, 1, 0),
      uR: 1,
      uTime: 0,
      uStorm: 0,
      uTop: 1,
      uRoom: 1,
      uGlow: 1,
      uGRot: new THREE.Matrix3(),
      uEnvA: 0,
      uRes: V2(),
      uPress: 0,
      uPressP: V3(),
      uStormCol: new THREE.Vector3(0.8, 0.87, 1),
    });
    this.dof = M(DOF_FS, { tCol: null, tDepth: null, uRes: V2(), uNF: V2(), uF: 5, uK: 0.55 });
    this.down = M(DOWN_FS, { tCol: null, uPx: V2(), uFirst: 0 });
    this.up = M(UP_FS, { tCol: null, uPx: V2(), uAmt: 1 });
    this.up.blending = THREE.CustomBlending;
    this.up.blendSrc = THREE.OneFactor;
    this.up.blendDst = THREE.OneFactor;
    this.up.transparent = true;
    this.final = M(FINAL_FS, { tCol: null, tBloom: null, uTime: 0, uExp: 1, uFade: 1, uBloom: 0.5, uRes: V2() });
    this.setSize();
    // hand the post shaders over right away: they compile in the background while the toys are being built
    const kit = new THREE.Scene();
    for (const m of [this.ao, this.aob, this.dof, this.glass, this.down, this.up, this.final]) kit.add(new THREE.Mesh(g, m));
    r.compile(kit, this.cam);
  }
  /** compile everything the story will ever show, in parallel, before the curtain goes up */
  async warm(scene, camera, snow) {
    const r = this.renderer;
    r.setRenderTarget(this.rtS);
    await Promise.all([r.compileAsync(scene, camera), r.compileAsync(snow, camera)]);
    r.setRenderTarget(null);
  }
  setSize() {
    const w = innerWidth,
      h = innerHeight,
      dpr = Math.min(devicePixelRatio || 1, 2),
      pr = Math.min(dpr, Math.sqrt(3.7e6 / Math.max(1, w * h))) * this.scale; // never more than about 1440p
    const W = Math.max(2, Math.round(w * pr)),
      H = Math.max(2, Math.round(h * pr));
    if (this.W === W && this.H === H) return;
    this.W = W;
    this.H = H;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    for (const t of this.rts || []) t.dispose();
    const mk = (w2, h2, o = {}) => {
      const t = new THREE.WebGLRenderTarget(Math.max(1, w2 | 0), Math.max(1, h2 | 0), {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
        ...o,
      });
      this.rts.push(t);
      return t;
    };
    this.rts = [];
    this.rtS = mk(W, H, { depthBuffer: true, samples: 4 });
    this.rtS.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.rtAO = mk(W / 2, H / 2, { type: THREE.UnsignedByteType });
    this.rtAOb = mk(W / 2, H / 2, { type: THREE.UnsignedByteType });
    this.rtG = mk(W, H);
    this.rtD = mk(W, H);
    this.bl = [];
    let a = W,
      b = H;
    for (let i = 0; i < 6; i++) {
      a = (a / 2) | 0;
      b = (b / 2) | 0;
      if (a < 8 || b < 8) break;
      this.bl.push(mk(a, b));
    }
  }
  pass(mat, rt, clear = true) {
    const r = this.renderer;
    this.quad.material = mat;
    r.setRenderTarget(rt);
    r.autoClear = clear;
    r.render(this.qs, this.cam);
    r.autoClear = true;
  }
  render(scene, camera, dt, snow) {
    const r = this.renderer,
      d = this.rtS.depthTexture,
      S = (m, o) => {
        for (const k in o) {
          const u = m.uniforms[k];
          u.value && u.value.copy && o[k].copy !== undefined && !o[k].isTexture ? u.value.copy(o[k]) : (u.value = o[k]);
        }
      };
    r.info.reset();
    r.setRenderTarget(this.rtS);
    r.setClearColor(0, 1);
    r.render(scene, camera);
    const hw = this.rtAO,
      nf = new THREE.Vector2(camera.near, camera.far);
    S(this.ao, { tDepth: d, uProj: camera.projectionMatrix, uInv: camera.projectionMatrixInverse });
    this.ao.uniforms.uRes.value.set(hw.width, hw.height);
    this.pass(this.ao, this.rtAO);
    S(this.aob, { tAO: this.rtAO.texture, tDepth: d, uNF: nf });
    this.aob.uniforms.uRes.value.set(hw.width, hw.height);
    this.pass(this.aob, this.rtAOb);
    S(this.dof, { tCol: this.rtS.texture, tDepth: d, uNF: nf });
    this.dof.uniforms.uRes.value.set(this.W, this.H);
    this.pass(this.dof, this.rtD);
    S(this.glass, { tScene: this.rtD.texture, tDepth: d, tAO: this.rtAOb.texture, uInv: camera.projectionMatrixInverse, uCamW: camera.matrixWorld });
    this.glass.uniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld);
    this.pass(this.glass, this.rtG);
    if (snow) {
      const m = snow.mat.uniforms;
      m.tDepth.value = d;
      m.uRes.value.set(this.W, this.H);
      snow.m.matrixWorld.copy(snow.parent.matrixWorld);
      r.setRenderTarget(this.rtG);
      r.autoClear = false;
      r.render(snow.scene, camera);
      r.autoClear = true;
    }
    let src = this.rtG;
    for (let i = 0; i < this.bl.length; i++) {
      this.down.uniforms.tCol.value = src.texture;
      this.down.uniforms.uPx.value.set(0.5 / this.bl[i].width, 0.5 / this.bl[i].height);
      this.down.uniforms.uFirst.value = i ? 0 : 1;
      this.pass(this.down, this.bl[i]);
      src = this.bl[i];
    }
    for (let i = this.bl.length - 1; i > 0; i--) {
      this.up.uniforms.tCol.value = this.bl[i].texture;
      this.up.uniforms.uPx.value.set(1 / this.bl[i].width, 1 / this.bl[i].height);
      this.up.uniforms.uAmt.value = 0.82;
      this.pass(this.up, this.bl[i - 1], false);
    }
    this.final.uniforms.tCol.value = this.rtG.texture;
    this.final.uniforms.tBloom.value = this.bl[0].texture;
    this.pass(this.final, null);
    // keep it fluid on slow machines, sharp on fast ones
    this.ms += (dt - this.ms) * 0.08;
    if (dt > 0.021) this.slow++;
    else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow > 36 && this.scale > 0.46) {
      this.scale = Math.max(0.45, this.scale * Math.min(0.9, Math.max(0.62, Math.sqrt(0.0165 / this.ms))));
      this.slow = 0;
      this.setSize();
    }
  }
}
