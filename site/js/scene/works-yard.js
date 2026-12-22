// Service yard, travel lift, lane and the ground they stand on. Dirty work
// stays in one contained place: every drop from the wash pad runs to a drain
// and through an oil trap before it goes anywhere else.
// Phase 1 has the ground, the forklift lane, the fence and the lights. The
// working yard on it opens in Phase 2, when it is paid for.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR } from './materials.js';
import { boatGeometry } from './boatkit.js';
import { Parts, SURF, place, prism, worksMaterial } from './works-kit.js';

const DARK = '#36413f', CLAD = '#5d6c6a', PALE = '#ece8dc', WARM = '#ffdfae';

/**
 * Jack stands and keel blocks under a hull. Bow towards +z before `ry`.
 * bottom(u, w) gives the height of the hull above the ground at a point, so
 * every pad really touches the boat.
 */
function stands(P, x, z, ry, g0, L, beam, lift, high, bottom) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (u, w) => [x + u * c + w * s, z - u * s + w * c];
  for (const w of [-0.24, 0, 0.2]) {
    const h = Math.min(4, bottom(0, w * L) ?? lift); const [bx, bz] = at(0, w * L);
    if (h > 3) continue; // no keel here to block up
    P.box(2.2, h - 0.35, 0.9, bx, g0 + (h - 0.35) / 2, bz, '#8a6a47', SURF.timber, { ry }); P.box(1.4, 0.37, 1.1, bx, g0 + h - 0.18, bz, '#6d4c31', SURF.timber, { ry });
  }
  for (const w of [-0.32, -0.08, 0.13]) for (const e of [-1, 1]) {
    const u = e * beam * (w > 0 ? 0.2 : 0.3), h = bottom(u, w * L);
    if (h == null) continue;
    const hy = g0 + h - 0.1, [tx, tz] = at(u, w * L), [px, pz] = at(u + e * (0.4 + h * 0.18), w * L), k = 0.6;
    const mx = lerpY(px, tx, k), mz = lerpY(pz, tz, k), my = lerpY(g0 + 0.4, hy, k);
    P.rod([mx, my - 0.7, mz], [tx, hy, tz], 0.09, '#d7dbd6', SURF.steel, 6);
    P.box(0.95, 0.16, 0.95, tx, hy, tz, '#d8662a', SURF.matt, { ry, rz: e * 0.35 });
    for (let j = 0; j < 3; j++) { const f = (j / 3) * 6.283 + (e > 0 ? 0 : Math.PI); P.rod([px + Math.cos(f) * 1.2, g0 + 0.05, pz + Math.sin(f) * 1.2], [mx, my, mz], 0.08, '#2b5f9e', SURF.paint, high ? 5 : 4); }
  }
}

/** A hull under white shrink-wrap: simple loft with a taut ridge. Bow +z, keel at y = 0. */
function wrapped(P, m, L, beam, look = null) {
  const n = Parts.simple ? 8 : 12, rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = (t - 0.5) * L; // 0 stern, 1 bow
    const b = (beam / 2) * (t < 0.55 ? 0.9 + 0.1 * Math.sin((t / 0.55) * 1.57) : Math.pow(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2.2), 0.75)), keel = t < 0.7 ? 0 : 2.6 * ((t - 0.7) / 0.3) ** 2, sheer = 4.6 + 1.3 * t * t;
    const ridge = look ? sheer + 0.5 : sheer + 3.8 * Math.sin(Math.min(1, t * 1.15 + 0.32) * Math.PI) ** 0.7 + 0.6;
    const pt = (u, y) => new THREE.Vector3(u, y, z).applyMatrix4(m).toArray();
    rows.push([pt(0, keel), pt(b * 0.55, keel + 0.9), pt(b * 0.94, keel + 2.2 > sheer ? sheer - 0.4 : keel + 2.2), pt(b + 0.02, sheer - 0.7), pt(b + 0.1, sheer - 0.7), pt(b * 0.98 + 0.06, sheer + 0.15), pt(b * 0.52, lerpY(sheer, ridge, 0.62)), pt(0, ridge)]);
    rows[i].mirror = [pt(0, keel), pt(-b * 0.55, keel + 0.9), pt(-b * 0.94, keel + 2.2 > sheer ? sheer - 0.4 : keel + 2.2), pt(-b - 0.02, sheer - 0.7), pt(-b - 0.1, sheer - 0.7), pt(-b * 0.98 - 0.06, sheer + 0.15), pt(-b * 0.52, lerpY(sheer, ridge, 0.62)), pt(0, ridge)];
  }
  const col = look ? look.col : ['#7c2f2a', '#7c2f2a', '#f3f1ea', '#e9edee', '#e9edee', '#f2f4f3', '#f6f7f5'], sf = (k) => (look ? look.surf : k < 3 ? SURF.gloss : [0.42, 0, 0, 0.06]);
  for (let i = 0; i < n; i++) for (let k = 0; k < 7; k++) {
    const A = rows[i], B = rows[i + 1];
    P.quad(A[k], A[k + 1], B[k + 1], B[k], col[k], sf(k)); P.quad(B.mirror[k], B.mirror[k + 1], A.mirror[k + 1], A.mirror[k], col[k], sf(k));
  }
  for (let k = 0; k < 7; k++) P.quad(rows[0][k], rows[0].mirror[k], rows[0].mirror[k + 1], rows[0][k + 1], col[k], sf(k)); // transom
}
const lerpY = (a, b, t) => a + (b - a) * t;

