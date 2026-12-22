// The clubhouse and its family: boat shop, cabins, lawn canopy and terraces.
//
// One idea carries them all. A marina already has the best roof shape there is:
// a clinker hull turned over on the beach. `hull()` lofts that shape from a
// pointed-arch section, lays it with lapped strakes, lines it with timber and
// sets ribs inside. Four slim hulls roof the clubhouse, three half hulls make
// the shop's saw-tooth, and twelve small ones are the cabins.

import * as THREE from '../../vendor/three.bundle.min.js';
import { SHADE, clamp, lerp, smooth, rng } from './shore-kit.js';
import { COLOR } from './materials.js';
import { POOL, kerbRect, planter } from './shore-ground.js';

const FLOOR = 4.06;

// ---- The upturned hull -----------------------------------------------------

/**
 * Describe a hull roof. y is the eave line, z0 the stern (inland), z1 the bow
 * (seaward), both measured at the eave; the keel rakes out beyond them.
 */
export function hullShape({ x = 0, y, z0, z1, beam, rise, rakeN = 3, rakeS = 11, sheerS = 0.18, sheerN = 0.05, power = 1.7, taperN = 0.12, taperS = 0.13, half = false }) {
  /** Point on the section: v 0..1 stern to bow, s 0..1 eave to keel, inset feet inward. Returns [offset from centre line, y, z]. */
  function at(v, s, inset = 0) {
    const b = beam * (1 - taperN * Math.pow(Math.max(0, 1 - 2 * v), 2.2) - taperS * Math.pow(Math.max(0, 2 * v - 1), 2.2));
    const R = rise * (1 + sheerS * Math.pow(smooth(0.3, 1.05, v), 1.4) + sheerN * smooth(0.4, 0, v));
    const dx = b * power * Math.pow(Math.max(s, 1e-4), power - 1), l = Math.hypot(R, dx);
    const w = b * (1 - Math.pow(s, power)) - (inset * R) / l;
    const h = R * s - (inset * dx) / l;
    const rake = Math.pow(s, 1.25);
    return [Math.max(0, w), y + h, lerp(z0 - rakeN * rake, z1 + rakeS * rake, v)];
  }
  /** Same, but at a fixed z: for ribs and gable walls, which stand plumb. */
  function atZ(z, s, inset = 0) { const r = Math.pow(s, 1.25), a = z0 - rakeN * r, b = z1 + rakeS * r; const q = at(clamp((z - a) / (b - a)), s, inset); q[2] = z; return q; }
  /** Underside height above a point across the hull, for clipping mullions. */
  function under(z, off, inset) { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; atZ(z, m, inset)[0] > Math.abs(off) ? (lo = m) : (hi = m); } return atZ(z, lo, inset)[1]; }
  return { x, y, z0, z1, beam, rise, half, at, atZ, under };
}

/** Section parameters that cut the curve into strakes of equal width. */
function strakeCuts(H, n) {
  const N = 60, L = [0];
  let p = H.at(0.5, 0);
  for (let i = 1; i <= N; i++) { const q = H.at(0.5, i / N); L.push(L[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; }
  return Array.from({ length: n + 1 }, (_, k) => { const t = (k / n) * L[N]; let i = 1; while (i < N && L[i] < t) i++; return (i - 1 + (t - L[i - 1]) / (L[i] - L[i - 1] || 1)) / N; });
}

function drawHull(kit, p, H, { strakes = 7, stations = 14, thick = 0.8, ribs = 0, ribZ = null, skylight = true, seed = 3, lap = 0.17, tones = [SHADE.strake, SHADE.strakePale, SHADE.strakeDark] } = {}) {
  const r = rng(seed), cuts = strakeCuts(H, strakes);
  const sides = H.half ? [1] : [1, -1];
  const V = Array.from({ length: stations + 1 }, (_, j) => j / stations);
  const X = (q, sd) => [H.x + sd * q[0], q[1], q[2]];
  const line = (s, inset, sd) => V.map((v) => X(H.at(v, s, inset), sd));
  for (const sd of sides) {
    for (let i = 0; i < strakes; i++) {
      const c = new THREE.Color(tones[0]).lerp(new THREE.Color(tones[r() < 0.5 ? 1 : 2]), r() * 0.55);
      const k = Math.floor(r() * 7) / 8;
      const low = line(cuts[i], -lap, sd), up = line(cuts[i + 1], 0, sd);
      kit.strip(p, 'roof', low, up, c, -sd, [k + 0.012, k + 0.24]);
      kit.strip(p, 'roof', low, line(cuts[i], i ? 0 : thick, sd), SHADE.strakeDark, sd, [0.02, 0.05]); // underside of the lap, or the eave edge
    }
    // Lining: boards running the length of the hull, warm from the lamps below.
    const m = Math.max(4, strakes - 1), inn = strakeCuts(H, m);
    for (let i = 0; i < m; i++) { const k = (i % 4) / 4; kit.strip(p, 'lining', line(inn[i], thick, sd), line(inn[i + 1], thick, sd), i % 2 ? SHADE.soffit : '#b98650', sd, [k + 0.01, k + 0.245]); }
    // Stem and stern boards close the shell at its two raked ends.
    const K = Array.from({ length: 13 }, (_, i) => i / 12);
    for (const [v, face] of [[1, 1], [0, -1]]) {
      const out = K.map((s) => { const q = X(H.at(v, s, -lap), sd); q[2] += face * 0.12; return q; }), inr = K.map((s) => { const q = X(H.at(v, s, thick + 0.35), sd); q[2] += face * 0.12; return q; });
      kit.strip(p, 'matte', out, inr, '#c7a679', sd * face);
      kit.strip(p, 'matte', inr, K.map((s) => { const q = X(H.at(v, s, thick + 0.35), sd); q[2] -= face * 0.5; return q; }), '#a98457', sd * face);
      kit.strip(p, 'matte', out, K.map((s) => { const q = X(H.at(v, s, -lap), sd); q[2] -= face * 0.35; return q; }), '#c7a679', -sd * face);
    }
    if (skylight) {
      const run = V.filter((v) => v > 0.1 && v < 0.9), a = lerp(cuts[strakes - 1], 1, 0.34), b = lerp(cuts[strakes - 1], 1, 0.8);
      kit.strip(p, 'window', run.map((v) => X(H.at(v, a, -0.24), sd)), run.map((v) => X(H.at(v, b, -0.2), sd)), '#ffffff', -sd);
      for (const [s0, s1] of [[a - 0.012, a], [b, b + 0.012]]) kit.strip(p, 'matte', run.map((v) => X(H.at(v, s0, -0.27), sd)), run.map((v) => X(H.at(v, s1, -0.27), sd)), SHADE.metal, -sd);
      for (const v of run) { const q0 = X(H.at(v, a, -0.26), sd), q1 = X(H.at(v, b, -0.24), sd); kit.bar(p, 'matte', q0, q1, 0.09, SHADE.metal, 4); }
    }
  }
  // Keel: a dark metal ridge along the top.
  if (!H.half) for (let j = 0; j < stations; j++) { const a = X(H.at(V[j], 1, -0.12), 1), b = X(H.at(V[j + 1], 1, -0.12), 1); a[0] = b[0] = H.x; kit.bar(p, 'matte', a, b, 0.36, SHADE.metal, 4); }
  // Ribs, like frames in a boat.
  const zs = ribZ || (ribs ? Array.from({ length: ribs }, (_, i) => lerp(H.z0 + 2, H.z1 + 2, i / (ribs - 1))) : []);
  const cut = kit.ctx.high ? 8 : 5, S = Array.from({ length: cut + 1 }, (_, i) => i / cut);
  const was = kit.solid; kit.solid = true;
  for (const z of zs) for (const sd of sides) {
    const L = (inset, dz) => S.map((s) => { const q = X(H.atZ(z, s, inset), sd); q[2] = z + dz; return q; });
    const o0 = L(thick, -0.24), o1 = L(thick, 0.24), i0 = L(thick + 0.95, -0.24), i1 = L(thick + 0.95, 0.24);
    kit.strip(p, 'lining', i0, i1, SHADE.glulam, sd); kit.strip(p, 'lining', o1, i1, '#d1a56c', sd); kit.strip(p, 'lining', o0, i0, '#d1a56c', -sd);
  }
  kit.solid = was;
}

/** Glass and mullions filling the open end of a hull above the eave line. */
function gable(kit, p, H, z, { step = 5, dir = 1, inset = 0.8, base = H.y, transoms = [6], frame = SHADE.glulam } = {}) {
  const n = 14, pts = [];
  const s0 = 0.0;
  const sides = H.half ? [1] : [1, -1];
  for (let i = 0; i <= n; i++) { const q = H.atZ(z, lerp(s0, 1, i / n), inset); pts.push([H.x + q[0], Math.max(base, q[1])]); }
  if (!H.half) for (let i = n - 1; i >= 0; i--) { const q = H.atZ(z, lerp(s0, 1, i / n), inset); pts.push([H.x - q[0], Math.max(base, q[1])]); }
  else pts.push([H.x, base]);
  kit.poly(p, 'glass', pts, z, '#ffffff', dir);
  const w = H.atZ(z, 0, inset)[0];
  for (const sd of sides) for (let o = H.half ? 0.15 : 0; o < w - 1; o += step) {
    if (sd < 0 && o === 0) continue;
    kit.block(p, 'matte', H.x + sd * o - 0.12, base, z - 0.32, H.x + sd * o + 0.12, H.under(z, o, inset), z + 0.32, frame, 'tb');
  }
  for (const h of transoms) {
    let lo = 0, hi = 1; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; H.atZ(z, m, inset)[1] < base + h ? (lo = m) : (hi = m); }
    const q = H.atZ(z, lo, inset)[0];
    kit.block(p, 'matte', H.x - (H.half ? 0 : q), base + h - 0.1, z - 0.22, H.x + q, base + h + 0.1, z + 0.22, frame);
  }
}

// ---- Walls and glass -------------------------------------------------------

/**
 * A glazed wall along local x, facing +z, with a true mullion rhythm. `doors`
 * lists the centres of pairs of doors.
 */
function glazing(kit, p, x0, x1, y0, y1, { step = 5, doors = [], head = 8.4, frame = SHADE.glulam } = {}) {
  kit.quad(p, 'glass', [x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], '#ffffff');
  const n = Math.max(1, Math.round((x1 - x0) / step));
  const inDoor = (x) => doors.some((d) => Math.abs(x - d) < 2.9);
  for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n); kit.block(p, 'matte', x - 0.12, inDoor(x) ? y0 + head : y0, -0.32, x + 0.12, y1, 0.36, frame, 'tb'); }
  kit.block(p, 'matte', x0, y0, -0.2, x1, y0 + 0.28, 0.2, SHADE.metal, 'b');
  if (y1 - y0 > head + 1) kit.block(p, 'matte', x0, y0 + head, -0.2, x1, y0 + head + 0.2, 0.24, frame, '');
  for (const d of doors) {
    for (const x of [d - 3.1, d + 3.1]) kit.block(p, 'matte', x - 0.14, y0, -0.34, x + 0.14, y0 + head, 0.4, SHADE.metal, 'b');
    for (const s of [-1, 1]) {
      const a = d + (s < 0 ? -2.96 : 0.03), b = d + (s < 0 ? -0.03 : 2.96);
      for (const [xa, xb] of [[a, a + 0.26], [b - 0.26, b]]) kit.block(p, 'matte', xa, y0 + 0.1, 0.02, xb, y0 + head - 0.05, 0.2, SHADE.metal, '');
      kit.block(p, 'matte', a, y0 + 0.1, 0.02, b, y0 + 0.9, 0.2, SHADE.metal, ''); kit.block(p, 'matte', a, y0 + head - 0.4, 0.02, b, y0 + head - 0.05, 0.2, SHADE.metal, '');
      kit.bar(p, 'matte', [d + s * 0.5, y0 + 2.4, 0.42], [d + s * 0.5, y0 + 5.6, 0.42], 0.07, '#cfd2cf', 6);
    }
    kit.block(p, 'matte', d - 3.2, y0 - 0.03, 0.2, d + 3.2, y0 + 0.02, 2.6, '#4a4540', 'b'); // mat well
  }
}

