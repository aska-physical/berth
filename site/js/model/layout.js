// Draws the marina from the reference numbers. Pure geometry, no rendering:
// the 3D scene, the plan drawing, the sizer and the layout checker all read
// what this returns, so they cannot disagree with each other.
//
// Axes: x runs along the shore, west to east. z runs offshore, north to south.
// z = 0 is the quay edge, land is z < 0, water is z > 0. Units are feet.

import { BAND, BANDS, PIER_PROGRAMME, DOCK, ASSUMED, HEADLINE } from './reference.js';

const PIER_START = 80; // z where floats begin: the far end of an 80 ft gangway

/** Smooth curve through control points, sampled about every `step` feet. */
export function sampleCurve(ctrl, step = 12) {
  const out = [];
  const p = (i) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const q = (m) =>
        0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t);
      out.push({ x: q('x'), z: q('z') });
    }
  }
  out.push({ ...ctrl[ctrl.length - 1] });
  // tangent, left-hand normal and running length at each sample
  let s = 0;
  return out.map((pt, i) => {
    const a = out[Math.max(0, i - 1)];
    const b = out[Math.min(out.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (i) s += Math.hypot(pt.x - out[i - 1].x, pt.z - out[i - 1].z);
    return { x: pt.x, z: pt.z, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L, nx: -(b.z - a.z) / L, nz: (b.x - a.x) / L, s };
  });
}

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a / 2);
}

// Order of size bands from the shore out, per pier. B puts its 36–40 ft
// berths first because its twelve inner berths are the guest spaces.
const ORDER = { A: ['s30', 's35', 's40', 's50', 's60'], B: ['s40', 's35', 's30', 's50', 's60'], C: ['s35', 's30', 's40', 's50', 's60'], D: ['s40', 's50', 's60', 's35', 's30'] };

function layPier(id, prog, opts) {
  const sides = { W: [], E: [] };
  for (const band of ORDER[id]) {
    const n = prog[band] || 0;
    // Odd one out goes to whichever side is shorter, so both sides end together.
    const lenOf = (s) => sides[s].reduce((t, b) => t + BAND[b].width, 0);
    const first = lenOf('W') <= lenOf('E') ? 'W' : 'E';
    const second = first === 'W' ? 'E' : 'W';
    for (let i = 0; i < Math.ceil(n / 2); i++) sides[first].push(band);
    for (let i = 0; i < Math.floor(n / 2); i++) sides[second].push(band);
  }
  const longest = Math.max(...[...sides.W, ...sides.E].map((b) => BAND[b].slip), 0);
  const flexPerSide = id === 'A' ? HEADLINE.flexFingers / 2 : 0;
  const berths = [];
  const fingers = [];
  let zEnd = PIER_START;
  for (const side of ['W', 'E']) {
    const list = sides[side];
    let z = PIER_START;
    let flex = 0;
    if (list.length) {
      const w0 = BAND[list[0]].finger;
      fingers.push({ side, z: z + w0 / 2, width: w0, length: BAND[list[0]].slip, flex: false });
      z += w0;
    }
    for (let i = 0; i < list.length; ) {
      const a = BAND[list[i]];
      const paired = i + 1 < list.length && list[i + 1] === list[i];
      const pairFlex = paired && a.id === 's30' && flex < flexPerSide;
      const push = (band, extra) => {
        berths.push({ pier: id, side, band: band.id, width: band.width, length: band.slip, z: z + band.width / 2, order: i, ...extra });
        z += band.width;
        i++;
      };
      const pairId = pairFlex ? `${id}${side}${flex}` : null;
      push(a, { flexPair: pairId });
      if (paired) {
        if (pairFlex) {
          fingers.push({ side, z: z + a.finger / 2, width: a.finger, length: a.slip, flex: true, pairId });
          z += a.finger;
          flex++;
        }
        push(a, { flexPair: pairId });
      }
      const next = i < list.length ? BAND[list[i]] : a;
      const w = Math.max(a.finger, next.finger);
      const len = Math.max(a.slip, next.slip);
      fingers.push({ side, z: z + w / 2, width: w, length: len, flex: false });
      z += w;
    }
    zEnd = Math.max(zEnd, z);
  }
  return { id, phase: prog.phase, longest, berths, fingers, z0: PIER_START, z1: zEnd, tie: prog.tie || 0, half: DOCK.mainWalk / 2, ...opts };
}

