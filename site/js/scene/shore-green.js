// Everything that grows, plus the countryside behind the marina: trees, shrubs,
// dune grass, rocks at the ends of the quay and a scatter of pale houses.
//
// Leaves are small cards cut from one painted sheet. Their normals point out
// from the middle of the crown instead of from each card, so a tree shades as
// one soft mass and still has a ragged, leafy edge.

import * as THREE from '../../vendor/three.bundle.min.js';
import { SHADE, V, clamp, lerp, rng } from './shore-kit.js';
import { noise } from './shore-ground.js';

// ---- Leaf sheet ------------------------------------------------------------

/** Left half: a spray of round leaves. Right half: pine needles. A solid patch at the foot serves bark and grass. */
function leafSheet() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), r = rng(17);
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 210; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 104, x = 128 + Math.cos(a) * d, y = 122 + Math.sin(a) * d * 0.92, l = 9 + r() * 9, v = Math.round(150 + r() * 90 + (1 - d / 104) * -25);
    g.save(); g.translate(x, y); g.rotate(r() * 6.283); g.fillStyle = `rgb(${v},${Math.min(255, v + 8)},${Math.round(v * 0.86)})`;
    g.beginPath(); g.ellipse(0, 0, l, l * 0.55, 0, 0, 7); g.fill(); g.restore();
  }
  for (let k = 0; k < 46; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 82, x = 384 + Math.cos(a) * d, y = 122 + Math.sin(a) * d * 0.9;
    for (let i = 0; i < 22; i++) { const b = r() * 6.283, l = 15 + r() * 16, v = Math.round(130 + r() * 110); g.strokeStyle = `rgb(${v},${Math.min(255, v + 6)},${Math.round(v * 0.88)})`; g.lineWidth = 2.1 + r() * 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); }
  }
  g.fillStyle = '#ffffff'; g.fillRect(0, 238, W, 18);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const SOLID = [0.25, 0.03]; // uv of the opaque patch

// ---- Plant shapes ----------------------------------------------------------

/** Small collector for one plant geometry: position, normal, uv, colour and how far each vertex bends in the wind. */
function sprout() {
  const d = { p: [], n: [], u: [], c: [], b: [], i: [] };
  const v = (p, n, u, c, b) => { d.p.push(...p); d.n.push(...n); d.u.push(...u); d.c.push(c.r, c.g, c.b); d.b.push(b); return d.p.length / 3 - 1; };
  return {
    d,
    /** A leaf card centred at q, `size` wide, facing `face`, shaded as if its normal were `norm`. */
    card(q, size, face, norm, half, c, bend, roll) {
      const e1 = V(0, 1, 0).cross(face); if (e1.lengthSq() < 1e-4) e1.set(1, 0, 0); e1.normalize();
      const e2 = face.clone().cross(e1).normalize(), cs = Math.cos(roll), sn = Math.sin(roll);
      const a = e1.clone().multiplyScalar(cs).addScaledVector(e2, sn).multiplyScalar(size / 2), b = e2.clone().multiplyScalar(cs).addScaledVector(e1, -sn).multiplyScalar(size / 2);
      const u0 = half ? 0.5 : 0, k = [];
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w = q.clone().addScaledVector(a, s).addScaledVector(b, t); const nn = norm.clone().multiplyScalar(2).add(w.clone().sub(q).multiplyScalar(0.6 / size)).normalize(); k.push(v([w.x, w.y, w.z], [nn.x, nn.y, nn.z], [u0 + (s + 1) * 0.24 + 0.01, 0.09 + (t + 1) * 0.45], c, bend)); }
      d.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    },
    /** A tapered limb through points. */
    limb(pts, r0, r1, sides, c) {
      const rings = pts.map((q, j) => {
        const t = (pts[Math.min(pts.length - 1, j + 1)].clone().sub(pts[Math.max(0, j - 1)])).normalize();
        const e1 = V(0, 0, 1).cross(t).normalize(), e2 = t.clone().cross(e1), r = lerp(r0, r1, j / (pts.length - 1));
        return Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * Math.PI * 2, o = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)); return v([q.x + o.x * r, q.y + o.y * r, q.z + o.z * r], [o.x, o.y, o.z], SOLID, c.clone().multiplyScalar(0.8 + 0.3 * ((i * 7) % 5) / 5), clamp(q.y / 60) * 0.35); });
      });
      for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < sides; i++) d.i.push(rings[j][i], rings[j + 1][i], rings[j + 1][i + 1], rings[j][i], rings[j + 1][i + 1], rings[j][i + 1]);
    },
    blade(x, z, h, lean, dir, w, c0, c1) {
      const cx = Math.cos(dir), sx = Math.sin(dir), px = -sx * w, pz = cx * w, at = (t) => [x + cx * lean * t * t, h * t, z + sx * lean * t * t];
      const n = [cx * 0.25, 0.95, sx * 0.25], m = at(0.55), e = at(1), cm = c0.clone().lerp(c1, 0.6);
      const a = v([x - px, 0, z - pz], n, SOLID, c0, 0), b = v([x + px, 0, z + pz], n, SOLID, c0, 0), f = v([m[0] - px * 0.7, m[1], m[2] - pz * 0.7], n, SOLID, cm, 0.35), g = v([m[0] + px * 0.7, m[1], m[2] + pz * 0.7], n, SOLID, cm, 0.35), t = v(e, n, SOLID, c1, 1);
      d.i.push(a, b, g, a, g, f, f, g, t);
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); g.setAttribute('bend', new THREE.Float32BufferAttribute(d.b, 1));
      g.setIndex(d.i); return g;
    },
  };
}
const unit = (r) => { const y = r() * 2 - 1, a = r() * Math.PI * 2, k = Math.sqrt(1 - y * y); return V(Math.cos(a) * k, y, Math.sin(a) * k); };