/** Block numeral from short bars, so no font is needed. */
const DIGIT = { 1: ['c', 'd'], 2: ['a', 'c', 'g', 'e', 'f2'], 3: ['a', 'c', 'g', 'd', 'f2'], 4: ['b', 'g', 'c', 'd'] };
function numeral(P, n, x, y, z) { // reads from the west, so left is north… mirrored along z
  const w = 1.9, h = 1.65, t = 0.42, S = { a: [0, h, w, t], g: [0, 0, w, t], f2: [0, -h, w, t], b: [-1, h / 2, t, h + t], c: [1, h / 2, t, h + t], e: [-1, -h / 2, t, h + t], d: [1, -h / 2, t, h + t] };
  for (const k of DIGIT[n]) { const [u, v, a, b] = S[k]; P.box(0.12, b, a, x, y + v, z + (u * (w - t)) / 2, PALE, SURF.paint); }
}

/**
 * One workshop bay, open to the west. Roof is a north-light sawtooth: glass on
 * the high north side, slope down to the south.
 */
function bay(P, ctx, { x0, x1, z0, z1, y, door, num, phase, fit }) {
  const w = z1 - z0, zc = (z0 + z1) / 2, d = x1 - x0, low = 16.5, highY = 23.5, t = 0.5;
  // side walls and back wall, as thick panels
  const side = [[0, 0], [w, 0], [w, low], [0, highY]]; // south is +z; high edge at north
  const panel = (x, th, col) => P.add(prism(side, th).rotateY(-Math.PI / 2), col, SURF.paint, new THREE.Matrix4().makeTranslation(x, y, z0));
  panel(x1 - t / 2, t, CLAD);
  P.box(d, highY, t, (x0 + x1) / 2, y + highY / 2, z0 + t / 2, CLAD, SURF.paint);
  P.box(d, low, t, (x0 + x1) / 2, y + low / 2, z1 - t / 2, CLAD, SURF.paint);
  // standing seams on the back and end walls
  const seam = ctx.high ? 2 : 4;
  for (let z = z0 + 1; z < z1; z += seam) P.box(0.12, highY - (highY - low) * ((z - z0) / w) - 0.4, 0.12, x1 + 0.05, y + (highY - (highY - low) * ((z - z0) / w)) / 2, z, CLAD, SURF.paint);
  for (let x = x0 + 1; x < x1; x += seam) { P.box(0.12, low - 0.3, 0.12, x, y + low / 2, z1 + 0.05, CLAD, SURF.paint); if (num <= 1) P.box(0.12, highY - 0.3, 0.12, x, y + highY / 2, z0 - 0.05, CLAD, SURF.paint); }
  // front: piers either side of a wide door, timber head above
  const dw = w - 5, dh = 14.2;
  for (const s of [-1, 1]) P.box(0.9, low - 0.2, (w - dw) / 2, x0 + 0.45, y + low / 2 - 0.1, zc + s * (w / 2 - (w - dw) / 4), CLAD, SURF.paint);
  P.add(prism([[0, dh], [w, dh], [w, low], [0, highY]], 0.9).rotateY(-Math.PI / 2), CLAD, SURF.paint, new THREE.Matrix4().makeTranslation(x0 + 0.45, y, z0));
  const bs = ctx.high ? 0.9 : 2.2;
  for (let z = z0 + bs / 2; z < z1; z += bs) { const top = highY - (highY - low) * ((z - z0) / w) - 0.25; P.box(0.22, top - dh - 0.3, bs * 0.7, x0 - 0.12, y + (top + dh + 0.3) / 2, z, '#c4945e', SURF.timber); }
  for (const s of [-1, 1]) P.box(0.4, dh, 0.35, x0 - 0.1, y + dh / 2, zc + s * dw / 2, '#cfd3cf', SURF.galv);
  P.box(0.5, 0.45, dw + 0.4, x0 - 0.12, y + dh + 0.1, zc, '#cfd3cf', SURF.galv);
  // roof, glazing, edges
  const slope = Math.atan2(highY - low, w), rl = Math.hypot(w, highY - low);
  P.box(d + 1.6, 0.5, rl + 1.2, (x0 + x1) / 2, y + (highY + low) / 2 + 0.25, zc, '#aab1ab', SURF.paint, { rx: slope });
  for (let x = x0 - 0.4; x < x1 + 0.6; x += seam) P.box(0.12, 0.16, rl + 1.1, x, y + (highY + low) / 2 + 0.57, zc, '#bcc2bb', SURF.paint, { rx: slope });
  P.box(d - 3, 4.6, 0.16, (x0 + x1) / 2, y + highY - 3.1, z0 - 0.06, '#7d969a', SURF.window);
  for (let k = 0; k <= 8; k++) P.box(0.16, 4.7, 0.26, x0 + 1.5 + (k / 8) * (d - 3), y + highY - 3.1, z0 - 0.08, DARK, SURF.paint);
  P.box(d - 2.8, 0.2, 0.3, (x0 + x1) / 2, y + highY - 0.75, z0 - 0.08, DARK, SURF.paint); P.box(d - 2.8, 0.2, 0.3, (x0 + x1) / 2, y + highY - 5.45, z0 - 0.08, DARK, SURF.paint);
  // inside: pale floor, walls that hold the light, strip lamps, a working wall
  const ix0 = x0 + 0.95, ix1 = x1 - t - 0.05, iz0 = z0 + t + 0.05, iz1 = z1 - t - 0.05, inn = SURF.interior;
  // corners and the top of the walls fall into shade, the middle catches the lamps
  const corner = (u, v) => (0.42 + 0.58 * Math.min(1, 4.5 * Math.min(u, 1 - u) + 0.15) ** 0.6) * (0.5 + 0.62 * Math.sin((0.12 + v * 0.8) * Math.PI));
  const floor = (u, v) => 0.55 + 0.6 * Math.sin(Math.min(1, u * 1.1 + 0.08) * Math.PI) * Math.sin((0.1 + v * 0.8) * Math.PI);
  const gu = ctx.high ? 8 : 4, gv = ctx.high ? 6 : 3, wt = y + low - 0.6;
  P.wall([ix0, y + 0.12, iz1], [ix1, y + 0.12, iz1], [ix1, y + 0.12, iz0], [ix0, y + 0.12, iz0], '#a08a6c', inn, gu, gv, floor);
  P.wall([ix1, y, iz0], [ix1, y, iz1], [ix1, wt, iz1], [ix1, wt, iz0], '#d8b480', inn, gu, gv, corner);
  P.wall([ix0, y, iz0], [ix1, y, iz0], [ix1, wt, iz0], [ix0, wt, iz0], '#c9a271', inn, gu, gv, corner);
  P.wall([ix1, y, iz1], [ix0, y, iz1], [ix0, wt, iz1], [ix1, wt, iz1], '#c9a271', inn, gu, gv, corner);
  P.wall([ix0, wt, iz0], [ix1, wt, iz0], [ix1, wt, iz1], [ix0, wt, iz1], '#6e573c', inn, gu, gv, floor);
  for (const dx of [0.3, 0.7]) P.box(0.5, 0.2, w * 0.66, lerpY(ix0, ix1, dx), y + low - 1, zc, '#fff1d4', [0.4, 0, -2.4, 0]);
  if (fit) {
    P.box(2.4, 3, w - 5, ix1 - 1.3, y + 1.6, zc, '#8c5d34', inn); P.box(2.7, 0.25, w - 4.6, ix1 - 1.4, y + 3.2, zc, '#d9b98c', inn);
    for (let k = 0; k < 7; k++) P.box(0.2, 0.8 + ((k * 37) % 10) / 9, 0.5, ix1 - 0.2, y + 6.4, z0 + 4 + k * 2.2, ['#a63b32', '#2d5b78', '#3a3f3f'][k % 3], inn); // tools on the wall
    P.box(4.2, 4.2, 2, ix0 + 26, y + 2.2, iz0 + 1.2, '#8f3a30', inn, { c: 0.12 }); for (let k = 0; k < 5; k++) P.box(3.8, 0.08, 0.06, ix0 + 26, y + 0.9 + k * 0.72, iz0 + 2.24, '#e0bd88', inn); // tool chest
    for (const yy of [2.4, 5.2, 8]) { P.box(9, 0.16, 1.9, ix0 + 13, y + yy, iz0 + 1.1, '#a9804f', inn); for (let k = 0; k < 6; k += ctx.high ? 1 : 2) P.box(0.9 + ((k * 7 + yy * 3) % 4) * 0.12, 0.8 + ((k * 5 + yy) % 3) * 0.4, 1.1, ix0 + 9.4 + k * 1.45, y + yy + 0.55, iz0 + 1.1, ['#c4945e', '#2d5b78', '#d9cdb4', '#6b7f6a', '#a63b32', '#e0bd88'][(k + Math.round(yy)) % 6], inn); }
    for (const e of [-4.4, 4.4]) P.box(0.2, 9, 1.8, ix0 + 13 + e, y + 4.5, iz0 + 1.1, '#5a4a36', inn); // shelving
    if (door > 0.5 && fit !== 'bench') { // a hull half way through a respray
      const hull = { surf: [0.6, 0, -0.6, 0.05], col: fit === 'blue' ? ['#5c3b34', '#5c3b34', '#24486a', '#f0e6d0', '#f0e6d0', '#c9b998', '#c9b998'] : ['#4b5a52', '#4b5a52', '#d9cdb0', '#a9804f', '#a9804f', '#c9b998', '#c9b998'] };
      wrapped(P, place(ix0 + 17, y + 2, zc + 1.5, Math.PI / 2), 25, 8.6, hull);
      for (const u of [-7, 0, 6]) { P.box(1, 2, 3, ix0 + 17 + u, y + 1, zc + 1.5, '#7a5b3a', inn); for (const e of [-1, 1]) P.rod([ix0 + 17 + u, y, zc + 1.5 + e * 4.4], [ix0 + 17 + u, y + 3, zc + 1.5 + e * 2.7], 0.12, '#2b5f9e', inn, 5); }
    } else {
      P.box(2.6, 2.2, 1.8, ix0 + 15, y + 3.4, zc + 3, '#3f4a4c', inn, { c: 0.3 }); for (const e of [-1, 1]) for (const f of [-1, 1]) P.bar([ix0 + 15 + e * 1.4, y, zc + 3 + f * 1.2], [ix0 + 15 + e * 0.6, y + 2.6, zc + 3], 0.18, 0.18, '#2d5b78', inn); // engine on a stand
    }
  }
  // roll-up door: how far down it is
  const drop = dh * (1 - door);
  if (drop > 0.2) for (let k = 0; k < drop / 1.0; k++) P.box(0.18, Math.min(0.94, drop - k * 1.0), dw, x0 + 0.5, y + dh - k * 1.0 - Math.min(1, drop - k) / 2, zc, k % 2 ? '#dedacd' : '#e6e2d6', SURF.paint);
  if (num) numeral(P, num, x0 - 0.3, y + dh + 4.5, z0 + 3);
  if (door > 0.25) ctx.lamp({ x: x0 - 2, y: y + dh - 0.8, z: zc, color: WARM, size: 7, phase, pool: 15, poolY: y, power: 0.9 * door });
  else ctx.lamp({ x: x0 - 1, y: y + dh + 1, z: zc, color: WARM, size: 5, phase, pool: 8, poolY: y, power: 0.6 });
}

