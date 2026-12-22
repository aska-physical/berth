// People, gulls and banners: the parts of the shore that move.
//
// Every person is the same small jointed figure. A vertex knows which limb it
// belongs to (`rig`), each person carries a pose, and the shader bends the
// joints. So 90 people, seated, standing and walking, are one draw call per
// phase, and walkers' legs keep time with the ground they cover.

import * as THREE from '../../vendor/three.bundle.min.js';
import { V, SHADE, clamp, lerp, rng } from './shore-kit.js';

// ---- The figure, 5.75 ft tall, facing +z -----------------------------------

const SLOT = { skin: 0, hair: 1, top: 2, legs: 3, shoe: 4, hat: 5 };

function figure(high) {
  const P = [], N = [], R = [], I = [], n = high ? 7 : 4;
  const vert = (p, q, part, slot) => { P.push(...p); N.push(...q); R.push(part, slot); return P.length / 3 - 1; };
  /** Stack of ellipses [y, rx, rz, x, z] joined into a closed limb. */
  const loft = (rings, part, slot, sides = n, caps = '') => { // caps: 'a' closes the first ring, 'b' the last; hidden ends stay open
    const id = rings.map(([y, rx, rz, x = 0, z = 0], j) => Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), up = rings[Math.max(0, j - 1)], dn = rings[Math.min(rings.length - 1, j + 1)], slope = (up[1] - dn[1]) / (dn[0] - up[0] || 1);
      const q = V(c / rx, slope / Math.max(rx, 0.05), s / rz).normalize(); return vert([x + c * rx, y, z + s * rz], [q.x, q.y, q.z], part, slot);
    }));
    const dir = rings[1][0] > rings[0][0];
    for (let j = 0; j < id.length - 1; j++) for (let i = 0; i < sides; i++) { const k = (i + 1) % sides, [a, b, c, d] = [id[j][i], id[j][k], id[j + 1][k], id[j + 1][i]]; dir ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); }
    for (const [ring, up, name] of [[0, !dir, 'a'], [id.length - 1, dir, 'b']]) { if (!caps.includes(name)) continue; const [y, , , x = 0, z = 0] = rings[ring], m = vert([x, y, z], [0, up ? 1 : -1, 0], part, slot); for (let i = 0; i < sides; i++) { const k = (i + 1) % sides; up ? I.push(m, id[ring][k], id[ring][i]) : I.push(m, id[ring][i], id[ring][k]); } }
  };
  const S = SLOT;
  loft([[2.72, 0.44, 0.31], [3.0, 0.53, 0.35], [3.5, 0.46, 0.3], [4.15, 0.58, 0.35], [4.55, 0.62, 0.32], [4.78, 0.42, 0.25], [4.9, 0.18, 0.17]], 0, S.top);
  loft([[4.82, 0.165, 0.165, 0, 0.01], [5.08, 0.15, 0.16, 0, 0.04]], 1, S.skin, high ? 5 : 4);
  loft([[4.99, 0.13, 0.17, 0, 0.09], [5.13, 0.25, 0.29, 0, 0.06], [5.36, 0.3, 0.35, 0, 0.03], [5.58, 0.27, 0.32, 0, 0.01], [5.74, 0.13, 0.16, 0, 0]], 1, S.skin, n, 'a');
  loft([[5.2, 0.29, 0.2, 0, -0.17], [5.44, 0.335, 0.33, 0, -0.05], [5.64, 0.3, 0.34, 0, 0.0], [5.8, 0.15, 0.18, 0, -0.01]], 1, S.hair, n, 'ab');
  for (const [k, s] of [[2, 1], [4, -1]]) {
    loft([[4.68, 0.13, 0.15, s * 0.6], [4.5, 0.165, 0.17, s * 0.68], [3.62, 0.125, 0.13, s * 0.76]], k, S.top, high ? 5 : 3);
    loft([[3.68, 0.12, 0.125, s * 0.76], [2.86, 0.085, 0.09, s * 0.78], [2.52, 0.075, 0.1, s * 0.78, 0.02]], k + 1, S.skin, high ? 5 : 3, 'b');
  }
  for (const [k, s] of [[6, 1], [8, -1]]) {
    loft([[2.98, 0.29, 0.31, s * 0.25], [2.4, 0.26, 0.28, s * 0.27], [1.5, 0.185, 0.2, s * 0.27]], k, S.legs, high ? 6 : 3);
    loft([[1.58, 0.18, 0.195, s * 0.27], [1.15, 0.17, 0.18, s * 0.27, -0.02], [0.2, 0.11, 0.13, s * 0.27]], k + 1, S.legs, high ? 6 : 3);
    loft([[0.28, 0.13, 0.2, s * 0.27, 0.02], [0.12, 0.165, 0.42, s * 0.27, 0.16], [0, 0.17, 0.44, s * 0.27, 0.17]], k + 1, S.shoe, high ? 5 : 4, 'a');
  }
  // Extras that some people wear: long hair, a skirt, a sun hat
  loft([[5.62, 0.27, 0.2, 0, -0.12], [5.2, 0.32, 0.17, 0, -0.2], [4.55, 0.26, 0.11, 0, -0.3]], 10, S.hair, high ? 6 : 4, 'b');
  loft([[3.42, 0.47, 0.32], [2.6, 0.6, 0.45], [1.75, 0.76, 0.6]], 11, S.top);
  loft([[5.56, 0.68, 0.72], [5.6, 0.66, 0.7], [5.66, 0.34, 0.37], [5.92, 0.29, 0.32]], 12, S.hat, high ? 9 : 5, 'ab');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('rig', new THREE.Float32BufferAttribute(R, 2)); g.setIndex(I);
  return g;
}