/** Fill lumps with leaf cards. Lumps are [x, y, z, rx, ry]. */
function foliage(s, r, lumps, cards, size, half, dark, light, centre, yLo, yHi) {
  const total = lumps.reduce((t, l) => t + l[3] * l[3], 0);
  for (const [x, y, z, rx, ry] of lumps) {
    const n = Math.max(3, Math.round((cards * rx * rx) / total));
    for (let i = 0; i < n; i++) {
      const o = unit(r); if (o.y < -0.45) o.y *= -0.6;
      const k = 0.62 + 0.34 * Math.sqrt(r()), q = V(x + o.x * rx * k, y + o.y * ry * k, z + o.z * rx * k);
      const out = q.clone().sub(centre).normalize().multiplyScalar(0.7).add(o.clone().multiplyScalar(0.6)).add(V(0, 0.25, 0)).normalize();
      const face = o.clone().add(unit(r).multiplyScalar(0.75)).normalize();
      const lit = clamp(0.62 * ((q.y - yLo) / (yHi - yLo)) + 0.38 * (o.y * 0.5 + 0.5)) * (0.86 + r() * 0.28);
      s.card(q, size * (0.8 + r() * 0.45), face, out, half, dark.clone().lerp(light, clamp(lit)), clamp(q.y / 40) + 0.12, r() * 6.283);
    }
  }
}

function roundTree(seed, cards, size) { // 22 ft, a tidy street tree with a broken outline
  const r = rng(seed), s = sprout(), bark = new THREE.Color(SHADE.bark);
  s.limb([V(0, -0.5, 0), V(0.1, 4, 0.05), V(0.25, 9.5, -0.1), V(0.1, 14, 0)], 0.5, 0.2, 6, bark);
  for (const a of [0.4, 2.5, 4.4]) s.limb([V(0.15, 7.6 + a * 0.3, 0), V(Math.cos(a) * 2.2, 10.5 + a * 0.2, Math.sin(a) * 2.2), V(Math.cos(a) * 3.6, 13, Math.sin(a) * 3.6)], 0.2, 0.07, 4, bark);
  const L = [[0, 15.4, 0, 5.4, 5.2], [3.2, 13, 1.4, 4, 3.6], [-3.2, 13.4, 1.0, 4, 3.8], [0.6, 12.6, -3.3, 4, 3.6], [-0.8, 12.2, 3.2, 3.8, 3.2], [0.9, 18.2, 0.4, 3.6, 3.4]];
  foliage(s, r, L, cards, size, 0, new THREE.Color('#3d5229'), new THREE.Color('#93a858'), V(0, 12, 0), 9, 21.5);
  return s.done();
}