/** Shipping container with ribbed sides. Long side along x. */
function container(P, x, y, z, ry, color, high) {
  const C = new Parts(), L = 20, W = 8, H = 8.5, light = '#' + new THREE.Color(color).lerp(new THREE.Color('#f0e8da'), 0.16).getHexString();
  C.box(L - 0.3, H - 0.3, W - 0.3, 0, H / 2, 0, color, SURF.paint);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { C.box(0.45, H, 0.45, a * (L / 2 - 0.22), H / 2, b * (W / 2 - 0.22), color, SURF.paint); C.box(L, 0.4, 0.4, 0, a > 0 ? H - 0.2 : 0.2, b * (W / 2 - 0.2), color, SURF.paint); C.box(0.4, 0.4, W, b * (L / 2 - 0.2), a > 0 ? H - 0.2 : 0.2, 0, color, SURF.paint); }
  const n = high ? 22 : 9; for (let i = 0; i < n; i++) for (const b of [-1, 1]) C.box((L / n) * 0.5, H - 0.9, 0.24, -L / 2 + (i + 0.5) * (L / n), H / 2, b * (W / 2 - 0.12), light, SURF.paint);
  for (let i = 0; i < n; i++) C.box((L / n) * 0.5, 0.1, W - 0.9, -L / 2 + (i + 0.5) * (L / n), H - 0.12, 0, light, SURF.paint);
  for (const u of [-2.6, -1, 1, 2.6]) C.rod([L / 2 + 0.06, 0.6, u], [L / 2 + 0.06, H - 0.6, u], 0.07, '#cfd3cf', SURF.galv, 5);
  P.merge(C, place(x, y, z, ry));
}

