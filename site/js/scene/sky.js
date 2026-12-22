// Sky, light, weather and the coast the marina belongs to. This file owns every
// real light in the scene (one sun-or-moon with shadows, one hemisphere), the
// fog, the exposure and the reflections environment, and publishes what it
// decided on ctx.env so the water and anything else can agree with it.
//
// How colour works here. The KEYS table below is written the way an art
// director would write it: the colour each part of the sky should have ON
// SCREEN at a given hour. fromScreen() runs the renderer's tone mapping
// backwards to find the scene light that produces it. So to change a sunset,
// change a hex value and nothing else.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR, rng } from './materials.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const rad = Math.PI / 180;

/* ------------------------------------------------------------------ keys */

// zen, mid, hor: the sky away from the sun, top to bottom.
// band, sunHor: the same two heights on the sun's side.
// lit, dark: cloud where the sun reaches it and where it does not.
// sun, sunI: colour and strength of the shadow-casting light (sun by day, moon by night).
// sky/gnd/hemi: the hemisphere fill. env: how strongly the sky lights and reflects in things.
// glow: how much light hangs in the air around the sun. exp: camera exposure.
const NIGHT = { zen: '#0a2230', mid: '#133a47', band: '#17424c', hor: '#2b5d64', sunHor: '#336668', lit: '#34616a', dark: '#12323e', sun: '#b4d9e2', sunI: 1.15, sky: '#6d99ab', gnd: '#2a444c', hemi: 0.44, env: 1, glow: 0.0, exp: 1.15 };
const KEYS = [
  { h: 0, ...NIGHT },
  { h: 4.1, ...NIGHT, sunI: 0.8 },
  { h: 5.0, zen: '#1d4757', mid: '#417079', band: '#7f9590', hor: '#8aa39d', sunHor: '#dba283', lit: '#c99a86', dark: '#456c76', sun: '#ffb27c', sunI: 0, sky: '#8fb6bd', gnd: '#4e5a55', hemi: 0.5, env: 1, glow: 0.25, exp: 1.1 },
  { h: 5.9, zen: '#37697a', mid: '#86a9a8', band: '#e3b195', hor: '#d3c5b3', sunHor: '#ffb681', lit: '#ffc9a0', dark: '#8b9b9b', sun: '#ffad6b', sunI: 1.7, sky: '#a9c7ca', gnd: '#7d6f5c', hemi: 0.4, env: 1, glow: 0.8, exp: 1.06 },
  { h: 7.2, zen: '#447f97', mid: '#9cc0c4', band: '#dccfb9', hor: '#dfdccd', sunHor: '#ffdfb0', lit: '#fff0d8', dark: '#a9b7b7', sun: '#ffd7a0', sunI: 3.0, sky: '#bcd6da', gnd: '#8f826b', hemi: 0.35, env: 1, glow: 0.6, exp: 1.0 },
  { h: 9.5, zen: '#286e94', mid: '#70abc5', band: '#97c0cc', hor: '#c4d9dc', sunHor: '#eae9da', lit: '#fffaf0', dark: '#b3c3c8', sun: '#ffeed0', sunI: 2.75, sky: '#c4dde4', gnd: '#94886f', hemi: 0.24, env: 0.68, glow: 0.35, exp: 0.98 },
  { h: 12.5, zen: '#1f6690', mid: '#62a2c3', band: '#74aeca', hor: '#bcd7df', sunHor: '#cfe2e3', lit: '#ffffff', dark: '#b7c8cf', sun: '#fff5e2', sunI: 2.7, sky: '#c6e0e8', gnd: '#968a72', hemi: 0.22, env: 0.6, glow: 0.3, exp: 0.96 },
  { h: 15.5, zen: '#286e92', mid: '#72abc1', band: '#9ec4cb', hor: '#c8dada', sunHor: '#efead6', lit: '#fffaf0', dark: '#b1c1c5', sun: '#ffecc9', sunI: 2.9, sky: '#c4dde2', gnd: '#94886f', hemi: 0.24, env: 0.7, glow: 0.4, exp: 0.98 },
  { h: 17.4, zen: '#3b7b93', mid: '#8fbabf', band: '#dcccae', hor: '#dcd9c8', sunHor: '#ffdda3', lit: '#ffeccb', dark: '#a7b3b0', sun: '#ffd295', sunI: 3.5, sky: '#b9d3d6', gnd: '#91816a', hemi: 0.34, env: 1, glow: 0.7, exp: 1.0 },
  { h: 18.7, zen: '#336c7e', mid: '#8bafab', band: '#f0b392', hor: '#dccab2', sunHor: '#ffbc7c', lit: '#ffcfa2', dark: '#748b8e', sun: '#ffb068', sunI: 3.5, sky: '#a6c5c9', gnd: '#8a7058', hemi: 0.36, env: 1.05, glow: 1.0, exp: 1.04 },
  { h: 19.2, zen: '#285c6d', mid: '#6f9896', band: '#e5a07f', hor: '#bfb29f', sunHor: '#ff9f63', lit: '#ffb48c', dark: '#587579', sun: '#ff9250', sunI: 1.5, sky: '#92b5bb', gnd: '#6d5f50', hemi: 0.42, env: 1.05, glow: 0.9, exp: 1.08 },
  { h: 19.75, zen: '#1c4a5a', mid: '#437079', band: '#a78a7f', hor: '#85978f', sunHor: '#e48f62', lit: '#d4866c', dark: '#446670', sun: '#ff8f55', sunI: 0, sky: '#7ea9b2', gnd: '#46524e', hemi: 0.5, env: 1.05, glow: 0.45, exp: 1.12 },
  { h: 20.5, zen: '#123845', mid: '#22525d', band: '#4c6e70', hor: '#4a7278', sunHor: '#8d8a82', lit: '#5a7675', dark: '#264f5a', sun: '#b4d9e2', sunI: 0.45, sky: '#699fac', gnd: '#2f4c4d', hemi: 0.6, env: 1, glow: 0.12, exp: 1.15 },
  { h: 21.6, ...NIGHT },
  { h: 24, ...NIGHT },
];
// What a storm turns the sky into, by day and by night.
const STORM_DAY = { zen: '#5b6d73', mid: '#7c8a8d', band: '#8d9897', hor: '#9ba7a6', sunHor: '#b1b4aa', lit: '#a7b0b0', dark: '#58676c' };
const STORM_NIGHT = { zen: '#10272e', mid: '#1b383f', band: '#1f3d43', hor: '#294a4f', sunHor: '#2b4c50', lit: '#2c4b52', dark: '#142e36' };
const SCREEN = ['zen', 'mid', 'band', 'hor', 'sunHor', 'lit', 'dark']; // colours given as seen on screen
const LIGHTS = ['sun', 'sky', 'gnd']; // colours given as light
const NUMS = ['sunI', 'hemi', 'env', 'glow', 'exp'];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const TABLE = KEYS.map((k) => { const o = { h: k.h }; [...SCREEN, ...LIGHTS].forEach((n) => (o[n] = hex(k[n]))); NUMS.forEach((n) => (o[n] = k[n])); return o; });
const STORMS = [STORM_DAY, STORM_NIGHT].map((k) => Object.fromEntries(SCREEN.map((n) => [n, hex(k[n])])));

