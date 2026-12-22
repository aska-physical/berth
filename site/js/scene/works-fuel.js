// Fuel and pump-out: a floating pier at the far end of the marina, away from
// food, with room for a boat to wait without blocking the fairway.
// Everything on the float is measured from the water line (ctx.float[1]).

import * as THREE from '../../vendor/three.bundle.min.js';
import { DOCK } from '../model/reference.js';
import { COLOR, boxUV } from './materials.js';
import { boatGeometry } from './boatkit.js';
import { Parts, SURF, place, prism } from './works-kit.js';

const DECK = DOCK.deckAboveWater;
const PALE = '#ece8dc', DARK = '#3a4346', ACCENT = '#1f6f73';

/** A pile with a pale cone cap, fixed to the sea bed. */
export function pile(P, x, z, top = 9.5, r = 0.72, seg = 14) {
  P.cyl(r, r, top + 18, x, -18, z, COLOR.pile, SURF.steel, seg);
  P.cyl(r * 1.12, r * 1.12, 0.35, x, top, z, COLOR.pileCap, SURF.paint, seg);
  P.cyl(r * 1.12, 0.05, 1.0, x, top + 0.35, z, COLOR.pileCap, SURF.paint, seg);
}

/** A mooring cleat, long side along z. */
export function cleat(P, x, y, z) {
  P.box(0.32, 0.22, 0.62, x, y + 0.11, z, '#c9cdca', SURF.galv);
  P.bar([x, y + 0.34, z - 0.62], [x, y + 0.34, z + 0.62], 0.17, 0.14, '#c9cdca', SURF.galv);
}

/**
 * An aluminium truss gangway hinged at the quay. Built pointing along +z from
 * its hinge; `aim` tilts it so the far end rides on the float at any tide.
 */
export function makeGangway(ctx, length, width) {
  const P = new Parts(), w = width / 2, alu = '#c3c8c6', rail = 3.6;
  P.box(width, 0.2, length, 0, -0.1, length / 2, '#8f9a98', SURF.galv);
  // cleated tread: thin cross battens, so feet hold when it is steep and wet
  const step = ctx.high ? 1.5 : 4;
  for (let z = 1; z < length - 1; z += step) P.box(width - 0.3, 0.07, 0.14, 0, 0.03, z, '#6f7a79', SURF.galv);
  const n = Math.round(length / 7), d = length / n;
  for (const s of [-1, 1]) {
    P.box(0.26, 0.62, length, s * w, 0, length / 2, alu, SURF.galv);
    P.box(0.2, 0.2, length, s * w, rail, length / 2, alu, SURF.galv);
    P.rod([s * w, rail + 0.32, 0.2], [s * w, rail + 0.32, length - 0.2], 0.09, '#a8794c', SURF.timber, 6); // timber handrail
    for (let i = 0; i <= n; i++) P.box(0.18, rail, 0.18, s * w, rail / 2, Math.min(length - 0.1, Math.max(0.1, i * d)), alu, SURF.galv);
    for (let i = 0; i < n; i++) { const up = i < n / 2; P.bar([s * w, up ? rail : 0.2, i * d], [s * w, up ? 0.2 : rail, (i + 1) * d], 0.12, 0.12, alu, SURF.galv); }
  }
  for (const s of [-1, 1]) P.cyl(0.3, 0.3, 0.3, s * (w - 0.5), -0.55, length - 0.4, DARK, SURF.rubber, 10);
  P.box(width - 0.2, 0.08, 1.8, 0, -0.18, length + 0.6, '#8f9a98', SURF.galv, { rx: 0.14 });
  const mesh = P.mesh(ctx.worksMat, { name: 'gangway' });
  return {
    mesh,
    /** Tilt so the end comes down to height y (world). */
    aim(y) { mesh.rotation.x = Math.asin(Math.max(-0.5, Math.min(0.5, (mesh.position.y - y) / length))); },
  };
}