/**
 * Build the whole marina.
 * @param {object} [o]
 * @param {object} [o.programme] berths per band per pier
 * @param {number} [o.fairwayFactor] fairway width as a multiple of the longest boat
 */
export function buildLayout(o = {}) {
  const programme = o.programme || PIER_PROGRAMME;
  const factor = o.fairwayFactor || ASSUMED.fairwayFactor;
  const ids = Object.keys(programme);
  const piers = ids.map((id) => layPier(id, programme[id], {}));

  // Place the piers left to right, with a fairway either side of each.
  const fairways = [];
  let x = 0;
  piers.forEach((p, i) => {
    const prev = piers[i - 1];
    const longest = Math.max(prev ? prev.longest : 0, p.longest);
    const width = factor * longest;
    fairways.push({ id: prev ? `${prev.id}–${p.id}` : `West of ${p.id}`, x0: x, x1: x + width, width, longest, between: [prev ? prev.id : null, p.id] });
    x += width;
    p.x = x + p.longest + p.half;
    x = p.x + p.half + p.longest;
  });
  const last = piers[piers.length - 1];
  const eastWidth = factor * last.longest;
  fairways.push({ id: `East of ${last.id}`, x0: x, x1: x + eastWidth, width: eastWidth, longest: last.longest, between: [last.id, null] });
  x += eastWidth;
  const pierEnd = Math.max(...piers.map((p) => p.z1)) + DOCK.tHead;
  fairways.forEach((f) => {
    const near = piers.filter((p) => f.between.includes(p.id));
    f.z0 = PIER_START;
    f.z1 = Math.max(...near.map((p) => p.z1));
  });

  // Berths in world coordinates, numbered the way a marina paints them:
  // odd on the west side, even on the east, counting out from the shore.
  const berths = [];
  for (const p of piers) {
    const n = { W: 1, E: 2 };
    for (const b of p.berths) {
      const dir = b.side === 'W' ? -1 : 1;
      const num = n[b.side];
      n[b.side] += 2;
      berths.push({ ...b, id: `${p.id}${num}`, num, phase: p.phase, x: p.x + dir * (p.half + b.length / 2), dir, tie: false, guest: false });
    }
    p.head = { x: p.x, z: p.z1 + DOCK.tHead / 2, length: DOCK.tHeadLength, width: DOCK.tHead };
    if (p.tie) {
      const b = BAND.s60;
      berths.push({ pier: p.id, side: 'T', band: 's60', width: b.width, length: b.slip, x: p.x, z: p.z1 + DOCK.tHead + b.width / 2, dir: 0, id: `${p.id}T`, num: 0, phase: p.phase, tie: true, guest: false, flexPair: null });
    }
    p.gate = { x: p.x, z: 0 };
    p.gangway = { x: p.x, z0: 0, z1: PIER_START, length: ASSUMED.gangwayLength };
    delete p.berths;
  }
  const B = berths.filter((b) => b.pier === 'B' && !b.tie).sort((a, b) => a.z - b.z);
  B.slice(0, HEADLINE.guestSpaces).forEach((b) => (b.guest = true));

  // Fuel and pump-out: far end, clear of Pier D's fairway.
  const fuel = { x: x + 46, z0: 90, z1: 230, width: 12, queueWidth: 40, gate: { x: x + 46, z: 0 }, phase: 1 };
  const eastToe = fuel.x + 6 + 40;

  // Breakwater: a long curved arm from the west, a short one from the east, and
  // one gap between them that faces along the shore, not out to sea.
  const turning = ASSUMED.turningFactor * ASSUMED.designBoatMax;
  const half = ASSUMED.breakwaterCrestWidth / 2 + ASSUMED.breakwaterCrest * ASSUMED.breakwaterSlope;
  const zIn = pierEnd + BAND.s60.width + turning + half + 6;
  const xE = eastToe + half;
  const mainCtrl = [
    { x: -half - 16, z: -14 },
    { x: -half - 34, z: zIn * 0.34 },
    { x: -half - 50, z: zIn * 0.73 },
    { x: xE * 0.002, z: zIn * 0.997 },
    { x: xE * 0.27, z: zIn * 1.04 },
    { x: xE * 0.72, z: zIn * 1.022 },
    { x: xE * 0.95, z: zIn * 0.95 },
    { x: xE * 1.04, z: zIn * 0.87 },
  ];
  const spurCtrl = [
    { x: xE, z: -14 },
    { x: xE + 14, z: zIn * 0.28 },
    { x: xE + 12, z: zIn * 0.52 },
    { x: xE - 7, z: zIn * 0.663 },
  ];
  const main = sampleCurve(mainCtrl);
  const spur = sampleCurve(spurCtrl);
  const a = main[main.length - 1];
  const b = spur[spur.length - 1];
  const gap = Math.hypot(a.x - b.x, a.z - b.z);
  // The rock spreads out under water, so clear water is measured where there is
  // still 8 ft of it at low water, not at the edge you can see.
  const navHalf = ASSUMED.breakwaterCrestWidth / 2 + (ASSUMED.breakwaterCrest + ASSUMED.tideRange + ASSUMED.navDepth) * ASSUMED.breakwaterSlope;
  const breakwater = {
    main, spur, half, navHalf,
    crest: ASSUMED.breakwaterCrest, crestWidth: ASSUMED.breakwaterCrestWidth, slope: ASSUMED.breakwaterSlope,
    length: main[main.length - 1].s + spur[spur.length - 1].s,
    entrance: { a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, mid: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, gap, width: gap - 2 * navHalf },
  };

  // Sheltered water: quay line, then the inside edge of both arms.
  const inner = (pts, sign) => pts.map((q) => ({ x: q.x + sign * q.nx * half, z: q.z + sign * q.nz * half })).filter((q) => q.z >= 0);
  const cx = xE / 2;
  const inward = (pts) => {
    const m = pts[Math.floor(pts.length / 2)];
    return (cx - m.x) * m.nx + (zIn * 0.4 - m.z) * m.nz > 0 ? 1 : -1;
  };
  const mi = inner(main, inward(main));
  const si = inner(spur, inward(spur));
  const basin = [{ x: mi[0].x, z: 0 }, ...mi, ...si.reverse(), { x: si[si.length - 1].x, z: 0 }];

  // Land side. People in the middle, work at the east end.
  const mid = (piers[1].x + (piers[2] ? piers[2].x : piers[1].x + 150)) / 2;
  const dX = last.x;
  const rect = (x0, z0, w, d, extra) => ({ x0, z0, x1: x0 + w, z1: z0 + d, cx: x0 + w / 2, cz: z0 + d / 2, w, d, ...extra });
  const promenade = rect(20, -26, dX + 30 - 20, 26, { phase: 1 });
  const clubhouse = rect(mid - 60, -128, 120, 70, { phase: 1, upper: rect(mid - 60, -128, 60, 60, {}), area: 12000 });
  const terrace = rect(mid - 60, -58, 120, 32, { phase: 1 });
  const shop = rect(mid + 72, -108, 50, 50, { phase: 1, area: 2500 });
  const lawn = rect(40, -148, Math.max(90, mid - 60 - 24 - 40), 112, { phase: 2 });
  const stall = { w: 9, d: 18, aisle: 24 };
  const rowsN = [38, 38, 37, 37, 38, 37];
  const parkX = mid - (38 * stall.w) / 2;
  const parkTop = -170;
  const rows = rowsN.map((n, i) => {
    const m = Math.floor(i / 2);
    const z = parkTop - m * (2 * stall.d + stall.aisle) - (i % 2 ? stall.d + stall.aisle : 0);
    return { n, x0: parkX, z0: z - stall.d, z1: z, phase: i < 4 ? 1 : 2, nose: i % 2 ? -1 : 1 };
  });
  const parkBottom = rows[rows.length - 1].z0;
  const parking = rect(parkX - 14, parkBottom - 8, 38 * stall.w + 28, parkTop + 8 - (parkBottom - 8), { stall, rows, phase: 1 });
  const laneX = dX + 104; // forklift lane: from the stack straight to the water
  const stack = rect(parking.x1 + 30, parking.z0 - 8, 132, 130, { phase: 2, bays: 10, tiers: 4, sides: 2, bayWidth: 12, rackDepth: 32, aisle: 66 });
  const lane = rect(laneX - 16, stack.z0, 32, -stack.z0, { phase: 1 });
  const launch = { x: laneX, z: 0, length: 40, phase: 2 };
  const yard = rect(laneX + 26, -210, Math.max(120, xE - 30 - laneX - 26), 184, { phase: 2, bays: 4 });
  const lift = { x: laneX + 62, z: 0, gap: 24, length: 46, phase: 2 };
  const cabins = Array.from({ length: 12 }, (_, i) => rect(-26 + (i % 4) * 29, -196 - Math.floor(i / 4) * 44, 18, 26, { phase: 3 }));
  const road = { main: { x: parking.x0 - 20, z0: parking.z0 - 60, z1: lawn.z0 - 14, w: 24 }, service: { x: laneX, z0: parking.z0 - 60, z1: 0, w: 32 }, back: { z: parking.z0 - 60, x0: parking.x0 - 60, x1: xE } };

  fuel.toTerrace = Math.hypot(fuel.x - terrace.x1, fuel.z0 - terrace.z1);
  fuel.toEntrance = Math.hypot(fuel.x - breakwater.entrance.mid.x, fuel.z1 - breakwater.entrance.mid.z);

  return {
    units: 'ft', factor, piers, berths, fairways, fuel, breakwater, basin,
    basinArea: polygonArea(basin), pierEnd, turning,
    land: { promenade, clubhouse, terrace, shop, lawn, parking, stack, lane, launch, yard, lift, cabins, road },
    bounds: { x0: main.reduce((m, q) => Math.min(m, q.x), 0) - half, x1: xE + half + 20, z0: parking.z0 - 90, z1: Math.max(...main.map((q) => q.z)) + half },
  };
}

