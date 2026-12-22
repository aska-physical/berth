// The sea and the basin. One mesh, one shader, plus one instanced layer for the
// long streaks lamps leave on the water at night.
//
// Three things decide how it looks at any point:
//   the swell      waves.js, the same function boats ride on
//   the ripples    a small tiling slope map, sampled at a few sizes and speeds
//   what is near   distance to the breakwater, the quay and the natural shore
// Ripples too small to see at a distance are not thrown away: their steepness is
// carried on as roughness, which is what stretches reflections and widens the
// sun's path the way real water does.

import * as THREE from '../../vendor/three.bundle.min.js';
import { FIELD, WAVES_GLSL } from './waves.js';
import { SKY_GLSL, makeBareCoast, makeCoast, makeNoise, makeSkyUniforms } from './sky.js';
import { rng } from './materials.js';

/* -------------------------------------------------------------- textures */

/** Tiling ripple slopes in r, g and height in b, summed from whole waves so the tile has no seam. */
function makeRipples(size = 256, count = 72) {
  const r = rng(91);
  const sx = new Float32Array(size * size), sz = new Float32Array(size * size), h = new Float32Array(size * size);
  for (let n = 0; n < count; n++) {
    const k = 2 * Math.pow(19, r()); // 2 to 38 waves across the tile
    const a = 0.9 + (r() + r() + r() - 1.5) * 1.75; // mostly one wind, well spread
    const kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)), kk = Math.hypot(kx, kz);
    if (!kk) continue;
    const slope = Math.pow(kk / 8, -0.22), ph = r() * Math.PI * 2, w = (2 * Math.PI) / size;
    const dc = Math.cos(w * kx), ds = Math.sin(w * kx);
    for (let j = 0; j < size; j++) {
      let c = Math.cos(w * kz * j + ph), s = Math.sin(w * kz * j + ph);
      for (let i = 0; i < size; i++) {
        const q = j * size + i;
        sx[q] += c * slope * (kx / kk); sz[q] += c * slope * (kz / kk); h[q] += (s * slope) / kk;
        const c2 = c * dc - s * ds; s = s * dc + c * ds; c = c2;
      }
    }
  }
  const rms = (a) => Math.sqrt(a.reduce((t, v) => t + v * v, 0) / a.length);
  const ks = 1 / Math.hypot(rms(sx), rms(sz)), kh = 1 / rms(h);
  const data = new Uint8Array(size * size * 4);
  const put = (v) => Math.max(0, Math.min(255, Math.round((v / 6 + 0.5) * 255))); // ±3 deviations
  for (let q = 0; q < size * size; q++) { data[q * 4] = put(sx[q] * ks * 1.4142); data[q * 4 + 1] = put(sz[q] * ks * 1.4142); data[q * 4 + 2] = put(h[q] * kh); data[q * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const half = (data, w, h, format, wrap) => {
  const t = new THREE.DataTexture(Uint16Array.from(data, (v) => THREE.DataUtils.toHalfFloat(v)), w, h, format, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = wrap || THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
};

/** The shelter field again, twice as fine and sampled where the shader will read it,
 *  so the surface sits exactly where ctx.wave() tells boats it is. Half floats, because
 *  phones that cannot filter 32-bit textures would otherwise read zero. */
function shelterTexture(shelter) {
  const n = FIELD.n * 2, d = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = shelter.at(FIELD.x0 + ((i + 0.5) / n) * (FIELD.x1 - FIELD.x0), FIELD.z0 + ((j + 0.5) / n) * (FIELD.z1 - FIELD.z0));
  return half(d, n, n, THREE.RedFormat);
}

/** Feet to the centre line of the nearest breakwater arm. */
const NEAR = { x0: -420, z0: -120, x1: 1240, z1: 1240, n: 256 };
function breakwaterDistance(layout) {
  const { main, spur } = layout.breakwater, n = NEAR.n, d = new Float32Array(n * n);
  const segs = [main, spur].flatMap((pts) => { const q = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1); return q.slice(1).map((b, i) => [q[i].x, q[i].z, b.x - q[i].x, b.z - q[i].z]); });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = NEAR.x0 + ((i + 0.5) / n) * (NEAR.x1 - NEAR.x0), z = NEAR.z0 + ((j + 0.5) / n) * (NEAR.z1 - NEAR.z0);
    let best = 1e12;
    for (const [ax, az, bx, bz] of segs) {
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      best = Math.min(best, (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2);
    }
    d[j * n + i] = Math.sqrt(best);
  }
  return half(d, n, n, THREE.RedFormat);
}

const SHORE = { x0: -9200, x1: 10200, n: 1024 };
/** Where the shore runs and how it slopes, with the quay (r, g) and before it (b, a). */
function shoreTexture(...coasts) {
  const d = new Float32Array(SHORE.n * 4);
  coasts.forEach((coast, k) => { for (let i = 0; i < SHORE.n; i++) { const x = SHORE.x0 + ((i + 0.5) / SHORE.n) * (SHORE.x1 - SHORE.x0), q = i * 4 + k * 2; d[q] = coast(x); d[q + 1] = (coast(x + 6) - coast(x - 6)) / 12; } });
  return half(d, SHORE.n, 1, THREE.RGBAFormat);
}

/* ------------------------------------------------------------------ mesh */

/** Lines close together from a to b and ever wider beyond, out to ±reach. */
function lines(a0, a1, b0, b1, fine, medium, reach0, reach1, growth) {
  const out = [];
  for (let v = b0, n = Math.ceil((b1 - b0) / fine), i = 0; i <= n; i++) out.push(v + ((b1 - b0) * i) / n);
  const fan = (from, to, end, dir) => { let s = fine, v = from; const q = []; while ((end - v) * dir > 1) { s = (to - v) * dir > 0 ? Math.min(s * 1.12, medium) : s * growth; v += s * dir; q.push((v - end) * dir > 0 ? end : v); } return q; };
  return [...fan(b0, a0, reach0, -1).reverse(), ...out, ...fan(b1, a1, reach1, 1)];
}

function buildSurface(layout, high) {
  const e = layout.breakwater.entrance.mid, B = layout.bounds;
  const fine = high ? 8 : 14, medium = high ? 15 : 30;
  const xs = lines(FIELD.x0, FIELD.x1, B.x0 - 30, Math.max(B.x1, e.x) + 40, fine, medium, -12000, 12500, high ? 1.16 : 1.3);
  const zs = lines(-200, FIELD.z1, -12, B.z1 + 40, fine, medium, -1500, 12500, high ? 1.16 : 1.3);
  const nx = xs.length, nz = zs.length, P = new Float32Array(nx * nz * 3), I = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = (j * nx + i) * 3; P[q] = xs[i]; P[q + 2] = zs[j]; }
  // Nothing under the marina's own ground: no triangles behind the quay line.
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (zs[j + 1] < -2 && xs[i] >= B.x0 && xs[i + 1] <= B.x1) continue;
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(I);
  return g;
}

/* --------------------------------------------------------------- shaders */

const f1 = (v) => v.toFixed(3);

// Swell plus ripples, shared by the surface and the lamp streaks.
const SURFACE_GLSL = /* glsl */ `
uniform sampler2D uRipple; uniform vec2 uLandX; uniform float uCalm;
// The displaced swell stops where the mesh gets too coarse to carry it.
float swellReach(vec2 p){ vec2 c=vec2(${f1((FIELD.x0 + FIELD.x1) / 2)},${f1((FIELD.z0 + FIELD.z1) / 2)}), h=vec2(${f1((FIELD.x1 - FIELD.x0) / 2)},${f1((FIELD.z1 - FIELD.z0) / 2)}); vec2 o=max(abs(p-c)-h,0.); return 1.-smoothstep(0.,260.,length(o)); }
// 0 in the harbour, 1 at sea. There is no harbour until the breakwater stands.
float openSea(vec2 p){ float s=smoothstep(.08,.85,berthShelter(p)); s=max(s,smoothstep(0.,90.,max(uLandX.x-p.x,p.x-uLandX.y))); return mix(1.,s,uCalm); }
vec2 tileSlope(vec2 uv){ return (texture2D(uRipple,uv).rg-.5)*6.*.7071; }
float lost(float foot, float len){ return smoothstep(len*.10,len*.75,foot); }
// Ripple slopes you can see at this distance; rough returns the variance of the ones you cannot.
vec2 ripples(vec2 p, float foot, float sea, float gust, out float rough){
  float k=mix(.021,.095,sea)*(1.+uStorm*mix(.9,1.1,sea))*gust, t=uTime;
  float a1=k*.62, a2=k*.66, a3=k*mix(.30,.75,sea);
  mat2 r=mat2(.83,.56,-.56,.83);
  vec2 s=tileSlope(p/13.+vec2(.034,.021)*t)*a1*.75;
  s+=tileSlope(r*p/47.+vec2(-.011,.019)*t)*a2*.75;
  s+=tileSlope(mat2(.31,.95,-.95,.31)*p/137.+vec2(.007,-.0055)*t)*a3*.72; // two sizes, two angles: no visible repeat
  s+=tileSlope(mat2(.74,-.67,.67,.74)*p/227.+vec2(-.0035,.005)*t)*a3*.72;
#ifdef FINE
  s+=tileSlope(r*p/17.7-vec2(.026,.017)*t)*a1*.75;
  s+=tileSlope(p/63.+vec2(.010,.0125)*t)*a2*.75;
  s+=tileSlope(r*p/4.1+vec2(.05,-.034)*t)*(a1*.5+.004)*(1.-lost(foot,.5)); // the skin of the water, for people standing over it
#endif
  float l1=lost(foot,1.9), l2=lost(foot,6.5), l3=lost(foot,24.);
  rough=a1*a1*l1+a2*a2*l2+a3*a3*l3;
  return s;
}`;

const waterVert = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
uniform float uWaterY; uniform mat4 uMirror; varying vec3 vW; varying vec4 vM; varying float vH;
${WAVES_GLSL}
${SURFACE_GLSL}
void main(){
  vec2 p=position.xz; float h=berthWave(p).x*swellReach(p);
  vec4 worldPosition=vec4(p.x,uWaterY+h,p.y,1.);
  vec3 transformedNormal=vec3(0.,1.,0.);
  vW=worldPosition.xyz; vH=h; vM=uMirror*vec4(p.x,uWaterY,p.y,1.);
  vec4 mvPosition=viewMatrix*worldPosition; gl_Position=projectionMatrix*mvPosition;
  #include <shadowmap_vertex>
}`;

const waterFrag = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D uNoise,uWall,uShore,uRefl; uniform float uWaterY,uReflOn,uFocal,uAspect,uNight,uBare; uniform vec3 uSkyLight,uSunLight,uFoamTint;
varying vec3 vW; varying vec4 vM; varying float vH;
${WAVES_GLSL}
${SURFACE_GLSL}
${SKY_GLSL}
// Light scattered to the eye by facets tilted just right (Cox and Munk's glitter).
vec3 glitter(vec3 L, vec3 colour, vec3 V, vec2 s, float var){
  vec3 H=normalize(L+V); if(H.y<.05||L.y<-.03) return vec3(0.);
  vec2 q=-H.xz/H.y-s; float p=exp(-dot(q,q)/(2.*var))/(6.2832*var);
  float f=.02+.98*pow(1.-max(dot(H,V),0.),5.);
  return colour*min(p*f/(4.*max(V.y,.06)*H.y*H.y*H.y*H.y),2.6);
}
void main(){
  vec2 p=vW.xz;
  if(p.y<-2.&&p.x>uLandX.x&&p.x<uLandX.y) discard;
  vec4 line=texture2D(uShore,vec2((p.x-(${f1(SHORE.x0)}))/${f1(SHORE.x1 - SHORE.x0)},.5)); vec2 shoreAt=mix(line.rg,line.ba,uBare);
  float natural=max(uBare,smoothstep(0.,14.,max(uLandX.x-p.x,p.x-uLandX.y)));
  float dShore=(p.y-shoreAt.x)/sqrt(1.+shoreAt.y*shoreAt.y)+uWaterY*7.7*natural+5.4*uBare; // the beach dries as the tide falls; the one before the quay lies a little lower
  if(dShore<-16.) discard; // never let the sea show through low ground behind a beach
  vec3 toP=vW-cameraPosition; float dist=length(toP); vec3 V=-toP/dist;
  float foot=max(length(dFdx(p)),length(dFdy(p)));
  float sea=openSea(p);
  mat2 turn=mat2(.87,.49,-.49,.87); // detail textures lie off the grid, so no tile lines show

  // breeze lies on harbour water in patches: dark ruffled ones, bright still ones
  float g1=texture2D(uNoise,p/760.+vec2(.0021,-.0013)*uTime).r, g2=texture2D(uNoise,p/230.+vec2(.004,.003)*uTime).g;
  float gust=mix(mix(.35,1.55,smoothstep(.34,.68,g1*.65+g2*.35)),mix(.8,1.2,g1),sea);
  float rough; vec2 rip=ripples(p,foot,sea,gust,rough);
  // Four sine waves seen from the air read as a weave. Further off, where nothing
  // floats to give it away, bend their crests and let them come in groups.
  vec2 bend=(texture2D(uNoise,p/520.).rg+texture2D(uNoise,p/190.).gb*.5-.75)*230.*smoothstep(120.,700.,dist)*sea;
  vec3 w=berthWave(p+bend)*swellReach(p)*mix(1.,.25+smoothstep(.36,.66,texture2D(uNoise,p/610.-vec2(.0021,.0052)*uTime).b)*1.1,sea); float far=lost(foot,30.);
  vec2 s=rip+w.yz*(1.-far); float swellVar=dot(w.yz,w.yz)*far;
  float var=rough+swellVar+.00022; float sig=sqrt(var);
  vec3 N=normalize(vec3(-s.x,1.,-s.y));
  float nv=max(dot(N,V),.015);
  float F=.02+.98*pow(1.-nv,5.*exp(-2.69*sig))/(1.+22.7*pow(sig,1.5));

  F=mix(min(F*1.3+.025,1.),F,sea); // still water shows a little more of its reflections than physics allows

  /* what it mirrors */
  vec3 R=reflect(-V,N); R.y=abs(R.y)+sig*1.1; R=normalize(R);
  vec3 mirror=berthSky(R);
  if(uReflOn>.5){
    vec2 vh=toP.xz/max(length(toP.xz),1e-3); float along=dot(s,vh), across=dot(s,vec2(-vh.y,vh.x));
    float reach=uFocal*2.*(90./(90.+dist)), sinE=max(V.y,.05);
    vec2 uv=vM.xy/vM.w+vec2(-across*sinE/uAspect,along)*reach;
    float smear=sig*reach*1.25+.0012, lod=clamp(log2(smear*160.),0.,3.);
    vec3 acc=vec3(0.); float tw=0.;
    // Taken up and down only: water smears a reflection towards you, not sideways.
    for(int i=0;i<TAPS;i++){
      float a=(float(i)+.5)/float(TAPS)*2.6-.9; vec3 c=texture2D(uRefl,clamp(uv+vec2(0.,a*smear),.001,.999),lod*.6).rgb;
      float k=exp(-a*a*.8)*(1.+dot(c,vec3(.3))*uNight*4.); acc+=c*k; tw+=k; // lights win at night, as they do to the eye
    }
    mirror=mix(acc/tw,mirror,sea*mix(.25,.6,smoothstep(150.,1600.,dist)));
  }

  /* what lies in it */
  vec2 wallUv=(p-vec2(${f1(NEAR.x0)},${f1(NEAR.z0)}))/vec2(${f1(NEAR.x1 - NEAR.x0)},${f1(NEAR.z1 - NEAR.z0)});
  float dWall=texture2D(uWall,clamp(wallUv,.002,.998)).r-uToe.x-(uToe.y-uWaterY)*uToe.z-2.6; // rocks stand a little proud of the design slope
  float shadow=mix(1.,getShadowMask(),.85);
  vec3 light=uSkyLight+uSunLight*shadow;
  vec3 basin=mix(vec3(.019,.082,.075),vec3(.014,.063,.060),g2), deep=mix(vec3(.012,.050,.060),vec3(.015,.060,.067),g1);
  vec3 body=mix(basin,deep,sea);
  body+=vec3(.030,.105,.080)*exp(-max(dShore,0.)/mix(26.,70.,natural))*natural+vec3(.10,.115,.075)*exp(-max(dShore,0.)/13.)*natural;
  body+=vec3(.012,.040,.034)*exp(-max(dWall,0.)/16.);
  body+=vec3(.010,.075,.066)*clamp(vH*.35+.12,0.,1.)*sea*uStorm; // light through the back of a crest
  vec3 c=mix(body*light,mirror,clamp(F,0.,1.));

  /* sun and moon on it */
  // Glints too far off to resolve still come and go. Far out they are picked by
  // direction from the eye, which keeps every glint a few pixels wide.
  float gv=var+.00045; vec2 gp=vec2(atan(toP.x,toP.z)/.13,V.y/.036)+uTime*vec2(.013,.031);
  float glint=smoothstep(.47,.72,texture2D(uRipple,gp).b*.6+texture2D(uRipple,gp.yx*vec2(.41,1.7)-uTime*.021).b*.4);
  c+=(glitter(uSunDir,uSunCol,V,s,gv)*.62+glitter(uMoonDir,uMoonCol,V,s,gv*1.6)*.42)*mix(1.,shadow,step(.02,uSunDir.y+uNight))*mix(1.,glint*2.5+.15,.9*lost(foot,3.5));

  /* white water */
    float fn=texture2D(uNoise,turn*p/43.+rip*2.+uTime*.003).b*.6+texture2D(uNoise,p.yx/17.-uTime*.004).b*.4;
  float surge=.5+.5*sin(uTime*.9+g2*14.+p.x*.02);
  float wash=mix(1.1,3.2+4.*uStorm+surge*2.2,sea);
  float foam=smoothstep(wash,wash*.1,dWall+(fn-.5)*wash*1.8)*mix(.38,.85,sea)*smoothstep(-15.,-6.,dWall);
  float lap=mix(.9,3.4+8.*uStorm+surge*2.8,natural)*(1.+1.4*uBare); // an open beach takes the whole sea
  foam=max(foam,smoothstep(lap,lap*.15,abs(dShore-lap*.35)+(fn-.44)*lap*3.2)*mix(.30,.72,natural));
  // a second, thinner line where the last wave is dying
  foam=max(foam,natural*.45*smoothstep(.16,.0,abs(fract(dShore/26.-uTime*.05+g2*1.2)-.5))*smoothstep(44.,8.,dShore)*smoothstep(.42,.66,fn));
  float cap=smoothstep(.28,1.,uStorm)*sea;
  if(cap>.001){ // crests that tip over, trailing torn streaks downwind
    float crest=smoothstep(-.4,2.6,vH), field=texture2D(uNoise,turn*p/370.+vec2(.004,.010)*uTime).g, torn=texture2D(uNoise,turn*p/vec2(150.,54.)+vec2(.005,.020)*uTime).b;
    foam=max(foam,cap*smoothstep(.60,.86,field*.52+crest*.36+(torn-.5)*.62+(fn-.5)*.3+.06)*.85);
    foam=max(foam,cap*.32*smoothstep(.54,.74,torn*.7+field*.42)); }
  c=mix(c,uFoamTint*light,clamp(foam*(.55+.75*fn),0.,.92));

  gl_FragColor=vec4(berthAir(c,toP,dist),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('uniform sampler2D uNoise', 'uniform vec3 uToe; uniform sampler2D uNoise');

// One narrow strip per lamp, laid on the water from under the lamp towards the
// eye, just wide enough to hold every ripple that could throw its light at you.
const streakVert = /* glsl */ `
attribute vec3 iPos; attribute vec3 iColor; attribute vec3 iData; // floats?, phase, size
uniform float uWaterY; uniform vec3 uPhase; varying vec3 vW; varying vec3 vL; varying vec3 vC; varying float vR1;
#include <common>
${WAVES_GLSL}
${SURFACE_GLSL}
void main(){
  float built=iData.y<1.5?uPhase.x:(iData.y<2.5?uPhase.y:uPhase.z);
  vec3 L=iPos; L.y+=iData.x*uWaterY; float hl=L.y-uWaterY, hc=cameraPosition.y-uWaterY;
  vec2 to=cameraPosition.xz-L.xz; float D=max(length(to),1.); vec2 dir=to/D;
  vC=iColor*smoothstep(.6,1.,built)*(.5+iData.z*.07); vL=L;
  float tau=.24;
  float s0=hl/tan(min(1.5,tau+atan(hc,D))), s1=D-hc/tan(min(1.5,tau+atan(hl,D))), sm=D*hl/(hl+hc);
  s0=min(s0,sm*.8); s1=max(s1,mix(sm,D,.15));
  float s=mix(s0,s1,position.y);
  float r1=length(vec2(s,hl)), r2=length(vec2(D-s,hc));
  float hw=tau*.62*(hl/r1+hc/r2)/(1./r1+1./r2)+r2*.0012;
  vec2 p=L.xz+dir*s+vec2(-dir.y,dir.x)*position.x*hw; vR1=r1;
  vW=vec3(p.x,uWaterY+berthWave(p).x+.05,p.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
  if(hl<.3||hc<.3||built<.6) gl_Position=vec4(2.,2.,2.,1.);
}`;
const streakFrag = /* glsl */ `
#include <common>
uniform float uNight; varying vec3 vW; varying vec3 vL; varying vec3 vC; varying float vR1;
${WAVES_GLSL}
${SURFACE_GLSL}
void main(){
  if(vW.z<-1.&&vW.x>uLandX.x&&vW.x<uLandX.y) discard;
  vec3 V=cameraPosition-vW; float d=length(V); V/=d; vec3 L=normalize(vL-vW), H=normalize(L+V);
  vec2 p=vW.xz; float foot=max(length(dFdx(p)),length(dFdy(p))), rough;
  vec2 s=ripples(p,foot,openSea(p),1.,rough); float var=rough+.0009;
  vec2 q=-H.xz/H.y-s; float P=exp(-dot(q,q)/(2.*var))/(6.2832*var);
  float f=.03+.97*pow(1.-max(dot(H,V),0.),5.);
  float e=P*f/(max(V.y,.05)*(pow(vR1,1.45)+60.))*.6; // falls off slower than nature: far lamps should still reach you
  vec3 c=vC*(1.-exp(-e))*GAIN*uNight*(.35+.65*uNight); if(max(c.r,c.b)<.002) discard;
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ---------------------------------------------------------------- module */

export async function create(ctx) {
  const { scene, layout, live, high, env } = ctx;
  const sky = env.uniforms || makeSkyUniforms(); // the harness may run without a sky
  if (!sky.uNoise.value) sky.uNoise.value = makeNoise();
  const { bounds: B, breakwater: bw } = layout;

  const own = {
    uShelter: { value: shelterTexture(ctx.shelter) }, uTime: { value: 0 }, uStorm: { value: live.storm }, uWaterY: { value: ctx.waterY() }, uNight: { value: 0 },
    uRipple: { value: makeRipples() }, uWall: { value: breakwaterDistance(layout) }, uShore: { value: null },
    uLandX: { value: new THREE.Vector2(B.x0, B.x1) }, uCalm: { value: 1 }, uBare: { value: 0 },
    uToe: { value: new THREE.Vector3(bw.crestWidth / 2, bw.crest, bw.slope) }, // where the rock slope meets the water, at any tide
    uRefl: { value: null }, uReflOn: { value: 0 }, uMirror: { value: new THREE.Matrix4() }, uFocal: { value: 1 }, uAspect: { value: 1.6 },
    uNoise: { value: null },
    uSkyLight: { value: new THREE.Color(0.8, 0.9, 1) }, uSunLight: { value: new THREE.Color(1, 1, 1) }, uFoamTint: { value: new THREE.Color(0.52, 0.55, 0.54) },
  };
  // The sky's noise again, this time with mip maps so foam does not sparkle at a distance.
  own.uNoise.value = sky.uNoise.value.clone();
  Object.assign(own.uNoise.value, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, needsUpdate: true });
  const defines = high ? { FINE: 1, TAPS: 9, GAIN: '1.15' } : { TAPS: 5, GAIN: '.75' };
  const mat = new THREE.ShaderMaterial({ vertexShader: waterVert, fragmentShader: waterFrag, lights: true, defines, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...sky, ...own } });
  const surface = new THREE.Mesh(buildSurface(layout, high), mat);
  surface.name = 'water'; surface.frustumCulled = false; surface.receiveShadow = true;
  surface.renderOrder = 900; // after everything solid, so hidden water is never shaded
  scene.add(surface);

  /* lamp streaks: built once every module has placed its lamps */
  const strip = new THREE.PlaneGeometry(2, 1, 2, 14); strip.translate(0, 0.5, 0);
  let streaks = null, counted = -1;
  function buildStreaks() {
    counted = ctx.lamps.list.length;
    if (streaks) { scene.remove(streaks); streaks.geometry.dispose(); streaks.material.dispose(); streaks = null; }
    // Only lamps with water in front of them; the rest could never show.
    const list = ctx.lamps.list.filter((l) => l.z > -70 && l.x > B.x0 - 200 && l.x < B.x1 + 300);
    if (!list.length) return;
    const g = new THREE.InstancedBufferGeometry(); g.index = strip.index; g.setAttribute('position', strip.attributes.position);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.x, l.y, l.z])), 3));
    g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.c.r, l.c.g, l.c.b])), 3));
    g.setAttribute('iData', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.float, l.phase, l.size])), 3));
    g.instanceCount = list.length;
    streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: streakVert, fragmentShader: streakFrag, defines, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, uniforms: { ...own, uPhase: ctx.lamps.uniforms.uPhase } }));
    streaks.name = 'lamp-streaks'; streaks.frustumCulled = false; streaks.renderOrder = 10;
    scene.add(streaks);
  }

  /* planar reflection: the scene again from a camera mirrored below the water */
  let reflect = high, rt = null, hidden = [], hiddenAge = 1e9;
  const eye = new THREE.PerspectiveCamera(); eye.matrixAutoUpdate = false; eye.matrixWorldAutoUpdate = false;
  const flip = new THREE.Matrix4().makeScale(1, -1, 1), over = new THREE.Matrix4(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), size = new THREE.Vector2(), up = new THREE.Vector3(0, 1, 0), pt = new THREE.Vector3();

  const view = new THREE.Frustum(), far = 1e5; // where water can be: seaward of the quay, and off the beaches either side
  const wet = [[-far, -2, far, far], [-far, -900, B.x0, 0], [B.x1, -900, far, 0]].map(([x0, z0, x1, z1]) => new THREE.Box3(new THREE.Vector3(x0, -8, z0), new THREE.Vector3(x1, 3, z1)));

  function mirrorPass(r, s, cam) {
    const y = ctx.waterY();
    own.uReflOn.value = 0;
    if (!reflect || cam.matrixWorld.elements[13] < y + 0.3) return;
    // No water in view, no reflection: someone looking inland should not pay for it.
    view.setFromProjectionMatrix(over.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (!wet.some((b) => view.intersectsBox(b))) return;
    r.getDrawingBufferSize(size);
    const w = Math.max(2, size.x >> 1), h = Math.max(2, size.y >> 1);
    // Eight bits, sRGB-encoded: smooth in the dark, and capped at white, so one
    // blazing highlight on a wet rock cannot smear into a flare across the basin.
    if (!rt) rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, samples: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);

    // Mirror the camera in the water, then turn it the right way up again.
    over.makeTranslation(0, 2 * y, 0).multiply(flip);
    eye.matrixWorld.multiplyMatrices(over, cam.matrixWorld).multiply(flip);
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.projectionMatrix.copy(cam.projectionMatrix); eye.near = cam.near; eye.far = cam.far; eye.fov = cam.fov; eye.aspect = cam.aspect;
    own.uMirror.value.multiplyMatrices(bias, eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    own.uFocal.value = cam.projectionMatrix.elements[5] * 0.5; own.uAspect.value = cam.aspect;

    // Tilt the near plane onto the water so nothing below it is drawn. A little
    // slack keeps ripples from finding a gap along each waterline.
    plane.setFromNormalAndCoplanarPoint(up, pt.set(0, y - 0.35, 0)).applyMatrix4(eye.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = eye.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

    if (++hiddenAge > 90) { hiddenAge = 0; hidden = []; s.traverse((o) => { if (o.userData.noReflect) hidden.push(o); }); }
    const off = [surface, streaks, ...hidden].filter((o) => o && o.visible);
    off.forEach((o) => (o.visible = false));
    const shadows = r.shadowMap.needsUpdate, ready = !env.shadowReady || env.shadowReady();
    if (ready) r.shadowMap.needsUpdate = false; // leave shadows to the main pass, where everything is visible
    // The sun's own image is drawn as glitter instead, and stars are too faint to survive a ripple.
    const disc = sky.uDisc.value, stars = sky.uStars.value; sky.uDisc.value = sky.uStars.value = 0;
    const was = r.getRenderTarget();
    r.setRenderTarget(rt); r.clear(); r.render(s, eye); r.setRenderTarget(was);
    sky.uDisc.value = disc; sky.uStars.value = stars;
    r.shadowMap.needsUpdate = shadows;
    off.forEach((o) => (o.visible = true));
    own.uRefl.value = rt.texture; own.uReflOn.value = 1;
  }
  const tone = new THREE.Color();

  return {
    surface, uniforms: own,
    /** Planar reflections on or off. Off falls back to reflecting the sky alone. */
    setReflections(on) { reflect = !!on; if (!on && rt) { rt.dispose(); rt = null; own.uRefl.value = null; } },
    get reflections() { return reflect; },
    update(dt, t) {
      own.uTime.value = t; own.uStorm.value = live.storm; own.uWaterY.value = ctx.waterY(); own.uNight.value = live.night;
      const k = Math.max(0, Math.min(1, (live.k[0] - 0.25) / 0.6)); own.uCalm.value = k * k * (3 - 2 * k);
      own.uBare.value = 1 - THREE.MathUtils.smoothstep(live.k[0], 0.05, 0.45); // no quay yet: surf along the whole beach
      own.uToe.value.y = bw.crest + ctx.land[1].position.y; // foam follows the breakwater up while it is being built
      if (env.lightColor) {
        // Light that enters the water and comes back: some from the sky, some from the sun.
        // Sunlight loses most of its colour on the way, or evening water turns bottle green.
        const L = env.lightColor, grey = L.r * 0.3 + L.g * 0.5 + L.b * 0.2;
        own.uSkyLight.value.copy(env.ambient).multiplyScalar(1.9 + 3.6 * live.night);
        own.uSunLight.value.copy(L).lerp(tone.setRGB(grey * 0.92, grey * 0.98, grey * 1.1), 0.7).multiplyScalar(0.55 * Math.max(env.lightDir.y, 0) + 0.05);
      }
      if (!own.uShore.value) { const coast = env.coast || makeCoast(layout); own.uShore.value = shoreTexture(coast, env.bareCoast || makeBareCoast(layout, coast)); } // the land is only complete by now
      if (ctx.lamps.list.length !== counted) buildStreaks();
      if (streaks) streaks.visible = live.night > 0.03;
    },
    beforeRender(r, s, c) { c.updateMatrixWorld(); mirrorPass(r, s, c); }, // updateMatrixWorld also refreshes the inverse
  };
}