/** Deck boards as one mesh in the shared deck material. */
export function boards(ctx, rects, y, name) {
  const geos = rects.map(([x0, z0, x1, z1]) => { const g = new THREE.BoxGeometry(x1 - x0, 0.2, z1 - z0); g.translate((x0 + x1) / 2, y - 0.1, (z0 + z1) / 2); return boxUV(g, 4); });
  const m = new THREE.Mesh(THREE.mergeGeometries(geos), ctx.mats.deck);
  m.castShadow = m.receiveShadow = true; m.name = name;
  return m;
}

export function buildFuel(ctx, float, land) {
  const F = ctx.layout.fuel, cx = F.x, hw = F.width / 2, x0 = cx - hw, x1 = cx + hw, len = F.z1 - F.z0, mid = (F.z0 + F.z1) / 2 + 4;
  const high = ctx.high, seg = high ? 14 : 8;
  const P = float;

  // Pontoons: four concrete floats with a gap at each hinge, under one deck.
  const n = 4, L = len / n;
  for (let i = 0; i < n; i++) P.box(F.width - 0.5, 2.5, L - 0.5, cx, 0.2, F.z0 + (i + 0.5) * L, '#b9b5aa', SURF.concrete);
  ctx.float[1].add(boards(ctx, [[x0 + 0.35, F.z0 + 0.35, x1 - 0.35, F.z1 - 0.35]], DECK, 'fuel-deck'));
  for (const s of [-1, 1]) {
    P.box(0.42, 0.95, len, cx + s * (hw - 0.2), DECK - 0.42, mid - 4, '#7d5a3a', SURF.timber); // whaler
    P.box(0.34, 0.16, len, cx + s * (hw - 0.22), DECK + 0.1, mid - 4, '#e9e2cf', SURF.paint); // pale edge, easy to see in the dark
    for (let z = F.z0 + 6; z < F.z1; z += high ? 9 : 13) {
      P.cyl(0.42, 0.42, 1.7, cx + s * (hw + 0.38), -0.35, z, '#1f2425', SURF.rubber, seg);
      P.cyl(0.43, 0.43, 0.12, cx + s * (hw + 0.38), 1.36, z, '#d9d4c6', SURF.paint, seg);
    }
    for (let z = F.z0 + 12; z < F.z1 - 4; z += 18) cleat(P, cx + s * (hw - 0.85), DECK, z);
    // edge lights, low and shielded
    for (let z = F.z0 + 3; z < F.z1; z += 19.3) {
      P.box(0.3, 0.75, 0.3, cx + s * (hw - 0.55), DECK + 0.37, z, DARK, SURF.paint);
      P.box(0.34, 0.14, 0.34, cx + s * (hw - 0.55), DECK + 0.66, z, '#ffdca6', SURF.lamp);
      ctx.lamp({ x: cx + s * (hw - 0.7), y: DECK + 0.65, z, color: COLOR.lampWarm, size: 3, float: true, phase: 1, pool: 4, poolY: DECK, power: 0.6 });
    }
  }
  for (const e of [F.z0 + 0.15, F.z1 - 0.15]) P.box(F.width - 0.4, 0.95, 0.42, cx, DECK - 0.42, e, '#7d5a3a', SURF.timber);

  // Piles stand clear of where boats lie alongside.
  for (const z of [F.z0 + 8, mid - 34, mid + 40, F.z1 - 6]) for (const s of [-1, 1]) {
    pile(land, cx + s * (hw + 1.25), z);
    P.add(new THREE.TorusGeometry(1.02, 0.13, ctx.high ? 6 : 4, ctx.high ? 18 : 10), DARK, SURF.steel, place(cx + s * (hw + 1.25), DECK - 0.15, z, 0, 1, Math.PI / 2));
    P.box(0.7, 0.3, 1.4, cx + s * (hw - 0.05), DECK - 0.15, z, DARK, SURF.steel);
  }

  // Canopy: a thin wing on two pairs of raking steel legs. Its underside is the light.
  const top = DECK + 12.2, cl = 50, cw = 7.1;
  P.add(prism([[-cw, 0.42], [-cw, 0.72], [-0.6, 1.05], [0.6, 1.05], [cw, 0.72], [cw, 0.42], [cw - 1.2, 0], [-cw + 1.2, 0]], cl), '#f1eee5', SURF.paint, place(cx, top, mid));
  P.box(cw * 2 + 0.16, 0.34, 0.1, cx, top + 0.58, mid - cl / 2 - 0.05, ACCENT, SURF.paint); P.box(cw * 2 + 0.16, 0.34, 0.1, cx, top + 0.58, mid + cl / 2 + 0.05, ACCENT, SURF.paint);
  for (const s of [-1, 1]) {
    P.box(0.12, 0.34, cl + 0.2, cx + s * (cw + 0.03), top + 0.58, mid, ACCENT, SURF.paint);
    P.box(0.5, 0.08, cl - 5, cx + s * 3.4, top - 0.03, mid, '#fff0d2', SURF.strip);
    for (let k = 0; k < 4; k++) ctx.lamp({ x: cx + s * 3.4, y: top - 0.3, z: mid - 18 + k * 12, color: '#ffe0ae', size: 6, float: true, phase: 1, pool: 8.5, poolY: DECK, power: 0.55 });
  }
  P.box(cw * 2 - 3, 0.05, cl - 1.6, cx, top - 0.005, mid, '#f7ecd6', [0.8, 0, -0.62, 0]); // soffit, lit all day under the roof and bright at night
  for (const dz of [-17, 17]) {
    P.box(1.6, 0.5, 1.6, cx, DECK + 0.75, mid + dz, DARK, SURF.steel, { c: 0.1 });
    for (const s of [-1, 1]) for (const f of [-1, 1]) P.rod([cx + s * 0.25, DECK + 0.9, mid + dz + f * 0.25], [cx + s * 3.6, top + 0.05, mid + dz + f * 3.2], 0.17, '#e4e1d6', SURF.paint, seg);
  }

  // Dispensers on a low island, one for each boat length alongside.
  P.box(2.6, 0.5, 43, cx, DECK + 0.25, mid, '#d0cbbe', SURF.concrete, { c: 0.12 });
  for (const s of [-1, 1]) for (let k = 0; k < 22; k++) if (k % 2) P.box(0.06, 0.34, 1, cx + s * 1.31, DECK + 0.25, mid - 21.5 + k * 2, COLOR.yellow, SURF.paint);
  for (const dz of [-10, 0, 10]) dispenser(P, cx, DECK + 0.5, mid + dz, high);

  kiosk(P, ctx, cx + 1.7, DECK, F.z0 + 33);
  firePoint(P, cx - 3.2, DECK, F.z0 + 14, 0); firePoint(P, cx + 3.6, DECK, F.z1 - 38, Math.PI);
  // Spill kit: yellow wheeled bin with a dark lid, beside the dispensers.
  { const x = cx + 3.6, z = F.z1 - 33; P.box(2.2, 2.5, 3.1, x, DECK + 1.5, z, COLOR.yellow, SURF.paint, { c: 0.18 }); P.box(2.4, 0.35, 3.3, x, DECK + 2.9, z, '#22282b', SURF.matt, { c: 0.12 }); P.box(0.05, 1.1, 1.8, x - 1.12, DECK + 1.6, z, '#1c2326', SURF.matt); }
  pumpOut(P, cx, DECK, F.z1 - 17, high);
  { // lifebuoy and safety ladder at the seaward end
    const z = F.z1 - 2; P.box(0.24, 4.6, 0.24, cx - 4, DECK + 2.3, z, PALE, SURF.paint); P.add(new THREE.TorusGeometry(0.86, 0.23, 8, 18), '#e2572b', SURF.paint, place(cx - 4, DECK + 3.7, z - 0.2));
    for (const s of [-0.7, 0.7]) P.hose([[cx + 3 + s, -2.5, F.z1 + 0.35], [cx + 3 + s, DECK + 1.6, F.z1 + 0.35], [cx + 3 + s, DECK + 2.6, F.z1 - 0.3], [cx + 3 + s, DECK + 0.05, F.z1 - 1]], 0.07, COLOR.yellow, SURF.paint, 12, 5);
    for (let k = 0; k < 4; k++) P.rod([cx + 2.3, -2 + k, F.z1 + 0.35], [cx + 3.7, -2 + k, F.z1 + 0.35], 0.06, COLOR.yellow, SURF.paint, 5);
  }

  // Gangway: hinged at the quay gate, foot on the deck.
  const reach = F.z0 + 5, gang = makeGangway(ctx, reach, 5);
  gang.mesh.position.set(F.gate.x, ctx.quayY + 0.35, F.gate.z - 0.6);
  ctx.land[1].add(gang.mesh);
  P.box(6.4, 0.12, 5, cx, DECK + 0.06, F.z0 + 5.5, '#8f9a98', SURF.galv); // landing plate it slides on
  gate(land, F.gate.x, ctx.quayY + 0.1, F.gate.z - 2.6);
  ctx.lamp({ x: F.gate.x, y: ctx.quayY + 9, z: F.gate.z - 2.6, color: COLOR.lampWarm, size: 6, phase: 1, pool: 10, poolY: ctx.quayY + 0.15 });

  // Two boats alongside: a day boat filling up, a cruiser at the pump-out end.
  const boats = [
    { type: 'express', o: { length: 34, hull: COLOR.hull, accent: COLOR.hullTeal }, side: -1, z: mid - 5, ry: 0 },
    { type: 'flybridge', o: { length: 42, hull: COLOR.hull, accent: COLOR.hullNavy }, side: 1, z: mid + 3, ry: 0 },
  ].map((b) => {
    const g = boatGeometry(b.type, { ...b.o, detail: ctx.high ? 'low' : 'lite' });
    const m = new THREE.Mesh(g.geometry, ctx.mats.gloss);
    m.castShadow = m.receiveShadow = true; m.name = 'fuel-boat';
    m.rotation.order = 'YXZ';
    ctx.float[1].add(m);
    b.x = cx + b.side * (hw + 1.0 + g.beam / 2); b.mesh = m;
    // bow and stern lines to the cleats
    for (const e of [-1, 1]) { const z = b.z + e * g.length * 0.4, xi = cx + b.side * (hw - 0.85); P.hose([[xi, DECK + 0.35, z + e * 4], [cx + b.side * (hw + 0.5), DECK + 0.25, z + e * 2], [b.x - b.side * g.beam * 0.36, Math.max(2.2, g.length * 0.075), z]], 0.055, '#efe9d8', SURF.matt, 8, 4); }
    return b;
  });

  // Waiting area: a faint dashed outline and three boat shapes on the water, spar buoys at the corners.
  const waiting = waitingArea(ctx, F, P);

  const mo = {};
  return {
    update(dt, t) {
      gang.aim(ctx.waterY() + DECK + 0.28);
      for (const b of boats) {
        ctx.motion(b.x, b.z, t, mo);
        b.mesh.position.set(b.x, mo.y + Math.sin(t * 0.7 + b.z) * 0.04, b.z);
        b.mesh.rotation.set(-mo.sz * 0.8 + Math.sin(t * 0.55 + b.x) * 0.004, b.ry, mo.sx * 0.8 + Math.sin(t * 0.8 + b.z) * 0.012);
      }
      const want = ctx.state.lens === 'fairways' ? 0.75 : 0.2;
      waiting.material.opacity += (want - waiting.material.opacity) * Math.min(1, dt * 4);
    },
  };
}