/** Solid slatted wall between two corners, seen from outside and in. */
const slatWall = (kit, p, x0, y0, z0, x1, y1, z1, color = SHADE.slat) => kit.block(p, 'slat', x0, y0, z0, x1, y1, z1, color, 'tb');

/** Thin roof plate: dark metal above, boarded below. */
function plate(kit, p, x0, z0, x1, z1, y0, y1, under = true) {
  kit.block(p, 'matte', x0, y0, z0, x1, y1, z1, SHADE.metal, 'b');
  if (under) kit.quad(p, 'lining', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], SHADE.soffit);
}

// ---- Furniture shared inside and out --------------------------------------

function chair(kit, p, key, color, frame) {
  // Local: seat centre at 0, facing +z
  const B = (x0, y0, z0, x1, y1, z1, c, skip) => kit.block(p, key, x0, y0, z0, x1, y1, z1, c, skip);
  B(-0.78, 1.42, -0.75, 0.78, 1.55, 0.75, color);
  const legs = kit.ctx.high ? 'tb' : 'tbne'; // phones get the two faces nearest the sun
  for (const [x, z] of [[-0.7, 0.62], [0.62, 0.62], [-0.7, -0.72], [0.62, -0.72]]) B(x, 0, z, x + 0.08, z < 0 ? 2.75 : 1.42, z + 0.09, frame, legs);
  kit.quad(p, key, [-0.74, 2.05, -0.68], [0.74, 2.05, -0.68], [0.74, 2.8, -0.8], [-0.74, 2.8, -0.8], color);
  kit.quad(p, key, [0.74, 2.05, -0.76], [-0.74, 2.05, -0.76], [-0.74, 2.8, -0.88], [0.74, 2.8, -0.88], color);
  kit.quad(p, key, [-0.74, 2.8, -0.8], [0.74, 2.8, -0.8], [0.74, 2.8, -0.88], [-0.74, 2.8, -0.88], color);
}

/** Table for four. Remembers each seat so that people can be put in some of them. */
function tableSet(kit, plan, p, key, x, y, z, { ry = 0, top = '#c79c67', seat = '#d8c7a4', frame = '#3a3f40', round = false, tag = 'terrace', laid = false } = {}) {
  kit.place(x, y, z, ry, () => {
    if (round) { kit.bar(p, key, [0, 2.38, 0], [0, 2.5, 0], 1.55, top, 14); } else kit.block(p, key, -1.45, 2.38, -1.45, 1.45, 2.5, 1.45, top);
    kit.bar(p, key, [0, 0.1, 0], [0, 2.4, 0], 0.13, frame, 6);
    kit.bar(p, key, [0, 0, 0], [0, 0.12, 0], 0.85, frame, 8);
    if (laid) {
      kit.bar(p, key, [0, 2.5, 0], [0, 2.95, 0], 0.13, '#f3e6c8', 6);
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; kit.bar(p, key, [Math.sin(a) * 0.95, 2.5, Math.cos(a) * 0.95], [Math.sin(a) * 0.95, 2.54, Math.cos(a) * 0.95], 0.4, '#f4f0e6', 8); }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, r = 2.15;
      kit.place(Math.sin(a) * r, 0, Math.cos(a) * r, a + Math.PI, () => {
        chair(kit, p, key, seat, frame);
        const q = kit.toWorld(0, 0, 0.05);
        plan.seats.push({ x: q.x, y, z: q.z, ry: ry + a + Math.PI, p, tag });
      });
    }
  });
}

function parasol(kit, p, x, y, z, color, { r = 5, h = 8.6, ry = 0 } = {}) {
  kit.place(x, y, z, ry, () => {
    kit.bar(p, 'matte', [0, 0, 0], [0, h + 0.5, 0], 0.09, '#e7dfcd', 6);
    kit.bar(p, 'matte', [0, h + 0.4, 0], [0, h + 0.75, 0], 0.12, '#b08a55', 6, 0.03);
    const n = 8, ring = (rr, hh) => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.sin(a) * rr, hh, Math.cos(a) * rr]; });
    const mid = ring(r * 0.52, h - 0.52), rim = ring(r, h - 1.55), hem = ring(r * 1.0, h - 1.98);
    const c = new THREE.Color(color), d = c.clone().multiplyScalar(0.94);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, q = i % 2 ? c : d;
      kit.quad(p, 'fabric', [0, h, 0], mid[i], mid[j], mid[j], q);
      kit.quad(p, 'fabric', mid[i], rim[i], rim[j], mid[j], q);
      kit.quad(p, 'fabric', rim[i], hem[i], hem[j], rim[j], q);
      if (kit.ctx.high) kit.bar(p, 'matte', [0, h - 1.4, 0], [mid[i][0], mid[i][1] - 0.06, mid[i][2]], 0.035, '#d9cfb8', 3);
    }
  });
}

/** A string of small bulbs hung between two points. */
function festoon(kit, p, a, b, { sag = 1.6, every = 3.6, pool = 0, size = 2.3 } = {}) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(len / every));
  let prev = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
    kit.bar(p, 'matte', prev, q, 0.028, '#23282a', 3);
    if (i < n) {
      const n = kit.ctx.high ? 5 : 3;
      kit.bar(p, 'matte', [q[0], q[1], q[2]], [q[0], q[1] - 0.2, q[2]], 0.07, '#23282a', n);
      kit.bar(p, 'lamp', [q[0], q[1] - 0.2, q[2]], [q[0], q[1] - 0.42, q[2]], 0.09, '#ffffff', n, 0.14);
      const big = pool && i % 3 === 1;
      kit.lamp({ x: q[0], y: q[1] - 0.34, z: q[2], size, color: COLOR.lampWarm, phase: p, pool: big ? pool : 0, poolY: POOL, bake: 0.17, reach: 15, power: 0.75 });
    }
    prev = q;
  }
}

function pendant(kit, p, x, yTop, y, z, { r = 0.75, color = '#2e3436', size = 4, bake = 0.95, reach = 19 } = {}) {
  const was = kit.solid; kit.solid = true;
  kit.bar(p, 'lining', [x, yTop, z], [x, y + 0.7, z], 0.025, '#2b2b28', 3);
  kit.bar(p, 'lining', [x, y, z], [x, y + 0.75, z], r, color, 10, 0.16);
  kit.solid = was;
  kit.bar(p, 'lamp', [x, y - 0.05, z], [x, y + 0.02, z], r * 0.82, '#ffffff', 10);
  kit.lamp({ x, y: y - 0.1, z, size, color: COLOR.lampWarm, phase: p, bake, reach, power: 0.7 });
}

/** Lettering cut from the sign sheet: centred at (x, y) on a wall at z, `h` feet tall. */
function sign(kit, p, plan, text, x, y, z, h, color = '#f6efdf', dir = 1) {
  const [u0, v0, u1, v1, asp] = plan.signs[text], w = (h * asp) / 2, k = h / 2;
  const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  dir > 0 ? kit.quad(p, 'sign', [x - w, y - k, z], [x + w, y - k, z], [x + w, y + k, z], [x - w, y + k, z], color, uv)
    : kit.quad(p, 'sign', [x + w, y - k, z], [x - w, y - k, z], [x - w, y + k, z], [x + w, y + k, z], color, uv);
}

// ---- Clubhouse -------------------------------------------------------------