/** The key values at an hour, interpolated, before weather. */
function keyAt(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < TABLE.length - 2 && TABLE[i + 1].h <= h) i++;
  const a = TABLE[i], b = TABLE[i + 1];
  const t = clamp((h - a.h) / (b.h - a.h));
  for (const n of SCREEN) out[n] = a[n].map((v, c) => mix(v, b[n][c], t));
  for (const n of LIGHTS) out[n] = a[n].map((v, c) => mix(v, b[n][c], t));
  for (const n of NUMS) out[n] = mix(a[n], b[n], t);
  return out;
}

// The two matrices and the curve of three's ACESFilmicToneMapping, backwards.
const ACES_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const ACES_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const ACES_IN_INV = ACES_IN.clone().invert(), ACES_OUT_INV = ACES_OUT.clone().invert();
const v3 = new THREE.Vector3();
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Scene-linear light that will appear as this screen colour at this exposure. */
function fromScreen(rgb, exposure, out) {
  v3.set(toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])).applyMatrix3(ACES_OUT_INV);
  // The curve only reaches pure white at enormous brightness. Stop well short,
  // keeping the hue, or a pale horizon would flare like a lamp.
  const top = Math.max(v3.x, v3.y, v3.z);
  if (top > 0.8) v3.multiplyScalar(0.8 / top);
  const undo = (y) => {
    y = Math.max(y, 0);
    const a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y);
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  };
  v3.set(undo(v3.x), undo(v3.y), undo(v3.z)).applyMatrix3(ACES_IN_INV).multiplyScalar(0.6 / exposure);
  return out.setRGB(Math.max(v3.x, 0), Math.max(v3.y, 0), Math.max(v3.z, 0), THREE.LinearSRGBColorSpace);
}

/** The other way round: what a scene colour looks like on screen, still in linear units. */
function toScreen(c, exposure, out) {
  const f = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  v3.set(c.r, c.g, c.b).multiplyScalar(exposure / 0.6).applyMatrix3(ACES_IN);
  v3.set(f(v3.x), f(v3.y), f(v3.z)).applyMatrix3(ACES_OUT);
  return out.setRGB(clamp(v3.x), clamp(v3.y), clamp(v3.z), THREE.LinearSRGBColorSpace);
}

/* ------------------------------------------------------------- positions */

const fromAzEl = (southToWest, el, out) => {
  const a = southToWest * rad, e = el * rad;
  return out.set(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};
/** Sun: up in the east-south-east over the sea, down in the west-south-west. */
function sunAt(hour, out) {
  const t = (hour - 5.8) / 13.4; // 0 sunrise, 1 sunset
  return fromAzEl(mix(-70, 66, t), t > -0.2 && t < 1.2 ? 57 * Math.sin(Math.PI * t) : -30, out);
}
/** Moon: crosses the southern sky while the sun is away, so it lights the sea. */
function moonAt(hour, out) {
  const t = clamp(((hour < 12 ? hour + 24 : hour) - 19.2) / 10.6);
  return fromAzEl(mix(-52, 58, t), 15 + 13 * Math.sin(Math.PI * t), out);
}

/* --------------------------------------------------------------- shaders */

/** Tileable noise. r, g, b are three independent cloudy fields; a is grain. */
export function makeNoise(size = 256) {
  const field = (seed, base, octaves) => {
    const out = new Float32Array(size * size);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      const n = base << o;
      const r = rng(seed + o * 101);
      const g = Array.from({ length: n * n }, () => { const a = r() * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
      const dot = (i, j, x, y) => { const q = g[(j % n) * n + (i % n)]; return q[0] * x + q[1] * y; };
      const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x / size) * n, v = (y / size) * n, i = u | 0, j = v | 0, a = u - i, b = v - j, s = f(a);
        const p = mix(dot(i, j, a, b), dot(i + 1, j, a - 1, b), s), q = mix(dot(i, j + 1, a, b - 1), dot(i + 1, j + 1, a - 1, b - 1), s);
        out[y * size + x] += mix(p, q, f(b)) * amp;
      }
      total += amp * amp; amp *= 0.55;
    }
    const k = 0.72 / Math.sqrt(total);
    return out.map((v) => clamp(0.5 + v * k));
  };
  const R = field(11, 4, 5), G = field(23, 5, 5), B = field(37, 8, 4), white = rng(5);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { data[i * 4] = R[i] * 255; data[i * 4 + 1] = G[i] * 255; data[i * 4 + 2] = B[i] * 255; data[i * 4 + 3] = white() * 255; }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter; // no mip maps: the angle-based cloud lookup has a seam that mips would show
  t.needsUpdate = true;
  return t;
}

