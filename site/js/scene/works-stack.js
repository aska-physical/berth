// Dry stack: 80 boats on racks under one long roof, open on both sides so you
// can see the fleet. Ten bays, four tiers, two rows facing a central aisle.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR, rng } from './materials.js';
import { boatGeometry } from './boatkit.js';
import { SURF, prism } from './works-kit.js';

const GALV = '#aab2b2', TIMBER = '#cda069';
// The lit aisle washes the soffit and the screens at night, so the building glows from inside.
const SOFFIT = [0.82, 0, 0.3, 0.3], SCREEN = [0.82, 0, 0.13, 0.3];
export const TIER_Y = [2.6, 12.2, 21.8, 31.2]; // top of the cross beams above the slab
const BUNK = 1.25; // height of the padded timbers the hull sits on

/** Boat shapes shared by the racks. Few shapes, many instances. */
const FLEET = [
  { type: 'centre', length: 24, hull: COLOR.hull, accent: COLOR.hullNavy },
  { type: 'express', length: 27, hull: COLOR.hull, accent: COLOR.hullTeal },
  { type: 'centre', length: 21, hull: '#cfe0e0', accent: COLOR.canvas },
  { type: 'express', length: 25, hull: COLOR.hullNavy, accent: COLOR.hullSand },
  { type: 'centre', length: 27, hull: COLOR.hull, accent: COLOR.canvasRed },
];