function clubhouse(kit, plan) {
  const { ctx } = kit, P = 1;
  const C = ctx.layout.land.clubhouse, U = C.upper;
  const xm = U.x1; // the line between the two-storey half and the dining hall
  const E0 = 15.2, E1 = 15.9; // eaves plate of the hall
  const S1 = 16.4; // upper floor level; its slab shares the hall's soffit line
  const UE0 = 26, UE1 = 26.6;
  const zs = C.z1, zn = C.z0; // glass line south, wall line north
  const bay = (C.x1 - xm) / 2;
  const stations = ctx.high ? 16 : 9, strakes = ctx.high ? 8 : 6;

  // Hall: two hulls side by side over one tall room.
  const hall = [xm + bay * 0.5, xm + bay * 1.5].map((x, i) => hullShape({ x, y: E1, z0: zn - 3.6, z1: zs + 4.6, beam: bay / 2 - 0.35, rise: 14.6, rakeS: 12.5 + i * 2.5, rakeN: 4, sheerS: 0.2 }));
  const ribZ = Array.from({ length: 10 }, (_, i) => zn + 4 + i * ((zs - zn - 5) / 9)).concat([zs + 5.2]);
  hall.forEach((H, i) => { drawHull(kit, P, H, { strakes, stations, ribZ, seed: 11 + i }); gable(kit, P, H, zs, { transoms: [6.2] }); });
  // Upper storey: two shorter hulls, one floor up.
  const up = [U.x0 + bay * 0.5, U.x0 + bay * 1.5].map((x, i) => hullShape({ x, y: UE1, z0: zn - 3.6, z1: U.z1 + 4.6, beam: bay / 2 - 0.35, rise: 12.4, rakeS: 11 - i * 1.5, rakeN: 4, sheerS: 0.2 }));
  const ribU = Array.from({ length: 8 }, (_, i) => zn + 4 + i * ((U.z1 - zn - 5) / 7)).concat([U.z1 + 5.2]);
  up.forEach((H, i) => { drawHull(kit, P, H, { strakes, stations, ribZ: ribU, seed: 31 + i }); gable(kit, P, H, U.z1, { transoms: [5.6] }); });

  // Uplighters wash the vaults, so the hulls glow like lanterns after dark.
  for (const [H, z0, z1] of [...hall.map((q) => [q, zs - 34, zs + 2]), ...up.map((q) => [q, U.z1 - 28, U.z1 + 2])]) for (const f of [0, 0.5, 1]) for (const s of [-1, 1]) kit.light(H.x + s * bay * 0.2, H.y + 2, lerp(z0, z1, f), 0.75, 21);

  // Eaves plates: thin dark lines that tie the hulls together and shade the glass.
  const o = 4.6, g = 2.75;
  plate(kit, P, xm, zs - 0.35, C.x1 + o, zs + 5.4, E0, E1);
  plate(kit, P, C.x1 - g, zn - 4.6, C.x1 + o, zs - 0.35, E0, E1);
  plate(kit, P, xm, zn - 4.6, C.x1 - g, zn + 0.5, E0, E1);
  plate(kit, P, xm + bay - g, zn + 0.5, xm + bay + g, zs - 0.35, E0, E1);
  plate(kit, P, xm, zn + 0.5, xm + g, zs - 0.35, E0, E1);
  plate(kit, P, U.x0 - 3.4, U.z1 - 0.35, xm + 3.2, U.z1 + 5.4, UE0, UE1);
  plate(kit, P, xm - g, zn - 4.6, xm + 3.2, U.z1 - 0.35, UE0, UE1);
  plate(kit, P, U.x0 - 3.4, zn - 4.6, U.x0 + g, U.z1 - 0.35, UE0, UE1);
  plate(kit, P, U.x0 + g, zn - 4.6, xm - g, zn + 0.5, UE0, UE1);
  plate(kit, P, U.x0 + bay - g, zn + 0.5, U.x0 + bay + g, U.z1 - 0.35, UE0, UE1);

  // Upper floor slab, and the deck it becomes on the water side.
  const dz = zs + 5.4, dx = U.x0 - 0.4;
  kit.block(P, 'matte', dx, E0, zn, xm, S1 - 0.06, dz, '#d9cfba', 'bt');
  kit.block(P, 'matte', dx - 0.06, S1 - 0.34, zn - 0.02, xm + 0.02, S1 + 0.02, dz + 0.08, SHADE.metal, 'b');
  kit.quad(P, 'lining', [dx, E0, zn], [xm, E0, zn], [xm, E0, dz], [dx, E0, dz], SHADE.soffit);
  kit.tile(P, 'deck', dx + 0.1, U.z1, xm - 0.05, dz - 0.05, S1 + 0.06, '#bf9f77');
  kit.tile(P, 'lining', U.x0, zn, xm, U.z1, S1 + 0.06, SHADE.floor);
  // Balustrade: glass between slim posts, timber on top.
  const rail = (x0, x1) => {
    const n = Math.max(1, Math.round((x1 - x0) / 5));
    for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n); kit.block(P, 'matte', x - 0.06, 0, -0.09, x + 0.06, 3.4, 0.09, SHADE.metal, 'b'); }
    kit.quad(P, 'glass', [x0, 0.25, 0], [x1, 0.25, 0], [x1, 3.2, 0], [x0, 3.2, 0], '#ffffff');
    kit.block(P, 'matte', x0 - 0.1, 3.4, -0.16, x1 + 0.1, 3.52, 0.16, '#b07f48');
  };
  kit.place(0, S1 + 0.06, dz - 0.35, 0, () => rail(dx + 4.6, xm - 0.2));
  kit.place(dx + 0.3, S1 + 0.06, 0, -Math.PI / 2, () => rail(U.z1 + 0.4, dz - 5.2));
  kit.place(xm - 0.3, S1 + 0.06, 0, Math.PI / 2, () => rail(-dz + 0.4, -U.z1 - 0.4));

  // Slim round columns carry the plates and the deck edge.
  const post = (x, z, y0, y1, r = 0.27) => { kit.bar(P, 'matte', [x, y0, z], [x, y1, z], r, '#e9e1cf', 10); kit.bar(P, 'matte', [x, y0, z], [x, y0 + 0.12, z], r + 0.18, SHADE.metal, 10); };
  for (const x of [xm, xm + bay, C.x1 + 3.4]) post(x, zs + 4.4, 4, E0);
  for (const x of [U.x0 + 0.6, U.x0 + bay * 0.68, U.x0 + bay * 1.32]) post(x, zs + 4.4, 4, E0);
  for (const x of [U.x0 - 1.6, U.x0 + bay, xm + 1.4]) post(x, U.z1 + 4.2, S1 + 0.06, UE0, 0.22);
  for (let z = zs - 22; z > zn; z -= 22) post(C.x1 + 3.4, z, 4, E0);
  for (let z = zs - 14; z > zs - 44; z -= 14) post(xm + bay, z, FLOOR, E0, 0.3);

  // Floor, walls and glass.
  kit.tile(P, 'lining', C.x0, zn, C.x1, zs, FLOOR, SHADE.floor);
  kit.place(0, 0, zs, 0, () => {
    glazing(kit, P, U.x0 + 0.1, xm - 0.2, FLOOR, E0, { doors: [U.x0 + 15.1, U.x0 + 45] });
    glazing(kit, P, xm + 0.2, C.x1, FLOOR, E0, { doors: [xm + bay * 0.5 + 0.1, xm + bay * 1.5 + 0.1] });
  });
  kit.place(0, 0, U.z1, 0, () => glazing(kit, P, U.x0 + 0.2, xm - 0.2, S1 + 0.06, UE0, { doors: [U.x0 + bay * 0.5, U.x0 + bay * 1.5] }));
  const glassReturn = 30, westReturn = 14;
  kit.place(C.x1, 0, 0, Math.PI / 2, () => glazing(kit, P, -zs, -zs + glassReturn, FLOOR, E0));
  kit.place(C.x0, 0, 0, -Math.PI / 2, () => glazing(kit, P, zs - westReturn, zs, FLOOR, E0, { step: 4.66 }));
  slatWall(kit, P, C.x1 - 0.6, 3.9, zn, C.x1, E0, zs - glassReturn);
  slatWall(kit, P, C.x0, 3.9, zn, C.x0 + 0.6, E0, zs - westReturn);
  slatWall(kit, P, U.x0, S1, zn, U.x0 + 0.6, UE0, U.z1);
  slatWall(kit, P, xm - 0.6, E0, zn, xm, UE0, U.z1);
  // Ribbon windows, set in the slats with a shadow frame.
  const ribbon = (x, z0, z1, y0, y1, dir) => { const a = x + dir * 0.06; kit.block(P, 'matte', Math.min(x - dir * 0.3, x + dir * 0.14), y0 - 0.25, z0 - 0.25, Math.max(x - dir * 0.3, x + dir * 0.14), y1 + 0.25, z1 + 0.25, SHADE.metal, ''); kit.quad(P, 'window', ...(dir > 0 ? [[a + 0.1, y0, z1], [a + 0.1, y0, z0], [a + 0.1, y1, z0], [a + 0.1, y1, z1]] : [[a - 0.1, y0, z0], [a - 0.1, y0, z1], [a - 0.1, y1, z1], [a - 0.1, y1, z0]]), '#ffffff'); };
  ribbon(U.x0, -116, -96, S1 + 3.2, S1 + 7.4, -1); ribbon(U.x0, -90, -76, S1 + 3.2, S1 + 7.4, -1);
  ribbon(C.x0, -120, -104, FLOOR + 6.6, FLOOR + 9, -1); ribbon(C.x0, -98, -80, FLOOR + 6.6, FLOOR + 9, -1);
  ribbon(C.x1, -120, -96, FLOOR + 6.6, FLOOR + 9, 1);

  // Arrival side: a deep glazed lobby between two slatted wings.
  const ex0 = C.cx - 8, ex1 = C.cx + 8, zr = zn + 7;
  slatWall(kit, P, C.x0, 3.9, zn, ex0, E0, zn + 0.6); slatWall(kit, P, ex1, 3.9, zn, C.x1, E0, zn + 0.6);
  slatWall(kit, P, ex0 - 0.5, 3.9, zn + 0.6, ex0, E0, zr, '#c08b55'); slatWall(kit, P, ex1, 3.9, zn + 0.6, ex1 + 0.5, E0, zr, '#c08b55');
  kit.place(0, 0, zr, Math.PI, () => glazing(kit, P, -ex1, -ex0, FLOOR, E0, { doors: [-C.cx], step: 4 }));
  kit.tile(P, 'matte', ex0, zn, ex1, zr, FLOOR + 0.01, '#a59a86');
  slatWall(kit, P, U.x0, S1, zn, xm, UE0, zn + 0.6);
  const slit = (x0, x1, y0, y1, z) => { kit.block(P, 'matte', x0 - 0.25, y0 - 0.25, z - 0.14, x1 + 0.25, y1 + 0.25, z + 0.3, SHADE.metal, ''); kit.quad(P, 'window', [x1, y0, z - 0.17], [x0, y0, z - 0.17], [x0, y1, z - 0.17], [x1, y1, z - 0.17], '#ffffff'); };
  for (let x = C.x0 + 6; x < ex0 - 6; x += 9) slit(x, x + 5, FLOOR + 6.6, FLOOR + 9, zn);
  for (let x = ex1 + 6; x < C.x1 - 8; x += 13) slit(x, x + 7, FLOOR + 6.6, FLOOR + 9, zn);
  for (let x = U.x0 + 6; x < xm - 8; x += 10.5) slit(x, x + 6, S1 + 3, S1 + 7.2, zn);
  // Boarded gables at the stern ends.
  for (const H of [...hall, ...up]) {
    const pts = [], n = 12;
    for (let i = 0; i <= n; i++) { const q = H.atZ(zn, i / n, 0.75); pts.push([H.x + q[0], q[1]]); }
    for (let i = n - 1; i >= 0; i--) { const q = H.atZ(zn, i / n, 0.75); pts.push([H.x - q[0], q[1]]); }
    kit.poly(P, 'slat', pts, zn, SHADE.slat, -1); kit.poly(P, 'lining', pts, zn + 0.3, SHADE.soffit, 1);
    const h = H.y + H.rise * 0.36;
    slit(H.x - 1, H.x + 1, H.y + 1.6, h + 3.4, zn);
  }
  const down = [ex0 + 4, ex1 - 4];
  for (const x of down) { kit.bar(P, 'lamp', [x, E0 - 0.08, zn + 3], [x, E0 - 0.02, zn + 3], 0.35, '#ffffff', 8); kit.lamp({ x, y: E0 - 0.3, z: zn + 3, size: 4, color: COLOR.lampWarm, pool: 10, poolY: POOL + 0.02, bake: 1, reach: 18 }); }
  kit.light(C.cx, 10, zn - 3, 0.7, 20); kit.light(C.cx - 3, 12, zr + 7, 1, 20); kit.light(C.cx + 5, 12, zr + 14, 0.8, 20);

  // Outside stair to the deck, tucked against the west wall.
  const sx0 = U.x0 - 5, sx1 = U.x0 - 1, rises = 21, tread = 0.98, sTop = dz - 0.6;
  for (let i = 0; i < rises; i++) { const y = 4 + ((i + 1) * (S1 - 4)) / rises, z = sTop + (rises - i) * tread - 4.4; kit.block(P, 'matte', sx0, y - 0.18, z - tread, sx1, y, z + 0.08, '#b98a55', ''); }
  // landing
  kit.block(P, 'matte', sx0, S1 - 0.3, U.z1 + 3, U.x0 - 0.3, S1 + 0.04, sTop - 4.4, '#b98a55', '');
  for (const x of [sx0 - 0.12, sx1 + 0.02]) {
    const zA = sTop + rises * tread - 4.4, zB = sTop - 4.4;
    kit.bar(P, 'matte', [x, 3.9, zA + 0.2], [x, S1 - 0.3, zB - 0.2], 0.32, SHADE.metal, 4);
    kit.bar(P, 'matte', [x, 7.4, zA], [x, S1 + 3.4, zB], 0.08, '#b07f48', 5);
    for (let i = 0; i <= 5; i++) { const t = i / 5, z = lerp(zA, zB, t), y = lerp(4, S1, t); kit.bar(P, 'matte', [x, y, z], [x, y + 3.4, z], 0.05, SHADE.metal, 4); }
  }
  for (const [a, b] of [[[sx0, S1 + 3.4, sTop - 4.4], [sx0, S1 + 3.4, U.z1 + 3]], [[sx0, S1 + 3.4, U.z1 + 3], [U.x0 - 0.3, S1 + 3.4, U.z1 + 3]]]) { kit.bar(P, 'matte', a, b, 0.08, '#b07f48', 5); kit.bar(P, 'matte', a, [a[0], S1, a[2]], 0.05, SHADE.metal, 4); kit.bar(P, 'matte', [a[0], S1 + 1.7, a[2]], [b[0], S1 + 1.7, b[2]], 0.03, SHADE.metalPale, 4); }
  post(sx0 + 0.5, U.z1 + 3.6, 4, S1 - 0.3, 0.2);
  plan.solids.push([sx0 - 0.5, U.z1 + 2, U.x0, sTop + rises * tread - 4, 1]);

  interior(kit, plan, { C, U, xm, bay, E0, S1, UE0, zs, zn, hall, up });

  sign(kit, P, plan, 'Restaurant', xm + bay, E1 + 0.72, zs + 6.3, 2.0);
  sign(kit, P, plan, 'Office', U.x0 + 15.1, E0 + 0.45, dz + 0.1, 0.92, '#3b342b');
  sign(kit, P, plan, 'Berth', C.cx + 5.4, E0 + 1.95, zn - 4.7, 2.6, '#f6efdf', -1);
  for (const x of [xm + bay - 5, xm + bay, xm + bay + 5]) kit.bar(P, 'matte', [x, E1 - 0.3, zs + 5.3], [x, E1 + 0.2, zs + 6.25], 0.06, SHADE.metal, 4);
  plan.solids.push([C.x0, zn, C.x1, zs, 1]);
  for (const x of [U.x0 + 1, U.x0 + 20, U.x0 + 40, xm, xm + bay, C.x1 + 3.4]) plan.solids.push([x - 0.4, zs + 4, x + 0.4, zs + 4.8, 1]);
}