// pose = (seat 0 stand | 1 chair | 2 ground, step phase, step size, lean)  arms = (left raise, left bend, right raise, right bend)
// look = (skin, hair, extras: 1 long hair + 2 skirt + 4 hat, lamp light)
const RIG = /* glsl */ `
attribute vec2 rig; attribute vec4 pose; attribute vec4 arms; attribute vec4 look; attribute vec3 cTop; attribute vec3 cLegs;
vec3 turn(vec3 p, vec2 j, float a){ float c=cos(a), s=sin(a); vec2 d=p.yz-j; return vec3(p.x, j.x+d.x*c+d.y*s, j.y+d.y*c-d.x*s); }
void joint(inout vec3 p, inout vec3 n, vec2 j, float a){ p=turn(p,j,a); n=turn(n,vec2(0.),a); }
void figurePose(inout vec3 p, inout vec3 n){
  float part=rig.x, chair=step(.5,pose.x)*step(pose.x,1.5), ground=step(1.5,pose.x), sat=max(chair,ground);
  float ex=look.z, longHair=mod(ex,2.), skirt=mod(floor(ex/2.),2.), hat=floor(ex/4.);
  if((part>9.5&&part<10.5&&longHair<.5)||(part>10.5&&part<11.5&&(skirt<.5||sat>.5))||(part>11.5&&hat<.5)) p=vec3(0.,4.2,0.);
  float side=(part>5.5&&part<7.5)||(part>1.5&&part<3.5)?0.:3.14159;
  float w=sin(pose.y+side), amt=pose.z;
  if(part>5.5&&part<9.5){
    float hip=sat*1.5+amt*w*.52, knee=chair*-1.5+ground*-.5-amt*(.12+.62*max(0.,cos(pose.y+side)));
    if(ground>.5) hip=1.72;
    if(part==7.||part==9.) joint(p,n,vec2(1.54,0.),knee);
    joint(p,n,vec2(2.92,0.),hip);
  }
  if(part>1.5&&part<5.5){
    bool left=part<3.5; float up=(left?arms.x:arms.z)-amt*w*.42, el=(left?arms.y:arms.w)+amt*.35;
    if(part==3.||part==5.) joint(p,n,vec2(3.65,0.),el);
    joint(p,n,vec2(4.58,0.),up);
  }
  if(part>10.5&&part<11.5) { p.z+=(2.6-min(p.y,2.6))*amt*sin(pose.y*2.)*.05; }
  if(part<5.5||part>9.5) joint(p,n,vec2(2.92,0.),pose.w);
  p.y+=amt*(.05*cos(pose.y*2.)-.05) - chair*1.22 - ground*2.62;
}`;