function pine(seed, cards, size, fine) { // 34 ft, wind-shaped, foliage in flat plates near the top
  const r = rng(seed), s = sprout(), bark = new THREE.Color(SHADE.pineBark);
  const lean = 2.6, T = (t) => V(lean * t * t + Math.sin(t * 5) * 0.35, 28 * t - 0.5, Math.sin(t * 3.4) * 0.9);
  s.limb((fine ? [0, 0.2, 0.42, 0.64, 0.84, 1] : [0, 0.3, 0.65, 1]).map(T), 0.78, 0.24, fine ? 7 : 5, bark);
  const pads = [], n = fine ? 8 : 6;
  for (let i = 0; i < n; i++) {
    const t = 0.56 + (i / n) * 0.42, a = i * 2.4 + r() * 0.5, reach = lerp(8.2, 3.2, i / n) * (0.8 + r() * 0.35), b = T(t), e = V(b.x + Math.cos(a) * reach, b.y + 3 + r() * 1.6, b.z + Math.sin(a) * reach);
    s.limb([b, b.clone().lerp(e, 0.55).add(V(0, -0.5, 0)), e], 0.22, 0.07, fine ? 4 : 3, bark);
    pads.push([e.x, e.y + 0.9, e.z, 4.7 - (i / n) * 0.9, 1.7]);
  }
  const top = T(1); pads.push([top.x, top.y + 2.6, top.z, 5.2, 2.3]);
  foliage(s, r, pads, cards, size, 1, new THREE.Color('#2b4030'), new THREE.Color('#728a50'), V(top.x * 0.6, 20, 0), 17, 33);
  return s.done();
}

function shrub(seed, cards, size) {
  const r = rng(seed), s = sprout();
  foliage(s, r, [[0, 1.3, 0, 1.9, 1.5], [1.2, 1.0, 0.7, 1.3, 1.1], [-1.1, 1.1, -0.5, 1.4, 1.2]], cards, size, 0, new THREE.Color('#40552f'), new THREE.Color('#9aa866'), V(0, 0.2, 0), 0, 2.8);
  return s.done();
}

function farTree(seed, cards) { // for the hills: only the crown matters
  const r = rng(seed), s = sprout();
  foliage(s, r, [[0, 10, 0, 7, 8.5], [4.5, 7.5, 2, 5.5, 6], [-4.5, 8, -2, 5.5, 6.5]], cards, 9.5, 0, new THREE.Color('#33462a'), new THREE.Color('#7c9150'), V(0, 6, 0), 1, 19);
  return s.done();
}

function tuft(seed, blades) {
  const r = rng(seed), s = sprout(), base = new THREE.Color('#6f7646'), tip = new THREE.Color('#d8cb94');
  for (let i = 0; i < blades; i++) { const a = (i / blades) * 6.283 + r() * 0.6, q = r() * 0.32; s.blade(Math.cos(a) * q, Math.sin(a) * q, 1.2 + r() * 1.5, 0.4 + r() * 0.8, a, 0.034 + r() * 0.022, base, tip.clone().lerp(base, r() * 0.45)); }
  return s.done();
}

// ---- Material --------------------------------------------------------------

function leafMaterial(kit) {
  const m = new THREE.MeshStandardMaterial({ map: leafSheet(), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: kit.uniforms.uTime, uGlowLevel: kit.uniforms.uNight, uWarm: kit.uniforms.uWarm, uGust: kit.uniforms.uGust });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float bend; attribute float iGlow; varying float vGlow; uniform float uTime; uniform float uGust;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vGlow = iGlow;
      { vec3 o = instanceMatrix[3].xyz; float k = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        float g = sin(uTime*1.1 + o.x*.021 + o.z*.017) * .6 + sin(uTime*2.3 + o.x*.09 - o.z*.06 + position.y*.12) * .4;
        float f = sin(uTime*6.1 + position.x*1.7 + position.z*1.3 + o.x) * .10;
        vec3 w = vec3(.86, 0., -.5) * (g + .55) * bend * bend * uGust + vec3(f, f*.6, f) * bend * (.35 + .4*uGust);
        transformed += (transpose(mat3(instanceMatrix)) * w) / k; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uGlowLevel; uniform vec3 uWarm;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWarm * (vGlow * uGlowLevel);')
      // Low sun shines through leaves: brightest when you look towards it.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float through = pow(clamp(dot(-normalize(vViewPosition), directionalLights[0].direction), 0., 1.), 4.);
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(1.,.95,.55) * (.035 + .16 * through);
      #endif`);
  };
  m.customProgramCacheKey = () => 'shore-leaf';
  return m;
}