/** Paint on the ground, kept in its own mesh so it never fights the slab for depth. */
class Marks {
  constructor(y) { this.P = new Parts(); this.y = y; }
  rect(x0, z0, x1, z1, col) { this.P.quad([x0, this.y, z1], [x1, this.y, z1], [x1, this.y, z0], [x0, this.y, z0], col, SURF.matt); return this; }
  stripe(ax, az, bx, bz, w, col) { const L = Math.hypot(bx - ax, bz - az), nx = (-(bz - az) / L) * (w / 2), nz = ((bx - ax) / L) * (w / 2), y = this.y; this.P.quad([ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz], col, SURF.matt); return this; }
}

export function buildYard(ctx, land1, land2, stackFloor) {
  const { yard: Y, lane, lift, stack } = ctx.layout.land, high = ctx.high, q = ctx.quayY, g0 = q + 0.16;
  // Plan rectangles nobody can walk through: [x0, z0, x1, z1, phase].
  const solids = [], keepOut = (x, z, w, d, phase = 2) => solids.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, phase]);
  const xE = Math.min(Y.x1 + 12, ctx.layout.breakwater.spur[0].x - 8);

  // ---- ground: lane, yard, quay apron (phase 1) and the stack floor (phase 2)
  const slabMat = worksMaterial(ctx, { joints: 15, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const G = new Parts(), slab = (P, x0, z0, x1, z1, col, surf = SURF.concrete) => P.box(x1 - x0, 2.2, z1 - z0, (x0 + x1) / 2, g0 - 1.1, (z0 + z1) / 2, col, surf);
  const EDGE = -2.4; // the shore module's cope stones finish the quay from here to the water
  const smooth = [0.88, 0, 0, 0.24]; // the lane is one clean pour, no joints
  slab(G, lane.x0, lane.z0, lane.x1, EDGE, '#6d706c', smooth);
  slab(G, lane.x1, lane.z1 - 366 < Y.z0 ? Y.z0 - 14 : Y.z0, Y.x0, EDGE, '#b7b2a6');
  slab(G, Y.x0, Y.z0, Y.x1, Y.z1, '#c0bbaf'); slab(G, Y.x0, Y.z1, xE, EDGE, '#b7b2a6');
  const ground1 = G.mesh(slabMat, { cast: false, name: 'works-ground-1' }); ctx.land[1].add(ground1);
  const G2 = new Parts(); slab(G2, stackFloor[0], stackFloor[1], Math.min(stackFloor[2], lane.x0), stackFloor[3], '#c3beb2'); slab(G2, stackFloor[2], stackFloor[1] + 3, lane.x0, stackFloor[3] - 3, '#c3beb2');
  // widen the lane where long loads swing out of the aisle
  G2.add(prism([[0, -20], [9, -8], [11, 14], [9, 40], [0, 58]], 2.2).rotateX(Math.PI / 2), '#6d706c', smooth, new THREE.Matrix4().makeTranslation(lane.x1 - 0.05, g0 - 1.1, stack.cz));
  const ground2 = G2.mesh(slabMat, { cast: false, name: 'works-ground-2' }); ctx.land[2].add(ground2);

  // ---- painted lines
  const M = new Marks(g0 + 0.03), M2 = new Marks(g0 + 0.03), line = '#ece7d8', yel = '#eab42c';
  for (const x of [lane.x0 + 1.1, lane.x1 - 1.1]) M.rect(x - 0.28, lane.z0 + 1, x + 0.28, -3, line);
  for (let z = lane.z0 + 8; z < -58; z += 18) M.rect(lane.cx - 0.22, z, lane.cx + 0.22, z + 9, line);
  // keep-clear box where the forks reach over the quay
  M.stripe(lane.x0 + 2.4, -48, lane.x1 - 2.4, -48, 0.6, yel); M.stripe(lane.x0 + 2.4, -28, lane.x1 - 2.4, -28, 0.6, yel);
  for (let k = 0; k < 7; k++) { const a = lane.x0 + 2.4 + k * 3.9; M.stripe(a, -28.2, Math.min(a + 14, lane.x1 - 2.4), -28.2 - Math.min(19.6, (lane.x1 - 2.4 - a) * 1.4), 0.5, yel); }
  for (let k = 0; k < 8; k++) { const z = -23.5 + k * 2.6; if (z + 1.3 < -5) M.rect(lane.x0 + 1.6, z, lane.x1 - 1.6, z + 1.3, line); } // crossing to the fuel gate
  for (let x = lane.x1 + 3; x < ctx.layout.fuel.gate.x - 7; x += 7) M.rect(x, -7.2, x + 4, -6.8, line);
  M2.stripe(lift.x - 17, Y.z1 - 60, lift.x - 17, -2, 0.4, yel); M2.stripe(lift.x + 17, Y.z1 - 60, lift.x + 17, -2, 0.4, yel); // travel lift track

  // ---- wash pad: tinted slab, grated drain all round, three-chamber oil trap
  const wp = { x0: lift.x - 15.4, x1: lift.x + 15.4, z0: Y.z1 - 54, z1: Y.z1 - 8 };
  M2.rect(wp.x0, wp.z0, wp.x1, wp.z1, '#93a5a6');
  const L1 = land1, L2 = land2;
  const drain = (x0, z0, x1, z1) => {
    M2.rect(x0, z0, x1, z1, '#1d2526'); const alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0, step = high ? 0.55 : 2.4;
    for (let k = step / 2; k < len; k += step) alongX ? L2.box(step * 0.42, 0.07, z1 - z0, x0 + k, g0 + 0.12, (z0 + z1) / 2, '#a3abaa', SURF.galv) : L2.box(x1 - x0, 0.07, step * 0.42, (x0 + x1) / 2, g0 + 0.12, z0 + k, '#a3abaa', SURF.galv);
  };
  drain(wp.x0 - 1, wp.z0 - 1, wp.x1 + 1, wp.z0); drain(wp.x0 - 1, wp.z1, wp.x1 + 1, wp.z1 + 1); drain(wp.x0 - 1, wp.z0, wp.x0, wp.z1); drain(wp.x1, wp.z0, wp.x1 + 1, wp.z1);
  const tx = wp.x1 + 8;
  drain(wp.x1 + 1, wp.z0 + 7.5, tx - 3, wp.z0 + 8.5);
  L2.box(6.4, 0.5, 15, tx, g0 + 0.2, wp.z0 + 12, '#a9a598', SURF.concrete, { c: 0.1 });
  for (let k = 0; k < 3; k++) { L2.box(5, 0.16, 3.8, tx, g0 + 0.5, wp.z0 + 7.4 + k * 4.6, '#6f7a78', SURF.galv, { c: 0.05 }); L2.box(0.9, 0.12, 0.2, tx, g0 + 0.62, wp.z0 + 7.4 + k * 4.6, '#cfd3cf', SURF.steel); }
  L2.cyl(0.22, 0.22, 7.5, tx + 2.6, g0, wp.z0 + 18.4, '#d7dbd6', SURF.galv, 10); L2.cyl(0.36, 0.1, 0.5, tx + 2.6, g0 + 7.5, wp.z0 + 18.4, '#d7dbd6', SURF.galv, 10);
  L2.cyl(1.9, 1.9, 5.6, tx + 0.2, g0, wp.z0 + 24.5, '#2f6f52', SURF.paint, high ? 22 : 12); L2.cyl(1.9, 0.5, 0.7, tx + 0.2, g0 + 5.6, wp.z0 + 24.5, '#2f6f52', SURF.paint, high ? 22 : 12); // recovered-oil tank
  L2.hose([[tx + 0.2, g0 + 0.6, wp.z0 + 17], [tx + 0.2, g0 + 1.6, wp.z0 + 19.6], [tx + 0.2, g0 + 1.2, wp.z0 + 22.7]], 0.16, '#d7dbd6', SURF.galv, 10, 6);
  // wash posts with a coiled hose
  for (const z of [wp.z0 + 8, wp.z1 - 8]) { const x = wp.x0 - 2.4; L2.box(0.8, 5, 0.8, x, g0 + 2.5, z, '#2d5b78', SURF.paint, { c: 0.08 }); for (let k = 0; k < 3; k++) L2.add(new THREE.TorusGeometry(0.8 + k * 0.05, 0.1, high ? 5 : 4, high ? 16 : 10), '#e8b92a', SURF.rubber, place(x + 0.5 + k * 0.14, g0 + 3.1, z, Math.PI / 2)); }

  // ---- boats ashore
  const yb = (type, o, list) => {
    const b = boatGeometry(type, { ...o, detail: ctx.high ? 'low' : 'lite' }), mesh = new THREE.InstancedMesh(b.geometry, ctx.mats.gloss, list.length);
    // feel for the underside of the hull from below
    const probe = new THREE.Mesh(b.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0);
    const under = (lift) => (u, w) => { ray.set(new THREE.Vector3(u, -20, w), up); const hit = ray.intersectObject(probe)[0]; return hit ? hit.point.y + b.draft + lift : null; };
    list.forEach(([x, z, ry, lift], i) => { mesh.setMatrixAt(i, place(x, g0 + lift + b.draft, z, ry)); stands(L2, x, z, ry, g0, b.length, b.beam, lift, high, under(lift)); });
    list.forEach(([x, z]) => keepOut(x, z, b.beam * 0.8, b.length * 0.8));
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'yard-' + type; ctx.land[2].add(mesh); return b;
  };
  const wx = Y.x0 + 8.5;
  yb('sloop', { length: 36, hull: COLOR.hullNavy, accent: COLOR.teak }, [[wx, Y.z0 + 60, 0, 1.2], [lift.x - 1, Y.z0 + 26, 0.0, 1.2]]);
  yb('express', { length: 32, hull: COLOR.hull, accent: COLOR.hullRed }, [[wx, Y.z0 + 100, Math.PI, 1.6]]);
  wrapped(L2, place(wx, g0 + 1.6, Y.z0 + 22), 33, 11); stands(L2, wx, Y.z0 + 22, 0, g0, 33, 11, 1.6, high, (u) => 1.6 + Math.abs(u) * 0.31);

  // ---- workshops along the east side, doors to the west
  const bw = 24, bd = 40, bz = Y.z0 + 3, x1 = Y.x1, x0 = x1 - bd, doors = [1, 0.55, 1, 0.08];
  for (let i = 0; i < Y.bays; i++) bay(land2, ctx, { x0, x1, z0: bz + i * bw, z1: bz + (i + 1) * bw, y: g0, door: doors[i % 4], num: i + 1, phase: 2, fit: ['blue', 'bench', 'sand', 'bench'][i % 4] });
  const sz = bz + Y.bays * bw + 5;
  bay(land2, ctx, { x0, x1, z0: sz, z1: sz + 32, y: g0, door: 0.9, num: 0, phase: 2, fit: 'sand' });
  solids.push([x0, bz, x1, bz + Y.bays * bw, 2], [x0, sz, x1, sz + 32, 2], [x1 - 21, sz + 38, x1 - 1, sz + 55, 2]);
  keepOut(wx, Y.z0 + 22, 9, 28); keepOut(tx, wp.z0 + 15, 6, 22); keepOut(x0 + 4, sz + 43, 4, 15); keepOut(x0 - 5, sz + 42, 4, 9); keepOut(Y.cx - 8, Y.z0 + 5, 44, 4);
  container(L2, x1 - 11, g0, sz + 42, 0, '#2f6b73', high); container(L2, x1 - 11, g0, sz + 51, 0, '#a9583c', high);
  // bins: general, metal, oily rags
  ['#3b4a4d', '#2d5b78', '#b23a2e'].forEach((c, i) => { const x = x0 + 4, z = sz + 38 + i * 5.2; L2.box(3.4, 3.6, 4.2, x, g0 + 2.3, z, c, SURF.paint, { c: 0.25 }); L2.box(3.7, 0.4, 4.5, x, g0 + 4.2, z, '#22282b', SURF.matt, { c: 0.15 }); for (const a of [-1, 1]) L2.cyl(0.35, 0.35, 0.3, x + a * 1.2, g0 + 0.1, z + 1.6, '#15191a', SURF.rubber, 8); });
  // pallets, trestles, a rolling platform: the yard is used
  for (const [px, pz] of [[x0 - 5, sz + 40], [x0 - 5.4, sz + 45]]) for (let k = 0; k < 3; k++) { L2.box(4, 0.12, 3.4, px, g0 + 0.55 + k * 0.6, pz, '#a8794c', SURF.timber); for (const e of [-1.5, 0, 1.5]) L2.box(0.3, 0.4, 3.4, px + e, g0 + 0.28 + k * 0.6, pz, '#8a6a47', SURF.timber); }
  { const px = wx + 9.5, pz = Y.z0 + 98; for (const a of [-1, 1]) for (const b of [-1, 1]) L2.rod([px + a * 1.6, g0, pz + b * 3], [px + a * 1.6, g0 + 9.4, pz + b * 3], 0.1, '#e8b92a', SURF.paint, 5); L2.box(3.6, 0.2, 6.4, px, g0 + 6, pz, '#a8794c', SURF.timber); for (const hh of [7.6, 9.3]) for (const a of [-1, 1]) L2.bar([px + a * 1.6, g0 + hh, pz - 3], [px + a * 1.6, g0 + hh, pz + 3], 0.12, 0.12, '#e8b92a', SURF.paint); }

  // spare spars on padded racks along the north edge
  for (const w of [-14, 0, 14]) { const px = Y.cx - 8 + w, pz = Y.z0 + 5; for (const e of [-1, 1]) L2.bar([px, g0, pz + e * 1.7], [px, g0 + 3.4, pz + e * 0.9], 0.25, 0.25, '#2d5b78', SURF.paint); for (const yy of [1.7, 3.3]) L2.box(0.4, 0.3, 3, px, g0 + yy, pz, '#2d5b78', SURF.paint); }
  [[3.62, -0.8, 44, 0.3], [3.62, 0.3, 39, 0.27], [2.02, -0.2, 41, 0.3]].forEach(([yy, dz, len, rad]) => L2.rod([Y.cx - 8 - len / 2, g0 + yy, Y.z0 + 5 + dz], [Y.cx - 8 + len / 2, g0 + yy, Y.z0 + 5 + dz], rad, '#dfe2dd', SURF.galv, 9));

  // ---- low slatted fence: keeps the public side and the working side apart
  const fence = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 8)), ry = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i <= n; i++) L1.box(0.36, 4.5, 0.36, lerpY(ax, bx, i / n), q + 2.25, lerpY(az, bz, i / n), DARK, SURF.paint);
    for (let k = 0; k < 6; k++) L1.box(0.14, 0.46, L, (ax + bx) / 2, q + 0.75 + k * 0.62, (az + bz) / 2, '#c4945e', SURF.timber, { ry });
    L1.box(0.5, 0.16, L + 0.3, (ax + bx) / 2, q + 4.5, (az + bz) / 2, '#a8794c', SURF.timber, { ry });
    solids.push([Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), 1]);
  };
  fence(lane.x0 - 2.4, stack.z1 + 8, lane.x0 - 2.4, -27);
  fence(Y.x0 + 0.5, Y.z1, lift.x - 18, Y.z1); fence(lift.x + 18, Y.z1, Y.x1 - 0.5, Y.z1);

  // ---- floodlights
  const flood = (x, z, tx2, tz2) => {
    const h = 29, dx = tx2 - x, dz = tz2 - z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(ux, uz);
    keepOut(x, z, 1.4, 1.4, 1);
    L1.cyl(0.75, 0.75, 2.2, x, g0 - 0.1, z, '#c9c5ba', SURF.concrete, 12); L1.cyl(0.42, 0.22, h, x, g0 + 2, z, '#8f9999', SURF.galv, 10);
    L1.box(3.8, 0.22, 0.22, x, g0 + h + 1.8, z, '#8f9999', SURF.galv, { ry });
    for (const e of [-1.25, 1.25]) { const lx = x + uz * e + ux * 0.4, lz = z - ux * e + uz * 0.4; L1.box(1.5, 0.3, 1.3, lx, g0 + h + 1.9, lz, DARK, SURF.paint, { ry, rx: 0.35 }); L1.box(1.2, 0.08, 1.0, lx + ux * 0.05, g0 + h + 1.72, lz + uz * 0.05, '#fff3dc', SURF.lamp, { ry, rx: 0.35 }); }
    ctx.lamp({ x: x + ux * 0.5, y: g0 + h + 1.5, z: z + uz * 0.5, color: COLOR.lampWhite, size: 11, phase: 1, pool: 40, poolY: g0, power: 0.8 });
  };
  flood(Y.x0 - 5, Y.z0 + 8, Y.cx, Y.z0 + 40); flood(Y.x0 - 5, Y.z0 + 82, Y.cx, Y.z0 + 90); flood(Y.x0 - 5, Y.z1 + 4, Y.cx - 10, Y.z1 - 30); flood(x0 - 2, sz + 34, lift.x, sz + 10); flood(lane.x0 - 6, stack.z1 + 14, lane.cx, stack.z1 + 40);

  liftPiers(ctx, land2, lift, g0, high);
  const marksMat = worksMaterial(ctx, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  ctx.land[1].add(M.P.mesh(marksMat, { cast: false, name: 'works-marks-1' }));
  ctx.land[2].add(M2.P.mesh(marksMat, { cast: false, name: 'works-marks-2' }));
  return { solids };
}

