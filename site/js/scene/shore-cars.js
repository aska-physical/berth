// Parked cars. Three bodies lofted from a few sections, with cut wheel arches,
// dark glazing and pillars, then instanced with one paint colour per car.

import * as THREE from '../../vendor/three.bundle.min.js';
import { V, lerp, rng } from './shore-kit.js';

const KINDS = {
  // z runs from tail (-) to nose (+). hood: [z, height of the shoulder line, half width]. cabin: [z, y] round the glasshouse.
  saloon: { L: 15.4, wheel: 1.07, axles: [-4.55, 4.75], belt: 3.0, hood: [[-7.7, 2.5, 2.5], [-7.45, 3.02, 2.76], [-6.0, 3.14, 2.95], [-3.4, 3.1, 3.0], [2.4, 3.0, 3.0], [5.2, 2.78, 2.93], [6.9, 2.45, 2.72], [7.65, 2.0, 2.35]], cabin: [[3.4, 2.96], [0.75, 4.62], [-1.2, 4.75], [-3.1, 4.55], [-5.6, 3.1]], base: 2.72, top: 2.12, pillarB: -0.7 },
  suv: { L: 15.4, wheel: 1.2, axles: [-4.5, 4.65], belt: 3.55, hood: [[-7.7, 2.9, 2.6], [-7.5, 3.55, 2.86], [-6.0, 3.62, 3.06], [-3.4, 3.62, 3.1], [2.6, 3.55, 3.1], [5.3, 3.38, 3.03], [6.9, 3.1, 2.86], [7.65, 2.5, 2.5]], cabin: [[3.7, 3.5], [1.5, 5.4], [-1.6, 5.62], [-6.0, 5.4], [-7.2, 3.66]], base: 2.84, top: 2.36, pillarB: -0.9 },
  hatch: { L: 13.3, wheel: 1.04, axles: [-4.05, 4.1], belt: 3.05, hood: [[-6.65, 2.6, 2.4], [-6.45, 3.1, 2.68], [-5.2, 3.2, 2.86], [-2.8, 3.14, 2.9], [2.4, 3.04, 2.9], [4.7, 2.82, 2.82], [6.0, 2.5, 2.62], [6.6, 2.0, 2.28]], cabin: [[3.3, 3.0], [1.0, 4.75], [-1.2, 4.92], [-4.5, 4.7], [-6.1, 3.2]], base: 2.62, top: 2.06, pillarB: -0.8 },
};