/** Slim dispenser: pale body, coloured crown, a screen and two holstered nozzles on each side. */
function dispenser(P, x, y, z, high) {
  P.box(1.5, 5.6, 2.3, x, y + 2.8, z, '#f1eee6', SURF.gloss, { c: 0.16 });
  P.box(1.62, 0.7, 2.42, x, y + 5.35, z, ACCENT, SURF.gloss, { c: 0.14 });
  P.box(1.56, 0.3, 2.36, x, y + 0.2, z, DARK, SURF.paint);
  for (const s of [-1, 1]) {
    P.box(0.08, 0.75, 1.5, x + s * 0.76, y + 4.35, z, '#12201f', SURF.glass);
    P.box(0.04, 0.42, 1.1, x + s * 0.81, y + 4.4, z, '#bfe6d8', [0.4, 0, 0.9, 0]);
    P.box(0.1, 1.5, 1.7, x + s * 0.76, y + 2.75, z, '#29353a', SURF.matt);
    for (const [e, col] of [[-0.45, '#1e8a57'], [0.45, '#1c2224']]) { // petrol green, diesel black
      P.box(0.34, 0.75, 0.22, x + s * 0.94, y + 2.9, z + e, col, SURF.matt, { c: 0.05 });
      P.rod([x + s * 1.0, y + 2.6, z + e], [x + s * 1.02, y + 2.15, z + e + 0.18], 0.05, '#c9cdca', SURF.steel, 5);
      P.hose([[x + s * 0.94, y + 3.25, z + e], [x + s * 1.28, y + 2.2, z + e * 1.5], [x + s * 1.2, y + 0.7, z + e * 2], [x + s * 0.98, y + 1.2, z + e * 2.3], [x + s * 0.72, y + 4.95, z + e * 2.2]], 0.07, '#15191a', SURF.rubber, high ? 14 : 7, 5);
    }
  }
}

