// The marine forklift and the dry-stack launch: one continuous sequence from
// the rack to the water, run by update(dt). Marina forklifts have "negative
// lift", so the forks can reach below the quay and set a boat afloat.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR } from './materials.js';
import { DOCK } from '../model/reference.js';
import { Parts, SURF, glide, lerp, place, smooth, span } from './works-kit.js';
import { boards, makeGangway, pile } from './works-fuel.js';
import { TIER_Y } from './works-stack.js';

const YELLOW = '#f2b51d', DARK = '#262c2e', STEEL = '#8b9393';
const MAST_Z = 10.7; // face of the fork carriage ahead of the truck's centre
const TURN_R = 34;
const CARRY = 5; // height of the forks while travelling loaded
const PARK = 1.1;

// Seconds at which each part of the launch starts and ends.
const T = {
  toRack: [0, 2.9], squareUp: [2.7, 4.2], raise: [2.3, 4.6], reach: [4.3, 5.6], take: [5.6, 6.3], backOut: [6.3, 7.6],
  turnOut: [7.5, 9.0], stow: [7.4, 9.8], travel: [8.8, 16.4], lower: [16.5, 19.8], idleOff: [19.9, 26.6], forksUp: [23.0, 24.7], home: [24.2, 28.0],
};
const END = 28;
const STAGES = [
  [0, 'Driving in to your rack'], [4.3, 'Lifting your boat from the rack'], [6.3, 'Backing out into the aisle'], [8.8, 'Carrying your boat to the water'],
  [16.5, 'Lowering past the quay edge'], [19.8, 'Afloat, and idling clear'], [23.4, 'Coming alongside the courtesy float'],
];