/** Turn a list of {x, y, z, s, ry, tint} into one instanced mesh. */
function plant(kit, mat, geo, list, phase, { cast = true, name = 'plants', squash = 0.12 } = {}) {
  if (!list.length) return null;
  const m = new THREE.InstancedMesh(geo.clone(), mat, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = V(0, 1, 0), c = new THREE.Color();
  const glow = new Float32Array(list.length), r = rng(list.length * 7 + phase);
  list.forEach((o, i) => {
    const s = o.s || 1;
    M.compose(V(o.x, o.y, o.z), Q.setFromAxisAngle(up, o.ry ?? r() * 6.283), V(s, s * (1 + (r() - 0.5) * 2 * squash), s));
    m.setMatrixAt(i, M);
    c.set(o.tint || '#ffffff').multiplyScalar(0.86 + r() * 0.28); c.r *= 0.94 + r() * 0.14; m.setColorAt(i, c);
    glow[i] = kit.glowAt(o.x, o.y + (o.mid ?? 2), o.z) * 0.9;
  });
  m.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(glow, 1));
  m.castShadow = cast; m.receiveShadow = true; m.name = `shore-${name}-${phase}`;
  m.computeBoundingSphere();
  kit.ctx.land[phase].add(m);
  return m;
}

// ---- Where things grow -----------------------------------------------------