function interior(kit, plan, { C, U, xm, bay, E0, S1, UE0, zs, zn }) {
  const P = 1, { ctx } = kit, r = rng(19);
  kit.solid = true;
  const L = (x0, y0, z0, x1, y1, z1, c, skip) => kit.block(P, 'lining', x0, y0, z0, x1, y1, z1, c, skip);
  // Bar at the back of the hall: counter, stools, lit shelves of bottles.
  const bz = zs - 43, bx0 = xm + 7, bx1 = C.x1 - 7;
  L(xm, FLOOR, bz - 0.4, C.x1 - 0.6, E0, bz, '#7a5536', 'b');
  kit.solid = false; kit.block(P, 'lining', bx0 - 1, FLOOR + 0.2, bz, bx1 + 1, E0 - 0.6, bz + 0.12, SHADE.bar, 'b'); kit.solid = true;
  const glassy = ['#87a06b', '#c98f3e', '#e8dfc6', '#6f8f95', '#a8583a', '#d9c07a'];
  for (const h of [4.2, 5.7, 7.2]) {
    L(bx0, FLOOR + h, bz + 0.1, bx1, FLOOR + h + 0.12, bz + 1.1, '#b98650');
    kit.quad(P, 'lamp', [bx0, FLOOR + h - 0.02, bz + 0.14], [bx1, FLOOR + h - 0.02, bz + 0.14], [bx1, FLOOR + h - 0.02, bz + 0.3], [bx0, FLOOR + h - 0.02, bz + 0.3], '#ffffff');
    const step = ctx.high ? 0.62 : 1.5;
    for (let x = bx0 + 0.4; x < bx1 - 0.4; x += step) { if (r() < 0.16) continue; const k = 0.7 + r() * 0.45, w = 0.13 + r() * 0.06; L(x - w, FLOOR + h + 0.12, bz + 0.45, x + w, FLOOR + h + 0.12 + k, bz + 0.75, glassy[Math.floor(r() * 6)], 'bn'); }
  }
  for (let x = bx0 + 4; x < bx1; x += 9) kit.light(x, FLOOR + 6.4, bz + 1.6, 0.75, 10);
  kit.solid = false; kit.block(P, 'lining', bx0 + 2, FLOOR, bz + 5, bx1 - 2, FLOOR + 3.45, bz + 7, '#8a5f3b', 'bt'); kit.solid = true;
  L(bx0 + 1.6, FLOOR + 3.45, bz + 4.7, bx1 - 1.6, FLOOR + 3.65, bz + 7.5, '#e4dac5', '');
  for (let x = bx0 + 5; x < bx1 - 4; x += 4.6) { kit.bar(P, 'lining', [x, FLOOR, bz + 9], [x, FLOOR + 2.4, bz + 9], 0.08, '#2f3434', 5); kit.bar(P, 'lining', [x, FLOOR + 2.4, bz + 9], [x, FLOOR + 2.6, bz + 9], 0.6, '#c08d58', 10); }
  for (let i = 0; i < 5; i++) pendant(kit, P, lerp(bx0 + 6, bx1 - 6, i / 4), 24, FLOOR + 7.2, bz + 6.4, { r: 0.55, color: '#8d3f2c', size: 3, bake: 0.6, reach: 13 });
  // Dining tables on the bay grid, clear of the doors.
  const cols = ctx.high ? [0.17, 0.5, 0.83] : [0.2, 0.8];
  for (let b = 0; b < 2; b++) for (const f of cols) for (const dz of [8, 17.5, 27]) {
    if (f === 0.5 && dz < 9) continue;
    tableSet(kit, plan, P, 'lining', xm + bay * (b + f), FLOOR, zs - dz, { round: true, top: '#efe6d2', seat: b ? '#a65c40' : '#5d7f86', frame: '#34302b', tag: 'inside', laid: ctx.high, ry: Math.PI / 4 });
  }
  for (let b = 0; b < 2; b++) for (const f of [0.25, 0.75]) for (const dz of [11, 24]) pendant(kit, P, xm + bay * (b + f), E0 + 9.5, FLOOR + 8.4, zs - dz, { r: 1.05, color: '#ece3cf', size: 4.5 });

  // Ground floor, west half: the marina office and a café corner.
  L(U.x0 + 0.6, FLOOR, zs - 26.4, xm, E0, zs - 26, '#c79a66', 'b');
  L(U.x0 + 29.8, FLOOR, zs - 26, U.x0 + 30.2, E0, zs - 0.4, '#d8cbb0', 'b');
  L(xm - 0.3, FLOOR, zs - 43, xm + 0.1, E0, zs - 0.4, '#caa171', 'b');
  kit.solid = false; kit.block(P, 'lining', U.x0 + 6, FLOOR, zs - 17, U.x0 + 24, FLOOR + 3.5, zs - 14.6, '#9a6c43', 'bt'); kit.solid = true; // reception desk
  L(U.x0 + 5.8, FLOOR + 3.5, zs - 17.2, U.x0 + 24.2, FLOOR + 3.65, zs - 14.4, '#efe6d2', '');
  for (const x of [U.x0 + 10, U.x0 + 18]) { L(x - 0.9, FLOOR + 3.9, zs - 16.3, x + 0.9, FLOOR + 5.0, zs - 16.2, '#24292b'); L(x - 0.1, FLOOR + 3.6, zs - 16.3, x + 0.1, FLOOR + 3.95, zs - 16.1, '#24292b'); }
  // A chart of the basin on the office wall: water, four piers, breakwater.
  L(U.x0 + 8, FLOOR + 4.6, zs - 26, U.x0 + 22, FLOOR + 10, zs - 25.86, '#8fc6d4');
  for (let i = 0; i < 4; i++) L(U.x0 + 10 + i * 2.7, FLOOR + 6, zs - 25.86, U.x0 + 10.18 + i * 2.7, FLOOR + 9.9, zs - 25.8, '#fbf6ea');
  for (let i = 0; i < 9; i++) { const a = Math.PI * (1 + i / 9), a1 = Math.PI * (1 + (i + 1) / 9); kit.bar(P, 'lining', [U.x0 + 15 + Math.cos(a) * 6.4, FLOOR + 8 + Math.sin(a) * 2.8, zs - 25.8], [U.x0 + 15 + Math.cos(a1) * 6.4, FLOOR + 8 + Math.sin(a1) * 2.8, zs - 25.8], 0.14, '#f7e3a0', 4); }
  for (const [x, dz] of [[36, 7], [36, 17], [53, 7], [53, 17]]) tableSet(kit, plan, P, 'lining', U.x0 + x, FLOOR, zs - dz, { round: true, top: '#c79c67', seat: '#d8c7a4', tag: 'inside', ry: Math.PI / 4 });
  kit.solid = false; kit.block(P, 'lining', U.x0 + 38, FLOOR, zs - 25, U.x0 + 52, FLOOR + 3.5, zs - 22.6, '#9a6c43', 'bt'); kit.solid = true;
  L(U.x0 + 37.8, FLOOR + 3.5, zs - 25.2, U.x0 + 52.2, FLOOR + 3.66, zs - 22.4, '#efe6d2', '');
  for (const x of [9, 21, 37, 45, 53]) pendant(kit, P, U.x0 + x, E0, FLOOR + 7.6, zs - 11, { r: 0.8, color: x < 30 ? '#ece3cf' : '#4d7178', size: 3.6, bake: 0.9, reach: 17 });

  // Upstairs: a clubroom under the hulls.
  const y = S1 + 0.06, uz = U.z1;
  L(U.x0 + 0.6, y, uz - 30.4, xm - 0.6, UE0, uz - 30, '#b98650', 'b');
  for (let b = 0; b < 2; b++) for (const f of [0.22, 0.78]) for (const dz of ctx.high ? [8, 19] : [8]) tableSet(kit, plan, P, 'lining', U.x0 + bay * (b + f), y, uz - dz, { round: true, top: '#efe6d2', seat: '#5d7f86', frame: '#34302b', tag: 'upper', ry: Math.PI / 4 });
  for (let b = 0; b < 2; b++) for (const dz of [8, 20]) pendant(kit, P, U.x0 + bay * (b + 0.5), UE0 + 8.6, y + 7.8, uz - dz, { r: 1.05, color: '#ece3cf', size: 4.5, bake: 1.05, reach: 22 });
  kit.solid = false;
  // Deck furniture: low loungers looking at the boats.
  for (const x of [8, 13.5, 24, 29.5, 41, 46.5]) lounger(kit, P, U.x0 + x, y, zs + 0.6, 0);
}