export function buildStack(ctx, P) {
  const S = ctx.layout.land.stack, y0 = ctx.quayY + 0.16, high = ctx.high;
  const margin = (S.w - S.bays * S.bayWidth) / 2, bx = (i) => S.x0 + margin + i * S.bayWidth;
  const cz = S.cz, front = S.aisle / 2, back = front + S.rackDepth - 0.7;
  const halfDepth = S.d / 2 + 9, overX = 9, xa = S.x0 - overX + 2, xb = S.x1 + overX - 2;
  // one shallow arc from eave to eave
  const roofY = (dz) => y0 + 50.5 - 7.5 * (dz / halfDepth) ** 2;

  // Slab with a tidy edge, then the frame.
  const yard = { floor: [S.x0 - 3, S.z0 - 3, S.x1 + 3, S.z1 + 3], y: y0 };
  for (let i = 0; i <= S.bays; i++) for (const s of [-1, 1]) {
    const x = bx(i);
    for (const [dz, w] of [[front + 0.4, 0.95], [(front + back) / 2, 0.7], [back, 0.8]]) {
      P.ibeam([x, y0, cz + s * dz], [x, roofY(dz) - 1.4, cz + s * dz], w * 0.8, w, GALV, SURF.galv, [1, 0, 0]);
      P.box(1.7, 0.25, 1.7, x, y0 + 0.12, cz + s * dz, '#8d9594', SURF.galv);
    }
    // yellow guards at the aisle, where the forks work
    P.box(1.5, 3.6, 0.35, x, y0 + 1.8, cz + s * (front - 0.35), COLOR.yellow, SURF.paint, { c: 0.08 });
    // frame ties along the depth at each tier
    for (const ty of TIER_Y) P.box(0.4, 0.55, S.rackDepth - 1.4, x, y0 + ty - 0.85, cz + s * (front + back) / 2 + s * 0.2, GALV, SURF.galv);
  }
  const x0 = bx(0), x1 = bx(S.bays), xm = (x0 + x1) / 2, xl = x1 - x0;
  for (const s of [-1, 1]) for (const ty of TIER_Y) for (const dz of [front + 0.75, back - 0.5]) {
    if (high) P.ibeam([x0, y0 + ty - 0.45, cz + s * dz], [x1, y0 + ty - 0.45, cz + s * dz], 0.5, 0.9, GALV, SURF.galv); else P.box(xl, 0.9, 0.5, xm, y0 + ty - 0.45, cz + s * dz, GALV, SURF.galv);
  }
  // Padded timbers lengthwise, spaced so the forks pass between them.
  for (const s of [-1, 1]) for (const ty of TIER_Y) for (let i = 0; i < S.bays; i++) for (const e of [-1, 1]) {
    P.box(0.55, BUNK, S.rackDepth - 2, bx(i + 0.5) + e * 2.7, y0 + ty + BUNK / 2, cz + s * ((front + back) / 2 + 0.2), '#9c7c58', SURF.timber);
  }
  // Slim cross bracing on the outer faces, a few bays only.
  for (const s of [-1, 1]) for (const i of [0, 4, 9]) for (let k = 0; k < 3; k++) {
    const a = y0 + TIER_Y[k], b = y0 + TIER_Y[k + 1] - 1, z = cz + s * (back + 0.1);
    P.rod([bx(i), a, z], [bx(i + 1), b, z], 0.09, GALV, SURF.galv, 5); P.rod([bx(i + 1), a, z], [bx(i), b, z], 0.09, GALV, SURF.galv, 5);
  }

  // Roof: curved rafters, purlins, a warm timber soffit, pale standing-seam top.
  const n = high ? 14 : 6, zs = Array.from({ length: n + 1 }, (_, i) => -halfDepth + (i / n) * halfDepth * 2);
  for (let i = 0; i <= S.bays; i++) for (let k = 0; k < n; k++) P.bar([bx(i), roofY(zs[k]) - 1.0, cz + zs[k]], [bx(i), roofY(zs[k + 1]) - 1.0, cz + zs[k + 1]], 0.55, 1.3, GALV, SURF.galv);
  for (let k = 1; k < 12; k++) { const dz = -halfDepth + (k / 12) * halfDepth * 2; P.box(xb - xa - 1, 0.45, 0.3, (xa + xb) / 2, roofY(dz) - 0.45, cz + dz, '#8e6a45', SURF.timber); }
  const lightHalf = 6; // ridge rooflight, half width
  for (let k = 0; k < n; k++) {
    const a = zs[k], b = zs[k + 1], ya = roofY(a), yb = roofY(b);
    P.quad([xa, ya - 0.2, cz + a], [xb, ya - 0.2, cz + a], [xb, yb - 0.2, cz + b], [xa, yb - 0.2, cz + b], '#a97b50', SOFFIT);
    P.quad([xa, yb + 0.25, cz + b], [xb, yb + 0.25, cz + b], [xb, ya + 0.25, cz + a], [xa, ya + 0.25, cz + a], '#dcd8ca', SURF.paint);
    for (const [x, d] of [[xa, -1], [xb, 1]]) { const q = [[x, ya - 0.75, cz + a], [x, yb - 0.75, cz + b], [x, yb + 0.35, cz + b], [x, ya + 0.35, cz + a]]; if (d > 0) q.reverse(); P.quad(...q, '#eceadf', SURF.paint); const w = q.map(([, qy, qz]) => [x - d * 0.35, qy, qz]).reverse(); P.quad(...w, '#eceadf', SURF.paint); }
  }
  for (const s of [-1, 1]) { // eaves: gutter and fascia
    P.box(xb - xa, 1.0, 0.5, (xa + xb) / 2, roofY(halfDepth) - 0.2, cz + s * halfDepth, '#eceadf', SURF.paint, { c: 0.1 });
    for (const x of [bx(0) + 1, bx(5) + 1, bx(10) - 1]) P.rod([x, roofY(halfDepth) - 0.4, cz + s * (halfDepth - 0.3)], [x, roofY(back) - 3, cz + s * (back + 0.8)], 0.17, '#eceadf', SURF.paint, 6);
    for (const x of [bx(0) + 1, bx(5) + 1, bx(10) - 1]) P.rod([x, y0, cz + s * (back + 0.8)], [x, roofY(back) - 3, cz + s * (back + 0.8)], 0.17, '#eceadf', SURF.paint, 6);
  }
  const seam = high ? 3 : 6;
  for (let x = xa + seam; x < xb - 0.5; x += seam) for (let k = 0; k < n; k++) {
    const a = zs[k], b = zs[k + 1];
    if (Math.max(Math.abs(a), Math.abs(b)) <= lightHalf) continue;
    P.quad([x - 0.09, roofY(b) + 0.42, cz + b], [x + 0.09, roofY(b) + 0.42, cz + b], [x + 0.09, roofY(a) + 0.42, cz + a], [x - 0.09, roofY(a) + 0.42, cz + a], '#c6c2b4', SURF.paint);
    for (const e of [-1, 1]) { const q = [[x + e * 0.09, roofY(a) + 0.24, cz + a], [x + e * 0.09, roofY(a) + 0.42, cz + a], [x + e * 0.09, roofY(b) + 0.42, cz + b], [x + e * 0.09, roofY(b) + 0.24, cz + b]]; if (e < 0) q.reverse(); P.quad(...q, '#bdb9ab', SURF.paint); }
  }
  // Raised ridge light the length of the aisle: daylight by day, a lantern at night.
  const rl = xb - xa - 14, ry = roofY(0);
  P.add(prism([[-lightHalf, 0], [lightHalf, 0], [lightHalf, 1.3], [0, 2.7], [-lightHalf, 1.3]], rl).rotateY(Math.PI / 2), '#e9efe2', [0.18, 0.05, 1.0, 0], new THREE.Matrix4().makeTranslation((xa + xb) / 2, ry + 0.1, cz));
  for (let k = 0; k <= 22; k++) { const x = (xa + xb) / 2 - rl / 2 + (k / 22) * rl; for (const s of [-1, 1]) P.bar([x, ry + 1.45, cz + s * lightHalf], [x, ry + 2.86, cz], 0.16, 0.14, '#f3f1e8', SURF.paint); }
  for (const s of [-1, 0, 1]) P.box(rl + 0.4, 0.22, 0.3, (xa + xb) / 2, ry + (s ? 1.42 : 2.86), cz + s * lightHalf, '#f3f1e8', SURF.paint);
  P.box(rl - 1, 0.1, lightHalf * 2 - 0.6, (xa + xb) / 2, ry - 0.24, cz, '#f1f4ea', [0.6, 0, 0.5, 0]); // seen from the aisle

  // Timber screens close the ends. They stop short of the ground and the roof, so the building stays light.
  const pitch = high ? 1.15 : 2.7;
  const screen = (x, za, zb, y1) => {
    for (let z = za + pitch / 2; z < zb; z += pitch) { const top = roofY(z - cz) - 2.4; P.box(0.8, top - y1, pitch * 0.36, x, (top + y1) / 2, z, TIMBER, SCREEN); }
    for (const yy of [y1 + 1.2, y0 + 20, y0 + 32]) P.box(0.25, 0.4, zb - za, x - 0.5 * Math.sign(x - S.cx), yy, (za + zb) / 2, GALV, SURF.galv);
  };
  screen(bx(0) - 1.6, S.z0 + 0.6, S.z1 - 0.6, y0 + 6.5);
  screen(bx(S.bays) + 1.6, S.z0 + 0.6, cz - front - 0.6, y0 + 6.5);
  screen(bx(S.bays) + 1.6, cz + front + 0.6, S.z1 - 0.6, y0 + 6.5);

  // Aisle lighting: slim strips under the rafters.
  for (let i = 0; i < S.bays; i += 1) for (const s of [-1, 1]) {
    const x = bx(i + 0.5), dz = s * 17;
    P.box(7, 0.16, 0.4, x, roofY(dz) - 1.9, cz + dz, '#ffeccb', SURF.strip);
    if (i % 2) ctx.lamp({ x, y: roofY(dz) - 2.2, z: cz + dz, color: '#ffe3b4', size: 7, phase: 2, pool: 15, poolY: y0, power: 0.75 });
  }
  for (const s of [-1, 1]) for (const i of [1, 5, 9]) ctx.lamp({ x: bx(i), y: y0 + 24, z: cz + s * (back + 3), color: COLOR.lampWarm, size: 5, phase: 2, pool: 12, poolY: y0, power: 0.6 });

  // Boats. About 85% of the racks are full; bows point in, sterns to the aisle.
  const r = rng(515);
  const kit = FLEET.map((f) => { const g = boatGeometry(f.type, { ...f, detail: ctx.high ? 'low' : 'lite' }); g.geometry.computeBoundingBox(); return { ...g, stern: -g.geometry.boundingBox.min.z, slots: [], tall: g.height + g.draft }; });
  const gapY = TIER_Y[1] - TIER_Y[0] - BUNK - 0.9;
  const slots = [];
  for (let tier = 0; tier < S.tiers; tier++) for (let bay = 0; bay < S.bays; bay++) for (const side of [-1, 1]) slots.push({ tier, bay, side });
  const empty = new Set(); while (empty.size < 12) { const k = Math.floor(r() * slots.length); const q = slots[k]; if (!(q.bay >= 7 && (q.tier === 1 || q.tier === 2))) empty.add(k); }
  slots.forEach((q, k) => {
    if (empty.has(k)) return;
    // tall boats only go where the roof gives them room
    const fits = kit.filter((g) => g.tall < gapY || q.tier === S.tiers - 1);
    const pool = fits.length ? fits : kit;
    const g = pool[Math.floor(r() * pool.length)];
    q.kit = g; q.x = bx(q.bay + 0.5); q.y = y0 + TIER_Y[q.tier] + BUNK + g.draft - 0.3; q.ry = q.side < 0 ? Math.PI : 0;
    q.z = cz + q.side * (front + 1.2 + g.stern);
    q.index = g.slots.length; g.slots.push(q);
  });
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), qn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  const pose = (q, x, y, z, ry, rx = 0, rz = 0) => { e.set(rx, ry, rz); q.kit.mesh.setMatrixAt(q.index, m.compose(v.set(x, y, z), qn.setFromEuler(e), one)); q.kit.mesh.instanceMatrix.needsUpdate = true; };
  kit.forEach((g, i) => {
    if (!g.slots.length) return;
    g.mesh = new THREE.InstancedMesh(g.geometry, ctx.mats.gloss, g.slots.length);
    g.mesh.castShadow = g.mesh.receiveShadow = true; g.mesh.name = `stack-boats-${i}`; g.mesh.frustumCulled = false; // launched boats leave the building
    g.slots.forEach((q) => { pose(q, q.x, q.y, q.z, q.ry); g.mesh.setColorAt(q.index, c.setScalar(0.9 + r() * 0.1)); });
    ctx.land[2].add(g.mesh);
  });
  return {
    y0, floor: yard.floor, cz,
    boats: slots.filter((q) => q.kit), pose,
    /** Put a boat back on its own rack. */
    rack(q) { pose(q, q.x, q.y, q.z, q.ry); },
  };
}