const SKIN = ['#f0c8a4', '#e3b18a', '#c98f66', '#a06a45', '#7a4c31', '#5a3826'], HAIR = ['#2a211c', '#4a3324', '#7a5532', '#b98d55', '#a9a49a', '#1d1a1a', '#8a4a2a'];
const TOPS = ['#f1ece0', '#24384d', '#c65f49', '#7e9aa5', '#d9b45a', '#5d7a63', '#e8d6c0', '#8d9aa0', '#a8413c', '#35606b', '#dfe4e2', '#6d5a78', '#e59a7c', '#f1ece0', '#2f3437'], LEGS = ['#2b3848', '#3b4a5d', '#c8b894', '#55575a', '#262a2e', '#7d8a92', '#e2dac8', '#4e5a45', '#8a7355'];

function figureMaterials(kit) {
  const hook = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RIG}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; vec3 posed = position; figurePose(posed, objectNormal);');
    return s;
  };
  const palette = (name, list) => `vec3 ${name}(float k){ ${list.map((h, i) => { const c = new THREE.Color(h); return `if(k<${i + 1}.) return vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)});`; }).join(' ')} return vec3(.5); }`;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, vertexColors: false });
  m.onBeforeCompile = (s) => {
    hook(s); Object.assign(s.uniforms, { uGlowLevel: kit.uniforms.uNight, uWarm: kit.uniforms.uWarm });
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = posed; vGlow = look.w;
      float k = rig.y; vTint = k<.5 ? skinOf(look.x) : k<1.5 ? hairOf(look.y) : k<2.5 ? cTop : k<3.5 ? cLegs : k<4.5 ? vec3(.045,.042,.04) : vec3(.78,.68,.48);`)
      .replace('void main() {', `varying vec3 vTint; varying float vGlow; ${palette('skinOf', SKIN)} ${palette('hairOf', HAIR)}\nvoid main() {`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vGlow; uniform float uGlowLevel; uniform vec3 uWarm;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWarm * (vGlow * uGlowLevel);');
  };
  m.customProgramCacheKey = () => 'shore-person';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RIG}`).replace('#include <begin_vertex>', 'vec3 dn = vec3(0.,1.,0.); vec3 transformed = position; figurePose(transformed, dn);'); };
  d.customProgramCacheKey = () => 'shore-person-depth';
  return { m, d };
}

// ---- Who is where ----------------------------------------------------------

/** A closed walk: out along one line, a half circle, back along the other. */
function loopPath(a, b, half) {
  const A = V(a[0], 0, a[1]), B = V(b[0], 0, b[1]), len = A.distanceTo(B), t = B.clone().sub(A).normalize(), n = V(-t.z, 0, t.x);
  return (lane) => { // lane shifts a walker sideways without ever crossing the middle
    const r = half + lane, arc = Math.PI * r, total = 2 * len + 2 * arc;
    return { total, at(s) {
      s = ((s % total) + total) % total;
      if (s < len) return [A.x + t.x * s + n.x * r, A.z + t.z * s + n.z * r, Math.atan2(t.x, t.z)];
      s -= len; if (s < arc) { const q = s / r; return [B.x + n.x * r * Math.cos(q) + t.x * r * Math.sin(q), B.z + n.z * r * Math.cos(q) + t.z * r * Math.sin(q), Math.atan2(t.x * Math.cos(q) - n.x * Math.sin(q), t.z * Math.cos(q) - n.z * Math.sin(q))]; }
      s -= arc; if (s < len) return [B.x - t.x * s - n.x * r, B.z - t.z * s - n.z * r, Math.atan2(-t.x, -t.z)];
      s -= len; const q = s / r; return [A.x - n.x * r * Math.cos(q) - t.x * r * Math.sin(q), A.z - n.z * r * Math.cos(q) - t.z * r * Math.sin(q), Math.atan2(-t.x * Math.cos(q) + n.x * Math.sin(q), -t.z * Math.cos(q) + n.z * Math.sin(q))];
    } };
  };
}
/** A walk round a rectangle with softened corners. */
function ringPath({ x0, z0, x1, z1 }) {
  return (lane) => {
    const a = [x0 - lane, z0 - lane, x1 + lane, z1 + lane], R = 5, w = a[2] - a[0] - 2 * R, h = a[3] - a[1] - 2 * R, q = (Math.PI / 2) * R, total = 2 * (w + h) + 4 * q;
    const legs = [[a[0] + R, a[1], 1, 0, w], [a[2], a[1] + R, 0, 1, h], [a[2] - R, a[3], -1, 0, w], [a[0], a[3] - R, 0, -1, h]];
    return { total, at(s) {
      s = ((s % total) + total) % total;
      for (const [x, z, dx, dz, len] of legs) {
        if (s < len) return [x + dx * s, z + dz * s, Math.atan2(dx, dz)];
        s -= len;
        if (s < q) { const f = s / R, ex = x + dx * len, ez = z + dz * len, rx = -dz, rz = dx, c = Math.cos(f), k = Math.sin(f); return [ex + dx * R * k + rx * R * (1 - c), ez + dz * R * k + rz * R * (1 - c), Math.atan2(dx * c + rx * k, dz * c + rz * k)]; }
        s -= q;
      }
      return [legs[0][0], legs[0][1], Math.PI / 2];
    } };
  };
}