function lounger(kit, p, x, y, z, ry, color = '#efe7d3') {
  kit.place(x, y, z, ry, () => {
    for (const s of [-0.95, 0.95]) { kit.bar(p, 'matte', [s, 0, -1.2], [s, 2.7, -1.5], 0.07, '#9a6f43', 4); kit.bar(p, 'matte', [s, 0, 1.2], [s, 1.35, 1.0], 0.07, '#9a6f43', 4); kit.bar(p, 'matte', [s, 1.3, 1.1], [s, 0.85, -1.3], 0.07, '#9a6f43', 4); kit.block(p, 'matte', s - 0.14, 1.75, -1.3, s + 0.14, 1.84, 0.9, '#b98a55'); }
    for (const [a, b] of [[[1.3, 1.05], [0.9, -1.1]], [[0.9, -1.1], [2.7, -1.6]]]) kit.quad(p, 'fabric', [-0.9, a[0], a[1]], [0.9, a[0], a[1]], [0.9, b[0], b[1]], [-0.9, b[0], b[1]], color);
  });
}

// ---- Terrace ---------------------------------------------------------------

function terrace(kit, plan) {
  const { ctx } = kit, T = ctx.layout.land.terrace, P = 1;
  const pitch = T.w / 10, tones = [SHADE.cream, SHADE.coral, SHADE.cream, SHADE.sea, SHADE.cream];
  for (let i = 0; i < 10; i++) for (const [j, z] of [[0, T.z0 + 11.2], [1, T.z1 - 8.6]]) {
    const x = T.x0 + pitch * (i + 0.5);
    tableSet(kit, plan, P, 'matte', x, 4, z, { top: '#c79c67', seat: j ? '#e2d5b8' : '#d0bd96', frame: '#3a3f40', tag: 'terrace', ry: 0 });
    if (j === 1 || i % 3 === 1) parasol(kit, P, x, 4, z, tones[(i * 2 + j * 3) % 5], { r: 5, ry: 0 });
    plan.solids.push([x - 3, z - 3, x + 3, z + 3, 1]);
  }
  // Low planters hold the edge to the promenade, open at three places.
  for (const [a, b] of [[0.02, 0.2], [0.27, 0.46], [0.54, 0.73], [0.8, 0.98]]) {
    const q = planter(kit, P, T.x0 + T.w * a, T.z1 - 2.9, T.x0 + T.w * b, T.z1 - 0.7, 1.25);
    plan.beds.push({ ...q, p: P, n: 20, tall: 0.75, flower: true });
    plan.solids.push([T.x0 + T.w * a, T.z1 - 3, T.x0 + T.w * b, T.z1 - 0.6, 1]);
  }
  // Festoon lights from slim masts to the eaves.
  const masts = [0, 1 / 3, 2 / 3, 1].map((f) => T.x0 + 1 + f * (T.w - 2));
  for (const x of masts) { kit.bar(P, 'matte', [x, 4, T.z1 - 3.6], [x, 17.4, T.z1 - 3.6], 0.13, SHADE.metal, 6, 0.09); kit.bar(P, 'matte', [x, 4, T.z1 - 3.6], [x, 4.2, T.z1 - 3.6], 0.4, SHADE.metal, 8); }
  const top = 17.1, zf = T.z1 - 3.6;
  for (let i = 0; i < 3; i++) festoon(kit, P, [masts[i], top, zf], [masts[i + 1], top, zf], { sag: 2.6, pool: 11 });
  const eaves = [[T.x0 + 1, 15, T.z0 + 5.2], [T.x0 + 30, 15, T.z0 + 5.2], [T.x0 + 60, 15, T.z0 + 5.4], [T.x0 + 90, 15, T.z0 + 5.4], [T.x0 + 119, 15, T.z0 + 5.4]];
  [[0, 0], [1, 0], [1, 2], [2, 2], [2, 3], [3, 4]].forEach(([m, e]) => festoon(kit, P, [masts[m], top, zf], eaves[e], { sag: 1.8, pool: 10 }));
}

/** Phase 3: the terrace steps over the quay edge onto a deck above the water. */
function quayDeck(kit, plan) {
  const { ctx } = kit, D = plan.quayDeck, P = 3, y = 4.5;
  kit.block(P, 'matte', D.x0, 3.2, D.z0, D.x1, y - 0.12, D.z1, '#7f664a', 't');
  kit.tile(P, 'deck', D.x0, D.z0, D.x1, D.z1, y, '#c6a67c');
  kit.block(P, 'matte', D.x0 - 0.1, y - 0.5, D.z1, D.x1 + 0.1, y + 0.06, D.z1 + 0.2, '#a97b49', 'n');
  for (const x of [D.x0, D.x1]) kit.block(P, 'matte', x - 0.2, y - 0.5, D.z0, x + 0.2, y + 0.06, D.z1 + 0.2, '#a97b49');
  kit.block(P, 'matte', D.x0, 3.9, D.z0 - 1.6, D.x1, 4.25, D.z0, '#b5895a', 'b'); // one long step
  for (let x = D.x0 + 5; x <= D.x1 - 4; x += (D.x1 - D.x0 - 10) / 7) for (const z of [5, D.z1 - 1.6]) { kit.bar(P, 'matte', [x, -16, z], [x, 3.4, z], 0.55, '#5d4a38', 9); }
  // Rail on three sides
  const run = (a, b) => { const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6); for (let i = 0; i <= n; i++) { const x = lerp(a[0], b[0], i / n), z = lerp(a[1], b[1], i / n); kit.block(P, 'matte', x - 0.06, y, z - 0.06, x + 0.06, y + 3.35, z + 0.06, SHADE.metal, 'b'); } for (const h of [0.55, 1.15, 1.75, 2.35, 2.9]) kit.bar(P, 'matte', [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.025, '#8f9695', 3); kit.bar(P, 'matte', [a[0], y + 3.4, a[1]], [b[0], y + 3.4, b[1]], 0.16, '#a9783f', 4); };
  run([D.x0 + 0.4, D.z0 + 1.6], [D.x0 + 0.4, D.z1 - 0.4]); run([D.x0 + 0.4, D.z1 - 0.4], [D.x1 - 0.4, D.z1 - 0.4]); run([D.x1 - 0.4, D.z1 - 0.4], [D.x1 - 0.4, D.z0 + 1.6]);
  const n = 8, tones = [SHADE.sea, SHADE.cream, SHADE.coral, SHADE.cream];
  for (let i = 0; i < n; i++) { const x = lerp(D.x0 + 8, D.x1 - 8, i / (n - 1)); tableSet(kit, plan, P, 'matte', x, y, 7.4, { top: '#c79c67', seat: '#e2d5b8', tag: 'deck' }); parasol(kit, P, x, y, 7.4, tones[i % 4], { r: 4.8 }); }
  const px = [D.x0 + 0.6, (D.x0 + D.x1) / 2, D.x1 - 0.6];
  for (const x of px) kit.bar(P, 'matte', [x, y, D.z1 - 0.5], [x, 17.5, D.z1 - 0.5], 0.13, SHADE.metal, 6, 0.09);
  for (let i = 0; i < 2; i++) festoon(kit, P, [px[i], 17.2, D.z1 - 0.5], [px[i + 1], 17.2, D.z1 - 0.5], { sag: 2.6 });
}

// ---- Boat shop -------------------------------------------------------------