export function buildGreen(kit, plan) {
  const { ctx } = kit, high = ctx.high, { height, dOf, zOf } = plan.terrain, L = ctx.layout.land, B = ctx.layout.bounds;
  const r = rng(2024);
  kit.uniforms.uGust = { value: 0.8 };
  const mat = leafMaterial(kit);

  // Ground that is taken: [x0, z0, x1, z1]
  const taken = [L.promenade, L.clubhouse, L.terrace, L.shop, L.lawn, L.parking, L.stack, L.lane, L.yard].map((q) => [q.x0, q.z0, q.x1, q.z1]);
  taken.push([plan.spine.x0, plan.street.z1, L.shop.x1 + 3, 0], [B.x0, -26, B.x1, 0], [L.road.main.x - 13, L.road.back.z, L.road.main.x + 34, plan.street.z1], [L.road.back.x0, L.road.back.z - 13, L.road.back.x1, L.road.back.z + 13], [plan.street.x1 - 20, L.parking.z0, plan.street.x1 + 2, plan.street.z1], [plan.garden.x0 + 84, -66, plan.garden.x0 + 146, -46], [L.lane.x0, L.road.back.z, L.lane.x1, 0]);
  const cab = plan.cabins.map((c) => [c.cx - 10, c.cz - 13, c.cx + 10, c.cz + 17]);
  const cp = plan.cabinPath; cab.push([cp.xL - 8, cp.mid - 4, cp.xR + 8, cp.mid + 4], [cp.xR - 1, cp.mid, cp.xR + 7, cp.z1 + 21], [cp.xL - 8, cp.z1 + 13, cp.xR + 1, cp.z1 + 21], [cp.xL - 8, cp.mid, cp.xL + 1, cp.z1 + 20]);
  const near = (pts, x, z, w) => pts.some(([a, b]) => Math.hypot(a - x, b - z) < w);
  const free = (x, z, pad = 0) => ![...taken, ...cab].some(([a, b, c, d]) => x > a - pad && x < c + pad && z > b - pad && z < d + pad)
    && !near(plan.boardwalk, x, z, 5 + pad) && !plan.roadsOut.some((p) => near(p, x, z, 20 + pad)) && !near(plan.gardenPaths, x, z, 4.4 + pad * 0.5);
  const put = (list, x, z, o) => list.push({ x, z, y: o.y ?? height(x, z) - 0.15, ...o });

  const rounds = { 1: [], 2: [] }, pines = [], shrubs = { 1: [], 2: [] }, far = [], grass = { 1: [], 2: [] };
  for (const t of plan.trees.round) rounds[t.p].push({ x: t.x, y: t.y ?? 4, z: t.z, s: t.s, mid: 10 });

  const G = plan.garden, spaced = (list, x, z, d) => list.every((q) => Math.hypot(q.x - x, q.z - z) > d);
  const scatter = (n, x0, z0, x1, z1, pad, gap, list, make) => { for (let k = 0, tries = 0; k < n && tries < n * 14; tries++) { const x = lerp(x0, x1, r()), z = lerp(z0, z1, r()); if (free(x, z, pad) && spaced(list, x, z, gap)) { put(list, x, z, make()); k++; } } };
  // Pine grove in the garden, thickening towards the working yard so it screens it.
  scatter(high ? 16 : 9, G.x0 + 6, -226, G.x1 + 6, -36, 6, 21, pines, () => ({ s: 0.72 + r() * 0.4, mid: 16 }));
  for (let z = -214; z < -36; z += 19) put(pines, L.lane.x0 - 15 + (r() - 0.5) * 5, z + (r() - 0.5) * 7, { s: 0.7 + r() * 0.35, mid: 16 });
  // Dune pines to the west, around where the cabins may go one day.
  const grove = (n, cx, cz, rx, rz, s0) => { for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) { const a = r() * 6.283, d = Math.sqrt(r()), x = cx + Math.cos(a) * d * rx, z = cz + Math.sin(a) * d * rz; if (free(x, z, 6) && spaced(pines, x, z, 13)) { put(pines, x, z, { s: (s0 + r() * 0.4) * (1.08 - 0.3 * d), mid: 16 }); k++; } } };
  grove(high ? 9 : 5, -26, -112, 52, 34, 0.7); grove(high ? 13 : 7, -170, -200, 70, 60, 0.75); grove(high ? 11 : 6, -20, -318, 74, 40, 0.8); grove(high ? 7 : 3, -300, -330, 70, 60, 0.8);
  // Rows along the drive and behind the car park.
  for (let z = L.road.back.z + 28; z < plan.street.z1 - 30; z += 29) if (free(L.road.main.x - 20, z, 1)) put(rounds[1], L.road.main.x - 20, z, { s: 0.95 + r() * 0.2, mid: 11 });
  for (let x = L.parking.x0 + 6; x < L.parking.x1 + 20; x += 27) put(rounds[1], x + r() * 4, L.road.back.z + 24 + r() * 3, { s: 0.9 + r() * 0.35, mid: 11 });
  for (let x = L.road.back.x0; x < L.road.back.x1; x += 25) put(rounds[1], x + r() * 7, L.road.back.z - 26 - r() * 9, { s: 0.95 + r() * 0.45, mid: 11 });
  scatter(high ? 26 : 12, L.parking.x1 + 14, L.road.back.z + 20, G.x1 + 10, -30, 9, 22, rounds[1], () => ({ s: 0.75 + r() * 0.4, mid: 11 }));
  scatter(high ? 11 : 6, L.yard.x1 + 8, -400, B.x1 + 130, -60, 8, 24, pines, () => ({ s: 0.8 + r() * 0.4, mid: 16 }));
  // Around the lawn and court
  for (const [x, z] of [[L.lawn.x0 - 8, -132], [L.lawn.x0 - 9, -100], [L.lawn.x0 - 8, -68]]) put(rounds[1], x, z, { s: 0.85 + r() * 0.2, mid: 11 });
  for (const f of [0.1, 0.9]) rounds[2].push({ x: lerp(L.lawn.x0, L.lawn.x1, f), y: 4, z: L.lawn.z0 + 17, s: 0.95, mid: 11 });

  // Belts over the hills. Woods follow one slow noise, so they join into shapes.
  const want = high ? 1000 : 300;
  for (let k = 0, tries = 0; k < want && tries < 40000; tries++) {
    const t = r(), z = -462 - 1500 * Math.pow(t, 1.7), x = lerp(-1500, 2300, r()), w = noise(x / 230 + 3, z / 160) * 0.72 + noise(x / 70 + 8, z / 60) * 0.28;
    // Hedgerows run along the edges of the fields painted on the terrain.
    const fu = (((x + z * 0.35) / 210) % 1 + 1) % 1, fv = (((z - x * 0.2) / 170) % 1 + 1) % 1, hedge = Math.min(fu * 210, fv * 170) < 7 && noise(x / 120 + 20, z / 120) > 0.42;
    if (w < 0.62 && !hedge) continue;
    if (plan.roadsOut.some((p) => near(p, x, z, 30)) || plan.houses.some(([a, b]) => Math.hypot(a - x, b - z) < 48)) continue;
    if (dOf(x, z) < 130) continue;
    put(far, x, z, { s: hedge && w < 0.62 ? 0.45 + r() * 0.45 : 0.85 + r() * 0.75 }); k++;
  }

  // Shrubs: under the pines, round the houses, in the strips.
  scatter(high ? 90 : 36, B.x0 - 160, -330, B.x1 + 120, -30, 2.4, 5, shrubs[1], () => ({ s: 0.8 + r() * 0.9 }));
  for (const b of plan.beds) {
    const inGap = (x) => (b.gaps || []).some(([a, c]) => x > a - 2 && x < c + 2);
    const w = b.x1 - b.x0;
    for (let i = 0; i < b.n * (high ? 1 : 0.6); i++) { const x = b.x0 + w * r(), z = lerp(b.z0, b.z1, r()); if (!inGap(x)) grass[b.p].push({ x, y: b.y - 0.05, z, s: (0.72 + r() * 0.4) * b.tall, tint: b.flower && r() < 0.4 ? '#e8c4d8' : '#ffffff' }); }
    if (b.gaps || b.tall === 1) for (let i = 0; i < w / 9; i++) { const x = b.x0 + 2 + (w - 4) * r(); if (!inGap(x)) shrubs[b.p].push({ x, y: b.y - 0.1, z: (b.z0 + b.z1) / 2, s: 0.55 + r() * 0.25 }); }
  }
  // Dune grass: thick on the first ridge behind each beach, thinner in the meadows.
  const tufts = high ? 1050 : 320;
  for (let k = 0, tries = 0; k < tufts && tries < tufts * 9; tries++) {
    const zone = r(); let x, z;
    if (zone < 0.16) { const c = plan.cabins[Math.floor(r() * plan.cabins.length)]; x = c.cx + (r() - 0.5) * 46; z = c.cz + (r() - 0.5) * 60; if (free(x, z, 0.4)) { put(grass[1], x, z, { s: 0.9 + r() * 0.8 }); k++; } continue; }
    if (zone < 0.42) { const west = r() < 0.62; const d = 26 + Math.pow(r(), 1.4) * 96; x = west ? B.x0 - 2 - Math.pow(r(), 1.3) * 330 : B.x1 + 2 + Math.pow(r(), 1.3) * 280; z = zOf(x, d); }
    else if (zone < 0.78) { x = lerp(B.x0, L.lawn.x0 + 50, r()); z = lerp(-270, -29, r()); }
    else { x = lerp(G.x0, G.x1 + 8, r()); z = lerp(-228, -29, r()); }
    if (!free(x, z, 0.6)) continue;
    if (noise(x / 23 + 40, z / 23) < 0.5) continue; // bare patches between
    // Each spot is a clump, tall in the middle. Garden clumps are lower and greener than the dunes.
    const garden = zone >= 0.78, m = garden ? 5 : 3, full = garden ? 0.62 : 1.15;
    for (let i = 0; i < m && k < tufts; i++) {
      const a = r() * 6.283, d = i ? 0.7 + r() * 1.5 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!free(px, pz, 0.6)) continue;
      put(grass[1], px, pz, { s: full * (1 - d * 0.22) * (0.8 + r() * 0.4), tint: garden ? '#b4c983' : '#ffffff' }); k++;
    }
  }
  // Blown sand and grass bank up against the ends of the quay wall.
  for (const [wx, out] of [[B.x0, -1], [B.x1, 1]]) for (let z = -80; z < -5; z += high ? 2 : 4) {
    const x = wx + out * (1 + r() * 1.6); if (free(x, z, 0.4)) put(grass[1], x, z, { s: 0.7 + r() * 0.8 });
  }

  const n = high ? 1 : 0.32;
  plant(kit, mat, roundTree(5, 125 * n, high ? 3.3 : 5.5), rounds[1], 1, { name: 'trees' });
  plant(kit, mat, roundTree(5, 125 * n, high ? 3.3 : 5.5), rounds[2], 2, { name: 'trees' });
  plant(kit, mat, pine(9, 140 * n, high ? 3.6 : 6.1, high), pines, 1, { name: 'pines', squash: 0.08 });
  plant(kit, mat, shrub(3, high ? 26 : 14, high ? 1.5 : 1.9), shrubs[1], 1, { name: 'shrubs' });
  plant(kit, mat, farTree(8, high ? 13 : 9), far, 1, { name: 'woods', cast: false });
  const T = tuft(4, high ? 8 : 5);
  plant(kit, mat, T, grass[1], 1, { name: 'grass', cast: high });
  plant(kit, mat, T, grass[2], 2, { name: 'grass', cast: false });
  for (const [list, w] of [[rounds[1], 0.55], [pines, 0.8]]) for (const t of list) plan.trunks.push([t.x, t.z, w * t.s, 1]);
  plan.shade = [...rounds[1].map((t) => [t.x, t.y + 0.05, t.z, 5.5 * t.s, 1]), ...pines.map((t) => [t.x, t.y + 0.25, t.z, 6 * t.s, 1])];
  rocks(kit, plan);
}

