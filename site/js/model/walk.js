// Where a visitor can stand. Rectangles in plan, each with a floor height that
// may depend on the tide. Used by the walking view and by its tests.

import { ASSUMED, DOCK } from './reference.js';

const QUAY = ASSUMED.quayAboveHighWater;

/** @returns {{surfaces: Array, floorAt: (x:number, z:number, waterY:number, phase?:number) => ({y:number,name:string}|null)}} */
export function makeWalk(layout) {
  const S = [];
  const add = (name, x0, z0, x1, z1, y, phase = 1) => S.push({ name, x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y, phase });
  const quay = () => QUAY;
  const float = (w) => w + DOCK.deckAboveWater;
  const ramp = (za, zb) => (w, z) => { const t = Math.max(0, Math.min(1, (z - za) / (zb - za))); return QUAY + (float(w) - QUAY) * t; };
  const m = 0.7; // keep feet and shoulders inside the edge

  for (const p of layout.piers) {
    add(`Pier ${p.id}`, p.x - p.half + m, p.z0, p.x + p.half - m, p.z1 + 1, float, p.phase);
    add(`Pier ${p.id} T-head`, p.x - DOCK.tHeadLength / 2 + m, p.z1 - 1 + m, p.x + DOCK.tHeadLength / 2 - m, p.z1 + DOCK.tHead - m, float, p.phase);
    add(`Gangway ${p.id}`, p.x - 2.4, p.gangway.z0 - 1, p.x + 2.4, p.gangway.z1 + 0.5, ramp(p.gangway.z0, p.gangway.z1), p.phase);
    for (const f of p.fingers) {
      const d = f.side === 'W' ? -1 : 1;
      add(f.flex ? `Flex finger, Pier ${p.id}` : `Finger, Pier ${p.id}`, p.x + d * (p.half - 1), f.z - f.width / 2 + 0.5, p.x + d * (p.half + f.length - m), f.z + f.width / 2 - 0.5, float, p.phase);
      if (f.flex) S[S.length - 1].flex = true;
    }
  }
  const u = layout.fuel;
  add('Fuel dock', u.x - u.width / 2 + m, u.z0, u.x + u.width / 2 - m, u.z1 - m, float);
  add('Fuel gangway', u.x - 2.4, -1, u.x + 2.4, u.z0 + 0.5, ramp(0, u.z0));
  const L = layout.land;
  add('The quay', layout.bounds.x0 + 40, L.parking.z0 - 40, layout.bounds.x1 - 40, -1.2, quay);

  // The breakwater walk. It ramps from the quay to the crest at 1 in 15, and a
  // wave wall takes the seaward 2 ft or so.
  const bw = layout.breakwater, half = bw.crestWidth / 2;
  const centre = layout.basin.reduce((t, p) => ({ x: t.x + p.x / layout.basin.length, z: t.z + p.z / layout.basin.length }), { x: 0, z: 0 });
  const arms = [['Breakwater walk', bw.main], ['Entrance breakwater', bw.spur]].map(([name, pts]) => {
    const m = pts[pts.length >> 1];
    return { name, pts, phase: 1, length: pts[pts.length - 1].s, sea: (centre.x - m.x) * m.nx + (centre.z - m.z) * m.nz > 0 ? -1 : 1 };
  });
  /** Place on a breakwater arm: distance along it, and offset towards the sea. */
  const along = (arm, x, z) => {
    let best = null;
    for (let i = 0; i + 1 < arm.pts.length; i++) {
      const a = arm.pts[i], b = arm.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      const px = a.x + dx * t, pz = a.z + dz * t, d = (x - px) ** 2 + (z - pz) ** 2;
      if (!best || d < best.d) best = { d, s: a.s + (b.s - a.s) * t, u: ((x - px) * a.nx + (z - pz) * a.nz) * arm.sea, x: px, z: pz, nx: a.nx, nz: a.nz };
    }
    return best;
  };
  const crest = (s) => QUAY + 0.05 + (bw.crest - QUAY - 0.05) * Math.max(0, Math.min(1, (s - 14) / 60));
  const onArm = (x, z) => {
    for (const arm of arms) {
      const q = along(arm, x, z);
      if (q.d > half * half || q.u < -(half - 1.6) || q.u > half - (q.s > 34 ? 3 : 1) || q.s > arm.length - 9 || (q.s <= 0 && z < -15)) continue;
      return { y: crest(q.s), name: arm.name };
    }
    return null;
  };

  // Things on the quay you cannot walk through
  const B = [];
  const block = (r, pad = 1.5) => B.push({ x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad, phase: r.phase || 1 });
  block(L.clubhouse); block(L.shop);
  block({ x0: L.stack.x0, x1: L.stack.x1, z0: L.stack.z0, z1: L.stack.z1, phase: 2 });
  L.cabins.forEach((c) => block(c, 1));

  const inside = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  return {
    surfaces: S,
    blocks: B,
    arms, along,
    floorAt(x, z, waterY, phase = 2, fingersOut = 0) {
      if (B.some((b) => b.phase <= phase && inside(b, x, z))) return null;
      let best = null;
      for (const s of S) {
        if (s.phase > phase || (s.flex && fingersOut > 0.05) || !inside(s, x, z)) continue;
        const y = s.y(waterY, z);
        if (!best || y > best.y) best = { y, name: s.name };
      }
      if (!best || best.y === QUAY) { const a = onArm(x, z); if (a && (!best || a.y > best.y + 0.1)) best = a; }
      return best;
    },
  };
}