function carGeometry(K, high) {
  const P = [], N = [], C = [], F = [], I = []; // F: [takes paint, roughness]
  const col = (h) => new THREE.Color(h);
  const quad = (a, b, c, d, color, paint, rough, nrm) => {
    const n = nrm ? null : V(...b).sub(V(...a)).cross(V(...d).sub(V(...a))); if (n) { if (n.lengthSq() < 1e-9) n.copy(V(...c).sub(V(...b)).cross(V(...d).sub(V(...b)))); n.normalize(); }
    const i = P.length / 3;
    [a, b, c, d].forEach((q, k) => { P.push(...q); N.push(...(nrm ? nrm[k] : [n.x, n.y, n.z])); C.push(color.r, color.g, color.b); F.push(paint, rough); });
    const same = (p, q) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
    if (!same(b, c)) I.push(i, i + 1, i + 2);
    if (!same(c, d) && !same(d, a)) I.push(i, i + 2, i + 3);
  };
  const white = col('#ffffff'), dark = col('#0d1417'), trim = col('#1b1f21'), tyre = col('#1a1b1c');
  // Stations: the shoulder curve plus extra cuts round each wheel arch.
  const H = K.L / 2, ar = K.wheel + 0.24, zs = new Set(K.hood.map((h) => h[0]));
  for (const a of K.axles) for (const f of high ? [-1, -0.78, 0, 0.78, 1] : [-1, 0, 1]) zs.add(+(a + f * ar).toFixed(3));
  const Z = [...zs].filter((z) => Math.abs(z) <= H).sort((a, b) => a - b);
  const hood = (z) => { const h = K.hood; for (let i = 0; i < h.length - 1; i++) if (z <= h[i + 1][0]) { const t = (z - h[i][0]) / (h[i + 1][0] - h[i][0]); return [lerp(h[i][1], h[i + 1][1], t), lerp(h[i][2], h[i + 1][2], t)]; } return [h.at(-1)[1], h.at(-1)[2]]; };
  const sill = (z) => { let y = 0.72 + Math.max(0, Math.abs(z) - H + 0.9) * 0.35; for (const a of K.axles) { const d = Math.abs(z - a); if (d < ar) y = Math.max(y, K.wheel + Math.sqrt(Math.max(0, ar * ar - d * d)) * (d > ar * 0.98 ? 0 : 1)); } return y; };
  const ring = (z) => { const [t, w] = hood(z), s = Math.min(sill(z), t - 0.3), mid = Math.max(s + 0.12, lerp(0.72, t, 0.52)); return [[w - 0.16, s], [w, mid], [w - 0.07, t - 0.24], [w - 0.34, t], [w * 0.45, t + 0.1], [0, t + 0.13]]; };
  const slim = (q) => (high ? q : [q[0], q[1], q[3], q[5]]), R = Z.map((z) => slim(ring(z))), rows = high ? 6 : 4;
  // Smooth normals by averaging face normals over the lofted grid.
  const nn = Z.map(() => Array.from({ length: rows }, () => V(0, 0, 0))), at = (i, j) => V(R[i][j][0], R[i][j][1], Z[i]);
  for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < rows - 1; j++) { const n = at(i + 1, j).sub(at(i, j)).cross(at(i, j + 1).sub(at(i, j))).negate(); for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) nn[a][b].add(n); }
  nn.forEach((r) => { r.forEach((n) => n.normalize()); r[rows - 1].x = 0; r[rows - 1].normalize(); });
  for (const s of [1, -1]) for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < rows - 1; j++) {
    const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], w = s > 0 ? q : q.slice().reverse();
    quad(...w.map(([a, b]) => [s * R[a][b][0], R[a][b][1], Z[a]]), white, 1, 0.3, w.map(([a, b]) => [s * nn[a][b].x, nn[a][b].y, nn[a][b].z]));
  }
  // Nose and tail
  for (const [k, d] of [[Z.length - 1, 1], [0, -1]]) {
    const z = Z[k], q = ring(z), e0 = R[k];
    for (let j = 0; j < rows - 1; j++) { const q = e0; const a = [-q[j][0], q[j][1], z], b = [q[j][0], q[j][1], z], c = [q[j + 1][0], q[j + 1][1], z], e = [-q[j + 1][0], q[j + 1][1], z]; d > 0 ? quad(a, b, c, e, white, 1, 0.3) : quad(b, a, e, c, white, 1, 0.3); }
    const y0 = d > 0 ? 0.95 : 0.9, w = q[0][0] - 0.1, zz = z + d * 0.03, face = (x0, y, x1, y1, c, rr) => (d > 0 ? quad([x0, y, zz], [x1, y, zz], [x1, y1, zz], [x0, y1, zz], c, 0, rr) : quad([x1, y, zz], [x0, y, zz], [x0, y1, zz], [x1, y1, zz], c, 0, rr));
    face(-w * 0.86, y0, w * 0.86, y0 + 0.42, trim, 0.7); face(-0.62, y0 + 0.5, 0.62, y0 + 0.8, col('#dedccd'), 0.6);
    // Main lamps on the end faces, and a grille between the front pair
    const lw = q[2][0], lt = q[2][1] - 0.04, lamp = d > 0 ? col('#eef3f2') : col('#b3221b');
    face(lw * 0.56, lt - 0.42, lw * 0.95, lt, lamp, 0.12); face(-lw * 0.95, lt - 0.42, -lw * 0.56, lt, lamp, 0.12);
    if (d > 0) face(-lw * 0.5, lt - 0.4, lw * 0.5, lt - 0.06, trim, 0.4);
  }
  // Lamps wrap the corners, following the shoulder.
  for (const s of [1, -1]) for (const [z0, z1, c, dz] of [[H - 1.35, H - 0.42, col('#e9efef'), 1], [-H + 0.75, -H + 0.12, col('#a3201b'), -1]]) {
    const p = (z, f) => { const q = ring(z); const a = q[1], b = q[3]; return [s * (lerp(a[0], b[0], f) + 0.1), lerp(a[1], b[1], f) + 0.03, z + dz * 0.04]; };
    const a = p(z0, 0.42), b = p(z1, 0.42), e = p(z1, 0.96), f = p(z0, 0.96); (s > 0) === (z1 < z0) ? quad(a, b, e, f, c, 0, 0.15) : quad(b, a, f, e, c, 0, 0.15);
  }
  // Glasshouse
  const cab = K.cabin, W = (y) => lerp(K.base, K.top, Math.min(1, Math.max(0, (y - K.belt) / (cab[2][1] - K.belt)))), pt = (i, s, o = 0) => [s * (W(cab[i][1]) + o), cab[i][1], cab[i][0]];
  quad(pt(0, -1), pt(0, 1), pt(1, 1), pt(1, -1), dark, 0, 0.05); quad(pt(4, 1), pt(4, -1), pt(3, -1), pt(3, 1), dark, 0, 0.05);
  const c0 = pt(1, 1), mid = (i) => [0, cab[i][1] + 0.12, cab[i][0]];
  for (const s of [1, -1]) {
    const base = (z) => [s * W(K.belt), K.belt, z], f = (a, b, c, d) => (s > 0 ? quad(b, a, d, c, dark, 0, 0.06) : quad(a, b, c, d, dark, 0, 0.06));
    f(base(cab[1][0]), pt(0, s), pt(1, s), pt(1, s)); f(base(cab[2][0]), base(cab[1][0]), pt(1, s), pt(2, s)); f(base(cab[3][0]), base(cab[2][0]), pt(2, s), pt(3, s)); f(pt(4, s), base(cab[3][0]), pt(3, s), pt(3, s));
    // Roof in two halves with a slight crown, turned down at the edge
    for (let i = 1; i < 3; i++) { const a = pt(i, s, 0.05), b = pt(i + 1, s, 0.05), c = mid(i + 1), d = mid(i); const up = [[s * 0.35, 0.93, 0], [s * 0.35, 0.93, 0], [0, 1, 0], [0, 1, 0]]; s > 0 ? quad(a, b, c, d, white, 1, 0.3, up) : quad(b, a, d, c, white, 1, 0.3, [up[1], up[0], up[3], up[2]]); const lo = (q) => [q[0] + s * 0.02, q[1] - 0.17, q[2]]; s > 0 ? quad(lo(a), lo(b), b, a, white, 1, 0.3) : quad(lo(b), lo(a), a, b, white, 1, 0.3); }
    // Pillars sit just proud of the glass
    const pillar = (a, b, w0, w1) => { const o = s * 0.03, A = [a[0] + o, a[1], a[2] - w0], B = [a[0] + o, a[1], a[2] + w0], D = [b[0] + o, b[1], b[2] + w1], E = [b[0] + o, b[1], b[2] - w1]; s > 0 ? quad(B, A, E, D, white, 1, 0.3) : quad(A, B, D, E, white, 1, 0.3); };
    pillar(pt(0, s), pt(1, s), 0.2, 0.14); pillar([s * W(K.belt), K.belt, K.pillarB], [s * W(cab[2][1]), lerp(cab[1][1], cab[2][1], 0.6), K.pillarB - 0.1], 0.12, 0.1); pillar(pt(4, s), pt(3, s), 0.42, 0.3);
    // Mirror
    const m = pt(0, s), mx = m[0] + s * 0.42, mz = m[2] - 0.75, my = K.belt + 0.32; quad(...(s > 0 ? [[mx, my - 0.2, mz], [m[0] - 0.1, my - 0.2, mz], [m[0] - 0.1, my + 0.2, mz], [mx, my + 0.2, mz]] : [[m[0] + 0.1, my - 0.2, mz], [mx, my - 0.2, mz], [mx, my + 0.2, mz], [m[0] + 0.1, my + 0.2, mz]]), trim, 0, 0.4); quad(...(s > 0 ? [[m[0] - 0.1, my - 0.2, mz + 0.22], [mx, my - 0.2, mz + 0.22], [mx, my + 0.2, mz + 0.22], [m[0] - 0.1, my + 0.2, mz + 0.22]] : [[mx, my - 0.2, mz + 0.22], [m[0] + 0.1, my - 0.2, mz + 0.22], [m[0] + 0.1, my + 0.2, mz + 0.22], [mx, my + 0.2, mz + 0.22]]), white, 1, 0.3);
  }
  // Dark underbody seen through the arches
  const u = K.base - 0.25, zf = H - 0.6, y0 = 0.62, y1 = 2.3;
  for (const s of [1, -1]) quad(...(s > 0 ? [[u, y0, zf], [u, y0, -zf], [u, y1, -zf], [u, y1, zf]] : [[-u, y0, -zf], [-u, y0, zf], [-u, y1, zf], [-u, y1, -zf]]), col('#0c0d0e'), 0, 1);
  quad([-u, y0, zf], [u, y0, zf], [u, y1, zf], [-u, y1, zf], col('#0c0d0e'), 0, 1);
  // Wheels: tyre, rim face with spokes suggested by a second ring
  const n = high ? 10 : 6, rim = col('#b4b8b9'), hub = col('#2b2e30'), plain = col('#868c8e'); // six spokes read as a hazard sign, so phones get plain discs
  for (const a of K.axles) for (const s of [1, -1]) {
    const xo = s * (K.hood[3][2] - 0.1), xi = s * (K.hood[3][2] - 0.85), rr = K.wheel, c = (r, i, x) => { const t = (i / n) * Math.PI * 2; return [x, rr + Math.sin(t) * r, a + Math.cos(t) * r]; };
    for (let i = 0; i < n; i++) {
      const F4 = (p, q, v, w, cl, ro) => (s > 0 ? quad(q, p, w, v, cl, 0, ro) : quad(p, q, v, w, cl, 0, ro));
      F4(c(rr, i, xi), c(rr, i + 1, xi), c(rr, i + 1, xo), c(rr, i, xo), tyre, 0.95);
      F4(c(rr, i, xo), c(rr, i + 1, xo), c(rr * 0.66, i + 1, xo), c(rr * 0.66, i, xo), tyre, 0.95);
      F4(c(rr * 0.66, i, xo - s * 0.02), c(rr * 0.66, i + 1, xo - s * 0.02), [xo - s * 0.12, rr, a], [xo - s * 0.12, rr, a], !high ? plain : i % 2 ? rim : hub, 0.35);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('finish', new THREE.Float32BufferAttribute(F, 2)); g.setIndex(I);
  return g;
}

function carMaterial(kit) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, envMapIntensity: 1.25 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uGlowLevel: kit.uniforms.uNight, uWarm: kit.uniforms.uWarm });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 finish; attribute float iGlow; varying float vRough; varying float vGlow;')
      .replace('#include <color_vertex>', 'vColor = vec4(color * mix(vec3(1.), instanceColor.rgb, finish.x), 1.); vRough = finish.y; vGlow = iGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRough; varying float vGlow; uniform float uGlowLevel; uniform vec3 uWarm;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWarm * (vGlow * uGlowLevel);');
  };
  m.customProgramCacheKey = () => 'shore-car';
  return m;
}