/** Loose rock where the quay ends and the beach begins, and along the headlands. */
function rocks(kit, plan) {
  const { ctx } = kit, r = rng(303), { zOf, heightD } = plan.terrain, B = ctx.layout.bounds;
  const g = new THREE.IcosahedronGeometry(1, ctx.high ? 1 : 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), k = 0.78 + 0.42 * noise(v.x * 1.7 + 9, v.z * 1.7 + v.y * 2.3 + 4); p.setXYZ(i, v.x * k * 1.15, v.y * k * 0.72, v.z * k); }
  g.computeVertexNormals();
  const n = ctx.high ? 130 : 80, m = new THREE.InstancedMesh(g, ctx.mats.rock, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const west = r() < 0.5, close = r() < 0.55, s = close ? 1.6 + r() * 3.4 : 1.2 + r() * 4.6;
    const off = close ? 1.5 + Math.pow(r(), 1.5) * 42 : 560 + r() * 1100;
    const x = west ? B.x0 - off : B.x1 + off, d = close ? lerp(-26, 24, r()) : lerp(-34, 12, r());
    M.compose(V(x, heightD(x, d) + s * 0.12, zOf(x, d)), Q.setFromEuler(E.set(r() * 0.7, r() * 6.3, r() * 0.7)), V(s, s * (0.8 + r() * 0.4), s));
    m.setMatrixAt(i, M); m.setColorAt(i, c.set(r() < 0.5 ? '#8c8a82' : '#a09a8b').multiplyScalar(0.8 + r() * 0.35));
  }
  m.castShadow = m.receiveShadow = true; m.name = 'shore-rocks'; ctx.land[1].add(m);
}