const color = (v = 0) => ({ value: new THREE.Color(v, v, v) });
/** One set of uniforms, shared by the dome, the land, the water and the fog. */
export function makeSkyUniforms() {
  return {
    uZen: color(0.1), uMid: color(0.3), uBand: color(0.4), uHor: color(0.6), uSunHor: color(0.6), uLit: color(0.8), uDark: color(0.4), uGround: color(0.08),
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: color(1), uGlow: { value: 0.3 },
    uMoonDir: { value: new THREE.Vector3(0, 0.5, 0.86) }, uMoonCol: color(0),
    uStars: { value: 0 }, uCloud: { value: 0.4 }, uDisc: { value: 1 }, uHaze: { value: 1 / 5600 }, uSkyTime: { value: 0 }, uNoise: { value: null },
  };
}

/** berthSky(dir): the clear sky with its glow. berthAir(): haze over distance. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uZen,uMid,uBand,uHor,uSunHor,uSunDir,uSunCol,uMoonDir,uMoonCol; uniform float uGlow,uHaze;
float berthSunSide(vec3 d){ vec2 h=d.xz/max(length(d.xz),1e-3), s=uSunDir.xz/max(length(uSunDir.xz),1e-3); float a=dot(h,s)*.5+.5; return a*a*(.35+.65*a*a); }
vec3 berthSky(vec3 d){
  float y=max(d.y,0.), w=berthSunSide(d);
  vec3 low=mix(uHor,uSunHor,w), mid=mix(uMid,uBand,w*w);
  vec3 c=mix(low,mid,1.-exp(-y*mix(7.5,6.,w)));
  c=mix(c,mix(uMid,uBand,w*w*.16),smoothstep(.06,.40,y));
  c=mix(c,uZen,smoothstep(.04,.86,pow(y,.82)));
  float m=max(dot(d,uSunDir),0.), n=max(dot(d,uMoonDir),0.);
  c+=uSunCol*uGlow*(pow(m,7.)*.030+pow(m,60.)*.06+pow(m,900.)*.22);
  c+=uMoonCol*(pow(n,10.)*.03+pow(n,160.)*.07+pow(n,2600.)*.25);
  return c;
}
// Everything melts into the sky colour behind it, warm towards the sun and cool away from it.
vec3 berthAir(vec3 c, vec3 toPoint, float dist){
  float f=1.-exp(-dist*dist*uHaze*uHaze); f=max(f,smoothstep(5600.,8700.,dist));
  vec3 d=toPoint/dist; d.y=abs(d.y)*.25;
  return mix(c,berthSky(normalize(d)),f);
}`;

const CLOUD_GLSL = /* glsl */ `
uniform sampler2D uNoise; uniform vec3 uLit,uDark; uniform float uCloud,uSkyTime;
float puff(vec2 p){ return texture2D(uNoise,p).r*.56+texture2D(uNoise,p*2.7+vec2(.31,.7)).g*.29+texture2D(uNoise,p*7.1+vec2(.13,.41)).b*.15; }
// Laid over the sky in place: streaks high up, broken fields below them, a bank on the horizon.
vec3 berthClouds(vec3 c, vec3 d, out float cover){
  cover=0.; if(d.y<.002) return c; vec3 clear=c;
  vec2 s=uSunDir.xz/max(length(uSunDir.xz),1e-3);
  float side=berthSunSide(d), near=pow(max(dot(d,uSunDir),0.),6.);
  vec3 lit=mix(mix(uLit,uHor,.35),uLit,side)+uSunCol*uGlow*near*.12, dark=mix(uDark,uBand,side*.22);
  mat2 r=mat2(.92,.39,-.39,.92);

  vec2 p=r*(d.xz/(d.y+.22)); p.x+=uSkyTime*.006;
  float warp=texture2D(uNoise,p*.05).g;
  float n=texture2D(uNoise,p*vec2(.035,.17)+warp*.10).g*.6+texture2D(uNoise,p*vec2(.12,.52)+warp*.18).b*.4;
  float a=smoothstep(.50,.80,n)*smoothstep(.05,.3,d.y)*.55*(1.-uCloud*.5);
  c=mix(c,mix(lit,uMid,.25),a); cover=a;

  p=r*(d.xz/(d.y+.15)); p.x+=uSkyTime*.011;
  vec2 q=p*vec2(.050,.082); vec2 toSun=(r*s)*vec2(.050,.082)*.42;
  n=puff(q); float edge=mix(.665,.30,uCloud);
  a=smoothstep(edge,edge+.17,n); float thin=1.-smoothstep(edge+.01,edge+.19,n);
  float l=clamp(.42+(n-puff(q+toSun))*4.6,0.,1.);
  l=clamp(l*.74+thin*.26+near*.35,0.,1.);
  a*=smoothstep(.015,.16,d.y)*.92;
  c=mix(c,mix(dark,lit,l),a); cover=max(cover,a);

  float az=atan(d.z,d.x)*.159155; float roll=uSkyTime*.00012;
  float lump=texture2D(uNoise,vec2(az*3.+roll,.21)).r*.65+texture2D(uNoise,vec2(az*11.+roll*2.,d.y*2.6)).g*.35;
  float top=mix(-.045,.12,lump)+uCloud*.02;
  float fluff=(texture2D(uNoise,vec2(az*26.+roll*3.,d.y*7.)).b-.5)*.028;
  a=smoothstep(-.012,.020,top+fluff-d.y);
  float rim=1.-smoothstep(.0,.030,top+fluff-d.y);
  a*=smoothstep(.0,.02,d.y)*.80;
  vec3 far=mix(dark,mix(uHor,uSunHor,side),.52);
  c=mix(c,mix(far,lit,clamp(rim*.75+.12,0.,1.)),a); cover=max(cover,a);
  // haze swallows the feet of the clouds, more of them in bad weather
  float murk=exp(-d.y/mix(.012,.085,smoothstep(.3,1.,uCloud))); cover*=1.-murk;
  return mix(c,clear,murk);
}`;

const domeVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`; // always at the far plane, always centred on whoever looks
const domeFrag = /* glsl */ `
varying vec3 vDir; uniform float uStars,uDisc; uniform vec3 uGround;
${SKY_GLSL}${CLOUD_GLSL}
vec3 hash3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec3 stars(vec3 d, float scale, float cut){
  vec3 i=floor(d*scale), h=hash3(i); if(h.x<cut) return vec3(0.);
  vec3 q=i+.5+(h.yzx-.5)*.5; float along=dot(q,d);
  if(abs(length(q)-scale)>.5) return vec3(0.);
  float r=length(q-d*along)/scale, px=max(fwidth(d.x)+fwidth(d.y)+fwidth(d.z),1e-5)*.37;
  float mag=pow(h.y,7.)*1.3+.06, tw=.8+.2*sin(uSkyTime*(1.5+h.z*3.)+h.x*90.);
  return mix(vec3(1.,.86,.7),vec3(.75,.92,1.),h.z)*mag*tw*exp(-r*r/(px*px));
}
void main(){
  vec3 d=normalize(vDir); vec3 c=berthSky(d); float cover;
#ifdef FOR_REFLECTIONS
  // What hulls and glass see: the sky above, the water and quay below.
  c=berthClouds(c,d,cover);
  c=mix(c,uGround,smoothstep(.01,-.10,d.y));
#else
  vec3 beyond=vec3(0.);
  if(uStars>.01&&d.y>0.){ float haze=smoothstep(.02,.35,d.y); beyond+=(stars(d,70.,.88)+stars(d.zxy,130.,.90)*.5)*uStars*haze*.5; }
  float m=dot(d,uSunDir);
  beyond+=uSunCol*uDisc*smoothstep(.95,.5,uCloud)*smoothstep(.99984,.99991,m)*smoothstep(-.012,.004,d.y)*4.;
  float n=dot(d,uMoonDir);
  if(n>.9998&&uMoonCol.b>.001){
    vec3 u=normalize(cross(uMoonDir,vec3(0.,1.,0.))), v=cross(u,uMoonDir); vec2 f=vec2(dot(d,u),dot(d,v))/.0125; float r=dot(f,f);
    float maria=smoothstep(.42,.66,texture2D(uNoise,f*.11+.37).r)*.42;
    beyond+=uMoonCol*uDisc*(1.-smoothstep(.93,1.,r))*(1.-maria)*(1.05-.35*r)*1.9;
  }
  c=berthClouds(c,d,cover);
  c+=beyond*pow(1.-min(cover*1.05,1.),2.);
  // a breath of grain, so long gradients never show steps
  float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); c*=1.+(g-.5)*.034;
#endif
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ----------------------------------------------------------------- coast */

// The shore module draws the land people can reach. This part carries the coast
// on from the edges of that land into the haze: low hills behind, one headland
// to the west, one to the east. It measures the land it is given rather than
// assuming its size, so the two stay joined if the shore changes.

const bump = (u, at, half) => { const t = clamp(1 - Math.abs(u - at) / half); return t * t * (3 - 2 * t); };

/** Size, edges and shoreline of the ground mesh the shore module built, or null. */
function surveyLand(ctx) {
  let mesh = null;
  ctx.land[1].traverse((o) => { if (!mesh && o.isMesh && /terrain/.test(o.name)) mesh = o; });
  if (!mesh || !mesh.geometry.index) return null;
  const P = mesh.geometry.attributes.position, idx = mesh.geometry.index;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9;
  for (let i = 0; i < P.count; i++) { x0 = Math.min(x0, P.getX(i)); x1 = Math.max(x1, P.getX(i)); z0 = Math.min(z0, P.getZ(i)); }
  const line = (pts) => { // piecewise-linear lookup through [at, value] pairs
    pts.sort((a, b) => a[0] - b[0]);
    return (v) => { let lo = 0, hi = pts.length - 1; if (v <= pts[0][0]) return pts[0][1]; if (v >= pts[hi][0]) return pts[hi][1]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] > v) hi = m; else lo = m; } return mix(pts[lo][1], pts[hi][1], (v - pts[lo][0]) / (pts[hi][0] - pts[lo][0] || 1)); };
  };
  const west = [], east = [], back = [];
  for (let i = 0; i < P.count; i++) {
    if (P.getX(i) < x0 + 1) west.push([P.getZ(i), P.getY(i)]);
    if (P.getX(i) > x1 - 1) east.push([P.getZ(i), P.getY(i)]);
    if (P.getZ(i) < z0 + 1) back.push([P.getX(i), P.getY(i)]);
  }
  // The shoreline is wherever its triangles cross high water. Keep the seaward crossing at each x.
  const bin = 12, best = new Map();
  for (let k = 0; k < idx.count; k += 3) for (let e = 0; e < 3; e++) {
    const a = idx.getX(k + e), b = idx.getX(k + ((e + 1) % 3)), ya = P.getY(a), yb = P.getY(b);
    if (ya > 0 === yb > 0) continue;
    const t = ya / (ya - yb), x = mix(P.getX(a), P.getX(b), t), z = mix(P.getZ(a), P.getZ(b), t), q = Math.round(x / bin);
    if (!best.has(q) || best.get(q)[1] < z) best.set(q, [x, z]);
  }
  if (!best.size || !west.length || !east.length || !back.length) return null;
  return { mesh, x0, x1, z0, west: line(west), east: line(east), back: line(back), shore: line([...best.values()]) };
}