// Paint as you would count it in a real car park: mostly white, grey, black, some blue and red.
const PAINT = ['#eceae4', '#eceae4', '#dfddd6', '#b7babb', '#b7babb', '#8c9194', '#5d6366', '#5d6366', '#2a2e31', '#2a2e31', '#1e2a3a', '#2f4d6b', '#3d6a83', '#7f1f1f', '#a4382c', '#51614f', '#bfae8b', '#8fa3a8'];

export function buildCars(kit, plan) {
  const { ctx } = kit, { rows, stall } = ctx.layout.land.parking, r = rng(500), high = ctx.high;
  const mat = carMaterial(kit), kinds = Object.keys(KINDS), lists = { 1: kinds.map(() => []), 2: kinds.map(() => []) };
  const M = new THREE.Matrix4(), c = new THREE.Color();
  for (const row of rows) for (let i = 0; i < row.n; i++) {
    const chance = plan.accessAt(row, i) ? 0.5 : plan.evAt(row, i) ? 0.6 : 0.73;
    if (r() > (high ? chance : chance * 0.55)) continue;
    const k = r() < 0.36 ? 0 : r() < 0.58 ? 1 : 2, K = KINDS[kinds[k]];
    const back = r() < 0.16, dir = row.nose * (back ? -1 : 1);
    const inner = row.nose > 0 ? row.z1 : row.z0; // the planted end of the stall
    const x = row.x0 + (i + 0.5) * stall.w + (r() - 0.5) * 0.7, z = inner - row.nose * (2.9 + K.L / 2 + r() * 0.9);
    lists[row.phase][k].push({ x, z, ry: (dir > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.045, color: PAINT[Math.floor(r() * PAINT.length)] });
    (plan.carShade ||= []).push([x, z, row.phase, K.L]);
    plan.solids.push([x - 3, z - K.L / 2, x + 3, z + K.L / 2, row.phase]);
  }
  for (const p of [1, 2]) kinds.forEach((name, k) => {
    const list = lists[p][k]; if (!list.length) return;
    const g = carGeometry(KINDS[name], high), m = new THREE.InstancedMesh(g, mat, list.length), glow = new Float32Array(list.length);
    list.forEach((o, i) => { M.makeRotationY(o.ry).setPosition(o.x, 4, o.z); m.setMatrixAt(i, M); m.setColorAt(i, c.set(o.color)); glow[i] = kit.glowAt(o.x, 7, o.z) * 0.7; });
    g.setAttribute('iGlow', new THREE.InstancedBufferAttribute(glow, 1));
    m.castShadow = m.receiveShadow = true; m.name = `shore-${name}-${p}`; ctx.land[p].add(m);
  });
}