function cast(kit, plan) {
  const { ctx } = kit, L = ctx.layout.land, r = rng(909), high = ctx.high, k = high ? 1 : 0.45;
  const people = [];
  const pick = (a) => a[Math.floor(r() * a.length)];
  const dress = (o) => ({ s: 0.9 + r() * 0.16, skin: Math.floor(r() * 6), hair: Math.floor(r() * 7), extra: (r() < 0.42 ? 1 : 0) + (r() < 0.2 ? 2 : 0) + (r() < 0.12 ? 4 : 0), top: pick(TOPS), legs: pick(LEGS), lean: 0, arms: [0.05, 0.12, 0.05, 0.12], sit: 0, ...o });
  // Hands do something: hold a cup, rest on a hip, point, hold a phone.
  const GEST = [[0.05, 0.15, 0.05, 0.15], [0.1, 0.2, 0.5, 1.7], [-0.15, 0.9, 0.05, 0.2], [0.55, 1.6, 0.55, 1.6], [0.05, 0.1, 1.25, 0.25], [0.7, 1.35, 0.1, 0.2]];
  const add = (o) => people.push(dress(o));
  const group = (x, z, n, p = 1, y = 4.04, rad = 1.9) => { const a0 = r() * 6.283; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + (r() - 0.5) * 0.5, d = rad * (0.85 + r() * 0.3); add({ x: x + Math.sin(a) * d, y, z: z + Math.cos(a) * d, ry: a + Math.PI + (r() - 0.5) * 0.5, p, arms: pick(GEST), lean: 0.02 + r() * 0.05 }); } };

  // Seated. Fill whole tables first, the way people do.
  const sit = (tag, share, p) => {
    const S = plan.seats.filter((q) => q.tag === tag); let left = Math.round(S.length * share);
    for (let t = 0; left > 0 && t < 60; t++) { const i = Math.floor(r() * (S.length / 4)) * 4, seats = S.slice(i, i + 4); if (!seats.length || seats[0].used) continue; const n = Math.min(left, r() < 0.55 ? 2 : r() < 0.6 ? 4 : 3), from = r() < 0.5 ? 0 : 1; [0, 2, 1, 3].slice(0, n).forEach((j) => { const q = seats[(j + from) % 4]; q.used = true; add({ x: q.x, y: q.y, z: q.z, ry: q.ry, p, sit: 1, lean: 0.03 + r() * 0.14, arms: pick([[0.7, 0.85, 0.7, 0.85], [0.5, 1.1, 0.9, 1.3], [0.85, 0.75, 0.45, 1.0]]) }); left--; }); seats[0].used = true; }
  };
  sit('terrace', high ? 0.24 : 0.1, 1); sit('inside', high ? 0.12 : 0.04, 1); sit('upper', high ? 0.12 : 0, 1); sit('deck', high ? 0.3 : 0.15, 3);
  const T = L.terrace, S = L.shop, P = L.promenade, C = L.clubhouse, G = plan.garden;
  // Standing: by the gates, at the terrace, in front of the shop, in the arrival court.
  const A = ctx.layout.piers;
  group(A[0].x - 21, -4.3, 2, 1, 4.04, 1); group(A[1].x + 21, -4.3, 2, 1, 4.04, 1);
  if (high) { group(A[2].x + 21, -4.3, 2, 1, 4.04, 1); group(A[3].x - 21, -4.3, 2, 1, 4.04, 1); }
  group(T.x1 + 12, -42, 3); if (high) group(S.x0 + 28, -44, 2); if (high) group(C.cx + 24, C.z0 - 8, 3);
  group(plan.spine.x1 - 11, -118, 2, 1, 4.04, 1.5);
  if (high) { for (const [x, z, ry] of [[C.x0 + 38, C.z1 + 3.4, 0.2], [C.x0 + 41, C.z1 + 3.2, -0.4]]) add({ x, y: 16.5, z, ry, arms: [0.95, 0.5, 0.95, 0.5], lean: 0.1 }); }
  // Staff behind the bar, a customer at the desk, one in the shop
  add({ x: C.upper.x1 + 20, y: 4.06, z: C.z1 - 40.4, ry: 0, top: '#2f3437', legs: '#262a2e', arms: [0.6, 1.0, 0.6, 1.0], extra: 0 }); if (high) { add({ x: C.upper.x1 + 38, y: 4.06, z: C.z1 - 40.4, ry: 0.4, top: '#2f3437', legs: '#262a2e', arms: [0.4, 1.4, 0.8, 0.9], extra: 1 }); add({ x: C.x0 + 14, y: 4.06, z: C.z1 - 19, ry: 0, top: '#35606b', arms: [0.5, 1.2, 0.5, 1.2] }); add({ x: C.x0 + 13, y: 4.06, z: C.z1 - 12.6, ry: Math.PI, arms: [0.5, 1.0, 0.1, 0.2] }); }
  add({ x: S.x0 + 24, y: 4.06, z: S.z1 - 9, ry: -1.6, arms: [0.05, 0.1, 1.0, 0.5] });
  // Boules, with the thrower mid-swing
  const bx = G.x0 + 92, bz = -56; add({ x: bx, y: 4, z: bz, ry: Math.PI / 2, arms: [0.1, 0.2, 1.1, 0.1], lean: 0.18 }); if (high) for (const [dx, dz, ry] of [[-2, 9.4, 2.2], [14, 9.2, 3.4], [40, -8.6, 0.2]]) add({ x: bx + dx, y: 4, z: bz + dz, ry, arms: pick(GEST) });
  // Someone on a few of the benches
  let b = 0; for (const [x0, , x1] of plan.solids.filter((q) => Math.abs(q[2] - q[0] - 7.2) < 0.05)) if (b++ < (high ? 3 : 1)) add({ x: (x0 + x1) / 2 + (b % 2 ? 1.6 : -1.4), y: 4, z: -21.5, ry: 0, sit: 1, lean: -0.08, arms: [0.55, 0.9, 0.55, 0.9] });
  // Lawn: on the rugs, on the stage, a few on their feet
  plan.rugs.slice(0, high ? 7 : 3).forEach((q, i) => { for (const s of [-1, 1].slice(0, i % 3 === 2 ? 1 : 2)) { const x = q.x + Math.cos(q.ry) * s * 1.6, z = q.z - Math.sin(q.ry) * s * 1.6; add({ x, y: 4.05, z, ry: Math.PI + q.ry - s * 0.35, sit: 2, lean: -0.3, arms: r() < 0.5 ? [-0.75, 0.1, -0.75, 0.1] : [0.6, 0.6, -0.75, 0.1], p: 2, extra: r() < 0.5 ? 1 : 0 }); } });
  const st = plan.stage; add({ x: st.x, y: st.y, z: st.z + 6, ry: 0, p: 2, arms: [0.2, 0.5, 0.8, 1.7], extra: 1, top: '#c65f49' }); if (high) { add({ x: st.x - 7, y: st.y, z: st.z + 2, ry: 0.25, p: 2, arms: [0.7, 1.2, 0.35, 0.9], extra: 0 }); add({ x: st.x + 7, y: st.y, z: st.z + 2, ry: -0.25, p: 2, arms: [0.55, 1.1, 0.75, 0.9], extra: 4 }); }
  if (high) group(st.x - 60, st.z + 16, 3, 2, 4.03);

  // Walkers. Each has a loop, a lane on it and a pace; pairs share both.
  const W = [], walk = (path, lane, s0, v, p) => { people.push(dress({ x: 0, y: 4.02, z: 0, ry: 0, p, walk: { path: path(lane), s0, v } })); W.push(1); };
  const prom = loopPath([P.x0 + 8, -12.4], [P.x1 - 10, -12.4], 3.6), spine = loopPath([plan.spine.x0 + 8.6, -140], [plan.spine.x0 + 8.6, -34], 3.4), lawn = ringPath(plan.lawnRing);
  const N = high ? 11 : 6; for (let i = 0; i < N; i++) { const s0 = (i / N) * 1190 + r() * 26, v = 4.1 + r() * 0.7, lane = -1 + r() * 0.4; walk(prom, lane, s0, v, 1); if (i % 3 === 0 && high) walk(prom, lane + 1.9, s0 + 0.5, v, 1); }
  walk(prom, 2.15, 300, 9.2, 1); // a runner, on a lane outside everyone else
  for (let i = 0; i < (high ? 3 : 1); i++) walk(spine, r() * 0.6, i * 84, 4.1 + r() * 0.4, 1);
  for (let i = 0; i < (high ? 4 : 2); i++) walk(lawn, -1 + r() * 2, i * 97 + r() * 20, 3.8 + r() * 0.5, 2);
  return people;
}