function buildTruck(ctx) {
  const seg = ctx.high ? 26 : 14, group = new THREE.Group(); group.name = 'forklift';
  const B = new Parts();
  // chassis, axle, counterweight, engine cover
  B.box(6.4, 2.5, 17, 0, 3.7, -1.2, YELLOW, SURF.gloss, { c: 0.3 });
  B.box(7.6, 2.2, 3.2, 0, 2.7, 6.2, DARK, SURF.paint, { c: 0.2 });
  B.box(7.0, 1.1, 2.2, 0, 2.2, -6.6, DARK, SURF.paint);
  B.box(9.2, 3.4, 3.6, 0, 4.0, -10.4, YELLOW, SURF.gloss, { c: 0.75 });
  B.box(8.4, 1.5, 2.6, 0, 6.2, -10.0, YELLOW, SURF.gloss, { c: 0.5 });
  B.box(7.4, 0.5, 0.2, 0, 3.4, -12.14, DARK, SURF.matt);
  for (let i = 0; i < 6; i++) B.box(0.7, 0.55, 0.06, -3 + i * 1.2, 3.4, -12.27, YELLOW, SURF.paint, { rz: 0.5 });
  for (const s of [-1, 1]) { B.box(0.8, 0.4, 0.12, s * 3.5, 5.2, -12.22, '#d8352a', [0.3, 0, 1.6, 0]); B.box(0.9, 0.35, 0.12, s * 2.4, 5.2, -12.22, '#f3e6c4', [0.3, 0, 1.2, 0]); }
  B.box(6.2, 2.3, 6.4, 0, 6.0, -5.4, YELLOW, SURF.gloss, { c: 0.42 });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) B.box(0.08, 0.18, 4.4, s * 3.13, 5.35 + i * 0.32, -5.5, DARK, SURF.matt);
  B.cyl(0.32, 0.32, 3.4, 2.3, 7.0, -7.2, STEEL, SURF.steel, 12); B.cyl(0.36, 0.36, 0.5, 2.3, 10.3, -7.2, DARK, SURF.matt, 12);
  // mudguards and deck
  for (const s of [-1, 1]) {
    B.box(2.3, 0.22, 4.4, s * 4.9, 5.75, 6.2, DARK, SURF.matt); B.box(2.3, 0.22, 1.9, s * 4.9, 5.15, 9.1 - 0.05, DARK, SURF.matt, { rx: 0.75 }); B.box(2.3, 0.22, 2.4, s * 4.9, 5.0, 3.2, DARK, SURF.matt, { rx: -0.75 });
    B.box(1.9, 0.2, 4.6, s * 4.0, 5.0, -1.2, DARK, SURF.matt);
    for (let i = 0; i < 3; i++) B.box(1.4, 0.14, 0.7, s * 4.35, 1.5 + i * 1.15, -1.0, DARK, SURF.steel);
    B.hose([[s * 3.6, 5.2, 1.6], [s * 3.6, 8.6, 1.7], [s * 3.1, 9.4, 1.6]], 0.07, YELLOW, SURF.paint, 10, 5);
  }
  // cab: high, glazed all round
  const cy = 6.9, ch = 6.0;
  B.box(5.6, 0.5, 6.0, 0, cy - 0.1, 0.4, DARK, SURF.paint);
  B.box(4.7, ch - 0.6, 4.8, 0, cy + ch / 2, 0.4, '#5f787d', SURF.glass);
  for (const s of [-1, 1]) for (const [z, z2] of [[-2.1, -2.1], [2.95, 2.6], [0.4, 0.4]]) B.bar([s * 2.45, cy, z], [s * 2.45, cy + ch - 0.2, z2], 0.26, 0.26, DARK, SURF.paint);
  B.box(5.0, 1.4, 0.1, 0, cy + 0.8, 2.86, YELLOW, SURF.gloss); for (const s of [-1, 1]) B.box(0.1, 1.4, 5.0, s * 2.5, cy + 0.8, 0.4, YELLOW, SURF.gloss);
  B.box(5.5, 0.4, 6.0, 0, cy + ch, 0.3, YELLOW, SURF.gloss, { c: 0.16 });
  for (const s of [-1, 1]) for (const z of [3.1, -2.6]) { B.box(0.7, 0.5, 0.4, s * 2.0, cy + ch + 0.42, z, DARK, SURF.matt); B.box(0.56, 0.36, 0.06, s * 2.0, cy + ch + 0.42, z + Math.sign(z) * 0.22, '#fff3d6', SURF.lamp); }
  // the driver, in hi-vis
  B.box(1.3, 1.7, 0.8, 0, cy + 2.4, -0.4, '#e8a51f', SURF.matt, { c: 0.25 }); B.add(new THREE.SphereGeometry(0.42, 10, 8), '#c99572', SURF.matt, place(0, cy + 3.75, -0.35)); B.cyl(0.47, 0.4, 0.3, 0, cy + 3.95, -0.35, '#f4f1e6', SURF.paint, 10);
  // outer mast, tied back to the chassis
  const mastTop = 25.5;
  for (const s of [-1, 1]) {
    B.ibeam([s * 2.95, 0.9, 9.3], [s * 2.95, mastTop, 9.3], 0.7, 1.05, DARK, SURF.steel, [1, 0, 0]);
    B.rod([s * 2.5, 5, 5.6], [s * 2.8, 10.6, 8.8], 0.2, STEEL, SURF.steel, 8); B.rod([s * 2.4, 4.2, 4.4], [s * 2.62, 7.6, 7.1], 0.32, DARK, SURF.steel, 8);
    B.rod([s * 1.5, 1.4, 8.95], [s * 1.5, 23.5, 8.95], 0.24, '#d5dadb', SURF.steel, 10);
  }
  for (const y of [1.6, 12.5, 24.9]) B.box(6.6, 0.7, 0.4, 0, y, 8.62, DARK, SURF.steel);
  const body = B.mesh(ctx.worksMat, { name: 'forklift-body' });

  const I = new Parts(); // inner mast
  for (const s of [-1, 1]) I.ibeam([s * 2.3, 1.1, 9.5], [s * 2.3, mastTop - 0.4, 9.5], 0.5, 0.9, STEEL, SURF.steel, [1, 0, 0]);
  for (const y of [2.6, 24.6]) I.box(4.6, 0.6, 0.3, 0, y, 9.2, STEEL, SURF.steel);
  for (const s of [-1, 1]) I.add(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 14), DARK, SURF.steel, place(s * 1.2, 24.4, 9.3, 0, 1, 0, Math.PI / 2));
  const inner = I.mesh(ctx.worksMat, { name: 'forklift-inner-mast' });

  const C = new Parts(); // carriage and forks; y = 0 is the top of the forks
  for (const s of [-1, 1]) {
    C.box(0.42, 13.5, 0.55, s * 1.72, 6.4, 10.05, '#59605f', SURF.steel);
    C.box(0.34, 6.2, 0.4, s * 4.3, 2.9, 10.4, YELLOW, SURF.paint);
    C.box(0.86, 6, 0.3, s * 1.5, 2.6, MAST_Z - 0.1, DARK, SURF.rubber); // padded backs
    C.add(prism2(24), DARK, SURF.rubber, place(s * 1.5, 0, MAST_Z)); // forks, tapered to the tip
    C.box(0.72, 0.1, 21, s * 1.5, 0.02, MAST_Z + 11, '#3d4446', SURF.rubber);
  }
  for (const y of [0.1, 3.0, 5.8]) C.box(9, 0.6, 0.45, 0, y, 10.35, YELLOW, SURF.paint, { c: 0.08 });
  const carriage = C.mesh(ctx.worksMat, { name: 'forklift-carriage' });

  const W = new Parts(); // one wheel, axle along x, radius 1
  W.add(new THREE.CylinderGeometry(1, 1, 0.72, seg), '#1b1e1f', SURF.rubber, place(0, 0, 0, 0, 1, 0, Math.PI / 2));
  for (let i = 0; i < 18; i++) { const f = (i / 18) * 6.283; W.box(0.74, 0.09, 0.14, 0, Math.cos(f), Math.sin(f), '#232728', SURF.rubber, { rx: f }); }
  W.add(new THREE.CylinderGeometry(0.52, 0.52, 0.76, 16), YELLOW, SURF.gloss, place(0, 0, 0, 0, 1, 0, Math.PI / 2));
  W.add(new THREE.CylinderGeometry(0.2, 0.2, 0.86, 10), DARK, SURF.steel, place(0, 0, 0, 0, 1, 0, Math.PI / 2));
  for (let i = 0; i < 6; i++) { const f = (i / 6) * 6.283; W.box(0.82, 0.08, 0.08, 0, Math.cos(f) * 0.36, Math.sin(f) * 0.36, DARK, SURF.steel); }
  const wheels = new THREE.InstancedMesh(W.geometry(), ctx.worksMat, 4); wheels.castShadow = true; wheels.frustumCulled = false; wheels.name = 'forklift-wheels';
  group.add(body, inner, carriage, wheels);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s3 = new THREE.Vector3();
  return {
    group,
    /** Fork height above the ground, wheel roll in feet travelled, rear steer in radians. */
    set(fork, roll, steer) {
      carriage.position.y = fork;
      inner.position.y = Math.max(0, fork + 12.4 - mastTop);
      [[-4.9, 6.2, 2.6, 1.9], [4.9, 6.2, 2.6, 1.9], [-4.1, -6.6, 2.1, 1.7], [4.1, -6.6, 2.1, 1.7]].forEach(([x, z, rad, w], i) => {
        e.set(roll / rad, i > 1 ? steer : 0, 0);
        wheels.setMatrixAt(i, m.compose(p.set(x, rad, z), q.setFromEuler(e), s3.set(w / 0.72, rad, rad)));
      });
      wheels.instanceMatrix.needsUpdate = true;
    },
  };
}