function shop(kit, plan) {
  const { ctx } = kit, S = ctx.layout.land.shop, P = 1;
  const w = S.w / 3, E0 = 14.4, E1 = 15;
  // Each tooth is half a hull: strakes to the east, a tall glazed face to the west.
  for (let i = 0; i < 3; i++) {
    const x = S.x0 + i * w;
    const H = hullShape({ x: x + 0.1, y: E1, z0: S.z0 - 1.5, z1: S.z1 + 3.4, beam: w - 0.2, rise: 8.4, rakeS: 6.5, rakeN: 1.5, sheerS: 0.12, taperN: 0, taperS: 0, half: true });
    drawHull(kit, P, H, { strakes: ctx.high ? 5 : 4, stations: ctx.high ? 9 : 6, thick: 0.6, ribZ: [-104, -94, -84, -74, -64, S.z1 + 4.4], skylight: false, seed: 51 + i });
    gable(kit, P, H, S.z1, { inset: 0.6, step: 4, transoms: [] });
    // West face of the tooth
    const N = 10, zz = Array.from({ length: N + 1 }, (_, k) => k / N);
    const topAt = (v) => H.at(v, 1, 0), low = zz.map((v) => { const q = topAt(v); return [x, E1, q[2]]; }), high = zz.map((v) => { const q = topAt(v); return [x, q[1], q[2]]; });
    kit.strip(P, 'glass', low, high, '#ffffff', 1);
    for (const k of zz) { const q = topAt(k); kit.block(P, 'matte', x - 0.2, E1, q[2] - 0.12, x + 0.05, q[1], q[2] + 0.12, SHADE.metal, 'b'); }
    kit.strip(P, 'matte', high.map((q) => [q[0] - 0.25, q[1] - 0.35, q[2]]), high.map((q) => [q[0] - 0.25, q[1] + 0.25, q[2]]), SHADE.metal, 1);
    kit.strip(P, 'matte', high.map((q) => [q[0] - 0.25, q[1] + 0.25, q[2]]), high.map((q) => [q[0] + 0.6, q[1] + 0.12, q[2]]), SHADE.metal, 1);
    const pts = []; for (let k = 0; k <= 8; k++) { const q = H.atZ(S.z0, k / 8, 0.4); pts.push([H.x + q[0], q[1]]); } pts.push([H.x, E1]);
    kit.poly(P, 'slat', pts, S.z0, SHADE.slat, -1); kit.poly(P, 'lining', pts, S.z0 + 0.2, SHADE.soffit, 1);
  }
  for (let i = 0; i < 3; i++) for (const dz of [6, 24, 40]) kit.light(S.x0 + (i + 0.4) * w, E1 + 1.5, S.z1 - dz, 0.75, 17);
  const o = 2.4;
  plate(kit, P, S.x0 - 1.2, S.z1 - 0.3, S.x1 + o, S.z1 + 4.2, E0, E1);
  plate(kit, P, S.x1 - 0.8, S.z0 - 2, S.x1 + o, S.z1 - 0.3, E0, E1);
  plate(kit, P, S.x0 - 1.2, S.z0 - 2, S.x0 + 0.7, S.z1 - 0.3, E0, E1);
  plate(kit, P, S.x0 + 0.7, S.z0 - 2, S.x1 - 0.8, S.z0 + 0.6, E0, E1);
  for (let i = 1; i < 3; i++) plate(kit, P, S.x0 + i * w - 0.5, S.z0 + 0.6, S.x0 + i * w + 0.5, S.z1 - 0.3, E0, E1);
  slatWall(kit, P, S.x0, 3.9, S.z0, S.x0 + 0.6, E0, S.z1 - 12); slatWall(kit, P, S.x1 - 0.6, 3.9, S.z0, S.x1, E0, S.z1); slatWall(kit, P, S.x0, 3.9, S.z0, S.x1, E0, S.z0 + 0.6);
  kit.place(S.x0, 0, 0, -Math.PI / 2, () => glazing(kit, P, S.z1 - 12, S.z1, FLOOR, E0, { step: 4 }));
  kit.tile(P, 'lining', S.x0, S.z0, S.x1, S.z1, FLOOR, SHADE.floor);
  // Front: a big display window, a slatted pier for the name, then the door.
  const d0 = S.x0 + 28, d1 = S.x0 + 37;
  kit.place(0, 0, S.z1, 0, () => { glazing(kit, P, S.x0 + 0.1, d0, FLOOR, E0, { step: 7 }); glazing(kit, P, d1, S.x1 - 0.1, FLOOR, E0, { step: 3.3, doors: [(d1 + S.x1) / 2] }); });
  slatWall(kit, P, d0, 3.9, S.z1 - 0.6, d1, E0, S.z1 + 0.2, '#b58350');
  sign(kit, P, plan, 'Boat shop', (d0 + d1) / 2, 11.4, S.z1 + 0.28, 1.45);

  // Window display: a varnished dinghy on trestles, paddles, a kayak rack.
  kit.solid = true;
  dinghy(kit, P, S.x0 + 14.5, FLOOR + 2.5, S.z1 - 8.6, Math.PI / 2 + 0.22);
  for (const dx of [-4, 4]) { const x = S.x0 + 14.5 + dx; for (const s of [-1, 1]) kit.bar(P, 'lining', [x, FLOOR, S.z1 - 8.6 + s * 2.1], [x, FLOOR + 2.3, S.z1 - 8.6 + s * 0.4], 0.11, '#8c6743', 4); kit.block(P, 'lining', x - 0.14, FLOOR + 2.1, S.z1 - 10, x + 0.14, FLOOR + 2.4, S.z1 - 7.2, '#8c6743'); }
  kit.block(P, 'lining', S.x0 + 0.6, FLOOR, S.z1 - 21, S.x1 - 0.6, E0, S.z1 - 20.7, '#c9a070', 'b');
  const kay = ['#d9553c', '#f0b93a', '#2f8a94', '#e9e2cf', '#3d5f8a'];
  for (let i = 0; i < 5; i++) kayak(kit, P, S.x0 + 14.5, FLOOR + 1.6 + i * 1.75, S.z1 - 19.6, kay[i]);
  for (const x of [S.x0 + 8, S.x0 + 21]) kit.block(P, 'lining', x - 0.12, FLOOR, S.z1 - 20.6, x + 0.12, FLOOR + 9.6, S.z1 - 20.2, '#3a3f40', 'b');
  for (let i = 0; i < 6; i++) { const x = S.x0 + 29.5 + i * 1.5, c = kay[i % 5]; kit.bar(P, 'lining', [x, FLOOR + 0.8, S.z1 - 20.4], [x, FLOOR + 6.4, S.z1 - 20.4], 0.07, '#c89b62', 5); kit.block(P, 'lining', x - 0.32, FLOOR + 5.6, S.z1 - 20.5, x + 0.32, FLOOR + 7.4, S.z1 - 20.36, c); }
  kit.block(P, 'lining', S.x0 + 38, FLOOR, S.z1 - 17, S.x0 + 47, FLOOR + 3.4, S.z1 - 14.5, '#9a6c43', 'b'); kit.block(P, 'lining', S.x0 + 37.8, FLOOR + 3.4, S.z1 - 17.2, S.x0 + 47.2, FLOOR + 3.55, S.z1 - 14.3, '#efe6d2', '');
  kit.solid = false;
  for (const [x, dz] of [[7, 7], [21, 7], [14, 14], [42, 10], [32, 12]]) pendant(kit, P, S.x0 + x, E0 + 2, FLOOR + 9.2, S.z1 - dz, { r: 0.8, color: '#33393a', size: 3.6, bake: 1, reach: 18 });
  plan.solids.push([S.x0, S.z0, S.x1, S.z1, 1]);
  // Boards and buckets by the door, a rental rack of paddle boards outside.
  for (let i = 0; i < 4; i++) { const x = S.x1 + 0.9; kit.place(x, 4, S.z1 - 8 - i * 3.4, -0.0, () => { kit.place(0, 0.4, 0, 0, () => board(kit, P, kay[(i + 2) % 5])); }); }
  kit.block(P, 'matte', S.x1 + 0.1, 4, S.z1 - 21, S.x1 + 0.4, 9, S.z1 - 5.4, '#6d4c31', 'b');
  plan.solids.push([S.x1, S.z1 - 21, S.x1 + 2.4, S.z1 - 5, 1]);
}

/** A stand-up paddle board leaning on its rack. */
function board(kit, p, color) {
  const pts = [], n = 12; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([Math.cos(a) * 1.25 * (1 - 0.12 * Math.sin(a)), 5 + Math.sin(a) * 5]); }
  const X = (q, off) => [off + 0.1 * (10 - q[1]) * 0.6, q[1], q[0]];
  for (let i = 1; i < n - 1; i++) kit.quad(p, 'matte', X(pts[0], 0.32), X(pts[i + 1], 0.32), X(pts[i], 0.32), X(pts[i], 0.32), color);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; kit.quad(p, 'matte', X(b, 0.32), X(b, 0), X(a, 0), X(a, 0.32), '#efe8d8'); }
}

/** Small clinker dinghy, 11 ft, varnished: the boat the roofs are named after. */
function dinghy(kit, p, x, y, z, ry) {
  kit.place(x, y, z, ry, () => {
    const L = 11, sec = (v, s) => { const b = 2.35 * Math.sin(Math.PI * clamp(0.18 + v * 0.82)) ** 0.62 * (v > 0.98 ? 0.05 : 1); const k = 0.35 * v * v; return [b * Math.pow(s, 0.55), k + 1.55 * s * (1 + 0.35 * v * v), (v - 0.5) * L]; };
    const V = Array.from({ length: 11 }, (_, i) => i / 10), n = 5;
    for (const sd of [1, -1]) for (let i = 0; i < n; i++) {
      const lo = V.map((v) => { const q = sec(v, i / n); return [sd * q[0], q[1], q[2]]; }), hi = V.map((v) => { const q = sec(v, (i + 1) / n); return [sd * (q[0] + 0.03), q[1], q[2]]; });
      const c = i === n - 1 ? '#2d6f7c' : i % 2 ? '#b87b41' : '#c4874a';
      kit.strip(p, 'lining', lo, hi, c, -sd); kit.strip(p, 'lining', lo.map((q) => [q[0] * 0.97, q[1] + 0.04, q[2]]), hi.map((q) => [q[0] * 0.97, q[1], q[2]]), '#c99a5f', sd);
    }
    for (const v of [0.22, 0.5, 0.74]) { const q = sec(v, 0.7); kit.block(p, 'lining', -q[0] * 0.95, q[1], q[2] - 0.45, q[0] * 0.95, q[1] + 0.09, q[2] + 0.45, '#d3a468'); }
    const t = sec(0, 1); kit.block(p, 'lining', -t[0], 0.25, -L / 2 - 0.08, t[0], t[1], -L / 2 + 0.05, '#a96d38');
    for (const s of [-1, 1]) { kit.bar(p, 'lining', [s * 0.7, 1.5, -4], [s * 0.9, 1.6, 3.6], 0.07, '#dfc08c', 5); kit.block(p, 'lining', s * 0.95 - 0.28, 1.5, 3.2, s * 0.95 + 0.28, 1.6, 5.0, '#dfc08c'); }
  });
}

function kayak(kit, p, x, y, z, color) {
  const n = 8, L = 13, ring = (i) => { const v = i / n, w = 1.05 * Math.pow(Math.sin(Math.PI * clamp(v, 0.02, 0.98)), 0.7); return { w, h: 0.42 * Math.pow(Math.sin(Math.PI * clamp(v, 0.03, 0.97)), 0.5), x: x + (v - 0.5) * L }; };
  const R = Array.from({ length: n + 1 }, (_, i) => ring(i));
  const line = (a) => R.map((q) => [q.x, y + Math.sin(a) * q.h, z + Math.cos(a) * q.w * 0.75]);
  for (let k = 0; k < 6; k++) kit.strip(p, 'lining', line((k * Math.PI) / 3), line(((k + 1) * Math.PI) / 3), k < 3 ? color : new THREE.Color(color).multiplyScalar(0.72), 1);
}