/** The whole shoreline as z for any x: straight at the marina, the shore module's beaches beside it, headlands beyond. */
export function makeCoast(layout, land) {
  const { x0, x1 } = layout.bounds;
  const L = land || { x0: x0 - 300, x1: x1 + 300, shore: (x) => -40 * smooth(0, 300, Math.max(x0 - x, x - x1)) };
  const zw = L.shore(L.x0), ze = L.shore(L.x1);
  return (x) => {
    if (x >= x0 && x <= x1) return 0;
    if (x >= L.x0 && x <= L.x1) return L.shore(x);
    const west = x < L.x0, u = west ? L.x0 - x : x - L.x1, g = smooth(0, 500, u);
    const ragged = (Math.sin(u / 97 + 0.8) * 9 + Math.sin(u / 263 + 2.1) * 30) * g;
    return west ? zw + 1750 * bump(u, 2500, 2300) - 1700 * smooth(3300, 6200, u) + ragged : ze + 2250 * bump(u, 1900, 1800) - 1700 * smooth(2700, 5600, u) + ragged;
  };
}

/** The shoreline before the quay: the same two ends, with a slow uneven bulge between them. */
export function makeBareCoast(layout, coast) {
  const { x0, x1 } = layout.bounds;
  return (x) => {
    if (x <= x0 || x >= x1) return coast(x);
    const u = (x - x0) / (x1 - x0);
    return Math.sin(Math.PI * u) ** 2 * (36 + 12 * Math.sin(u * 8.4 + 1.2) + 6 * Math.sin(u * 21));
  };
}

function buildFarLand(ctx, noise, uniforms, land, coast) {
  const { layout, high } = ctx;
  const img = noise.image.data, S = noise.image.width;
  const tex = (u, v, c) => { // smooth, tiling read of the same noise the shaders use
    u = (((u % 1) + 1) % 1) * S; v = (((v % 1) + 1) % 1) * S;
    const i = u | 0, j = v | 0, a = u - i, b = v - j, at = (p, q) => img[((q % S) * S + (p % S)) * 4 + c] / 255;
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  const L = land || { x0: layout.bounds.x0, x1: layout.bounds.x1, z0: layout.bounds.z0, west: () => 3.6, east: () => 3.6, back: () => 3.6 };
  const height = (x, d) => {
    const z = coast(x) - d;
    if (d < 0) return Math.max(-14, d * 0.13);
    const out = Math.max(L.x0 - x, x - L.x1), behind = L.z0 - z, off = Math.hypot(Math.max(out, 0), Math.max(behind, 0));
    if (off <= 0) return -60; // under the shore module's land: well out of the way
    const n1 = tex(x / 6800 + 0.13, z / 6800, 0), n2 = tex(x / 2100 + 0.3, z / 2100, 1);
    const head = smooth(400, 2200, Math.max(out, 0)) * smooth(0, 700, d);
    const wild = 4 * smooth(0, 40, d) + smooth(40, 1100, d) * (18 + 70 * n2) + smooth(1500, 6500, d) * 330 * n1 * n1 + head * (30 + 130 * n1);
    const edge = out > 0 ? (x < L.x0 ? L.west(z) : L.east(z)) : L.back(x);
    return mix(edge, wild, smooth(0, 1300, off));
  };
  const cols = [], step = high ? 90 : 170;
  for (let x = -9300; x < L.x0; x += step) cols.push(x);
  for (let i = 0, n = high ? 34 : 18; i <= n; i++) cols.push(mix(L.x0, L.x1, i / n));
  for (let x = L.x1 + step * 0.5; x < 10300; x += step) cols.push(x);
  const back = -L.z0;
  const rows = [-140, -50, -14, 0, 12, 30, 60, 110, 190, 300, 440, 620, 840, 1100, 1450, 1850, 2300, 2800, 3300, 3900, 4600, 5400, 6300, 7300, 8400].filter((d) => Math.abs(d - back) > 140).concat(back - 1, back + 1, back + 120).sort((a, b) => a - b);
  const nx = cols.length, nz = rows.length;
  const P = new Float32Array(nx * nz * 3), C = new Float32Array(nx * nz * 3), I = [];
  const c = new THREE.Color(), K = Object.fromEntries(Object.entries({ wet: '#a98f66', sand: COLOR.sand, meadow: '#7d8a52', field: '#9a9a5c', wood: '#55663f' }).map(([k, h]) => [k, new THREE.Color(h)]));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = cols[i], d = rows[j], q = (j * nx + i) * 3, z = coast(x) - d;
    P[q] = x; P[q + 1] = height(x, d); P[q + 2] = z;
    c.copy(K.wet).lerp(K.sand, smooth(-3, 9, d)).lerp(K.meadow, smooth(24, 130, d));
    c.lerp(K.field, smooth(0.48, 0.6, tex(x / 900 + 0.5, z / 700, 1)) * smooth(300, 700, d) * 0.7).lerp(K.wood, smooth(0.46, 0.6, tex(x / 1500, z / 1200, 0)) * smooth(300, 800, d) * 0.85);
    C[q] = c.r; C[q + 1] = c.g; C[q + 2] = c.b;
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, e = a + nx, f = e + 1;
    if (P[a * 3 + 1] < -50 && P[b * 3 + 1] < -50 && P[e * 3 + 1] < -50 && P[f * 3 + 1] < -50) continue;
    I.push(a, b, e, b, f, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, withAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), uniforms));
  mesh.name = 'far-land'; mesh.frustumCulled = false;

  // A few lit windows along that coast, so the night has somewhere else in it.
  const r = rng(4021), L3 = [], group = new THREE.Group();
  const towns = [[L.x0 - 1700, 26, 520], [L.x0 - 2900, 9, 260], [L.x1 + 1300, 22, 480], [L.x1 + 2500, 12, 300]];
  for (const [at, n, spread] of towns) for (let i = 0; i < n; i++) {
    const x = at + (r() + r() - 1) * spread, d = 60 + r() * r() * 700, bright = 0.35 + 0.65 * r();
    L3.push(x, height(x, d) + 12, coast(x) - d, bright);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(L3.filter((_, i) => i % 4 < 3), 3));
  pg.setAttribute('aBright', new THREE.Float32BufferAttribute(L3.filter((_, i) => i % 4 === 3), 1));
  const lights = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...uniforms, uNight: ctx.lamps.uniforms.uNight, uH: { value: 720 } },
    vertexShader: 'attribute float aBright; uniform float uNight,uHaze,uH; varying float vB; void main(){ vec4 mv=viewMatrix*vec4(position,1.); float d=length(mv.xyz); vB=aBright*uNight*exp(-d*d*uHaze*uHaze*.55); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(uH*.0065*(.6+.5*aBright),2.5,14.); }',
    fragmentShader: 'varying float vB; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-r),2.6)*vB*1.7; if(a<.004) discard; gl_FragColor=vec4(vec3(1.,.72,.40)*a,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }));
  lights.name = 'far-lights'; lights.frustumCulled = false; lights.renderOrder = 1001;
  lights.onBeforeRender = (rr) => { lights.material.uniforms.uH.value = rr.domElement.height; };
  group.add(mesh, lights);
  return group;
}