/**
 * The widest circle a boat can turn in off each pier end: clear of every berth,
 * pier head, the fuel queue and the rock, with 8 ft of water at low tide.
 * Centred on the line of the pier, so a better spot may exist to either side.
 */
export function turningRoom(L) {
  const boxes = [
    ...L.berths.map((b) => [b.x - b.length / 2, b.x + b.length / 2, b.z - b.width / 2, b.z + b.width / 2]),
    ...L.piers.map((p) => [p.head.x - p.head.length / 2, p.head.x + p.head.length / 2, p.head.z - p.head.width / 2, p.head.z + p.head.width / 2]),
    [L.fuel.x - L.fuel.width / 2 - L.fuel.queueWidth, L.fuel.x + L.fuel.width / 2, L.fuel.z0, L.fuel.z1],
  ];
  const rock = [...L.breakwater.main, ...L.breakwater.spur];
  return L.piers.map((p) => {
    let best = { r: 0, z: p.z1 };
    for (let z = p.z1; z < L.bounds.z1; z += 1) {
      let r = Infinity;
      for (const [x0, x1, z0, z1] of boxes) r = Math.min(r, Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - z, 0, z - z1)));
      for (const q of rock) r = Math.min(r, Math.hypot(q.x - p.x, q.z - z) - L.breakwater.navHalf);
      if (r > best.r) best = { r, z };
    }
    return { pier: p.id, x: p.x, z: best.z, width: 2 * best.r };
  });
}

export const LAYOUT = buildLayout();
export const bandCounts = (berths) => BANDS.map((b) => ({ ...b, n: berths.filter((q) => q.band === b.id).length }));