/** One fork: full depth at the heel, thin at the tip, top face level at y = 0. */
function prism2(len) {
  const g = new THREE.BoxGeometry(0.78, 0.62, len, 1, 1, 1); g.translate(0, -0.31, len / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > len / 2 && p.getY(i) < -0.3) p.setY(i, -0.2);
  g.computeVertexNormals(); return g;
}

export function buildForklift(ctx, stack, flashes, float2, land2) {
  const { lane, launch } = ctx.layout.land;
  const ground = ctx.quayY + 0.16, zA = stack.cz;
  const truck = buildTruck(ctx);
  truck.group.position.y = ground;
  ctx.land[2].add(truck.group);
  const beacon = flashes.add({ x: 0, y: 0, z: 0, r: 0.34, glow: 13, color: '#ffa31a', period: 0.85, on: 0.16, day: 0.6, parent: ctx.land[2] });

  // Courtesy float: somewhere to tie up while the owner parks.
  const F = { x: launch.x - 21, w: 8, z0: 44, z1: 88 }, deck = DOCK.deckAboveWater;
  float2.box(F.w - 0.4, 2.4, F.z1 - F.z0 - 0.4, F.x, 0.15, (F.z0 + F.z1) / 2, '#b9b5aa', SURF.concrete);
  ctx.float[2].add(boards(ctx, [[F.x - F.w / 2 + 0.3, F.z0 + 0.3, F.x + F.w / 2 - 0.3, F.z1 - 0.3]], deck, 'courtesy-deck'));
  for (const s of [-1, 1]) {
    float2.box(0.4, 0.9, F.z1 - F.z0, F.x + s * (F.w / 2 - 0.2), deck - 0.4, (F.z0 + F.z1) / 2, '#7d5a3a', SURF.timber);
    float2.box(F.w - 0.4, 0.9, 0.4, F.x, deck - 0.4, s < 0 ? F.z0 + 0.2 : F.z1 - 0.2, '#7d5a3a', SURF.timber);
    for (let z = F.z0 + 5; z < F.z1; z += 8.5) float2.cyl(0.4, 0.4, 1.6, F.x + s * (F.w / 2 + 0.36), -0.3, z, '#1f2425', SURF.rubber, 10);
    for (const z of [F.z0 + 9, F.z1 - 9]) { float2.box(0.32, 0.22, 0.62, F.x + s * 3.2, deck + 0.11, z, '#c9cdca', SURF.galv); float2.bar([F.x + s * 3.2, deck + 0.34, z - 0.62], [F.x + s * 3.2, deck + 0.34, z + 0.62], 0.17, 0.14, '#c9cdca', SURF.galv); }
    for (const z of [F.z0 + 4, F.z1 - 4]) ctx.lamp({ x: F.x + s * 3.3, y: deck + 0.7, z, color: COLOR.lampWarm, size: 3, float: true, phase: 2, pool: 3.6, poolY: deck, power: 0.6 });
  }
  for (const z of [F.z0 + 1.6, F.z1 - 6]) { pile(land2, F.x - F.w / 2 - 1.2, z, 9.5, 0.66); float2.box(1.6, 0.3, 1.5, F.x - F.w / 2 - 0.7, deck - 0.1, z, '#3a4346', SURF.steel); }
  const gang = makeGangway(ctx, F.z0 + 5, 4);
  gang.mesh.position.set(F.x, ctx.quayY + 0.3, -0.6);
  ctx.land[2].add(gang.mesh);

  // The truck runs on one line: 0 at the quay stop, up the lane, a quarter
  // turn, then along the aisle. Everything it does on the ground is a place on
  // that line plus, inside the aisle, a turn to face a rack.
  const lx = lane.cx, zStop = -(MAST_Z - 0.9), laneLen = zStop - (zA + TURN_R), arc = (Math.PI / 2) * TURN_R;
  const track = (p) => {
    if (p <= laneLen) return { x: lx, z: zStop - p, h: 0 };
    if (p <= laneLen + arc) { const f = (p - laneLen) / TURN_R; return { x: lx - TURN_R + Math.cos(f) * TURN_R, z: zA + TURN_R - Math.sin(f) * TURN_R, h: f }; }
    return { x: lx - TURN_R - (p - laneLen - arc), z: zA, h: Math.PI / 2 };
  };
  const pAt = (x) => laneLen + arc + (lx - TURN_R - x);
  const pIdle = zStop - (zA + TURN_R + 21); // parked in the lane beside the building
  const idle = track(pIdle);

  // Which boats go out: the near racks, middle tiers, in turn.
  const queue = stack.boats.filter((q) => (q.tier === 1 || q.tier === 2) && q.bay >= 7).sort((a, b) => (a.tier - b.tier) || (b.bay - a.bay) || (a.side - b.side));
  let turn = 0;
  const afloat = []; // boats that have left the float and are heading out
  let run = null, moored = null, last = { stage: 'Ready', progress: 0 };
  const pose = { x: idle.x, z: idle.z, h: idle.h, fork: PARK, roll: 0, steer: 0 };
  const look = new THREE.Vector3(idle.x, ground + 8, idle.z);
  const mo = {};

  const fair = ctx.layout.fairways[ctx.layout.fairways.length - 1], ent = ctx.layout.breakwater.entrance.mid;
  const V = (x, z) => new THREE.Vector3(x, 0, z);

  function start() {
    if (!queue.length) return;
    if (moored) depart(moored);
    moored = null;
    let q = null;
    for (let i = 0; i < queue.length && !q; i++) { const c = queue[(turn + i) % queue.length]; if (!c.out) { q = c; turn = (turn + i + 1) % queue.length; } }
    if (!q) return;
    q.out = true;
    const k = q.kit, bz = zStop + MAST_Z + 1.0 + k.stern; // where it floats off the forks
    const mx = F.x + F.w / 2 + 0.9 + k.beam / 2, mz = (F.z0 + F.z1) / 2 + 2;
    const path = new THREE.CatmullRomCurve3([V(lx, bz), V(lx + 0.4, bz + 13), V(lx - 1.5, bz + 28), V((lx + mx) / 2 - 1, mz - 9), V(mx + 0.3, mz + 0.5), V(mx, mz + 3)], false, 'centripetal');
    run = { q, t: 0, path, bz, moor: { x: mx, z: mz + 3 }, bay: pAt(q.x), dir: q.side < 0 ? 1 : -1 };
  }

  function depart(b) {
    const cx = (fair.x0 + fair.x1) / 2 + 6;
    // Down the fairway east of the last pier, then out on the right-hand side of the entrance.
    b.path = new THREE.CatmullRomCurve3([V(b.x, b.z), V(b.x + 5, b.z + 26), V(cx - 4, b.z + 75), V(cx, fair.z0 + 160), V(cx, fair.z1 - 130), V(cx + 14, fair.z1 - 20), V(ent.x - 62, ent.z + 38), V(ent.x + 60, ent.z + 26), V(ent.x + 185, ent.z + 30), V(ent.x + 430, ent.z + 60), V(ent.x + 1100, ent.z + 420)], false, 'centripetal');
    b.len = b.path.getLength(); b.s = 0; b.v = 0;
    afloat.push(b);
  }

  const p3 = new THREE.Vector3(), t3 = new THREE.Vector3();
  function floatBoat(q, x, z, ry, t, roll = 0) {
    ctx.motion(x, z, t, mo);
    const c = Math.cos(ry), s = Math.sin(ry), along = mo.sx * s + mo.sz * c, across = mo.sx * c - mo.sz * s;
    stack.pose(q, x, ctx.waterY() + mo.y, z, ry, -along * 0.8, across * 0.8 + roll);
  }

  /** The truck and boat at time t of the launch. */
  function drive(s, t) {
    const { q, bay, dir } = run, k = q.kit, seg = (key) => span(T[key][0], T[key][1], s);
    const rackZ = Math.abs(q.z - zA) - k.stern - 1.2; // where the carriage stops at the rack, from the aisle's centre line
    const clear = 7.2; // stand-off while turning, so the bow swings free of the racks
    let p = lerp(pIdle, bay, glide(seg('toRack'), 0.3)), swing = 0, off = 0, fork = PARK;
    const face = TIER_Y[q.tier] + stack.y0 - ground + 0.2; // just under the hull, between the bunks
    swing = smooth(seg('squareUp')) - smooth(seg('turnOut'));
    off = clear * swing;
    const reach = rackZ - MAST_Z + 0.2 + clear;
    off -= reach * (smooth(seg('reach')) - smooth(seg('backOut')));
    fork = lerp(fork, face, smooth(seg('raise')));
    const lifted = 1.35 * smooth(seg('take'));
    fork += lifted;
    fork = lerp(fork, CARRY, smooth(seg('stow')));
    p = lerp(p, 0, glide(seg('travel'), 0.22));
    const wet = ctx.waterY() - k.draft - ground; // fork height at which the boat floats
    fork = lerp(fork, wet - 1.1, smooth(seg('lower')));
    fork = lerp(fork, PARK + 1.5, smooth(seg('forksUp')));
    fork = lerp(fork, PARK, smooth(seg('home')));
    p = lerp(p, pIdle, glide(seg('home'), 0.3));
    const g = track(p);
    const h = g.h + dir * swing * (Math.PI / 2);
    const nx = g.x, nz = g.z + dir * off;
    const roll = (nx - pose.x) * Math.sin(pose.h) + (nz - pose.z) * Math.cos(pose.h);
    pose.roll += roll + Math.abs(h - pose.h) * 3;
    pose.steer = swing > 0.02 && swing < 0.98 ? -dir * 1.1 : p > laneLen - 6 && p < laneLen + arc ? -0.42 : 0;
    Object.assign(pose, { x: nx, z: nz, h, fork });

    // boat
    if (s < T.take[0] + 0.25) { stack.pose(q, q.x, q.y, q.z, q.ry); } else if (s < T.idleOff[0]) {
      const d = MAST_Z + 1.2 + k.stern - 0.2, x = nx + Math.sin(h) * d, z = nz + Math.cos(h) * d;
      const held = ground + fork + k.draft - 0.12;
      const rest = s < T.reach[1] + 1 ? q.y : -99;
      ctx.motion(x, z, t, mo);
      const y = Math.max(held, rest, s > T.lower[0] ? ctx.waterY() + mo.y : -99);
      // a loaded boat rocks a touch as the truck brakes
      stack.pose(q, x, y, z, h, 0, 0);
      run.x = x; run.z = z;
    } else {
      const u = smooth(span(T.idleOff[0], T.idleOff[1], s)) * 0.55 + span(T.idleOff[0], T.idleOff[1], s) * 0.45;
      run.path.getPointAt(u, p3); run.path.getTangentAt(Math.min(0.999, Math.max(0.001, u)), t3);
      const head = Math.atan2(t3.x, t3.z) * Math.sin(Math.min(1, u * 1.02) * Math.PI) ** 0.6; // straight at both ends
      const x0 = run.x, z0 = run.z; // take over exactly where the forks let go
      const blend = smooth(u * 3), x = lerp(run.off?.x ?? x0, p3.x, blend), z = lerp(run.off?.z ?? z0, p3.z, blend);
      if (!run.off) run.off = { x: x0, z: z0 };
      floatBoat(q, x, z, head, t);
      run.bx = x; run.bz2 = z;
    }
  }

  function place3() {
    truck.group.position.set(pose.x, ground, pose.z); truck.group.rotation.y = pose.h;
    truck.set(pose.fork, pose.roll, pose.steer);
    const s = Math.sin(pose.h), c = Math.cos(pose.h);
    flashes.move(beacon, pose.x + -1.7 * c + -2 * s, ground + 14.1, pose.z + 1.7 * s + -2 * c);
  }
  truck.set(PARK, 0, 0); place3(); flashes.power(beacon, 0);

  let seen = null;
  return {
    apply(state) {
      if (seen === null) { seen = state.launch; return; }
      if (state.launch > seen && !run && state.phase >= 2) start(); // bumps while it is running are ignored
      seen = state.launch;
      if (state.phase < 2 && (run || moored || afloat.length)) { // no dry stack in this phase: everything back where it started
        for (const q of [run?.q, moored?.q, ...afloat.map((b) => b.q)]) if (q) { stack.rack(q); q.out = false; }
        run = moored = null; afloat.length = 0;
        Object.assign(pose, { x: idle.x, z: idle.z, h: idle.h, fork: PARK, steer: 0 });
        look.set(idle.x, ground + 8, idle.z);
      }
    },
    update(dt, t) {
      gang.aim(ctx.waterY() + deck + 0.25);
      if (run) {
        // Visitors who prefer no motion see the result, not the journey.
        if (!ctx.state.motion) { drive(T.idleOff[0] - 0.01, t); drive(T.idleOff[1], t); run.t = END; } else run.t += dt;
        drive(Math.min(run.t, END), t);
        last = { progress: Math.min(1, run.t / END), stage: STAGES.reduce((a, [at, s]) => (run.t >= at ? s : a), '') };
        const afloatK = smooth(span(T.lower[1], T.lower[1] + 1.5, run.t)), taken = smooth(span(T.take[0], T.take[1], run.t));
        const fx = pose.x + Math.sin(pose.h) * lerp(4, 14, taken), fz = pose.z + Math.cos(pose.h) * lerp(4, 14, taken);
        look.set(lerp(fx, run.bx ?? fx, afloatK), lerp(ground + Math.max(6, pose.fork * 0.8 + 3), ctx.waterY() + 3, afloatK), lerp(fz, run.bz2 ?? fz, afloatK));
        if (run.t >= END) { moored = { q: run.q, x: run.moor.x, z: run.moor.z }; run = null; last = { progress: 1, stage: 'Ready at the courtesy float' }; }
      }
      flashes.power(beacon, run ? 1 : 0);
      place3();
      if (moored) floatBoat(moored.q, moored.x, moored.z, 0, t, Math.sin(t * 0.8) * 0.01);
      for (let i = afloat.length - 1; i >= 0; i--) { // off for the day; back on the rack once out of sight
        const b = afloat[i], go = ctx.state.motion ? dt : 1e3;
        b.v += (((b.s > b.len * 0.45 ? 24 : 11) - b.v) * Math.min(1, go * 0.35));
        b.s += b.v * go;
        if (b.s >= b.len || !ctx.land[2].visible) { stack.rack(b.q); b.q.out = false; afloat.splice(i, 1); continue; }
        const u = b.s / b.len; b.path.getPointAt(u, p3); b.path.getTangentAt(Math.max(0.002, u), t3);
        floatBoat(b.q, p3.x, p3.z, Math.atan2(t3.x, t3.z) * Math.min(1, b.s / 12), t);
      }
    },
    launchState: () => ({ running: !!run, progress: run ? last.progress : moored ? 1 : 0, stage: run || moored ? last.stage : 'Ready' }),
    /** World position worth watching: the truck, then the boat once it is afloat. */
    focus: () => look.clone(),
    parked: [idle.x - 5.5, idle.z - 12.5, idle.x + 5.5, idle.z + 35, 2],
  };
}