/** Attendant's kiosk: timber below, glass above, thin roof. */
function kiosk(P, ctx, x, y, z) {
  const w = 7, d = 10, h = 8.6;
  P.box(w, 0.25, d, x, y + 0.12, z, DARK, SURF.paint);
  const slats = ctx.high ? 0.5 : 1;
  P.box(w - 0.5, 3.2, d - 0.5, x, y + 1.8, z, '#5d4028', SURF.timber);
  for (const s of [-1, 1]) {
    for (let k = -d / 2 + 0.25; k <= d / 2 - 0.2; k += slats) P.box(0.14, 3.3, slats * 0.72, x + s * (w / 2 - 0.2), y + 1.85, z + k, '#b5824f', SURF.timber);
    for (let k = -w / 2 + 0.25; k <= w / 2 - 0.2; k += slats) P.box(slats * 0.72, 3.3, 0.14, x + k, y + 1.85, z + s * (d / 2 - 0.2), '#b5824f', SURF.timber);
  }
  P.box(w - 0.6, h - 3.6, d - 0.6, x, y + 3.5 + (h - 3.6) / 2, z, '#7d969a', SURF.window);
  for (const s of [-1, 1]) for (const e of [-1, 1]) P.box(0.3, h - 0.2, 0.3, x + s * (w / 2 - 0.25), y + h / 2, z + e * (d / 2 - 0.25), DARK, SURF.paint);
  for (const s of [-1, 1]) { P.box(0.16, h - 3.4, 0.16, x + s * (w / 2 - 0.25), y + 6, z, DARK, SURF.paint); P.box(w - 0.4, 0.24, 0.3, x, y + 3.55, z + s * (d / 2 - 0.25), DARK, SURF.paint); P.box(0.3, 0.24, d - 0.4, x + s * (w / 2 - 0.25), y + 3.55, z, DARK, SURF.paint); }
  for (const s of [-1, 1]) { // glazing bars and a blind box give the glass a scale
    for (const e of [-0.18, 0.18]) { P.box(0.1, h - 3.8, 0.12, x + s * (w / 2 - 0.27), y + 6, z + e * d * 1.4, DARK, SURF.paint); P.box(0.12, h - 3.8, 0.1, x + e * w, y + 6, z + s * (d / 2 - 0.27), DARK, SURF.paint); }
    P.box(0.16, 0.7, d - 0.7, x + s * (w / 2 - 0.27), y + h - 0.6, z, DARK, SURF.paint); P.box(w - 0.7, 0.7, 0.16, x, y + h - 0.6, z + s * (d / 2 - 0.27), DARK, SURF.paint);
  }
  P.box(2.7, 7, 0.14, x - 1.2, y + 3.7, z + d / 2 - 0.08, DARK, SURF.paint); P.box(2.1, 4.2, 0.2, x - 1.2, y + 4.7, z + d / 2 - 0.08, '#7d969a', SURF.window);
  P.box(w + 2.6, 0.36, d + 2.6, x - 0.4, y + h + 0.1, z, '#f1eee5', SURF.paint, { c: 0.1 });
  P.box(w + 2.2, 0.1, d + 2.2, x - 0.4, y + h + 0.32, z, '#59645f', SURF.matt);
  P.box(0.7, 0.16, 3.6, x - w / 2 - 0.3, y + 3.75, z, '#a8794c', SURF.timber); // serving counter
  ctx.lamp({ x: x - w / 2 - 0.7, y: y + 8, z, color: COLOR.lampWarm, size: 6, float: true, phase: 1, pool: 5, poolY: y });
}