// ---- Events lawn -----------------------------------------------------------

function lawn(kit, plan) {
  const { ctx } = kit, G = ctx.layout.land.lawn, P = 2, y = 4.02;
  // Mown stripes, then a path ring, then a low timber edge.
  const ring = [G.x0 + 3, G.z0 + 3, G.x1 - 3, G.z1 - 3], pw = 7;
  const [a, b, c, d] = ring;
  const stripe = 11, inner = [a + pw, b + pw, c - pw, d - pw];
  let k = 0;
  for (let x = inner[0]; x < inner[2] - 0.1; x += stripe, k++) kit.tile(P, 'turf', x, inner[1], Math.min(x + stripe, inner[2]), inner[3], y, k % 2 ? '#b9d379' : '#a2c06a');
  const gr = SHADE.gravel;
  kit.tile(P, 'asphalt', a, b, c, b + pw, y, gr); kit.tile(P, 'asphalt', a, d - pw, c, d, y, gr); kit.tile(P, 'asphalt', a, b + pw, a + pw, d - pw, y, gr); kit.tile(P, 'asphalt', c - pw, b + pw, c, d - pw, y, gr);
  for (const [q, out] of [[ring, 1], [inner, 0]]) kerbRect(kit, P, ...q, { w: 0.22, h: out ? 0.14 : 0.1, y: 4, color: SHADE.metal });
  for (const [x0, z0, x1, z1] of [[G.x0, G.z0, G.x1, b], [G.x0, d, G.x1, G.z1], [G.x0, b, a, d], [c, b, G.x1, d]]) kit.tile(P, 'turf', x0, z0, x1, z1, y, '#a8c26e');
  kit.tile(P, 'asphalt', c, (b + d) / 2 - 4, G.x1 + 1.6, (b + d) / 2 + 4, y + 0.02, gr);
  kit.tile(P, 'asphalt', (a + c) / 2 - 5, d, (a + c) / 2 + 5, -26, y + 0.02, gr);
  plan.lawnRing = { x0: a + pw / 2, z0: b + pw / 2, x1: c - pw / 2, z1: d - pw / 2 };

  // Stage under a white sail: two peaks, four low corners, edges cut in curves.
  const cx = G.cx, sz = b + pw + 17;
  kit.block(P, 'deck', cx - 19, 3.9, sz - 11, cx + 19, 6, sz + 11, '#c2a076', 'b');
  kit.block(P, 'matte', cx - 19.1, 5.7, sz + 11, cx + 19.1, 6.04, sz + 11.2, SHADE.metal, '');
  for (let i = 0; i < 3; i++) kit.block(P, 'matte', cx - 8, 3.9, sz + 11 + i * 1.1, cx + 8, 5.5 - i * 0.5, sz + 12.1 + i * 1.1, '#b38f63', 'bn');
  plan.stage = { x: cx, z: sz, y: 6 };
  const n = ctx.high ? 16 : 10, W = 29, D = 19;
  const S = (u, v) => { // u, v in -1..1
    const pull = 1 - 0.13 * (1 - u * u) * v * v, pullZ = 1 - 0.16 * (1 - v * v) * u * u;
    const px = Math.hypot((u * 1 - 0.0) * 1.0, 0), peak = Math.exp(-((Math.abs(u) - 0.42) ** 2) / 0.045 - (v * v) / 0.16);
    const base = 13.4 + 3.4 * (1 - v * v) - 1.8 * u * u * (v * v) + 1.2 * v;
    return [cx + u * W * pullZ, 4 + base + 7.2 * peak + 0 * px, sz + 1 + v * D * pull];
  };
  const g = new THREE.BufferGeometry(), pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n * 1.5; i++) pos.push(...S((i / (n * 1.5)) * 2 - 1, (j / n) * 2 - 1));
  const w1 = n * 1.5 + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n * 1.5; i++) { const q = j * w1 + i; idx.push(q, q + w1, q + w1 + 1, q, q + w1 + 1, q + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  kit.add(P, 'fabric', g, '#fbf8f0');
  // Masts lean out a touch; stays run to the ground.
  const pole = (p0, p1, r) => kit.bar(P, 'matte', p0, p1, r, '#f1ece0', 8, r * 0.7);
  for (const s of [-1, 1]) {
    const pk = S(s * 0.42, 0); pole([cx + s * 17.5, 4, sz - 10.4], [pk[0], pk[1] + 0.5, pk[2] - 0.2], 0.32);
    for (const v of [-1, 1]) {
      const q = S(s, v), out = [q[0] + s * 1.6, q[1] + 0.6, q[2] + v * 1.2], foot = [q[0] + s * 0.4, 4, q[2] + v * 0.4];
      pole(foot, out, 0.24); kit.bar(P, 'matte', out, q, 0.05, SHADE.metalPale, 4); kit.bar(P, 'matte', out, [q[0] + s * 8.5, 4, q[2] + v * 6], 0.045, SHADE.metalPale, 4);
      kit.block(P, 'matte', q[0] + s * 8.5 - 0.5, 3.9, q[2] + v * 6 - 0.5, q[0] + s * 8.5 + 0.5, 4.2, q[2] + v * 6 + 0.5, SHADE.metal, 'b');
    }
    kit.lamp({ x: cx + s * 10, y: 16, z: sz + 2, size: 7, color: COLOR.lampWarm, phase: P, pool: 18, poolY: 5.91, bake: 1.2, reach: 34, power: 0.8 });
    kit.bar(P, 'lamp', [cx + s * 10, 15.9, sz + 2], [cx + s * 10, 16.5, sz + 2], 0.45, '#ffffff', 8, 0.2);
    kit.bar(P, 'matte', [cx + s * 10, 16.5, sz + 2], [cx + s * 10, 20, sz + 2], 0.03, SHADE.metal, 3);
    // speakers
    kit.block(P, 'matte', cx + s * 16 - 1, 6, sz + 7, cx + s * 16 + 1, 10.4, sz + 9, '#24292b', 'b');
  }
  // String lights zig-zag over the grass from a ring of poles.
  const pz = [inner[3] + 0.8, (inner[3] + sz + 12) / 2 + 2], poles = [];
  for (const z of pz) for (const x of [inner[0] - 0.8, cx - 42, cx + 42, inner[2] + 0.8]) if (!(z === pz[1] && Math.abs(x - cx) < 60 && false)) poles.push([x, z]);
  for (const [x, z] of poles) { kit.bar(P, 'matte', [x, 4, z], [x, 18.4, z], 0.15, SHADE.metal, 6, 0.1); }
  const T = (i) => [poles[i][0], 18, poles[i][1]];
  for (const [i, j] of [[0, 5], [4, 1], [1, 6], [5, 2], [2, 7], [6, 3], [0, 1], [2, 3], [1, 2]]) festoon(kit, P, T(i), T(j), { sag: 3, pool: 12, every: ctx.high ? 4.2 : 6 });
  plan.poles = poles;

  // Rugs and baskets for the people who sit on the grass.
  const r = rng(63), rugs = [[-52, 26, '#d9785c'], [-28, 34, '#3d8293'], [-8, 27, '#efe4c9'], [16, 36, '#d6a93f'], [38, 25, '#7f9f8c'], [58, 33, '#d9785c'], [-66, 8, '#efe4c9'], [66, 6, '#3d8293']];
  for (const [dx, dz, col2] of rugs) {
    const x = cx + dx, z = sz + dz, ry = r() * 1.2 - 0.6;
    kit.place(x, 0, z, ry, () => {
      kit.block(P, 'matte', -3.2, 4, -2.6, 3.2, 4.09, 2.6, col2, 'b');
      for (const s of [-2, 2]) kit.block(P, 'matte', -3.2, 4.05, s - 0.16, 3.2, 4.1, s + 0.16, '#f6efdf', 'b');
      kit.block(P, 'matte', 1.4, 4.1, -1.9, 2.7, 4.85, -1.0, '#a97b49', 'b'); kit.bar(P, 'matte', [-0.4, 4.1, 0.2], [-0.4, 4.9, 0.2], 0.13, '#6f8f5a', 6);
    });
    plan.rugs.push({ x, z, ry });
  }
}

// ---- Cabins ----------------------------------------------------------------

function cabins(kit, plan) {
  const { ctx } = kit, P = 3, r = rng(88);
  for (const c of plan.cabins) kit.place(c.cx, 0, c.cz, (r() - 0.5) * 0.14, () => {
    const y = 5.7, H = hullShape({ x: 0, y, z0: -11.4, z1: 6.6, beam: 7.8, rise: 13.6, rakeS: 4.2, rakeN: 1.2, sheerS: 0.1, power: 1.28, taperN: 0.04, taperS: 0.05 });
    drawHull(kit, P, H, { strakes: ctx.high ? 6 : 5, stations: ctx.high ? 5 : 3, thick: 0.5, ribZ: [4.4], skylight: false, seed: 5 + Math.floor(r() * 90) });
    gable(kit, P, H, 3.6, { inset: 0.5, step: 2.6, transoms: [7.6] });
    kit.block(P, 'matte', -7.9, y - 0.7, -11.6, 7.9, y - 0.02, 7, '#6b5238', '');
    kit.tile(P, 'lining', -7.6, -11.2, 7.6, 3.6, y + 0.01, SHADE.floor);
    // Back gable, boarded, with one slot window
    const pts = []; for (let i = 0; i <= 8; i++) { const q = H.atZ(-10.4, i / 8, 0.45); pts.push([q[0], q[1]]); } for (let i = 7; i >= 0; i--) { const q = H.atZ(-10.4, i / 8, 0.45); pts.push([-q[0], q[1]]); }
    kit.poly(P, 'lining', pts, -10.2, SHADE.soffit, 1); kit.poly(P, 'roof', pts, -10.4, SHADE.strake, -1);
    kit.quad(P, 'window', [1, y + 3, -10.5], [-1, y + 3, -10.5], [-1, y + 8, -10.5], [1, y + 8, -10.5], '#ffffff');
    // Deck on short posts, with steps, two chairs and a lamp
    kit.block(P, 'deck', -8.6, y - 0.35, 3.6, 8.6, y, 13, '#bf9f77', '');
    for (const x of [-7.6, 0, 7.6]) for (const z of [-10.6, 0, 12.2]) kit.block(P, 'matte', x - 0.35, 2.6, z - 0.35, x + 0.35, y - 0.3, z + 0.35, '#5d4a38', 'tb');
    for (let i = 0; i < 2; i++) kit.block(P, 'matte', -2.4, y - 0.68 - i * 0.55, 13 + i, 2.4, y - 0.52 - i * 0.55, 14.1 + i, '#b38f63', '');
    for (const s of [-2.2, 2.1]) kit.quad(P, 'matte', [s, 3.7, 15.2], [s, 3.7, 13], [s, y - 0.7, 13], [s, 4.4, 15.2], '#5d4a38');
    lounger(kit, P, -4.8, y, 9, 0.3); if (ctx.high) lounger(kit, P, 4.8, y, 9, -0.3);
    kit.solid = true; kit.block(P, 'lining', -3.6, y, -9.4, 3.6, y + 1.9, -2.6, '#efe7d6', 'b'); kit.block(P, 'lining', -3.7, y + 1.9, -7, 3.7, y + 2.1, -2.5, '#5d7f86', 'b'); kit.block(P, 'lining', -3.7, y, -10, 3.7, y + 3.6, -9.5, '#9a6c43', 'b'); kit.solid = false;
    pendant(kit, P, 0, y + 11, y + 7.4, -1, { r: 0.7, color: '#ece3cf', size: 5, bake: 1.25, reach: 18 });
    kit.lamp({ x: 0, y: y + 6.6, z: 5, size: 3, color: COLOR.lampWarm, phase: P, pool: 13, poolY: y - 0.09, bake: 0.7, reach: 15, power: 0.6 });
  });
  // Boardwalk between the two rows and on to the promenade.
  const a = plan.cabins, z1 = Math.max(...a.map((c) => c.z1)), z0 = Math.min(...a.map((c) => c.z0)), xs = a.map((c) => c.cx);
  const mid = (z0 + z1) / 2 + 1.6, xL = Math.min(...xs) - 10, xR = Math.max(...xs) + 8;
  const plank = (x0, zz0, x1, zz1) => { kit.tile(P, 'deck', x0, zz0, x1, zz1, 4.42, '#b89c78'); kit.block(P, 'matte', x0, 3.7, zz0, x1, 4.36, zz1, '#77644c', 'b'); };
  plank(xL, mid - 3, xR, mid + 3); plank(xR, mid - 3, xR + 6, z1 + 20); plank(xL - 6, z1 + 14, xR, z1 + 20); plank(xL - 6, mid - 3, xL, z1 + 14);
  const step = plan.cabinPath = { xL, xR, mid, z1 };
  for (let x = xL + 10; x < xR; x += 34) { kit.bar(P, 'matte', [x, 4, step.mid + 3.4], [x, 7, step.mid + 3.4], 0.1, SHADE.metal, 5); kit.bar(P, 'lamp', [x, 6.6, step.mid + 3.4], [x, 7, step.mid + 3.4], 0.16, '#ffffff', 6); kit.lamp({ x, y: 6.8, z: step.mid + 3.4, size: 2.6, color: COLOR.lampWarm, phase: P, pool: 9, poolY: 4.41, bake: 0.5, reach: 13 }); }
}

// ---- Signs and totem -------------------------------------------------------

/** One canvas holds every word on the shore, so all lettering is one material. */
export async function signSheet() {
  try {
    const face = new FontFace('Archivo', `url(${new URL('../../fonts/archivo-latin-standard-normal.woff2', import.meta.url)}) format('woff2')`, { weight: '100 900', stretch: '62% 125%' });
    await Promise.race([face.load().then((f) => document.fonts.add(f)), new Promise((r) => setTimeout(r, 2500))]);
  } catch { /* the fallback face below still reads well */ }
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d'), out = {};
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  const word = (t, y, px, h) => { g.font = `650 ${px}px Archivo, "Helvetica Neue", Arial, sans-serif`; const w = g.measureText(t).width, x = 14; g.fillText(t, x, y + h / 2 + px * 0.04); out[t] = [(x - 6) / 1024, 1 - (y + h) / 512, (x + w + 6) / 1024, 1 - y / 512, (w + 12) / h]; };
  word('Restaurant', 4, 104, 112); word('Boat shop', 122, 104, 126); word('Berth', 256, 118, 122); word('Office', 386, 104, 112);
  // Road icons: a person using a wheelchair, and a charging bolt.
  const icon = (name, x, y, draw) => { g.save(); g.translate(x, y); draw(); g.restore(); out[name] = [x / 1024, 1 - (y + 120) / 512, (x + 120) / 1024, 1 - y / 512, 1]; };
  icon('access', 700, 10, () => { g.strokeStyle = '#fff'; g.lineWidth = 11; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.arc(54, 17, 10, 0, 7); g.fill(); g.beginPath(); g.moveTo(54, 36); g.lineTo(56, 68); g.lineTo(82, 68); g.lineTo(94, 100); g.lineTo(106, 96); g.stroke(); g.beginPath(); g.moveTo(56, 50); g.lineTo(78, 50); g.stroke(); g.beginPath(); g.arc(56, 78, 30, 0.5, 4.1); g.stroke(); });
  icon('bolt', 860, 10, () => { g.beginPath(); g.moveTo(70, 6); g.lineTo(26, 68); g.lineTo(56, 68); g.lineTo(44, 114); g.lineTo(94, 46); g.lineTo(62, 46); g.closePath(); g.fill(); });
  icon('up', 700, 150, () => { g.beginPath(); g.moveTo(60, 14); g.lineTo(104, 62); g.lineTo(74, 62); g.lineTo(74, 108); g.lineTo(46, 108); g.lineTo(46, 62); g.lineTo(16, 62); g.closePath(); g.fill(); });
  icon('right', 860, 150, () => { g.beginPath(); g.moveTo(106, 60); g.lineTo(58, 16); g.lineTo(58, 46); g.lineTo(12, 46); g.lineTo(12, 74); g.lineTo(58, 74); g.lineTo(58, 104); g.closePath(); g.fill(); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return { texture: t, map: out };
}

function totem(kit, plan) {
  const P = 1, x = plan.spine.x0 - 4.5, z = -23.4;
  kit.block(P, 'matte', x - 1.75, 3.9, z - 0.42, x + 1.75, 13.6, z + 0.42, '#28363b', 'b');
  kit.block(P, 'slat', x - 2.1, 3.9, z - 0.5, x - 1.75, 13.9, z + 0.5, '#b58350', 'b');
  kit.block(P, 'matte', x - 1.75, 12.2, z - 0.44, x + 1.75, 12.3, z + 0.44, SHADE.buff);
  for (const dir of [1, -1]) {
    const f = z + dir * 0.46, s = dir;
    sign(kit, P, plan, 'Berth', x, 11.3, f, 1.15, '#fbf4e2', dir);
    // On each face the arrow is on the side it points to.
    const rows = [['Restaurant', dir > 0 ? 'right' : 'left'], ['Boat shop', dir > 0 ? 'right' : 'left'], ['Office', dir > 0 ? 'right' : 'left']];
    rows.forEach(([t, way], i) => {
      const y = 9.1 - i * 1.05, h = Math.min(0.56, 2.5 / plan.signs.Restaurant[4]), w = (h * plan.signs[t][4]) / 2;
      sign(kit, P, plan, t, x + (way === 'right' ? -1.5 + w : 1.5 - w) * 1, y, f, h, '#fbf4e2', dir);
      const [u0, v0, u1, v1] = plan.signs.right, ax = x + (way === 'right' ? 1.4 : -1.4), k = 0.2;
      const fl = way === 'left';
      const uv = dir > 0 ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : fl ? [[u1, v0], [u0, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      kit.quad(P, 'sign', ...(dir > 0 ? [[ax - k, y - k, f], [ax + k, y - k, f], [ax + k, y + k, f], [ax - k, y + k, f]] : [[ax + k, y - k, f], [ax - k, y - k, f], [ax - k, y + k, f], [ax + k, y + k, f]]), SHADE.buff, uv);
    });
  }
  kit.light(x, 9, z + 5, 0.9, 11); kit.light(x, 9, z - 5, 0.9, 11);
  plan.solids.push([x - 2.2, z - 0.8, x + 2.2, z + 0.8, 1]);
}

/** Painted bay symbols and the charging posts. */
function bays(kit, plan) {
  const { rows, stall } = kit.ctx.layout.land.parking;
  const mark = (name, cx, cz, h, color) => { const [u0, v0, u1, v1] = plan.signs[name], k = h / 2; kit.quad(1, 'icon', [cx - k, 4.03, cz + k], [cx + k, 4.03, cz + k], [cx + k, 4.03, cz - k], [cx - k, 4.03, cz - k], color, [[u1, v1], [u0, v1], [u0, v0], [u1, v0]]); };
  for (const row of rows) for (let i = 0; i < row.n; i++) {
    const cx = row.x0 + (i + 0.5) * stall.w, cz = (row.z0 + row.z1) / 2;
    if (plan.accessAt(row, i)) { kit.tile(1, 'mark', cx - 3, cz - 5.5, cx + 3, cz + 0.5, 4.012, SHADE.accessBlue); mark('access', cx, cz - 2.5, 5, '#ffffff'); }
    if (plan.evAt(row, i)) {
      kit.tile(1, 'mark', cx - 3.4, row.z0, cx + 3.4, row.z0 + 5, 4.012, SHADE.evGreen); mark('bolt', cx, row.z0 + 2.5, 3.8, '#ffffff');
      if (i % 2 === 0) {
        const x = cx + stall.w / 2, z = row.z1 + 1.2;
        kit.block(1, 'matte', x - 0.55, 4.4, z - 0.35, x + 0.55, 9.2, z + 0.35, '#eef0ea', 'b'); kit.block(1, 'matte', x - 0.57, 8.3, z - 0.38, x + 0.57, 9.24, z + 0.38, SHADE.evGreen);
        kit.block(1, 'window', x - 0.35, 7.3, z - 0.37, x + 0.35, 8.0, z + 0.37, '#ffffff');
        for (const s of [-1, 1]) { kit.bar(1, 'matte', [x + s * 0.5, 7, z - 0.3], [x + s * 0.9, 5, z - 0.8], 0.06, '#22282a', 4); kit.bar(1, 'matte', [x + s * 0.9, 5, z - 0.8], [x + s * 1.6, 6.2, z - 2.6], 0.06, '#22282a', 4); }
      }
    }
  }
}

export function buildBuildings(kit, plan) {
  clubhouse(kit, plan);
  terrace(kit, plan);
  shop(kit, plan);
  lawn(kit, plan);
  cabins(kit, plan);
  quayDeck(kit, plan);
  totem(kit, plan);
  bays(kit, plan);
}