/** Two fixed piers and the blue travel lift that straddles them, a boat in its slings. */
function liftPiers(ctx, P, L, g0, high) {
  const w = 6, off = L.gap / 2 + w / 2, blue = '#2a5f92', deep = '#224c76';
  for (const s of [-1, 1]) {
    const x = L.x + s * off;
    P.box(w, 2.2, L.length + 1.2, x, g0 - 1.1, L.length / 2 - 0.6, '#c6c1b5', SURF.concrete, { c: 0.12 });
    P.box(w - 1, 1.6, L.length - 1, x, g0 - 2.9, L.length / 2, '#a5a196', SURF.concrete);
    for (const e of [-1, 1]) P.box(0.5, 0.7, L.length - 1, x + e * (w / 2 - 0.3), g0 + 0.35, L.length / 2, e === -s ? COLOR.yellow : '#bdb8ab', SURF.paint, { c: 0.1 });
    for (let z = 5; z < L.length; z += 12) { P.box(3.6, 2, 2.6, x, g0 - 4.4, z, '#a5a196', SURF.concrete); for (const e of [-1, 1]) P.box(1.3, 20, 1.3, x + e * 1.1, g0 - 15, z, '#8c897f', SURF.concrete); }
    for (let z = 2.5; z < L.length; z += 6.4) P.box(0.7, 7.5, 0.9, x - s * (w / 2 + 0.3), g0 - 4, z, '#6d4c31', SURF.timber);
    P.box(0.3, 9, 0.12, x + s * (w / 2 + 0.1), g0 - 4, L.length - 3, COLOR.yellow, SURF.paint); P.box(0.3, 9, 0.12, x + s * (w / 2 + 0.1), g0 - 4, L.length - 4.6, COLOR.yellow, SURF.paint);
    for (let k = 0; k < 9; k++) P.box(0.12, 0.12, 1.6, x + s * (w / 2 + 0.16), g0 - 8 + k, L.length - 3.8, COLOR.yellow, SURF.paint);
    ctx.lamp({ x: x + s * 2, y: g0 + 1, z: L.length - 2, color: COLOR.lampWarm, size: 3.5, phase: 2, pool: 5, poolY: g0 }); P.box(0.4, 1, 0.4, x + s * 2, g0 + 0.5, L.length - 2, '#ffdca6', SURF.lamp);
  }
  // machine
  const zc = 25, half = 11.5, H = 27, top = g0 + H, seg = high ? 24 : 12;
  for (const s of [-1, 1]) {
    const x = L.x + s * off;
    for (const e of [-1, 1]) {
      const z = zc + e * half;
      P.box(1.7, H - 4.5, 1.9, x, g0 + 4.5 + (H - 4.5) / 2, z, blue, SURF.gloss, { c: 0.16 });
      P.box(2.4, 1.6, 6.2, x, g0 + 4.7, z, deep, SURF.gloss, { c: 0.2 });
      for (const d of [-1.9, 1.9]) { P.add(new THREE.CylinderGeometry(2.1, 2.1, 1.6, seg), '#1b1e1f', SURF.rubber, place(x, g0 + 2.1, z + d * 1.12, 0, 1, 0, Math.PI / 2)); P.add(new THREE.CylinderGeometry(1.05, 1.05, 1.7, 14), '#e9e6da', SURF.paint, place(x, g0 + 2.1, z + d * 1.12, 0, 1, 0, Math.PI / 2)); }
      P.bar([x, g0 + H - 6, z - e * 0.8], [x, g0 + H - 0.6, z - e * 6], 0.8, 0.9, blue, SURF.gloss);
      // sling winch and wires
      P.add(new THREE.CylinderGeometry(0.6, 0.6, 2.2, 12), DARK, SURF.steel, place(x - s * 1.2, top - 2.4, zc + e * 7.2, 0, 1, Math.PI / 2));
    }
    P.box(1.7, 2.2, half * 2 + 5, x, top, zc, blue, SURF.gloss, { c: 0.2 });
    P.box(1.1, 1.2, half * 2 - 4, x, g0 + 5.0, zc, deep, SURF.gloss, { c: 0.12 });
    P.box(0.06, 1.1, 9, x + s * 0.88, top, zc, '#f3f1e8', SURF.paint);
    P.box(1.05, 0.5, half * 2, x, top + 1.3, zc, '#e9e6da', SURF.paint, { c: 0.08 });
  }
  // one arched cross-beam at the landward end: the seaward end stays open for masts
  const zb = zc - half;
  P.add(prism([[-off - 0.85, 0], [-off + 1.6, -3.2], [-off + 3, -1.0], [-8, 0.6], [8, 0.6], [off - 3, -1.0], [off - 1.6, -3.2], [off + 0.85, 0], [off + 0.85, 1.1], [9, 2.9], [-9, 2.9], [-off - 0.85, 1.1]], 1.9), blue, SURF.gloss, place(L.x, top, zb));
  P.box(4.6, 5, 3.4, L.x - off - 1.6, g0 + 8.2, zc - 3, '#e9e6da', SURF.gloss, { c: 0.3 }); // engine pack
  for (let k = 0; k < 6; k++) P.box(0.08, 0.2, 2.6, L.x - off - 3.92, g0 + 6.8 + k * 0.5, zc - 3, DARK, SURF.matt);
  for (const s of [-1, 1]) P.box(0.7, 0.7, 0.7, L.x + s * off, top + 1.8, zb, '#ffb02a', [0.4, 0, 1.2, 0]);
  ctx.lamp({ x: L.x, y: top - 1.4, z: zb + 1.4, color: COLOR.lampWhite, size: 7, phase: 2, pool: 0 });
  P.box(3, 0.3, 0.8, L.x, top + 0.4, zb + 1.1, '#fff3dc', SURF.lamp);

  // boat in the slings
  const b = boatGeometry('express', { length: 34, hull: COLOR.hullNavy, accent: COLOR.hullSand, detail: ctx.high ? 'low' : 'lite' });
  const by = g0 + 2.2 + b.draft, boat = new THREE.Mesh(b.geometry, ctx.mats.gloss);
  boat.position.set(L.x, by, zc + 1); boat.rotation.y = Math.PI; boat.castShadow = boat.receiveShadow = true; boat.name = 'lift-boat';
  ctx.land[2].add(boat);
  for (const e of [-1, 1]) {
    const z = zc + e * 7.2, bh = b.beam / 2, y0 = by - b.draft;
    const pts = [[off - 1.2, top - 2.4], [bh + 0.25, by + 2.6], [bh * 0.98 + 0.1, by + 0.4], [bh * 0.55, y0 + 0.35], [0, y0 - 0.12], [-bh * 0.55, y0 + 0.35], [-bh * 0.98 - 0.1, by + 0.4], [-bh - 0.25, by + 2.6], [-off + 1.2, top - 2.4]];
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], c = pts[k + 1], strap = k > 0 && k < pts.length - 2;
      if (strap || k === 0 || k === pts.length - 2) P.bar([L.x + a[0], a[1], z], [L.x + c[0], c[1], z], strap ? 0.95 : 0.95, 0.09, strap ? '#e6772e' : '#eee9da', SURF.matt);
    }
    for (const s of [-1, 1]) P.box(0.3, 0.9, 1.3, L.x + s * (bh + 0.3), by + 2.7, z, DARK, SURF.steel);
  }
}