/** Pale houses up the hill, so the land looks lived in. */
export function buildHouses(kit, plan) {
  const r = rng(71), { height } = plan.terrain;
  const walls = ['#f0ebdf', '#e8dfcd', '#ece7dc', '#e2d8c6'], roofs = ['#8a5b45', '#6e6a63', '#7d5a48', '#59605f'];
  for (const [x, z, ry, w = 30, d = 22] of plan.houses) {
    const y = height(x, z) - 1.5, W = w / 2, D = d / 2, e = 12 + r() * 2.5, k = e + D * 0.78, wall = walls[Math.floor(r() * 4)], roof = roofs[Math.floor(r() * 4)];
    kit.place(x, y, z, ry, () => {
      kit.block(1, 'matte', -W, -4, -D, W, e, D, wall, 'tb');
      for (const s of [1, -1]) kit.quad(1, 'matte', [s * W, e, s * D], [s * W, e, -s * D], [s * W, k, 0], [s * W, k, 0], wall);
      for (const s of [1, -1]) { kit.quad(1, 'matte', [-s * (W + 1.4), e - 1, s * (D + 1.4)], [s * (W + 1.4), e - 1, s * (D + 1.4)], [s * (W + 1.4), k + 0.35, 0], [-s * (W + 1.4), k + 0.35, 0], roof); }
      kit.block(1, 'matte', W * 0.4, k - 2.5, -1.2, W * 0.4 + 2.4, k + 3.2, 1.2, '#c9b9a0', 'b');
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = -W + 4.5 + i * ((w - 9) / 2) - 1.6; for (const h of [4, e - 5]) { if (h > 4 && e < 13) continue; kit.quad(1, 'window', ...(s > 0 ? [[a, h, D + 0.06], [a + 3.2, h, D + 0.06], [a + 3.2, h + 4, D + 0.06], [a, h + 4, D + 0.06]] : [[a + 3.2, h, -D - 0.06], [a, h, -D - 0.06], [a, h + 4, -D - 0.06], [a + 3.2, h + 4, -D - 0.06]]), '#ffffff'); } }
      kit.block(1, 'matte', W, -4, -D * 0.6, W + 11, 7.5, D * 0.5, wall, 'b'); kit.block(1, 'matte', W - 0.5, 7.5, -D * 0.6 - 0.8, W + 11.8, 8.1, D * 0.5 + 0.8, roof, '');
    });
  }
}