/**
 * The same shore before the quay. Its sand sinks away in front of the quay wall
 * as Phase 1 rises: call userData.sink(how much of Phase 1 stands).
 */
function buildBefore(land, layout, bare) {
  const { x0, x1 } = layout.bounds, g = land.mesh.geometry.clone(), P = g.attributes.position;
  const sand = new THREE.Color(COLOR.sand), wet = new THREE.Color('#a98f66'), c = new THREE.Color(), front = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), d = -P.getZ(i);
    if (x < x0 - 1 || x > x1 + 1 || d > 300) continue;
    P.setZ(i, -d + bare(x) * (1 - smooth(0, 300, d))); // the rows of the grid follow the waterline
    if (d > 130) continue;
    P.setY(i, d <= 0 ? Math.max(-14, d * 0.13) : Math.min(P.getY(i), 3.9 * smooth(-6, 74, d)));
    front.push([i, P.getY(i), 16 * (1 - smooth(40, 125, d))]);
    if (g.attributes.color) { c.fromBufferAttribute(g.attributes.color, i).lerp(sand, 1 - smooth(36, 90, d)).lerp(wet, 1 - smooth(-2, 12, d)); g.attributes.color.setXYZ(i, c.r, c.g, c.b); }
  }
  g.computeVertexNormals();
  // The terrain is pushed back in depth to sit under the paving. Out here there is
  // no paving, and from far off that push would let the sea climb the beach.
  const from = land.mesh.material, m = new THREE.Mesh(g, Object.assign(from.clone(), { polygonOffset: false, onBeforeCompile: from.onBeforeCompile, customProgramCacheKey: from.customProgramCacheKey }));
  m.name = 'coast-before'; m.position.y = -0.7; m.receiveShadow = true; m.visible = false; m.frustumCulled = false;
  let at = 0;
  m.userData.sink = (k) => {
    if (k === at) return;
    at = k;
    for (const [i, y, deep] of front) P.setY(i, y - deep * smooth(0.1, 0.5, k));
    P.needsUpdate = true;
  };
  return m;
}