/** Red cabinet with a hose drum and two extinguishers beside it. */
function firePoint(P, x, y, z, ry) {
  const k = Math.cos(ry);
  P.box(1.1, 4.4, 2.6, x, y + 2.3, z, '#c4281f', SURF.gloss, { c: 0.1 });
  P.box(0.08, 1.5, 1.5, x - k * 0.56, y + 3.1, z, '#f4efe4', SURF.paint);
  P.box(0.1, 0.9, 0.3, x - k * 0.6, y + 3.1, z, '#c4281f', SURF.paint); P.box(0.1, 0.3, 0.9, x - k * 0.6, y + 3.1, z, '#c4281f', SURF.paint);
  for (const e of [1.75, 2.35]) { P.cyl(0.24, 0.24, 1.5, x, y + 0.25, z + e, '#c4281f', SURF.gloss, 10); P.cyl(0.24, 0.08, 0.22, x, y + 1.75, z + e, '#22282b', SURF.matt, 8); }
}

/** Pump-out: steel cabinet, big hose reel, and the green suction hose ready at the edge. */
function pumpOut(P, x, y, z, high) {
  P.box(2.6, 4.9, 3.2, x + 1.6, y + 2.5, z, '#dfe2dc', SURF.gloss, { c: 0.18 });
  P.box(2.7, 0.6, 3.3, x + 1.6, y + 4.75, z, '#2f7f4f', SURF.gloss, { c: 0.12 });
  P.box(0.08, 1.1, 1.7, x + 0.27, y + 3.5, z, '#12201f', SURF.glass);
  P.cyl(0.28, 0.28, 0.12, x + 1.6, y + 5.05, z, DARK, SURF.steel, 10);
  // reel: two flanges on a stand, axle across the pier
  const rx = x - 1.6, ry = y + 2.3, seg = high ? 24 : 14;
  for (const s of [-1, 1]) {
    P.add(new THREE.TorusGeometry(1.6, 0.09, 6, seg), '#e8b92a', SURF.paint, place(rx + s * 0.7, ry, z, Math.PI / 2));
    for (let i = 0; i < 6; i++) { const f = (i / 6) * 6.283; P.rod([rx + s * 0.7, ry, z], [rx + s * 0.7, ry + Math.sin(f) * 1.6, z + Math.cos(f) * 1.6], 0.055, '#e8b92a', SURF.paint, 4); }
    P.bar([rx + s * 0.9, y, z - 1.3], [rx + s * 0.9, ry, z], 0.16, 0.2, DARK, SURF.steel); P.bar([rx + s * 0.9, y, z + 1.3], [rx + s * 0.9, ry, z], 0.16, 0.2, DARK, SURF.steel);
  }
  for (let i = 0; i < 6; i++) P.add(new THREE.TorusGeometry(1.12 + (i % 2) * 0.14, 0.13, high ? 6 : 4, seg), '#2f7f4f', SURF.rubber, place(rx - 0.56 + i * 0.225, ry, z, Math.PI / 2));
  P.hose([[rx, ry - 1.2, z + 0.2], [rx - 0.8, y + 0.25, z + 2.2], [rx - 2.6, y + 0.16, z + 3], [rx - 3, y + 0.16, z + 5], [rx - 1.6, y + 0.16, z + 5.6]], 0.13, '#2f7f4f', SURF.rubber, high ? 26 : 12, 6);
}

