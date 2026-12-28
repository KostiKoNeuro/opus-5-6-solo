// all city materials: facades with parallax interiors, analytic road markings, water, signs
import { THREE, U, bendify, GLSL_BEND, GLSL_SKY, G } from './core.js';

const std = (o) => new THREE.MeshStandardMaterial(o);
export const M = {};

export function initMaterials(signTex, boardTex) {
  // vertex coloured geometry; aX = emissive (negative = blinking), roughness, metalness
  const solidOpt = { vPars: 'attribute vec3 aX; varying vec3 vX;', vEnd: 'vX=aX;', fPars: 'varying vec3 vX;', fRough: 'roughnessFactor=vX.y; metalnessFactor=vX.z;', fEmis: 'if(vX.x>0.) totalEmissiveRadiance+=diffuseColor.rgb*vX.x*mix(.12,1.,uNight); else if(vX.x<0.) totalEmissiveRadiance+=diffuseColor.rgb*-vX.x*step(.55,fract(uTime*.7+floor(vFlat.x*.05)*.37));' };
  M.solid = bendify(std({ vertexColors: true }), { key: 'solid', ...solidOpt });
  M.solid2 = bendify(std({ vertexColors: true, side: THREE.DoubleSide }), { key: 'solid2', ...solidOpt });
  M.plant = bendify(std({ vertexColors: true, side: THREE.DoubleSide }), { key: 'plant', ...solidOpt, vBegin: '{ float wv=max(transformed.y-1.,0.); vec3 ip=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; transformed.x+=sin(uTime*1.3+ip.x*.3+transformed.y*.5)*wv*wv*.0035; transformed.z+=cos(uTime*1.1+ip.z*.3+transformed.x)*wv*wv*.003; }' });
  // glass / additive helpers
  M.glass = bendify(std({ color: 0x9fd4e8, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }), { key: 'glass' });
  M.sign = bendify(std({ map: signTex, roughness: 0.6, metalness: 0 }), { key: 'sign', fEmis: 'totalEmissiveRadiance+=diffuseColor.rgb*diffuseColor.rgb*(.12+1.25*uNight*uNight);' });
  M.board = bendify(std({ map: boardTex, roughness: 0.7, metalness: 0 }), { key: 'board', fEmis: 'totalEmissiveRadiance+=diffuseColor.rgb*(.05+.75*uNight);' });

  // ---------------- ground: every road line, crosswalk and paver is computed from world position
  M.ground = bendify(std({ vertexColors: true, roughness: 0.9 }), {
    key: 'ground', vPars: 'attribute float aX; varying float vK;', vEnd: 'vK=aX;', fPars: `varying float vK; float LN(float d,float w,float a){ return 1.-smoothstep(w,w+a,abs(d)); }`,
    fColor: /* glsl */`
    vec2 p=vFlat.xz; float k=floor(vK+.5); float aa=(length(dFdx(p))+length(dFdy(p)))*.6+.004; float det=1.-smoothstep(.06,.5,aa); vec3 col=diffuseColor.rgb; float rg=.92; float wetK=0.;
    float n1=fbm(p*.13), n2=vn(p*2.3), n3=mix(.5,h21(floor(p*26.)),det); float mark=0.; vec3 mc=vec3(.62); float yel=0.;
    if(k<.5||k==6.||k==7.){ // asphalt
      col=vec3(.052,.053,.060)*(.72+.55*n1+.12*n2)+(n3-.5)*.014; float cr=abs(vn(p*.55+3.)-.5); col*=1.-.35*(1.-smoothstep(.0,.018+aa*.1,cr))*det*step(.45,n1);
      float pat=step(.80,h21(floor(p/vec2(7.,5.)+3.)))*step(.1,fract(p.x/7.))*step(.12,fract(p.y/5.)); col*=1.-.22*pat;
      if(k<.5){ float da=mod(p.x+450.,90.)-45., ds=mod(p.y+280.,80.)-40.; float hs=abs(p.y)<40.?9.:7.; float A=abs(da), S=abs(ds); bool inA=A<7.05&&abs(p.x)<413., inS=S<hs+.05; float along=0.;
        if(inA&&S>hs){ col*=1.-.16*LN(A-1.8,.22,.5)-.16*LN(A-3.4,.22,.5); if(S>hs+5.4){ yel=max(LN(A-.17,.055,aa),0.); mark=LN(A-4.3,.05,aa)*.8*step(.35,fract(p.y/3.)); } mark=max(mark,step(hs+1.1,S)*step(S,hs+4.1)*smoothstep(.25,.25+aa,abs(fract(da/1.1)-.5))*step(A,6.6)); mark=max(mark,step(hs+4.7,S)*step(S,hs+5.15)*step(0.,da*ds)*step(A,6.7)); }
        else if(inS&&(A>7.||abs(p.x)>413.)&&!(abs(p.x)>413.&&hs<8.)){ float W=hs>8.?1.:0.; if(W>.5) col*=1.-.14*LN(S-1.6,.22,.5)-.14*LN(S-3.1,.22,.5)-.14*LN(S-5.2,.22,.5)-.14*LN(S-6.8,.22,.5); else col*=1.-.16*LN(S-1.8,.22,.5)-.16*LN(S-3.4,.22,.5); if(A>12.4||abs(p.x)>413.){ yel=LN(S-.17,.055,aa); mark=W>.5?max(LN(S-4.25,.065,aa)*step(.56,fract(p.x/9.)),LN(S-8.3,.06,aa)):LN(S-4.3,.05,aa)*.8*step(.35,fract(p.x/3.)); } if(abs(p.x)<413.){ mark=max(mark,step(8.1,A)*step(A,11.1)*smoothstep(.25,.25+aa,abs(fract(ds/1.1)-.5))*step(S,hs-.4)); mark=max(mark,step(11.7,A)*step(A,12.15)*step(da*ds,0.)*step(S,hs-.3)); } } }
      else if(k==6.){ float S=abs(p.y); yel=LN(S-.17,.055,aa); mark=max(LN(S-4.25,.065,aa)*step(.56,fract(p.x/9.)),LN(S-7.5,.07,aa)); col*=1.-.5*LN(mod(p.x,16.)-8.,.08,aa*2.); col*=1.-.13*LN(S-1.7,.22,.5)-.13*LN(S-3.2,.22,.5)-.13*LN(S-5.4,.22,.5); }
      else { mark=LN(mod(p.x,2.9)-1.45,.05,aa)*.8*step(2.2,abs(mod(p.y,17.)-8.5)); }
      float wear=.55+.45*smoothstep(.30,.55,n1+.25*n2); mark*=wear; yel*=wear; col=mix(col,mc,mark*.85); col=mix(col,vec3(.75,.40,.04),yel*.85);
      float pud=smoothstep(.46,.60,fbm(p*.085+11.)); wetK=uWet*(.34+.66*pud)*(1.-.35*mark); rg=mix(.88,.07,wetK); col*=1.-.45*wetK;
    } else if(k==1.){ vec2 t=p/1.25; vec2 f=abs(fract(t)-.5); float g=smoothstep(.485-aa*.8,.5,max(f.x,f.y)); col*=(.80+.28*h21(floor(t))*det+.18*n1)*(1.-.38*g*det); wetK=uWet*.42*smoothstep(.35,.7,n1+.1); rg=mix(.9,.25,wetK); }
    else if(k==2.){ col*=.62+.75*n1+.32*(n2-.5)+(n3-.5)*.25; rg=.97; }
    else if(k==3.){ col*=.86+.22*n1+.07*sin(p.y*3.+n1*18.)*det+(n3-.5)*.07; rg=.96; }
    else if(k==4.){ vec2 t=p/3.; vec2 f=abs(fract(t)-.5); float g=smoothstep(.488-aa*.4,.5,max(f.x,f.y)); float ck=mod(floor(t.x)+floor(t.y),2.); col*=(.78+.26*ck+.15*n1)*(1.-.3*g); wetK=uWet*.6; rg=mix(.62,.12,wetK); }
    else { vec2 t=p/vec2(6.,6.); vec2 f=abs(fract(t)-.5); float g=smoothstep(.494-aa*.2,.5,max(f.x,f.y)); col*=(.72+.5*n1+.1*n2)*(1.-.35*g); wetK=uWet*.4*smoothstep(.4,.7,n1); rg=mix(.92,.2,wetK); }
    diffuseColor.rgb=col;`, fRough: 'roughnessFactor=rg;', fEnd: 'gl_FragColor.a=1.-wetK*.9;',
  });

  // ---------------- facades
  M.facade = bendify(std({ vertexColors: true }), {
    key: 'facade', vPars: 'attribute vec4 aX; varying vec4 vW; varying vec2 vM; varying vec3 vWN;', vEnd: 'vW=aX; vM=uv; vWN=normal;',
    fPars: `varying vec4 vW; varying vec2 vM; varying vec3 vWN;
      vec3 pal(float h){ return h<.2?vec3(.75,.22,.16):h<.4?vec3(.10,.42,.45):h<.6?vec3(.80,.55,.15):h<.8?vec3(.18,.22,.50):vec3(.62,.60,.55); }`,
    fColor: /* glsl */`
    vec2 m=vM; float W=vW.x,H=vW.y,sd=vW.z,st=floor(vW.w+.5); vec3 wall=diffuseColor.rgb; float rgh=.88,met=0.; vec3 emi=vec3(0.); vec2 fw=max(abs(dFdx(m))+abs(dFdy(m)),vec2(.001)); float fm=max(fw.x,fw.y); float fine=1.-smoothstep(.25,.9,fm); float cd=length(vBent-cameraPosition);
    float cw=1.7,fh=3.9; vec4 wn=vec4(.06,.06,.7,3.8); if(st==1.){cw=3.1;fh=3.6;wn=vec4(.5,.5,.9,2.95);} else if(st==2.){cw=2.7;fh=3.4;wn=vec4(.78,.78,.95,2.75);} else if(st==3.){cw=4.2;fh=3.3;wn=vec4(.4,.4,1.,2.65);} else if(st==4.){cw=5.;fh=9.;wn=vec4(.7,.7,5.4,7.);} else if(st==5.){cw=4.4;fh=3.2;wn=vec4(.75,.75,.12,2.5);}
    float nx=max(1.,floor(W/cw+.5)); cw=W/nx; float gf=st==4.?0.:4.6; vec2 q,id,cs; vec4 wr; float shop=0.;
    if(m.y<gf){ shop=1.; float n=max(1.,floor(W/5.2+.5)),sw=W/n; id=vec2(floor(m.x/sw),-1.); q=vec2(mod(m.x,sw),m.y); cs=vec2(sw,gf); wr=vec4(.35,sw-.35,.42,3.1); }
    else { id=vec2(floor(m.x/cw),floor((m.y-gf)/fh)); q=vec2(mod(m.x,cw),mod(m.y-gf,fh)); cs=vec2(cw,fh); wr=vec4(wn.x,cw-wn.y,wn.z,wn.w); }
    float hs=h21(id+sd*7.31), h2=h21(id*1.7+sd*3.1+9.); float has=shop>.5?1.:step(gf+(id.y+1.)*fh,H-.2); if(st==4.&&hs>.6) has=0.;
    vec2 a1=smoothstep(wr.xz-fw*.6,wr.xz+fw*.6,q), b1=1.-smoothstep(wr.yw-fw*.6,wr.yw+fw*.6,q); float win=a1.x*a1.y*b1.x*b1.y*has;
    // wall treatment
    float gr=fbm(vec2(m.x*.35+sd,m.y*.08)); float band=1.-smoothstep(.0,.05+fw.y,abs(mod(m.y-gf,fh)-.12)-.1);
    if(st==0.){ wall=mix(wall,wall*.55,band); rgh=.35; met=.55; }
    else if(st==1.){ wall*=.86+.25*gr; wall*=1.-.28*(1.-smoothstep(.02,.03+fw.x,abs(q.x-cs.x*.5+cs.x*.5)))*step(gf,m.y); wall=mix(wall,wall*1.18,band*.7); }
    else if(st==2.){ vec2 b=vec2(m.x/.42+.5*floor(mod(m.y/.14,2.)),m.y/.14); vec2 bf=abs(fract(b)-.5); float mort=step(.44,bf.x)+step(.38,bf.y); float bd=1.-smoothstep(.03,.12,fm); wall*=mix(1.,(.78+.4*h21(floor(b)))*(1.-.35*min(mort,1.)),bd)*(.82+.32*gr); float lint=smoothstep(wr.w,wr.w+.02,q.y)*step(q.y,wr.w+.32)*step(wr.x-.15,q.x)*step(q.x,wr.y+.15)*has*(1.-shop); wall=mix(wall,vec3(.52,.47,.40),lint*.85); float sil=step(wr.z-.16,q.y)*step(q.y,wr.z)*step(wr.x-.12,q.x)*step(q.x,wr.y+.12)*has*(1.-shop); wall=mix(wall,vec3(.55,.5,.43),sil*.85); }
    else if(st==3.){ wall*=.92+.14*gr; vec3 ac=pal(fract(sd*3.77)); float s1=step(fh-.42,mod(m.y-gf,fh)); wall=mix(wall,mix(vec3(.85),ac,.55),s1*.8*step(gf,m.y)); float pil=1.-smoothstep(.12,.13+fw.x,abs(q.x-cs.x*.0)); wall=mix(wall,vec3(.88,.85,.80),pil*.5*step(gf,m.y)); }
    else if(st==4.){ wall*=.80+.35*gr; wall*=mix(1.,.80+.24*sin(m.x*20.),1.-smoothstep(.04,.15,fm)); rgh=.6; met=.25; }
    else { wall*=.9+.2*gr; wall=mix(wall,wall*1.2,band); }
    wall*=mix(.52,1.,smoothstep(0.,2.8,m.y)); if(st!=0.) wall*=1.-.14*smoothstep(.45,.75,fbm(vec2(m.x*1.4+sd,m.y*.12)));
    if(shop>.5){ vec3 ac=pal(hs); wall=mix(vec3(.085,.085,.095),ac*.55,.55*step(3.2,m.y)); rgh=.55; }
    // interior mapping: a fake room behind every pane
    vec3 gl=vec3(0.); if(win>.01){ vec3 vd=unbendDir(vBent-cameraPosition,vFlat.x); vec3 N=normalize(vWN),T=vec3(N.z,0.,-N.x); vec3 r=normalize(vec3(dot(vd,T),vd.y,-dot(vd,N))); r.z=max(r.z,.02);
      float dep=shop>.5?5.5:3.4; vec3 iv=1./(abs(r)+1e-4); float tx=(r.x>0.?cs.x-q.x:q.x)*iv.x, ty=(r.y>0.?cs.y-q.y:q.y)*iv.y, tz=dep*iv.z, tm=min(tx,min(ty,tz)); vec3 hp=vec3(q,0.)+r*tm;
      vec3 rc=mix(vec3(.62,.44,.28),vec3(.42,.50,.58),h2); rc=mix(rc,pal(fract(hs*7.3)),.25); vec3 room;
      if(tm==tz){ room=rc*.9; if(shop>.5){ vec2 g=floor(hp.xy*vec2(2.6,1.9)); vec2 gf2=fract(hp.xy*vec2(2.6,1.9)); vec3 it=pal(h21(g+sd))*(.6+.8*h21(g+2.)); room=mix(room*.6,it,step(.16,gf2.y)*step(.1,gf2.x)*step(hp.y,3.)); } else { float f=step(hp.y,.75+.9*h21(vec2(floor(hp.x*1.4),sd+hs))); room=mix(room,room*.3,f); float pc=step(1.5,hp.y)*step(hp.y,2.3)*step(.35,fract(hp.x*.6+hs)); room=mix(room,pal(h2)*1.1,pc*.6*step(.5,hs)); } }
      else if(tm==ty) room=r.y>0.?rc*1.15+.12:rc*.42; else room=rc*.72;
      vec3 lp=hp-vec3(cs.x*.5,cs.y-.25,dep*.45); float lg=1.35/(1.+dot(lp,lp)*.16); if(tm==ty&&r.y>0.) lg+=2.2*step(abs(lp.x),.35)*step(abs(lp.z),.7);
      float cur=shop>.5?0.:step(.72,h21(id+sd+4.)); float bl=.55+.45*step(.3,fract(q.y*7.)); vec3 blc=mix(vec3(.75,.68,.55),pal(hs)*1.2,.25)*bl;
      room=mix(room*lg,blc*.8,cur*.85); float pr=st==0.||st==1.?.40:.50; float lit=shop>.5?step(.06,hs):step(1.-pr,fract(hs*13.7+floor(uTime*.013+h2*9.)*.37)); vec3 tint=h2<.55?vec3(1.,.70,.38):h2<.85?vec3(.85,.92,1.):h2<.93?vec3(1.,.45,.75):vec3(.45,.85,1.);
      vec3 avg=vec3(.55,.40,.24)*(shop>.5?1.3:pr); vec3 on=room*tint*lit; vec3 far=mix(tint*lit*.55,avg,smoothstep(.8,2.5,fm)); vec3 e=mix(far,on*on*1.15,fine); float nk=shop>.5?mix(.42,1.,uNight):uNight; emi=e*nk*(shop>.5?1.15:1.35)*win+room*.055*(1.-nk)*fine*win;
      float fr=0.; if(shop<.5){ fr=1.-smoothstep(.03,.035+fw.x,abs(q.x-cs.x*.5)); if(st==2.) fr=max(fr,1.-smoothstep(.03,.035+fw.y,abs(q.y-(wr.z+wr.w)*.5))); if(st==0.) fr*=0.; if(st==5.){ fr=max(fr,step(q.y,1.05)*(step(.93,q.y)+step(.72,fract(q.x*7.)))); } } else fr=max(1.-smoothstep(.035,.04+fw.x,abs(q.x-cs.x*.5)),step(2.35,q.y)*step(q.y,2.45)); fr*=fine;
      emi*=1.-fr; vec3 g0=st==0.?mix(vec3(.30,.40,.50),wall*1.1,.35):vec3(.13,.15,.17); wall=mix(wall,mix(g0,vec3(.10,.09,.085),fr),win); rgh=mix(rgh,mix(st==0.?.07:.10,.6,fr),win); met=mix(met,mix(.95,.1,fr),win); }
    diffuseColor.rgb=wall;`,
    fRough: 'roughnessFactor=rgh; metalnessFactor=met;', fNormal: '{ vec2 jt=(h22(id+sd)-.5)*(st==0.?.035:.05)*win; vec3 TT=vec3(vWN.z,0.,-vWN.x); normal=normalize(normal+mat3(viewMatrix)*(TT*jt.x+vec3(0.,jt.y,0.))); }', fEmis: 'totalEmissiveRadiance+=emi;',
  });

  // ---------------- sea
  M.sea = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: `${GLSL_BEND} uniform float uSeaZ; varying vec3 vF; varying vec3 vB; void main(){ vec4 w=modelMatrix*vec4(position,1.); w.z=clamp(w.z,uSeaZ<1000.?80.-uSeaZ:-uSeaZ,uSeaZ); vF=w.xyz; vB=bendPos(w.xyz); gl_Position=projectionMatrix*viewMatrix*vec4(vB,1.); }`,
    fragmentShader: `${GLSL_BEND} ${GLSL_SKY} uniform float uPaper; varying vec3 vF; varying vec3 vB;
    float wv(vec2 p){ return vn(p*.16+uTime*.22)*1.2+vn(p*.41-uTime*vec2(.31,.23))*.55+vn(p*1.1+uTime*.6)*.22+vn(p*2.7-uTime*.9)*.09; }
    void main(){ float ox=abs(vF.x)-560.; float edge=0.; if(ox>0.&&uPaper>0.){ float d=uPaper*3200.*uPaper; float n=fbm(vF.xz*.03)*60.; float q=ox-(1.-uPaper)*(1.-uPaper)*2600.+n; if(q>0.) discard; edge=smoothstep(-26.,0.,q); }
      vec3 vd=unbendDir(vB-cameraPosition,vF.x); float dl=length(vB-cameraPosition); vec3 v=vd/length(vd); float e=.35+dl*.012; vec2 p=vF.xz; float h0=wv(p), hx=wv(p+vec2(e,0.)), hz=wv(p+vec2(0.,e)); float amp=1./(1.+dl*.018); vec3 n=normalize(vec3((h0-hx)/e*amp*.85,1.,(h0-hz)/e*amp*.85));
      float fr=.03+.97*pow(1.-max(dot(-v,n),0.),5.); vec3 r=reflect(v,n); r.y=abs(r.y)+.02; vec3 sk=skyBase(normalize(r)); vec3 deep=mix(uZen*.30+vec3(.0,.018,.022),uZen*.55+uHor*.10+vec3(.0,.02,.02),clamp(h0*.5,0.,1.)); vec3 c=mix(deep,sk,fr); float sp=pow(max(dot(normalize(r),uSunDir),0.),180.); c+=uGlow*sp*2.2;
      float sx=max(abs(vF.x)-434.,0.), sz=max(max(vF.z-300.,-292.-vF.z),0.); float sd=length(vec2(sx,sz)); float foam=smoothstep(9.,0.,sd+sin(uTime*.8+p.x*.1+p.y*.13)*1.6+h0*2.4); c=mix(c,(uHor*.6+uZen*.5+vec3(.12)),foam*.55); c+=edge*vec3(.5,.95,1.2)*2.; if(uPaper>0.){ float m=smoothstep(-9.2,-8.8,ox)*smoothstep(.0,.6,uPaper), ln=smoothstep(.55,.35,abs(ox+12.)); vec3 pc=vec3(1.,.93,.78)*(uHor*.55+uZen*.55+vec3(.16)); c=mix(c,pc,m*.94); c=mix(c,pc,ln*.75*uPaper); } float gl=uNight*.5*smoothstep(90.,0.,sd); c+=vec3(1.,.55,.3)*gl*.05*(h0);
      vec3 vw=(vB-cameraPosition)/dl; c=mix(c,skyBase(vw),1.-exp(-dl*uFogD)); gl_FragColor=vec4(c,.80); }` });

  // ---------------- far traffic, animated entirely on the GPU
  M.ghost = bendify(std({ vertexColors: true, roughness: 0.35, metalness: 0.4 }), { key: 'ghost', vPars: 'attribute vec3 aX; varying vec3 vX; attribute vec4 aRo; attribute vec4 aR2; varying vec3 vPaint;', vNormal: '{ vec2 f=aRo.zw; vec3 n=objectNormal; objectNormal=vec3(-f.y*n.x-f.x*n.z,n.y,f.x*n.x-f.y*n.z); }',
    vBegin: `{ float s=mod(aR2.y+uTime*aR2.z,aR2.x); vec2 pp=aRo.xy+aRo.zw*s; vec2 f=aRo.zw; vec3 l=transformed; vec2 dd=abs(pp-uPlV.xz); dd.x=uBend>1e-4?min(dd.x,1120.-dd.x):dd.x; float vis=step(125.,length(dd)); l*=vis; transformed=vec3(pp.x-f.y*l.x-f.x*l.z,l.y,pp.y+f.x*l.x-f.y*l.z); float hh=aR2.w; vPaint=hh<.2?vec3(.55,.05,.04):hh<.4?vec3(.6,.6,.62):hh<.55?vec3(.05,.12,.4):hh<.7?vec3(.75,.45,.05):hh<.85?vec3(.03,.03,.04):vec3(.1,.3,.25); }`, vEnd: 'vX=aX;', uniforms: { uPlV: U.uPl }, fPars: 'varying vec3 vX; varying vec3 vPaint;', fColor: 'if(vX.x==0.&&vX.z>.3) diffuseColor.rgb=vPaint;', fEmis: 'totalEmissiveRadiance+=diffuseColor.rgb*vX.x*(.2+.8*uNight);' });
  const gp = M.ghost.onBeforeCompile; M.ghost.onBeforeCompile = (s, r) => { gp(s, r); s.vertexShader = s.vertexShader.replace('attribute vec4 aRo;', 'uniform vec3 uPlV; attribute vec4 aRo;'); };
  return M;
}