export function buildPeople(kit, plan) {
  const { ctx } = kit, all = cast(kit, plan), geo = figure(ctx.high), { m, d } = figureMaterials(kit), sets = [];
  for (const p of [1, 2, 3]) {
    const list = all.filter((o) => (o.p || 1) === p); if (!list.length) continue;
    list.sort((a, b) => (a.walk ? 0 : 1) - (b.walk ? 0 : 1)); // walkers first, so only the head of each buffer is rewritten
    const g = geo.clone(), n = list.length, A = { pose: 4, arms: 4, look: 4, cTop: 3, cLegs: 3 }, at = {};
    for (const [k, s] of Object.entries(A)) { at[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, at[k]); }
    const mesh = new THREE.InstancedMesh(g, m, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = V(0, 1, 0), c = new THREE.Color();
    list.forEach((o, i) => {
      mesh.setMatrixAt(i, M.compose(V(o.x, o.y, o.z), Q.setFromAxisAngle(up, o.ry), V(o.s, o.s, o.s)));
      at.pose.setXYZW(i, o.sit, 0, o.walk ? 1 : 0, o.lean + (o.walk ? 0.045 : 0)); at.arms.setXYZW(i, ...o.arms);
      at.look.setXYZW(i, o.skin + 0.5, o.hair + 0.5, o.extra, o.walk ? 0.3 : kit.glowAt(o.x, o.y + 4.5, o.z) * 1.1);
      c.set(o.top); at.cTop.setXYZ(i, c.r, c.g, c.b); c.set(o.legs); at.cLegs.setXYZ(i, c.r, c.g, c.b);
    });
    const walkers = list.filter((o) => o.walk);
    if (walkers.length) { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); at.pose.setUsage(THREE.DynamicDrawUsage); at.look.setUsage(THREE.DynamicDrawUsage); }
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = d; mesh.name = `shore-people-${p}`;
    ctx.land[p].add(mesh); sets.push({ mesh, walkers, at, list, p });
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = V(0, 1, 0), pos = V(0, 0, 0), sc = V(1, 1, 1);
  let frame = 0;
  function update(t) {
    frame++;
    for (const { mesh, walkers, at, p } of sets) {
      if (!walkers.length || ctx.live.k[p - 1] < 0.01) continue;
      walkers.forEach((o, i) => {
        const s = o.walk.s0 + t * o.walk.v, [x, z, ry] = o.walk.path.at(s), run = o.walk.v > 7;
        mesh.setMatrixAt(i, M.compose(pos.set(x, o.y, z), Q.setFromAxisAngle(up, ry), sc.setScalar(o.s)));
        at.pose.setY(i, (s / ((run ? 5.2 : 2.9) * o.s)) * Math.PI); at.pose.setZ(i, run ? 1.5 : 0.92);
        if ((frame + i) % 12 === 0) at.look.setW(i, kit.glowAt(x, o.y + 4.5, z) * 1.1); // lamps passing overhead
      });
      mesh.instanceMatrix.needsUpdate = true; at.pose.needsUpdate = true; at.look.needsUpdate = true;
    }
  }
  return { update, count: all.length };
}

// ---- Gulls -----------------------------------------------------------------

export function buildGulls(kit) {
  const { ctx } = kit, n = ctx.high ? 14 : 7, r = rng(33), B = ctx.layout.bounds;
  // Body and two bent wings. x is along the span, z is forward.
  const P = [], C = [], I = [], v = (x, y, z, c) => { P.push(x, y, z); C.push(c, c, c * 1.0); return P.length / 3 - 1; };
  const nose = v(0, 0, 0.95, 0.9), tail = v(0, 0.02, -0.95, 0.85), top = v(0, 0.16, 0.05, 0.95), bot = v(0, -0.15, 0.1, 0.9), l = v(0.17, 0, 0.1, 0.95), q = v(-0.17, 0, 0.1, 0.95);
  I.push(nose, l, top, nose, top, q, nose, bot, l, nose, q, bot, tail, top, l, tail, q, top, tail, l, bot, tail, bot, q);
  for (const s of [1, -1]) { const a = v(s * 0.1, 0.05, 0.42, 0.75), b = v(s * 0.1, 0.05, -0.3, 0.75), c = v(s * 1.15, 0.05, 0.5, 0.72), d = v(s * 1.15, 0.05, -0.16, 0.72), e = v(s * 2.35, 0.05, -0.12, 0.08); I.push(a, c, b, b, c, d, c, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const beat = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute('beat', beat);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 beat;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float a = abs(position.x), f = sin(beat.x) * beat.y; transformed.y += a * (f * .5 + .10) + max(0., a - 1.15) * (f * .35 - .22 + cos(beat.x) * beat.y * .3); }'); };
  m.customProgramCacheKey = () => 'shore-gull';
  const mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; mesh.name = 'shore-gulls'; ctx.land[1].add(mesh);
  const flock = Array.from({ length: n }, (_, i) => { const shore = i % 3; return { x: shore === 0 ? lerp(60, 700, r()) : shore === 1 ? lerp(700, B.x1 + 40, r()) : lerp(B.x0 - 160, 60, r()), z: lerp(-60, 330, r()), rad: 34 + r() * 70, y: 46 + r() * 62, v: (r() < 0.5 ? -1 : 1) * (22 + r() * 9), a: r() * 6.3, sq: 0.55 + r() * 0.4, ph: r() * 9 }; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), p = V(0, 0, 0), s = V(1, 1, 1);
  return {
    update(t) {
      flock.forEach((b, i) => {
        const a = b.a + (t * b.v) / b.rad, d = Math.sign(b.v), x = b.x + Math.cos(a) * b.rad, z = b.z + Math.sin(a) * b.rad * b.sq;
        const hx = -Math.sin(a) * d, hz = Math.cos(a) * b.sq * d, glide = clamp(0.5 + 1.4 * Math.sin(t * 0.33 + b.ph));
        E.set(0, Math.atan2(hx, hz), d * 0.38); Q.setFromEuler(E);
        mesh.setMatrixAt(i, M.compose(p.set(x, b.y + Math.sin(t * 0.4 + b.ph) * 5, z), Q, s));
        beat.setXY(i, t * 9 + b.ph * 3, 0.12 + 0.88 * (1 - glide));
      });
      mesh.instanceMatrix.needsUpdate = true; beat.needsUpdate = true;
    },
  };
}

// ---- Banners ---------------------------------------------------------------

/** Three tall banners by the clubhouse: buff, magenta, cyan, the colours of a chart. */
export function buildFlags(kit, plan) {
  const { ctx } = kit, T = ctx.layout.land.terrace, z = -29.6, h = 36, P = [], N = [], C = [], K = [], I = [], w = 4.4, tall = 17, nx = 6, ny = ctx.high ? 16 : 9;
  [SHADE.buff, SHADE.magenta, SHADE.cyan].forEach((color, k) => {
    const x = T.x1 + 6 + k * 8.5, c = new THREE.Color(color);
    kit.bar(1, 'matte', [x, 3.9, z], [x, 4.35, z], 0.55, SHADE.metal, 10);
    kit.bar(1, 'matte', [x, 4.2, z], [x, 4 + h, z], 0.24, '#e7e2d6', 8, 0.13);
    kit.bar(1, 'matte', [x, 4 + h, z], [x, 4 + h + 0.4, z], 0.22, '#c9a45a', 8, 0.08);
    kit.bar(1, 'matte', [x, 4 + h - 0.7, z], [x + w + 0.3, 4 + h - 0.7, z], 0.055, '#e7e2d6', 5);
    const i0 = P.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { P.push(x + 0.28 + (i / nx) * w, 4 + h - 0.8 - (j / ny) * tall, z); N.push(0, 0, 1); C.push(c.r, c.g, c.b); K.push(i / nx, j / ny, k); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = i0 + j * (nx + 1) + i, b = a + 1, d = a + nx + 1; I.push(a, d, d + 1, a, d + 1, b); }
    plan.solids.push([x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1]);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('cloth', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: kit.uniforms.uTime, uGust: kit.uniforms.uGust, uGlowLevel: kit.uniforms.uNight });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 cloth; uniform float uTime; uniform float uGust;
      // Held along the top and the pole; free at the lower outer corner.
      float swell(vec2 c, float k){ float a=c.x*(.25+.75*c.y); return a*(sin(uTime*2.6-c.x*3.2-c.y*4.6+k*1.7)*.75+sin(uTime*4.3-c.x*5.+c.y*2.4+k)*.28+.35*c.y)*(.5+uGust); }`)
      .replace('#include <beginnormal_vertex>', `float e=.04; float s0=swell(cloth.xy,cloth.z), sx=(swell(cloth.xy+vec2(e,0.),cloth.z)-s0)/(e*${w.toFixed(1)}), sy=(swell(cloth.xy+vec2(0.,e),cloth.z)-s0)/(e*${tall.toFixed(1)}); vec3 objectNormal=normalize(vec3(-sx,sy,1.));`)
      .replace('#include <begin_vertex>', 'vec3 transformed=position; transformed.z+=s0; transformed.x-=abs(s0)*cloth.x*.25;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlowLevel;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (.10 + .22*uGlowLevel);');
  };
  m.customProgramCacheKey = () => 'shore-flag';
  const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'shore-flags'; mesh.frustumCulled = false; ctx.land[1].add(mesh);
  for (let k = 0; k < 3; k++) kit.light(T.x1 + 8 + k * 8.5, 6, z + 5, 0.5, 14);
}

// ---- Soft contact shade ----------------------------------------------------

/** Dark soft pools under cars and trees. They ground things when the sun's shadow is weak. */
export function buildShade(kit, plan) {
  const { ctx } = kit;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vUv; void main(){ vec2 d = abs(vUv - .5) * 2.; float r = length(max(d - .35, 0.) / .65); gl_FragColor = vec4(0.02, 0.022, 0.03, .5 * pow(max(0., 1. - r), 1.5)); }',
  });
  const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
  for (const p of [1, 2]) {
    const list = [...(plan.carShade || []).filter((q) => q[2] === p).map(([x, z, , L]) => [x, 4.02, z, 8.2, L + 2.6]), ...plan.shade.filter((q) => q[4] === p).map(([x, y, z, s]) => [x, y, z, s * 1.7, s * 1.7])];
    if (!list.length) continue;
    const m = new THREE.InstancedMesh(g, mat, list.length), M = new THREE.Matrix4();
    list.forEach(([x, y, z, w, d], i) => m.setMatrixAt(i, M.makeScale(w, 1, d).setPosition(x, y, z)));
    m.renderOrder = 1; m.name = `shore-shade-${p}`; ctx.land[p].add(m);
  }
}