/** A slim gate frame on the quay, leaf standing open. */
function gate(P, x, y, z) {
  for (const s of [-1, 1]) P.box(0.4, 9, 0.5, x + s * 3.3, y + 4.5, z, DARK, SURF.paint, { c: 0.05 });
  P.box(7.6, 0.7, 0.7, x, y + 9.1, z, DARK, SURF.paint, { c: 0.05 });
  P.box(5.6, 0.1, 0.4, x, y + 8.72, z, '#ffe2b0', SURF.strip);
  P.box(0.9, 1.5, 0.2, x + 3.3, y + 4.4, z - 0.35, '#12201f', SURF.glass); // fob reader
  // open leaf: frame and uprights, folded back against the quay
  const g = new Parts(); g.box(0.14, 0.2, 5.6, 0, 0.5, 2.8, DARK, SURF.paint); g.box(0.14, 0.2, 5.6, 0, 7.3, 2.8, DARK, SURF.paint);
  for (let i = 0; i <= 12; i++) g.box(0.1, 6.8, 0.1, 0, 3.9, 0.1 + i * 0.45, DARK, SURF.paint);
  P.merge(g, place(x - 3.1, y, z - 0.3, Math.PI + 0.12));
}

function waitingArea(ctx, F, P) {
  const x1 = F.x - F.width / 2 - 16, x0 = F.x - F.width / 2 - F.queueWidth + 3, z0 = F.z0 + 10, z1 = F.z1 - 4;
  const pos = [];
  const dash = (ax, az, bx, bz, w) => { const L = Math.hypot(bx - ax, bz - az), nx = (-(bz - az) / L) * w, nz = ((bx - ax) / L) * w; pos.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz, ax + nx, 0, az + nz, bx - nx, 0, bz - nz, ax - nx, 0, az - nz); };
  const dashes = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 8); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 0.55) / n; dash(ax + (bx - ax) * a, az + (bz - az) * a, ax + (bx - ax) * b, az + (bz - az) * b, 0.28); } };
  dashes(x0, z0, x1, z0); dashes(x0, z1, x1, z1); dashes(x0, z0, x0, z1); dashes(x1, z0, x1, z1);
  // boat outlines, bow to the shore: first in the queue is nearest the pumps
  const cx = (x0 + x1) / 2;
  for (let k = 0; k < 3; k++) {
    const zc = z0 + 22 + k * ((z1 - z0 - 44) / 2), h = 15, b = 4.6;
    const o = [[0, -h], [b * 0.62, -h * 0.55], [b, -h * 0.05], [b * 0.96, h], [-b * 0.96, h], [-b, -h * 0.05], [-b * 0.62, -h * 0.55]];
    o.forEach((p, i) => { const q = o[(i + 1) % o.length]; dash(cx + p[0], zc + p[1], cx + q[0], zc + q[1], 0.16); });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#fff6df', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
  m.position.y = 0.4; m.renderOrder = 3; m.name = 'fuel-waiting-area';
  ctx.float[1].add(m);
  for (const x of [x0, x1]) for (const z of [z0, z1]) { // yellow spar buoys mark the corners
    P.cyl(0.55, 0.62, 1.6, x, -0.7, z, COLOR.yellow, SURF.paint, 12); P.cyl(0.62, 0.2, 0.4, x, 0.9, z, COLOR.yellow, SURF.paint, 12);
    P.cyl(0.13, 0.11, 3.2, x, 1.2, z, COLOR.yellow, SURF.paint, 8); P.cyl(0.2, 0.2, 0.24, x, 4.4, z, '#ffe2a0', SURF.lamp, 8);
    ctx.lamp({ x, y: 4.6, z, color: '#ffd27a', size: 3.5, float: true, phase: 1, power: 0.7 });
  }
  return m;
}