/** Give a standard material haze that knows which way the sun is. */
function withAir(mat, uniforms) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAir;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 airPos=vec4(transformed,1.);
        vAir=(modelMatrix*airPos).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAir;\n${SKY_GLSL}`)
      .replace('#include <tonemapping_fragment>', 'vec3 toP=vAir-cameraPosition; gl_FragColor.rgb=berthAir(gl_FragColor.rgb,toP,length(toP));\n#include <tonemapping_fragment>')
      .replace('#include <fog_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'air';
  return mat;
}

/* ---------------------------------------------------------------- module */

export async function create(ctx) {
  const { scene, renderer, live, layout, high } = ctx;
  const u = makeSkyUniforms();
  u.uNoise.value = makeNoise();
  // The core asks for a shadow filter three has since retired; ask for its successor by name.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  /* the dome, drawn last among solid things so hidden sky costs nothing */
  const domeGeo = new THREE.SphereGeometry(1, 48, 24);
  const domeMat = (defines) => new THREE.ShaderMaterial({ vertexShader: domeVert, fragmentShader: domeFrag, uniforms: u, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false, defines });
  const dome = new THREE.Mesh(domeGeo, domeMat({}));
  dome.name = 'sky'; dome.frustumCulled = false; dome.renderOrder = 1000;
  scene.add(dome);

  /* lights */
  const sun = new THREE.DirectionalLight('#ffffff', 1);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 0.8;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 0.5);
  scene.add(hemi);
  scene.fog = new THREE.FogExp2('#cccccc', 1 / 5600);

  // Fit the shadow camera to the marina as the sun sees it. When the sun is low
  // the marina looks long and thin from there, so the map goes long and thin too:
  // the same memory, twice the sharpness across the shadows people notice.
  // Near the ground the map closes in on the visitor, so a cleat has a shadow
  // too; from the air it opens out to the whole marina again.
  const wide = high && renderer.capabilities.maxTextureSize >= 8192;
  const B = layout.bounds;
  const box = [];
  for (const x of [B.x0 - 10, B.x1 + 10]) for (const y of [-10, 70]) for (const z of [B.z0, B.z1 + 10]) box.push(new THREE.Vector3(x, y, z));
  const centre = new THREE.Vector3((B.x0 + B.x1) / 2, 0, (B.z0 + B.z1) / 2);
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
  const WHOLE = 1400, CLOSE = 320; // half the width covered, ft
  const focus = { x: centre.x, z: centre.z, half: WHOLE };
  /** Move the covered patch if the camera has moved enough to matter. */
  function refocus(cam) {
    const e = cam.matrixWorld.elements, h = smooth(35, 170, e[13]);
    const out = Math.max(B.x0 - e[12], e[12] - B.x1, B.z0 - e[14], e[14] - B.z1, 0);
    const half = mix(CLOSE, WHOLE, Math.max(h, smooth(60, 300, out)));
    if (half > WHOLE * 0.8) { if (focus.half === WHOLE) return false; Object.assign(focus, { x: centre.x, z: centre.z, half: WHOLE }); return true; }
    const far = Math.hypot(e[12] - focus.x, e[14] - focus.z) > focus.half * 0.13;
    if (!far && half / focus.half < 1.2 && focus.half / half < 1.2) return false;
    Object.assign(focus, { x: e[12], z: e[14], half });
    return true;
  }
  let mapKey = '';
  function fitShadow(dir) {
    ax.crossVectors(up, dir).normalize(); ay.crossVectors(dir, ax);
    let l = 1e9, r = -1e9, b = 1e9, t = -1e9, n = 1e9, f = -1e9;
    for (const q of box) {
      p.subVectors(q, centre);
      const z = p.dot(dir); n = Math.min(n, -z); f = Math.max(f, -z); // depth always spans everything that could cast
      p.x = clamp(q.x, focus.x - focus.half, focus.x + focus.half) - centre.x;
      p.z = clamp(q.z, focus.z - focus.half, focus.z + focus.half) - centre.z;
      const x = p.dot(ax), y = p.dot(ay);
      l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y);
    }
    const far = 1800;
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(dir, far);
    Object.assign(sun.shadow.camera, { near: far + n - 5, far: far + f + 5 });
    const thin = (r - l) / (t - b) > (mapKey === 'thin' ? 2.4 : 2.9);
    const size = !high ? [2048, 2048] : wide && thin ? [8192, 2048] : [4096, 4096];
    const key = thin ? 'thin' : 'full';
    // Land on whole texels, so edges do not crawl when the patch moves.
    const tx = (r - l) / size[0], ty = (t - b) / size[1];
    Object.assign(sun.shadow.camera, { left: Math.floor(l / tx) * tx, right: Math.floor(l / tx) * tx + (r - l), bottom: Math.floor(b / ty) * ty, top: Math.floor(b / ty) * ty + (t - b) });
    sun.shadow.camera.updateProjectionMatrix();
    if (key !== mapKey) { mapKey = key; if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.set(...size); }
    sun.shadow.normalBias = 0.9 * Math.max((r - l) / size[0], (t - b) / size[1]);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  }

  /* reflections environment: a small copy of the sky, re-blurred when it has changed enough */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(domeGeo, domeMat({ FOR_REFLECTIONS: 1 }));
  envDome.frustumCulled = false; envDome.material.depthTest = false;
  envScene.add(envDome);
  let envRT = null, envAt = { hour: -99, storm: -99 }, envClock = 0;
  function refreshEnv() {
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0, 0.1, 10, { size: high ? 256 : 128 });
    scene.environment = envRT.texture;
    old?.dispose();
    envAt = { hour: live.hour, storm: live.storm }; envClock = 0;
  }

  /* what everyone else reads */
  const env = Object.assign(ctx.env, {
    uniforms: u, noise: u.uNoise.value, coast: null, bareCoast: null, // shoreline z for any x, with the quay and before it, ready from the first update
    sunDir: new THREE.Vector3(), lightDir: new THREE.Vector3(), shadowReady: () => !!sun.shadow.map, sunColor: new THREE.Color(), lightColor: new THREE.Color(), ambient: new THREE.Color(),
    skyZenith: u.uZen.value, skyHorizon: u.uHor.value, skyHorizonSun: u.uSunHor.value, fogColor: new THREE.Color(), sunUp: 1,
  });

  const key = {}, col = new THREE.Color(), last = { hour: NaN, storm: NaN };
  const sunPos = new THREE.Vector3(), moonPos = new THREE.Vector3(), lightDir = new THREE.Vector3();
  let relight = true;

  function solve() {
    const { hour, storm } = live;
    if (hour === last.hour && storm === last.storm) return;
    last.hour = hour; last.storm = storm;
    keyAt(hour, key);
    sunAt(hour, sunPos); moonAt(hour, moonPos);
    const day = smooth(-7, 6, Math.asin(clamp(sunPos.y, -1, 1)) / rad); // 0 night … 1 day
    // Weather greys the sky but lets a little of the hour's own colour through at the horizon.
    const keep = { zen: 0.12, mid: 0.16, band: 0.25, hor: 0.22, sunHor: 0.3, lit: 0.25, dark: 0.1 };
    const uni = { zen: 'uZen', mid: 'uMid', band: 'uBand', hor: 'uHor', sunHor: 'uSunHor', lit: 'uLit', dark: 'uDark' };
    const exposure = key.exp * mix(1, 0.97, storm);
    for (const n of SCREEN) {
      const w = storm * (1 - keep[n]);
      fromScreen(key[n].map((v, c) => mix(v, mix(STORMS[1][n][c], STORMS[0][n][c], day), w)), exposure, u[uni[n]].value);
    }
    renderer.toneMappingExposure = exposure;

    // One light, two owners: the sun until it has set, then the moon.
    const isSun = hour > 5.0 && hour < 19.75;
    const dim = 1 - 0.86 * storm;
    // The light keeps a little more height than the disc, so decks still catch it at the end of the day.
    if (isSun) { lightDir.copy(sunPos); const flat = Math.hypot(sunPos.x, sunPos.z), e = Math.max(Math.asin(sunPos.y) / rad, 0); const lift = Math.max(e, 9 + e * 0.35) * rad; lightDir.set((sunPos.x / flat) * Math.cos(lift), Math.sin(lift), (sunPos.z / flat) * Math.cos(lift)); } else lightDir.copy(moonPos);
    env.lightDir.copy(lightDir);
    sun.color.setRGB(...key.sun, THREE.SRGBColorSpace).lerp(col.setRGB(0.8, 0.86, 0.87), storm * 0.7);
    sun.intensity = key.sunI * dim;
    fitShadow(lightDir);
    hemi.color.setRGB(...key.sky, THREE.SRGBColorSpace);
    hemi.groundColor.setRGB(...key.gnd, THREE.SRGBColorSpace);
    hemi.intensity = key.hemi * (1 + storm * 0.35 * day);
    scene.environmentIntensity = key.env;

    u.uSunDir.value.copy(sunPos);
    // The sun as seen: its light while it is up, then an ember glow below the horizon.
    const ember = hour > 12 ? smooth(18.95, 19.6, hour) * smooth(20.8, 19.7, hour) : smooth(4.0, 4.9, hour) * smooth(6.1, 5.3, hour);
    u.uSunCol.value.setRGB(0, 0, 0);
    if (isSun) u.uSunCol.value.copy(sun.color).multiplyScalar(key.sunI * (1 - storm * 0.96) * smooth(-0.13, 0.01, sunPos.y));
    u.uSunCol.value.add(col.setRGB(1, 0.42, 0.2).multiplyScalar(ember * dim));
    u.uGlow.value = key.glow * (1 - 0.75 * storm);
    const moonOn = hour > 12 ? smooth(19.9, 21.2, hour) : 1 - smooth(4.0, 5.2, hour);
    u.uMoonDir.value.copy(moonPos);
    u.uMoonCol.value.setRGB(0.72, 0.9, 0.95).multiplyScalar(moonOn * dim * 0.9);
    u.uCloud.value = mix(0.24, 1, storm);
    u.uStars.value = (hour > 12 ? smooth(19.5, 21.2, hour) : 1 - smooth(3.9, 5.1, hour)) * (1 - storm);
    u.uHaze.value = mix(mix(1 / 6400, 1 / 5200, smooth(0.6, 0, sunPos.y)), 1 / 2100, storm);
    scene.fog.density = u.uHaze.value;
    // The underside of the sky's reflection: sea and quay, lit by the day.
    const bounce = 0.05 * sun.intensity * lightDir.y;
    u.uGround.value.copy(u.uMid.value).multiplyScalar(0.3).add(col.copy(sun.color).multiplyScalar(bounce));

    env.sunDir.copy(sunPos);
    env.lightColor.copy(sun.color).multiplyScalar(sun.intensity);
    env.sunColor.copy(env.lightColor);
    env.ambient.copy(u.uZen.value).lerp(u.uMid.value, 0.55).lerp(u.uHor.value, 0.2);
    env.sunUp = smooth(-0.02, 0.12, sunPos.y);
    env.day = day; env.exposure = exposure;
    relight = true;
  }
  solve();
  refreshEnv();
  // A browser that drops the 3D context and hands it back returns these two empty.
  renderer.domElement.addEventListener('webglcontextrestored', () => { refreshEnv(); renderer.shadowMap.needsUpdate = true; });

  // Fog for everyone else's materials has one colour; aim it at what the camera faces.
  // three mixes fog in after tone mapping, so without the composer (low quality)
  // it has to be given the finished screen colour instead of the scene colour.
  const look = new THREE.Vector3();
  function aimFog(camera) {
    camera.getWorldDirection(look); look.y = 0;
    const a = look.lengthSq() < 1e-6 ? 0 : (look.normalize().x * sunPos.x + look.z * sunPos.z) / Math.max(Math.hypot(sunPos.x, sunPos.z), 1e-3) * 0.5 + 0.5;
    env.fogColor.copy(u.uHor.value).lerp(u.uSunHor.value, a * a * (0.35 + 0.65 * a * a));
    if (high) scene.fog.color.copy(env.fogColor); else toScreen(env.fogColor, renderer.toneMappingExposure, scene.fog.color);
  }
  aimFog(ctx.camera);

  // The land arrives after the sky, so the coast is joined on at the first frame.
  let before = null, farLights = null;
  function joinCoast() {
    const land = surveyLand(ctx);
    env.coast = makeCoast(layout, land);
    const far = buildFarLand(ctx, u.uNoise.value, u, land, env.coast);
    farLights = far.getObjectByName('far-lights');
    scene.add(far);
    env.bareCoast = makeBareCoast(layout, env.coast);
    if (land) { before = buildBefore(land, layout, env.bareCoast); scene.add(before); }
  }

  let nightClock = 0;
  return {
    dome, sun, hemi, uniforms: u,
    update(dt, t) {
      if (!env.coast) joinCoast();
      if (before && (before.visible = live.k[0] < 0.999)) before.userData.sink(live.k[0]);
      farLights.visible = live.night > 0.02;
      u.uSkyTime.value = t;
      solve();
      aimFog(ctx.camera);
      envClock += dt; nightClock += dt;
      const moved = Math.max(Math.abs(live.hour - envAt.hour) / 0.12, Math.abs(live.storm - envAt.storm) / 0.06);
      // Often while things change fast, and once more when they come to rest.
      if (moved > 1 && envClock > 0.2 || moved > 0.02 && envClock > 0.7) refreshEnv();
    },
    beforeRender(r, s, c) {
      c.updateMatrixWorld();
      aimFog(c);
      if (refocus(c)) { fitShadow(env.lightDir); relight = true; }
      // The core stops refreshing shadows at full night; the moon still casts them.
      if (relight || (live.night >= 0.98 && nightClock > 1)) { r.shadowMap.needsUpdate = true; relight = false; nightClock = 0; }
    },
  };
}
