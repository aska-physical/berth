// At the wheel. Bring a boat in from the sea to a guest berth. The point is to
// feel how wide a lane really is, so the clear water on each side is measured
// from the same layout the checker reads. The handling is simple but honest:
// a boat has momentum, turns about a point ahead of its middle, swings its stern
// wide, and slides a little when it does.

import { sampleCurve } from '../model/layout.js';
import { inPolygon } from '../model/measure.js';
import { BAND, DOCK } from '../model/reference.js';
import { boatGeometry } from '../scene/boatkit.js';
import { clamp, damp, lerp, smooth, turn, glide } from './orbit.js';

const KN = 1.688; // ft/s in a knot
const LIMIT = 5; // knots inside the breakwater
const FAR = 300; // clear water is reported up to this many feet
const CRUISE = 0.5; // where the lever sits at 5 knots
const deg = (r) => ((Math.round((r * 180) / Math.PI) % 360) + 360) % 360;
const PINK = '#ff69ae', BUFF = '#f7e3a0';

export function createHelm(rig) {
  const { THREE, scene, layout, state, live, ctx } = rig.world;
  const { breakwater } = layout, E = breakwater.entrance;
  const boats = () => rig.world.modules.boats || {};
  const pier = Object.fromEntries(layout.piers.map((p) => [p.id, p]));

  // The way in: across the gap, from the open side towards the basin
  const gx = E.b.x - E.a.x, gz = E.b.z - E.a.z, gl = Math.hypot(gx, gz);
  let ix = -gz / gl, iz = gx / gl;
  if (!inPolygon(layout.basin, E.mid.x + ix * 60, E.mid.z + iz * 60)) { ix = -ix; iz = -iz; }

  const root = new THREE.Group(); root.name = 'helm'; root.visible = false; scene.add(root);
  const guide = new THREE.Group(); root.add(guide);

  const s = { x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0, lever: 0, wheel: 0 };
  let run = null, solids = [], solidsAge = 9, hidden = [], hull = null, length = 40, beam = 13;
  let zoom = 1, swing = { yaw: 0, tilt: 0, idle: 9 }, cam = { h: 0, high: 0 }, view = 'chase', accel = 0;
  const out = { port: FAR, starboard: FAR, gap: FAR };
  let nextClear = 0;

  // ── What you can hit ────────────────────────────────────────────
  const info = (id) => { try { return boats().berthInfo?.(id) || null; } catch { return null; } };
  const taken = (b) => { const i = info(b.id); return !!i?.occupied && b.phase <= state.phase; };
  function survey() {
    solids = [];
    const add = (what, x0, z0, x1, z1) => solids.push({ what, x0, x1, z0, z1 });
    for (const p of layout.piers) {
      if (p.phase > state.phase) continue;
      add('pier', p.x - p.half, p.z0, p.x + p.half, p.z1 + 1);
      add('pier', p.x - DOCK.tHeadLength / 2, p.z1, p.x + DOCK.tHeadLength / 2, p.z1 + DOCK.tHead);
      add('gangway', p.x - 3, 0, p.x + 3, p.z0);
      for (const f of p.fingers) { if (f.flex && live.fingersOut > 0.5) continue; const d = f.side === 'W' ? -1 : 1, a = p.x + d * p.half, b = a + d * f.length; add('finger', Math.min(a, b), f.z - f.width / 2, Math.max(a, b), f.z + f.width / 2); }
    }
    for (const b of layout.berths) {
      if (!taken(b)) continue;
      const i = info(b.id), l = Math.min(i.length || b.length * 0.92, b.length + 4), w = Math.min(i.beam || l * 0.33, b.width - 1);
      add('boat', b.x - l / 2, b.z - w / 2, b.x + l / 2, b.z + w / 2); // berthed boats all lie along x, end ties too
    }
    const u = layout.fuel;
    add('fuel dock', u.x - u.width / 2, 0, u.x + u.width / 2, u.z1);
    add('quay', layout.bounds.x0 - 400, -400, layout.bounds.x1 + 400, 0);
  }
  /** The boat that comes and goes on its own round is in the way too. */
  const mover = { what: 'other boat', x0: 0, x1: 0, z0: 0, z1: 0 }, seen = {};
  function meet() {
    const m = boats().routes?.motor; if (!m || live.k[0] < 0.97) return;
    if (!solids.includes(mover)) solids.push(mover);
    const q = m.at(rig.world.time, seen), sn = Math.abs(Math.sin(q.yaw)), cs = Math.abs(Math.cos(q.yaw)), hx = sn * 15 + cs * 5, hz = cs * 15 + sn * 5;
    Object.assign(mover, { x0: q.x - hx, x1: q.x + hx, z0: q.z - hz, z1: q.z + hz });
    const d = Math.hypot(q.x - s.x, q.z - s.z), ahead = (q.x - s.x) * Math.sin(s.h) - (q.z - s.z) * Math.cos(s.h);
    run.passing = d < (run.passing ? 150 : 115) && ahead > -30;
  }
  const arms = [breakwater.main, breakwater.spur].map((pts) => pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1));
  /** Half the breakwater's width where a hull would touch: wider at low water. */
  const bank = () => breakwater.crestWidth / 2 + (breakwater.crest - rig.world.waterY()) * breakwater.slope;
  function toArm(x, z, res) {
    let best = 1e9;
    for (const a of arms) for (let i = 0; i < a.length - 1; i++) {
      const p = a[i], q = a[i + 1], bx = q.x - p.x, bz = q.z - p.z;
      const t = clamp(((x - p.x) * bx + (z - p.z) * bz) / (bx * bx + bz * bz), 0, 1);
      const dx = x - p.x - bx * t, dz = z - p.z - bz * t, d = Math.hypot(dx, dz);
      if (d < best) { best = d; if (res) { res.nx = dx / (d || 1); res.nz = dz / (d || 1); } }
    }
    return best;
  }

  // Hull outline in plan: [to starboard, ahead], as shares of half beam and half length
  const PLAN = [[0, 1], [0.55, 0.74], [0.9, 0.36], [1, 0], [0.96, -1], [-0.96, -1], [-1, 0], [-0.9, 0.36], [-0.55, 0.74]];
  const poly = PLAN.map(() => ({ x: 0, z: 0 }));
  const edge = []; // finer points round the hull, for the curved breakwater and for clearances
  for (let i = 0; i < PLAN.length; i++) { const a = PLAN[i], b = PLAN[(i + 1) % PLAN.length], n = Math.max(1, Math.round(Math.hypot((b[0] - a[0]) * 0.33, b[1] - a[1]) * 5)); for (let k = 0; k < n; k++) edge.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); }
  const at = (a, f, o = {}) => { const sn = Math.sin(s.h), cs = Math.cos(s.h), r = (a * beam) / 2, l = (f * length) / 2; o.x = s.x + sn * l + cs * r; o.z = s.z - cs * l + sn * r; return o; };

  /** Overlap of the hull with a box, as the shortest push that clears it. */
  function overlap(b) {
    let depth = 1e9, nx = 0, nz = 0;
    const test = (ax, az) => {
      let a0 = 1e9, a1 = -1e9;
      for (const p of poly) { const d = p.x * ax + p.z * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      const c = ((b.x0 + b.x1) / 2) * ax + ((b.z0 + b.z1) / 2) * az, h = (Math.abs(ax) * (b.x1 - b.x0) + Math.abs(az) * (b.z1 - b.z0)) / 2;
      const lo = c + h - a0, hi = a1 - (c - h); // push along +axis, or along −axis
      if (lo <= 0 || hi <= 0) return false;
      if (Math.min(lo, hi) < depth) { depth = Math.min(lo, hi); const k = lo < hi ? 1 : -1; nx = ax * k; nz = az * k; }
      return true;
    };
    if (!test(1, 0) || !test(0, 1)) return null;
    for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], ex = q.x - p.x, ez = q.z - p.z, l = Math.hypot(ex, ez); if (!test(-ez / l, ex / l)) return null; }
    return { depth, nx, nz };
  }
  function bump(nx, nz, depth, what, px, pz) {
    s.x += nx * depth; s.z += nz * depth;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      const hit = -vn;
      s.vx -= nx * vn * 1.18; s.vz -= nz * vn * 1.18; // stop the part going in, with a small bounce off the fender
      const drag = Math.max(0.72, 1 - hit * 0.05); s.vx *= drag; s.vz *= drag;
      // (a knock from the boat on its own round is not the visitor's fault)
      s.r += clamp(((px - s.x) * nz - (pz - s.z) * nx) * hit * 0.0045 * (40 / length), -0.12, 0.12);
      if (hit > 0.35 && run.quiet <= 0 && !run.done && what !== mover.what) { run.touches++; run.quiet = 1.6; run.lastTouch = what; rig.emit('helm', { state: 'touch', what, knots: +(hit / KN).toFixed(1), touches: run.touches }); }
    }
    run.quiet = Math.max(run.quiet, 0.5);
    if (!run.against) run.what = what; run.against = 0.3;
  }
  function collide() {
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      PLAN.forEach(([a, f], i) => at(a, f, poly[i]));
      const reach = length / 2 + 4;
      for (const b of solids) {
        if (s.x + reach < b.x0 || s.x - reach > b.x1 || s.z + reach < b.z0 || s.z - reach > b.z1) continue;
        const o = overlap(b); if (!o) continue;
        any = true;
        bump(o.nx, o.nz, o.depth + 0.01, b.what, clamp(s.x, b.x0, b.x1), clamp(s.z, b.z0, b.z1));
        PLAN.forEach(([a, f], i) => at(a, f, poly[i]));
      }
      const w = bank(), n = {}, p = {};
      let worst = 0, wn = null;
      for (const [a, f] of edge) { at(a, f, p); const d = w - toArm(p.x, p.z, n); if (d > worst) { worst = d; wn = { ...n, x: p.x, z: p.z }; } }
      if (wn) { any = true; bump(wn.nx, wn.nz, worst + 0.01, 'breakwater', wn.x, wn.z); }
      if (!any) break;
    }
  }

  // ── Clear water each side ───────────────────────────────────────
  function cast(px, pz, dx, dz, w) {
    let best = FAR;
    for (const b of solids) {
      let t0 = 0, t1 = best;
      for (const [o, d, lo, hi] of [[px, dx, b.x0, b.x1], [pz, dz, b.z0, b.z1]]) {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t1 = -1; break; } continue; }
        const a = (lo - o) / d, c = (hi - o) / d;
        t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
      }
      if (t1 >= t0 && t0 < best) best = t0;
    }
    for (let t = 0, i = 0; t < best && i < 24; i++) { const d = toArm(px + dx * t, pz + dz * t) - w; if (d < 0.4) { best = t; break; } t += Math.max(d, 0.5); }
    return best;
  }
  function measure() {
    const sn = Math.sin(s.h), cs = Math.cos(s.h), w = bank(), p = {};
    for (const side of [1, -1]) {
      let d = FAR;
      for (const f of [-1, -0.7, -0.35, 0, 0.3, 0.55, 0.75, 0.9]) {
        const a = f > 0.36 ? lerp(0.9, 0.2, (f - 0.36) / 0.64) : f > 0 ? lerp(1, 0.9, f / 0.36) : 1;
        at(a * side, f, p); d = Math.min(d, cast(p.x, p.z, cs * side, sn * side, w));
      }
      out[side > 0 ? 'starboard' : 'port'] = d;
    }
    let g = FAR; const n = {};
    for (const [a, f] of edge) {
      at(a, f, p);
      g = Math.min(g, toArm(p.x, p.z, n) - w);
      for (const b of solids) if (b !== mover) g = Math.min(g, Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.z0 - p.z, 0, p.z - b.z1)));
    }
    out.gap = Math.max(0, g);
  }
  /** The lane the boat is in, once both its sides are built. */
  function laneAt(x, z) {
    for (const f of layout.fairways) {
      if (x < f.x0 - 2 || x > f.x1 + 2 || z < f.z0 || z > f.z1) continue;
      if (f.between.some((id) => id && pier[id].phase > state.phase)) return null;
      if (!f.between.some((id) => id && pier[id].z1 > z - 20)) return null;
      return f;
    }
    return null;
  }

  // ── The berth and the way to it ─────────────────────────────────
  function choose() {
    const guests = layout.berths.filter((b) => b.guest);
    // With only Piers A and B built, the lane to feel is the one between them
    const side = state.phase >= 2 ? 'E' : 'W';
    const mine = guests.filter((b) => b.side === side);
    const slots = [];
    for (const b of mine) { const k = Math.floor(b.order / 2); (slots[k] = slots[k] || []).push(b); }
    const wide = slots.filter((q) => q.length === 2 && q[0].width >= 16);
    const pool = length > 32 ? wide : slots;
    const slot = pool[Math.min(1, pool.length - 1)].sort((a, b) => a.z - b.z);
    const both = length > slot[1].length + 4; // too long for one berth: it takes two
    const b = slot[1];
    return {
      ids: both ? slot.map((q) => q.id) : [b.id], id: b.id, clear: slot.map((q) => q.id), both,
      x: b.x, z: both ? (slot[0].z + slot[1].z) / 2 : b.z, width: both ? slot[0].width + slot[1].width : b.width, length: b.length, dir: b.dir,
      lane: layout.fairways.find((f) => f.id === (side === 'E' ? 'B–C' : 'A–B')),
      // nose against the walk with a step to spare; a long boat hangs out into the lane
      parkX: pier.B.x + b.dir * (pier.B.half + 2.5 + length / 2),
    };
  }
  function lay(berth) {
    const lx = (berth.lane.x0 + berth.lane.x1) / 2, D = pier.D, open = layout.pierEnd + BAND.s60.width + layout.turning * 0.5;
    const start = begin();
    const top = Math.max(...berth.lane.between.map((id) => pier[id]).filter((p) => p && p.phase <= state.phase).map((p) => p.z1)) + 26;
    const R = clamp(length * 0.62, 20, 30), side = -berth.dir; // the berth is to the west of a B–C lane
    const ctrl = [
      { x: start.x, z: start.z },
      { x: E.mid.x - ix * 90, z: E.mid.z - iz * 90 }, { x: E.mid.x, z: E.mid.z }, { x: E.mid.x + ix * 80, z: E.mid.z + iz * 80 },
      { x: (E.mid.x + ix * 80 + D.x) / 2 + 20, z: lerp(E.mid.z + iz * 80, open, 0.72) },
      { x: D.x, z: open + 4 }, { x: lerp(D.x, lx, 0.5), z: open - 6 }, { x: lerp(D.x, lx, 0.8), z: open - 30 },
      { x: lx + 8, z: top + 26 }, { x: lx, z: top - 40 }, { x: lx, z: lerp(top - 40, berth.z, 0.5) }, { x: lx, z: berth.z + R + 34 }, { x: lx, z: berth.z + R },
      { x: lx + side * R * 0.3, z: berth.z + R * 0.3 }, { x: lx + side * R, z: berth.z }, { x: berth.parkX, z: berth.z },
    ];
    const pts = sampleCurve(ctrl, 6);
    // even spacing, so the marks on the water keep one rhythm
    const even = []; let next = 0;
    for (let i = 1; i < pts.length; i++) while (next <= pts[i].s) { const a = pts[i - 1], b = pts[i], k = (next - a.s) / Math.max(1e-6, b.s - a.s); even.push({ x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), h: Math.atan2(b.x - a.x, -(b.z - a.z)) }); next += 13; }
    return { pts: even, step: 13, laneFrom: even.findIndex((p) => p.x < lx + 14 && p.z < top - 10), gate: even.reduce((m, p, i) => (Math.hypot(p.x - E.mid.x, p.z - E.mid.z) < Math.hypot(even[m].x - E.mid.x, even[m].z - E.mid.z) ? i : m), 0) };
  }
  function begin() { // between the two pairs of buoys, where the channel bends out to sea
    const f = Math.atan2(-iz, -ix) + 0.3 * Math.sign(-ix), d = 205;
    return { x: E.mid.x + Math.cos(f) * d, z: E.mid.z + Math.sin(f) * d };
  }

  // ── What is drawn ───────────────────────────────────────────────
  const glow = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
  let marks = null, frameBox = null, arrow = null, tag = null;
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), pink = new THREE.Color(PINK);
  /** The boats module makes the boat, floats it and lays its wake. A plain hull stands in if it cannot. */
  function buildHull() {
    if (hull) { hull.clearWake?.(); hull.dispose?.(); hull.removeFromParent(); hull = null; }
    const o = { type: length > 41 ? 'flybridge' : 'express', length, accent: '#a63b32' };
    try { hull = boats().makeBoat?.(o) || null; } catch { hull = null; }
    if (!hull) { const g = boatGeometry(o.type, { ...o, detail: 'high' }); hull = new THREE.Mesh(g.geometry, ctx.mats.gloss); hull.castShadow = hull.receiveShadow = true; hull.userData.beam = g.beam; hull.userData.plain = true; }
    hull.rotation.order = 'YXZ'; root.add(hull);
    beam = hull.userData.beam || length * 0.32;
  }
  function chevron() {
    const g = new THREE.Shape(); // points along −z once laid flat
    g.moveTo(0, 3.6); g.lineTo(2.7, -0.4); g.lineTo(2.7, -2.9); g.lineTo(0, 1.1); g.lineTo(-2.7, -2.9); g.lineTo(-2.7, -0.4); g.closePath();
    return new THREE.ShapeGeometry(g).rotateX(-Math.PI / 2);
  }
  function buildGuide() {
    guide.clear();
    marks = new THREE.InstancedMesh(chevron(), glow('#ffffff', 0.95), run.track.pts.length);
    marks.frustumCulled = false; marks.renderOrder = 18;
    run.track.pts.forEach((_, i) => marks.setColorAt(i, pink));
    const w = run.berth.width - 2, l = Math.max(run.berth.length, length) + 2, t = 1.3, sh = new THREE.Shape();
    sh.moveTo(-l / 2, -w / 2); sh.lineTo(l / 2, -w / 2); sh.lineTo(l / 2, w / 2); sh.lineTo(-l / 2, w / 2); sh.closePath();
    const hole = new THREE.Path(); hole.moveTo(-l / 2 + t, -w / 2 + t); hole.lineTo(-l / 2 + t, w / 2 - t); hole.lineTo(l / 2 - t, w / 2 - t); hole.lineTo(l / 2 - t, -w / 2 + t); hole.closePath(); sh.holes.push(hole);
    frameBox = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), glow(BUFF, 0.95)); frameBox.position.set(run.berth.parkX, 0, run.berth.z); frameBox.renderOrder = 19; frameBox.visible = run.berth.both || !boats().highlight; // one berth: the boats module rings it
    arrow = new THREE.Mesh(new THREE.ConeGeometry(3.6, 7.5, 4).rotateX(Math.PI).rotateY(Math.PI / 4), glow(BUFF, 1)); arrow.material.depthWrite = true; arrow.renderOrder = 19; arrow.position.set(run.berth.parkX, 30, run.berth.z);
    tag = sign(run.berth.both ? `Berths ${run.berth.ids.join(' and ')}` : `Berth ${run.berth.id}`);
    for (const o of [marks, frameBox, arrow, tag]) { o.userData.noReflect = true; guide.add(o); }
  }
  function sign(text) {
    const c = document.createElement('canvas'), d = c.getContext('2d'), font = '760 54px Archivo, Arial, sans-serif';
    d.font = font; c.width = Math.ceil(d.measureText(text).width + 56); c.height = 92;
    d.fillStyle = BUFF; d.beginPath(); d.roundRect(0, 0, c.width, c.height, 10); d.fill();
    d.font = font; d.fillStyle = '#0b2226'; d.textBaseline = 'middle'; d.fillText(text, 28, 49);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    o.userData.r = c.width / c.height; o.renderOrder = 40; o.center.set(0.5, 0); return o;
  }
  function drawGuide(t) {
    const y = rig.world.waterY(), pts = run.track.pts, beat = state.motion ? t : 0;
    pts.forEach((p, i) => {
      const gone = i < run.near + 1 || run.done;
      const far = clamp((i - run.near) / 3, 0, 1);
      const wave = 0.5 + 0.5 * Math.sin(i * 0.55 - beat * 3.4), k = gone ? 0 : far * (state.motion ? 0.88 + 0.2 * wave : 1);
      marks.setMatrixAt(i, m4.compose(v3.set(p.x, y + ctx.wave(p.x, p.z, t) + 0.3, p.z), qt.setFromAxisAngle(up, -p.h), sc.setScalar(k)));
      marks.setColorAt(i, col.copy(pink).multiplyScalar(0.72 + 0.5 * wave));
    });
    marks.instanceMatrix.needsUpdate = marks.instanceColor.needsUpdate = true;
    const pulse = state.motion ? 0.5 + 0.5 * Math.sin(t * 3) : 0.7;
    frameBox.position.y = y + 0.35; frameBox.material.opacity = run.done ? 0 : 0.55 + 0.45 * pulse;
    const dist = Math.hypot(rig.world.camera.position.x - run.berth.x, rig.world.camera.position.z - run.berth.z);
    const big = clamp(dist / 260, 0.75, 2.6);
    arrow.scale.setScalar(big); arrow.position.y = y + 20 + 7 * big + pulse * 3; arrow.rotation.y = state.motion ? t * 0.8 : 0; arrow.visible = tag.visible = !run.done;
    tag.position.set(run.berth.parkX, arrow.position.y + 6 * big, run.berth.z); tag.scale.set(9 * big * tag.userData.r, 9 * big, 1);
  }

  // ── A run ───────────────────────────────────────────────────────
  /** Keep the berth and its neighbour empty while you come in, then give them back. */
  function vacate(ids) {
    const fleet = boats().fleet || [];
    for (const [b, was] of hidden) b.at = was;
    hidden = [];
    for (const b of fleet) if (ids.includes(b.berth?.id) && 'at' in b) { hidden.push([b, b.at]); b.at = Infinity; }
  }
  const ring = (id) => { try { boats().highlight?.(id); } catch { /* older boats module: the marker still shows the berth */ } };
  function restart(len = length) {
    len = [30, 40, 60].includes(+len) ? +len : clamp(+len || 40, 24, 64);
    vacate([]);
    if (len !== length || !hull) { length = len; buildHull(); }
    const berth = choose(), b0 = begin();
    vacate(berth.clear); ring(berth.id); hull.clearWake?.();
    run = { berth, track: lay(berth), phase: state.phase, near: 0, t: 0, going: false, touches: 0, tight: FAR, quiet: 0, against: 0, inside: false, done: null, hold: 0, stuck: 0 };
    const p1 = run.track.pts[3];
    Object.assign(s, { x: b0.x, z: b0.z, h: Math.atan2(p1.x - b0.x, -(p1.z - b0.z)), vx: 0, vz: 0, r: 0, lever: 0, wheel: 0 });
    rig.lever.on = false; rig.lever.value = 0;
    Object.assign(cam, { h: s.h, high: 0 }); swing.yaw = swing.tilt = 0; swing.idle = 9;
    survey(); solidsAge = 0; buildGuide(); measure();
    root.visible = guide.visible = true;
  }

  const tell = (word) => rig.emit('helm', { state: word, length, berth: run.berth.id, berths: run.berth.ids });
  /** True while the lane on the marks is still the one to use. It changes when Pier C comes or goes. */
  const sameLane = () => choose().lane.id === run.berth.lane.id;
  /** Back from a look round: the boat has waited in neutral where it was left, and the clock with it. */
  function resume() {
    Object.assign(s, { vx: 0, vz: 0, r: 0, lever: 0, wheel: 0 }); run.going = false;
    vacate(run.berth.clear); ring(run.berth.id);
    survey(); solidsAge = 0; measure();
    root.visible = guide.visible = true;
  }

  function physics(dt) {
    const k = rig.keys, touch = rig.lever;
    // lever: W and S push and pull it, and it stays where you leave it
    const push = clamp(k.axis('KeyS', 'KeyW') + k.axis('ArrowDown', 'ArrowUp'), -1, 1);
    if (push) {
      const was = s.lever;
      let next = s.lever + push * dt * (Math.abs(s.lever) > 0.02 && Math.sign(push) !== Math.sign(s.lever) ? 1.5 : 0.75);
      if (was * next < 0 || (was !== 0 && Math.abs(next) < 0.012)) { next = 0; run.notch = 0.28; } // a click at neutral
      if (was === 0 && (run.notch = (run.notch || 0) - dt) > 0) next = 0;
      // inside the breakwater the lever stops at 5 knots; Shift pushes past it
      if (run.inside && push > 0 && !k.fast && was <= CRUISE + 1e-3) next = Math.min(next, CRUISE);
      s.lever = clamp(next, -1, 1);
    } else run.notch = 0;
    if (k.has('Space') || k.has('KeyX')) s.lever = damp(s.lever, 0, 14, dt), Math.abs(s.lever) < 0.03 && (s.lever = 0);
    if (touch.on) s.lever = touch.value;
    const steer = clamp(k.axis('KeyA', 'KeyD') + k.axis('ArrowLeft', 'ArrowRight'), -1, 1);
    const wheelTo = rig.wheel.on ? rig.wheel.value : steer;
    s.wheel += clamp(wheelTo - s.wheel, -dt * (wheelTo ? 2.6 : 3.4), dt * (wheelTo ? 2.6 : 3.4));

    const sn = Math.sin(s.h), cs = Math.cos(s.h);
    let u = s.vx * sn - s.vz * cs, v = s.vx * cs + s.vz * sn;
    const L = length, lv = s.lever;
    const want = lv >= 0 ? (lv <= CRUISE ? (lv / CRUISE) * LIMIT * KN : lerp(LIMIT * KN, 10 * KN, (lv - CRUISE) / (1 - CRUISE))) : lv * 3.6 * KN;
    const heavy = 1.5 + L / 24, against = want * u < 0 || (want === 0 ? false : Math.abs(want) < Math.abs(u));
    const tau = want === 0 ? heavy * 1.55 : against ? heavy * 0.62 : heavy;
    const du = (want - u) / tau; accel = damp(accel, du, 4, dt); u += du * dt;

    // Turning: rudder needs way on; at a crawl the bow thruster does it
    const pace = Math.abs(u);
    const thrust = 0.2 * Math.pow(38 / L, 0.7) * (1 - smooth(4, 10, pace));
    const rudder = pace / (L * 1.45);
    s.r += (s.wheel * (thrust + rudder) - s.r) * (1 - Math.exp(-dt / (0.28 + L / 105)));
    // It pivots about a point ahead of the middle, so the stern swings out
    const ahead = 0.27 * L * clamp(u / 3 + 0.35, -0.6, 1);
    v += (-s.r * ahead - v) * (1 - Math.exp(-dt / (0.5 + L / 90)));
    s.h += s.r * dt;
    const s2 = Math.sin(s.h), c2 = Math.cos(s.h); // the hull has turned, the water has not: that is the slide
    const a = 0.45; const hx = lerp(sn, s2, a), hz = lerp(cs, c2, a);
    s.vx = hx * u + hz * v; s.vz = -hz * u + hx * v;
    // wind on the topsides, less of it behind the breakwater
    const open = clamp(rig.world.shelter.at(s.x, s.z), 0.12, 1), wind = (0.1 + 2.1 * live.storm) * (0.3 + 0.7 * open);
    s.x += (s.vx - 0.3 * wind) * dt; s.z += (s.vz - 0.95 * wind) * dt;
    collide();
  }

  /** In the berth: crew take the lines. Ease the boat square and centred while it is slow. */
  function lines(dt) {
    const b = run.berth, dx = s.x - b.parkX, dz = s.z - b.z;
    const square = b.dir > 0 ? -Math.PI / 2 : Math.PI / 2; // bow in, towards the pier
    let off = turn(s.h, square); const astern = Math.abs(off) > Math.PI / 2; if (astern) off = turn(s.h, square + Math.PI);
    const room = Math.max(4, b.width / 2 - beam / 2 + 1.5);
    const sp = Math.hypot(s.vx, s.vz);
    run.in = Math.abs(dx) < Math.max(5, length * 0.13) && Math.abs(dz) < room + 1.5 && Math.abs(off) < 0.27;
    run.nearIn = Math.abs(dx) < length * 0.75 && Math.abs(dz) < room + 5 && Math.abs(off) < 0.5;
    if (run.nearIn && sp < 3.2 && !run.against) { const g = 1 - Math.exp(-dt * 0.5); s.h += off * g; s.z += (b.z - s.z) * g * 0.8; }
    if (run.in && sp < 0.95 && Math.abs(s.lever) < 0.3) run.hold += dt; else run.hold = 0;
    if (run.hold > 0.45) {
      run.done = { t: 0, x: s.x, z: s.z, h: s.h, toX: b.parkX, toZ: b.z, toH: s.h + off };
      s.vx = s.vz = s.r = 0; s.lever = s.wheel = 0;
      const lane = b.lane.width, left = lane - Math.max(0, length + 2.5 - b.length);
      run.result = { berth: b.id, berths: b.ids, length, time: Math.round(run.t), touches: run.touches, tightest: +run.tight.toFixed(1), clearance: +run.tight.toFixed(1), overhang: Math.max(0, Math.round(length + 2.5 - b.length)), laneLeft: Math.round(left), lane: { id: b.lane.id, width: lane, ratio: +(lane / length).toFixed(2) }, astern };
      rig.emit('helm', { state: 'berthed', ...run.result });
    }
  }

  function track() {
    const pts = run.track.pts;
    let best = run.near, bd = 1e9;
    for (let i = Math.max(0, run.near - 3); i < Math.min(pts.length, run.near + 14); i++) { const d = Math.hypot(pts[i].x - s.x, pts[i].z - s.z); if (d < bd) { bd = d; best = i; } }
    if (bd > 90) pts.forEach((p, i) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd - 30) { bd = d; best = i; } });
    run.near = best; run.off = bd;
  }

  const say = (key, touch) => (rig.touch ? touch : key);
  function hint() {
    if (!run) return '';
    if (run.done) return `You are in berth ${run.berth.id}.`;
    const pts = run.track.pts, i = run.near, u = s.vx * Math.sin(s.h) - s.vz * Math.cos(s.h), kn = Math.hypot(s.vx, s.vz) / KN;
    const aim = pts[Math.min(pts.length - 1, i + 5)], err = turn(s.h, Math.atan2(aim.x - s.x, -(aim.z - s.z)));
    const side = err > 0 ? 'right' : 'left', b = run.berth, hand = b.dir > 0 ? 'left' : 'right';
    const name = b.both ? `Berths ${b.ids.join(' and ')}` : `Berth ${b.id}`;
    const left = (pts.length - 1 - i) * run.track.step;
    if (run.stuck > 1.6) return `You are against the ${run.what}. ${say('Back off with S, or press R to start again.', 'Pull the lever back, or start again.')}`;
    if (!run.going && i) return say('Hold W to carry on.', 'Push the lever up to carry on.');
    if (!run.going) return say('Hold W to go ahead. Aim for the gap.', 'Push the lever up. Aim for the gap.');
    if (run.nearIn) {
      const togo = (s.x - b.parkX) * b.dir; // feet still to run into the berth
      if (kn > 0.6 && togo < 5 + kn * kn * 4.5) return say('Stop now. Hold S to slow down, then press X for neutral.', 'Stop now. Pull the lever back, then to the middle.');
      if (run.in) return 'Hold still. The crew have your lines.';
      return togo > 3 ? `Gently in. About ${Math.max(5, Math.round(togo / 5) * 5)} ft to go.` : 'Back out a little.';
    }
    if (run.passing && !run.lane) return 'Another boat is passing. Give it room.';
    if (run.inside && kn > LIMIT + 0.4) return say('Slow down. The limit inside is 5 knots. Hold S.', 'Slow down. The limit inside is 5 knots.');
    if (!run.inside && run.off > 130) {
      const way = turn(s.h, Math.atan2(E.mid.x - ix * 90 - s.x, -(E.mid.z - iz * 90 - s.z)));
      return `The way in is ${Math.abs(way) > 2.3 ? 'behind you' : Math.abs(way) < 0.4 ? 'ahead' : way > 0 ? 'on your right' : 'on your left'}. ${say('Or press R to start again.', 'Or start again.')}`;
    }
    if (!run.inside) {
      if (Math.abs(err) > 0.4) return `Turn ${side}, towards the gap.`;
      return (run.track.gate - i) * run.track.step > 110 ? 'Follow the pink marks between the two lights.' : 'Red light on your left, green on your right. Go between them.';
    }
    if (run.off > 55 && left > 120) return 'Come back to the pink marks.';
    if (i < run.track.laneFrom - 16) return Math.abs(err) > 0.5 ? `Turn ${side} and follow the pink marks.` : `${state.phase >= pier.D.phase ? 'Go round the end of Pier D and' : 'Go'} past the pier ends.`;
    if (i < run.track.laneFrom) return `Turn right, into the lane between Piers ${b.lane.between.join(' and ')}.`;
    if (left > 170) return Math.abs(err) > 0.35 ? `Turn ${side}. Stay in the middle of the lane.` : `Stay in the middle. ${name} ${b.both ? 'are' : 'is'} on your ${hand}, about ${Math.max(100, Math.round((left - 60) / 100) * 100)} ft ahead.`;
    const square = b.dir > 0 ? -Math.PI / 2 : Math.PI / 2, off = turn(s.h, square), abeam = s.z - b.z;
    if (abeam > length * 0.75 + 8) return kn > 2.6 ? `Slow to 2 knots. ${name} ${b.both ? 'are' : 'is'} next on your ${hand}.` : `${name} ${b.both ? 'are' : 'is'} next on your ${hand}.`;
    if (Math.abs(off) > 0.4) return kn > 2.4 ? `Ease off, then turn ${hand} into the berth.` : `Turn ${hand} now. ${say(`Hold ${hand === 'left' ? 'A' : 'D'} to swing the bow.`, 'The bow thruster swings you round.')}`;
    if (Math.abs(abeam) > b.width / 2 + 4) return 'Line up with the marked berth, then go in.';
    return 'Straight in, slowly.';
  }

  const mo = {}, eye = new THREE.Vector3(), look = new THREE.Vector3(), mx = new THREE.Matrix4();
  function draw() {
    const t = rig.world.time;
    hull.position.set(s.x, 0, s.z); hull.rotation.set(0, Math.PI - s.h, 0);
    hull.setWake?.(Math.hypot(s.vx, s.vz));
    if (hull.userData.plain) { ctx.motion(s.x, s.z, t, mo); hull.position.y = rig.world.waterY() + mo.y; hull.rotation.x = clamp(-accel * 0.006, -0.03, 0.03); }
    if (guide.visible) drawGuide(t);
  }

  const api = {
    get length() { return length; }, get boat() { return hull; }, get run() { return run; }, get throttle() { return s.lever; }, get wheel() { return s.wheel; }, s,
    get berthed() { return !!run?.done; },
    speed: () => Math.hypot(s.vx, s.vz) / KN,
    restart(len) { restart(len); rig.cut(); tell('entered'); },
    /** Is there a run to carry on with? Not when a boat or a fresh start is asked for. */
    goesOn: ({ length: len, restart: afresh } = {}) => !!run && !run.done && !len && !afresh && sameLane(),
    enter(o = {}) {
      if (o.saved) { restart(o.length); Object.assign(s, o.saved.boat); Object.assign(run, o.saved.run); Object.assign(cam, { h: s.h }); }
      if (o.saved || api.goesOn(o)) { resume(); tell('resumed'); } else { restart(o.length || length); tell('entered'); }
    },
    /** What enter() needs to carry on with this run after the marina has been built afresh. */
    get saved() {
      if (!run || run.done) return null;
      const { near, t, touches, tight, entered, inside } = run;
      return { length, saved: { boat: { x: s.x, z: s.z, h: s.h }, run: { near, t, touches, tight, entered, inside } } };
    },
    leave() { const done = !!run?.done; guide.visible = false; ring(null); hull.setWake?.(0); if (!done) { root.visible = false; hull.clearWake?.(); vacate([]); } rig.emit('helm', { state: 'left', berthed: done }); },
    /** 'chase' follows the boat. 'above' looks down on the lane. */
    get view() { return view; }, set view(k) { view = k === 'above' ? 'above' : 'chase'; },
    /** Beside your own boat, for stepping ashore after coming in. */
    ashore() { if (!run?.done || !root.visible) return null; const b = run.berth; return { x: pier.B.x, z: b.z + 6, heading: b.dir > 0 ? Math.PI / 2 : -Math.PI / 2 }; },
    drag(dx, dy) { swing.yaw += (dx / rig.size.h) * 3; swing.tilt = clamp(swing.tilt + (dy / rig.size.h) * 1.6, -0.5, 0.9); swing.idle = 0; },
    wheelZoom(dy) { zoom = clamp(zoom * Math.exp(dy * 0.0011), 0.55, 2.4); },
    pinch(scale, dx, dy) { zoom = clamp(zoom / scale, 0.55, 2.4); api.drag(dx, dy); },
    update(dt) {
      if (!run) return;
      if ((solidsAge += dt) > 1) { solidsAge = 0; survey(); if (!run.done) ring(run.berth.id); }
      if (!run.done && state.phase !== run.phase) { run.phase = state.phase; if (!sameLane()) { api.restart(length); return; } }
      meet();
      if (rig.keys.tap('KeyR')) { api.restart(length); return; }
      if (rig.keys.tap('KeyV')) api.view = view === 'chase' ? 'above' : 'chase';
      if (run.done) {
        const d = run.done; d.t += dt; const k = glide(d.t / 2.2);
        s.x = lerp(d.x, d.toX, k); s.z = lerp(d.z, d.toZ, k); s.h = lerp(d.h, d.toH, k); s.lever = 0;
      } else {
        if (s.lever || Math.hypot(s.vx, s.vz) > 0.8) run.going = true;
        if (run.going) run.t += dt;
        run.quiet -= dt; run.against = Math.max(0, run.against - dt);
        const n = Math.max(1, Math.ceil(dt / 0.02)); for (let i = 0; i < n; i++) physics(dt / n);
        run.stuck = run.against && Math.hypot(s.vx, s.vz) < 0.8 && Math.abs(s.lever) > 0.1 ? run.stuck + dt : 0;
        track();
        const past = (s.x - E.mid.x) * ix + (s.z - E.mid.z) * iz; // feet beyond the line between the two lights
        if (!run.entered && past > -length / 2 && Math.abs((s.x - E.mid.x) * iz - (s.z - E.mid.z) * ix) < E.gap / 2) { run.entered = true; rig.emit('helm', { state: 'gate', time: Math.round(run.t), knots: +api.speed().toFixed(1) }); }
        if (!run.inside && past > length * 0.5 && inPolygon(layout.basin, s.x, s.z)) { run.inside = true; rig.emit('helm', { state: 'inside', time: Math.round(run.t), knots: +api.speed().toFixed(1) }); }
        else if (run.inside && past < -length * 0.8 && !inPolygon(layout.basin, s.x, s.z)) run.inside = run.entered = false;
        lines(dt);
        // keep a stray boat on the chart
        const o = Math.hypot(s.x - E.mid.x, s.z - E.mid.z); if (!run.inside && o > 900) { s.x = lerp(E.mid.x, s.x, 900 / o); s.z = lerp(E.mid.z, s.z, 900 / o); s.vx *= 0.9; s.vz *= 0.9; }
      }
      if ((nextClear -= dt) <= 0) {
        nextClear = 0.09; measure();
        const lane = laneAt(s.x, s.z); run.lane = lane;
        if (!run.done && lane && !run.nearIn && s.z - run.berth.z > length * 0.55) { run.tight = Math.min(run.tight, out.gap); }
      }
      swing.idle += dt;
      if (swing.idle > 2.2 && Math.abs(s.lever) > 0.02) { swing.yaw = damp(swing.yaw, 0, 1.1, dt); swing.tilt = damp(swing.tilt, 0, 1.1, dt); }
    },
    frame(o) {
      draw();
      const q = rig.wide ? 1 : 1.22;
      const alongPiers = clamp(run.lane ? 1 : 0, 0, 1);
      cam.high = damp(cam.high, run.done ? 0.35 : alongPiers, 0.9, rig.dt);
      if (run.done && state.motion) cam.h += rig.dt * 0.05; else cam.h += turn(cam.h, s.h) * (1 - Math.exp(-rig.dt * lerp(1.7, 1.0, cam.high)));
      const L = length, above = view === 'above' && !run.done;
      const back = (above ? 26 : lerp(L * 1.45 + 34, L * 0.95 + 30, cam.high)) * zoom * q, tall = (above ? L * 2.3 + 92 : lerp(L * 0.5 + 19, L * 1.0 + 34, cam.high)) * zoom * q;
      const h = cam.h + swing.yaw, r = Math.hypot(back, tall), tilt = clamp(Math.atan2(tall, back) + swing.tilt, 0.12, 1.5);
      const y = rig.world.waterY(), sn = Math.sin(h), cs = Math.cos(h);
      const lead = above ? 14 : lerp(L * 0.75 + 14, L * 0.2 + 3, cam.high) * (run.done ? 0 : 1);
      eye.set(s.x - sn * r * Math.cos(tilt), Math.max(y + 9, y + r * Math.sin(tilt)), s.z + cs * r * Math.cos(tilt));
      look.set(s.x + sn * lead, y + (above ? 0 : 5), s.z - cs * lead);
      o.pos.copy(eye); o.quat.setFromRotationMatrix(mx.lookAt(eye, look, up)); o.fov = rig.fov('helm');
    },
    status() {
      const lane = run?.lane, kn = api.speed(), ahead = s.vx * Math.sin(s.h) - s.vz * Math.cos(s.h), clear = (v) => (v >= FAR ? null : +v.toFixed(1));
      return {
        knots: +(ahead < -0.2 ? -kn : kn).toFixed(1), limit: run?.inside ? LIMIT : null, over: !!run?.inside && kn > LIMIT + 0.4, heading: deg(s.h),
        port: clear(out.port), starboard: clear(out.starboard), // null: nothing within 300 ft
        fairway: lane ? { id: lane.id, width: lane.width, ratio: +(lane.width / length).toFixed(2) } : null,
        hint: hint(), throttle: +s.lever.toFixed(2), wheel: +s.wheel.toFixed(2), length, beam: +beam.toFixed(1),
        berth: run?.berth.id, berths: run?.berth.ids, toBerth: run ? Math.max(0, Math.round((run.track.pts.length - 1 - run.near) * run.track.step)) : null,
        time: Math.round(run?.t || 0), touches: run?.touches || 0, stage: !run ? null : run.done ? 'berthed' : run.nearIn ? 'berth' : lane ? 'lane' : run.inside ? 'basin' : 'sea',
        result: run?.done ? run.result : null, view,
      };
    },
  };
  return api;
}
