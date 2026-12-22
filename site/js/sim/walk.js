// On foot. Where you may stand comes from model/walk.js; this file moves the
// visitor over it: steady pace, sliding along edges, through gates, down the
// gangway with the tide, and never into the water.

import { makeWalk } from '../model/walk.js';
import { clamp, damp, turn, lerp, glide } from './orbit.js';

const EYE = 5.6, PACE = 4.5, BRISK = 9, STRIDE_ON = 14, STEP = 0.35; // ft, ft/s, ft/s, ft/s after a while, ft

export function createWalk(rig) {
  const { THREE, layout, state, live, ctx } = rig.world;
  const map = makeWalk(layout);
  const L = layout.land;
  const pier = Object.fromEntries(layout.piers.map((p) => [p.id, p]));

  // Rows of parked cars and boats on stands: walk between them, not through them.
  const solid = L.parking.rows.map((r) => ({ x0: r.x0, x1: r.x0 + r.n * L.parking.stall.w, z0: r.z0 + 1, z1: r.z1 - 1, phase: r.phase }));
  // Gate screens either side of the opening, and the rails from them to the quay edge.
  for (const p of layout.piers) for (const [x0, z0, x1, z1] of [[-9.7, -4.6, -3.4, -3.8], [3.4, -4.6, 10.6, -3.8], [-3.6, -4.2, -3.4, 0], [3.4, -4.2, 3.6, 0]]) solid.push({ x0: p.x + x0 - 0.7, x1: p.x + x1 + 0.7, z0: z0 - 0.7, z1: z1 + 0.7, phase: p.phase });
  // A scene module may publish more: solids as [x0, z0, x1, z1, phase], on the quay.
  const extra = () => Object.values(rig.world.modules).flatMap((m) => (Array.isArray(m?.solids) ? m.solids : [])).map(([x0, z0, x1, z1, phase = 1]) => ({ x0: x0 - 0.7, x1: x1 + 0.7, z0: z0 - 0.7, z1: z1 + 0.7, phase }));
  let more = null;
  const inside = (r, x, z, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

  /** Floor under (x, z), or null. Bridges the hairline between the quay and a gangway. */
  function floorAt(x, z) {
    const w = rig.world.waterY(), out = live.fingersOut;
    if (z < 1) { if (!more) more = [...solid, ...extra()]; for (const b of more) if (b.phase <= state.phase && inside(b, x, z)) return null; }
    return map.floorAt(x, z, w, state.phase, out) || (z > -1.6 && z < -0.6 ? map.floorAt(x, z + 0.3, w, state.phase, out) || map.floorAt(x, z - 0.3, w, state.phase, out) : null);
  }

  /** Closest place to stand to a point anywhere on the plan. */
  function nearest(x, z) {
    if (floorAt(x, z)) return { x, z, d: 0 };
    let best = null;
    const w = rig.world.waterY();
    const test = (px, pz) => { const d = Math.hypot(px - x, pz - z); if ((!best || d < best.d) && floorAt(px, pz)) best = { x: px, z: pz, d }; };
    for (const s of map.surfaces) {
      if (s.phase > state.phase || (s.flex && live.fingersOut > 0.05) || !Number.isFinite(s.y(w, z))) continue;
      test(clamp(x, s.x0 + 0.1, s.x1 - 0.1), clamp(z, s.z0 + 0.1, s.z1 - 0.1));
    }
    for (const arm of map.arms) { const q = map.along(arm, x, z), end = arm.pts.findLast((w) => w.s < arm.length - 10); test(...(q.s > end.s ? [end.x, end.z] : [q.x, q.z])); }
    for (const b of [...map.blocks, ...(more || solid)]) if (inside(b, x, z, 0.1)) for (const [px, pz] of [[b.x0 - 1, z], [b.x1 + 1, z], [x, b.z0 - 1], [x, b.z1 + 1]]) test(px, pz);
    return best;
  }

  const me = { x: 0, z: 0, yaw: 0, pitch: 0, eye: 0 }; // yaw: 0 faces the shore (north), clockwise
  const go = { yaw: 0, pitch: 0 };
  const vel = { x: 0, z: 0 };
  let floor = null, hurry = 0, gait = 0, steps = 0, moving = 0, path = null, stuck = 0, nudge = 0, place = '', wait = 0, near = null, hop = null;
  const mo = {}, e = new THREE.Euler(0, 0, 0, 'YXZ');

  const START = { x: pier.B.x - 5, z: -24, heading: Math.PI - 0.16 };

  // ── Names ───────────────────────────────────────────────────────
  const inRect = (r, pad = 0) => inside(r, me.x, me.z, pad);
  const onRock = () => map.arms.find((a) => a.name === floor?.name);
  const kindOf = (n) => (/breakwater/i.test(n) ? 'breakwater' : /gangway/i.test(n) ? 'gangway' : /finger/i.test(n) ? 'finger' : /quay/i.test(n) ? 'quay' : 'dock');
  function placeName() {
    const n = floor?.name || '';
    if (kindOf(n) === 'breakwater') return n;
    if (kindOf(n) !== 'quay') {
      const p = pier[(n.match(/Pier ([A-D])/) || n.match(/Gangway ([A-D])/) || [])[1]];
      if (/^Gangway/.test(n)) return `Gangway to Pier ${p.id}`;
      if (!p) return n;
      if (/T-head/.test(n)) return `The end of Pier ${p.id}`;
      if (/Flex/.test(n)) return `A flex finger on Pier ${p.id}`;
      if (p.id === 'B' && me.z < 185) return 'Pier B, guest berths';
      return `Pier ${p.id}`;
    }
    if (inRect(L.terrace, 1)) return 'Restaurant terrace';
    if (inRect(L.promenade, 2)) return layout.piers.some((p) => p.phase <= state.phase && Math.abs(me.x - p.x) < 14) ? `Promenade, Pier ${layout.piers.find((p) => Math.abs(me.x - p.x) < 14).id} gate` : 'Promenade';
    if (inRect(L.lane)) return 'Forklift lane';
    if (inRect(L.yard, 2)) return 'Service yard';
    if (inRect(L.stack, 26) && state.phase >= 2) return 'Dry stack';
    if (inRect(L.parking, 2)) return 'Car park';
    if (inRect(L.lawn) && state.phase >= 2) return 'Events lawn';
    if (inRect(L.shop, 14)) return 'Boat shop';
    if (inRect(L.clubhouse, 16)) return 'Clubhouse';
    if (Math.abs(me.x - layout.fuel.x) < 20 && me.z > -26) return 'Fuel dock gate';
    return 'The quay';
  }

  // Distance on foot to each station that can be reached on foot
  const rectD = (r) => Math.hypot(Math.max(r.x0 - me.x, 0, me.x - r.x1), Math.max(r.z0 - me.z, 0, me.z - r.z1));
  const spot = (x, z) => Math.hypot(me.x - x, me.z - z);
  const reach = [
    ['dock', 24, () => (Math.abs(me.x - pier.B.x) < 6 ? spot(pier.B.x, 46) : 99)],
    ['guest', 46, () => (kindOf(floor?.name || '') === 'quay' ? 99 : spot(pier.B.x, 138))],
    ['entrance', 130, () => (onRock() ? Math.min(...map.arms.map((a) => spot(a.pts.at(-1).x, a.pts.at(-1).z))) : 999)],
    ['pierA', 60, () => (me.z > 84 && !onRock() ? spot(pier.A.x, 200) : 99)],
    ['pierD', 90, () => (me.z > 84 && Math.abs(me.x - pier.D.x) < 80 ? spot(pier.D.x, 430) : 99), 2],
    ['fuel', 60, () => (me.z > 30 ? spot(layout.fuel.x, 160) : 99)],
    ['clubhouse', 22, () => Math.min(rectD(L.clubhouse), rectD(L.terrace) + 6)],
    ['parking', 6, () => rectD(L.parking)],
    ['stack', 26, () => rectD(L.stack), 2],
    ['yard', 6, () => rectD(L.yard)],
  ];
  function lookNear() {
    let best = null, score = 1;
    for (const [id, r, f, phase = 1] of reach) {
      if (phase > state.phase) continue;
      const k = f() / (r * (id === near ? 1.3 : 1));
      if (k < score) { score = k; best = id; }
    }
    if (best !== near) { near = best; rig.emit('near', { id: best }); }
  }

  // ── A route for tapping somewhere to walk there ─────────────────
  const arm = (x, z) => (z < 0 ? null : [...layout.piers, layout.fuel].filter((p) => (p.phase || 1) <= state.phase).reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)));
  function routeTo(x, z) {
    const to = nearest(x, z); if (!to || to.d > 30) return null;
    // Along a breakwater: follow its curve to the shore end, or out to the point
    const rock = (px, pz) => map.arms.find((q) => q.name === floorAt(px, pz)?.name);
    const ra = rock(me.x, me.z), rb = rock(to.x, to.z);
    if (ra || rb) {
      const trail = (q, s0, s1) => { const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 24)); return Array.from({ length: n }, (_, i) => { const s = s0 + ((s1 - s0) * (i + 1)) / n; const p = q.pts.find((w) => w.s >= s) || q.pts.at(-1); return { x: p.x, z: p.z }; }); };
      if (ra && ra === rb) return [...trail(ra, map.along(ra, me.x, me.z).s, map.along(ra, to.x, to.z).s), { x: to.x, z: to.z }];
      const out = [];
      if (ra) out.push(...trail(ra, map.along(ra, me.x, me.z).s, 2));
      else { const p = arm(me.x, me.z); if (p) out.push({ x: p.x, z: me.z }, { x: p.x, z: -9 }); else if (me.z > -26) out.push({ x: me.x, z: -9 }); }
      if (rb) { const root = rb.pts[0]; out.push({ x: root.x + (root.x < 200 ? 24 : -24), z: -9 }, ...trail(rb, 0, map.along(rb, to.x, to.z).s)); } else { const p = arm(to.x, to.z); if (p) out.push({ x: p.x, z: -9 }, { x: p.x, z: to.z }); }
      out.push({ x: to.x, z: to.z });
      return out;
    }
    const a = arm(me.x, me.z), b = arm(to.x, to.z), out = [];
    if (a !== b) {
      if (a) out.push({ x: a.x, z: me.z }, { x: a.x, z: -9 });
      else if (b && me.z < -30) out.push({ x: b.x, z: -13 });
      if (b) out.push({ x: b.x, z: -9 }, { x: b.x, z: to.z });
    } else if (a && Math.abs(me.z - to.z) > 2) out.push({ x: a.x, z: me.z }, { x: a.x, z: to.z });
    out.push({ x: to.x, z: to.z });
    return out;
  }

  // ── Moving ──────────────────────────────────────────────────────
  const can = (x, z) => { const f = floorAt(x, z); return f && (!floor || Math.abs(f.y - floor.y) < 1.4) ? f : null; };
  /** One short step. Full move first, then whatever part of it stays on the floor. */
  function step(dx, dz) {
    const len = Math.hypot(dx, dz); if (len < 1e-6) return 0;
    // Walking along a pier, do not wander off down every finger you brush past: a finger needs a proper turn
    const passing = floor && kindOf(floor.name) === 'dock' && Math.abs(dx) < 0.75 * Math.abs(dz);
    const land = (x, z) => { let f = can(x, z); if (f && passing && kindOf(f.name) === 'finger') f = null; if (f) { me.x = x; me.z = z; floor = f; } return !!f; };
    if (land(me.x + dx, me.z + dz)) return len;
    const rock = onRock();
    if (rock) { // the kerb and the wave wall curve: slide along them, not along x or z
      const q = map.along(rock, me.x, me.z), go2 = -dx * q.nz + dz * q.nx, back = 0.05 * Math.sign(q.u) * -rock.sea;
      return land(me.x - q.nz * go2 + q.nx * back, me.z + q.nx * go2 + q.nz * back) ? Math.abs(go2) : 0;
    }
    // Slide: keep the longer part first. Edges run along x and z, so this follows them exactly.
    const xFirst = Math.abs(dx) > Math.abs(dz);
    if (xFirst ? land(me.x + dx, me.z) : land(me.x, me.z + dz)) { eel(dx, dz, xFirst, 0.5); return Math.abs(xFirst ? dx : dz); }
    if (xFirst ? land(me.x, me.z + dz) : land(me.x + dx, me.z)) return Math.abs(xFirst ? dz : dx);
    return eel(dx, dz, !xFirst, 1);
  }
  /** Ease sideways into an opening just missed: a gate, a gangway, a finger. */
  function eel(dx, dz, alongX, k) {
    const s = Math.sign(alongX ? dz : dx); if (!s) return 0;
    if (Math.abs(alongX ? dz : dx) < 0.6 * Math.hypot(dx, dz)) return 0;
    for (let q = 0.5; q <= 4.5; q += 0.5) for (const side of [1, -1]) {
      const ox = alongX ? side * q : 0, oz = alongX ? 0 : side * q;
      const px = me.x + ox + (alongX ? 0 : s * 1.2), pz = me.z + oz + (alongX ? s * 1.2 : 0);
      if (!can(px, pz) || !can(me.x + ox * 0.5, me.z + oz * 0.5)) continue;
      const m = Math.min(q, Math.hypot(dx, dz) * 0.8 * k);
      const f = can(me.x + (alongX ? side * m : 0), me.z + (alongX ? 0 : side * m));
      if (f) { me.x += alongX ? side * m : 0; me.z += alongX ? 0 : side * m; floor = f; return m; }
    }
    return 0;
  }

  const api = {
    get steps() { return steps; },
    get floor() { return floor && kindOf(floor.name); },
    get speed() { return moving; },
    me, floorAt, nearest,
    /** Is there a floor within a few feet of here? Used to decide between walking and flying. */
    canStand: (x, z, within = 10) => { const n = nearest(x, z); return !!n && n.d <= within; },
    enter({ x = START.x, z = START.z, heading } = {}) {
      const n = nearest(x, z) || START;
      me.x = n.x; me.z = n.z; floor = floorAt(me.x, me.z); path = null; vel.x = vel.z = 0; hop = null;
      if (heading === undefined) heading = x === START.x && z === START.z ? START.heading : outlook(n);
      me.yaw = go.yaw = heading; me.pitch = go.pitch = -0.05; me.eye = floor ? floor.y : 4; place = ''; wait = 0; near = null;
    },
    leave() { path = null; if (near) { near = null; rig.emit('near', { id: null }); } api.unlock(); },
    drag(dx, dy, how) {
      const k = 1 / rig.size.h;
      if (how.locked) { go.yaw += dx * 0.0023; go.pitch -= dy * 0.0021; } else { go.yaw -= dx * k * 2.7; go.pitch += dy * k * 1.9; }
      go.pitch = clamp(go.pitch, -1.25, 1.15);
    },
    wheel(dy) { nudge = clamp(nudge - dy * 0.012, -9, 9); path = null; },
    pinch(scale, dx, dy) { api.drag(dx, dy, {}); },
    /** Walk to a point on the floor by the walks and gates. */
    walkTo(x, z) { path = routeTo(x, z); stuck = 0; return !!path; },
    get route() { return path; },
    lockPointer() {
      try { const p = rig.canvas.requestPointerLock?.(); p?.catch?.(() => rig.emit('pointer', { locked: false, refused: true })); return true; } catch { return false; }
    },
    unlock() { if (document.pointerLockElement === rig.canvas) document.exitPointerLock?.(); },
    update(dt) {
      const k = rig.keys, stick = rig.stick;
      // turning on the keyboard: Q and E, and the left and right arrows
      const t = clamp(k.axis('KeyQ', 'KeyE') + k.axis('ArrowLeft', 'ArrowRight'), -1, 1);
      if (t) go.yaw += t * dt * 1.7;
      const pr = k.axis('PageDown', 'PageUp'); if (pr) go.pitch = clamp(go.pitch + pr * dt, -1.25, 1.15);
      let f = clamp(k.axis('KeyS', 'KeyW') + k.axis('ArrowDown', 'ArrowUp'), -1, 1), s = k.axis('KeyA', 'KeyD');
      let analog = 1;
      if (Math.hypot(stick.x, stick.y) > 0.08) { f = stick.y; s = stick.x; analog = Math.min(1, Math.hypot(stick.x, stick.y)); }
      const wants = f || s;
      if (wants) path = null;
      const fast = k.fast || (analog > 0.96 && stick.y > 0.5 && !k.has('KeyW'));
      hurry = wants && fast ? hurry + dt : 0;
      let pace = fast ? lerp(BRISK, STRIDE_ON, clamp((hurry - 1.5) / 3, 0, 1)) : PACE * (analog < 1 ? Math.max(0.3, analog) : 1);

      let wx = 0, wz = 0;
      if (wants) {
        const n = Math.hypot(f, s), sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
        wx = ((sin * f + cos * s) / n) * pace; wz = ((-cos * f + sin * s) / n) * pace;
      } else if (path) {
        const p = path[0], dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz);
        const left = d + path.slice(1).reduce((q, w, i) => q + Math.hypot(w.x - path[i].x, w.z - path[i].z), 0);
        if (d < (path.length > 1 ? 1.6 : 0.4)) { path.shift(); if (!path.length) path = null; }
        else {
          pace = left > 60 ? STRIDE_ON : left > 16 ? BRISK : Math.min(PACE, 1.2 + left);
          wx = (dx / d) * pace; wz = (dz / d) * pace;
          if (d > 3) go.yaw += turn(go.yaw, Math.atan2(dx, -dz)) * (1 - Math.exp(-dt * 2.4));
        }
      } else if (Math.abs(nudge) > 0.05) {
        const q = clamp(nudge * 3, -BRISK, BRISK); wx = Math.sin(me.yaw) * q; wz = -Math.cos(me.yaw) * q; nudge = damp(nudge, 0, 4, dt);
      } else nudge = 0;

      const grip = wx || wz ? 9 : 12;
      vel.x = damp(vel.x, wx, grip, dt); vel.z = damp(vel.z, wz, grip, dt);
      const want = Math.hypot(vel.x, vel.z) * dt, n = Math.ceil(want / STEP);
      const x0 = me.x, z0 = me.z;
      floor = floorAt(me.x, me.z);
      if (!floor) { // the floor has gone (a finger pulled, a phase removed): be moved to the nearest one, never into the water
        const p = nearest(me.x, me.z); if (p) { hop = { x: me.x, z: me.z, t: 0 }; me.x = p.x; me.z = p.z; floor = floorAt(p.x, p.z); } path = null;
      }
      let sx = vel.x * dt;
      if (!s && Math.abs(vel.z) > 1.5 && Math.abs(vel.x) < 0.5 * Math.abs(vel.z) && /dock|gangway/.test(kindOf(floor?.name || ''))) {
        const a = arm(me.x, me.z), off = a ? a.x - me.x : 0; // walking along a pier: keep loosely to the middle of it
        if (Math.abs(off) < 5) sx += off * (1 - Math.exp(-dt * 0.11 * Math.abs(vel.z)));
      }
      for (let i = 0; i < n; i++) step(sx / n, (vel.z * dt) / n);
      const went = Math.hypot(me.x - x0, me.z - z0);
      moving = damp(moving, dt > 0 && !hop ? went / dt : 0, 10, dt);
      if (n && went < want * 0.5) { const q = went / Math.max(want, 1e-6); vel.x *= lerp(0.6, 1, q); vel.z *= lerp(0.6, 1, q); }
      if (path) { stuck = went < want * 0.25 ? stuck + dt : 0; if (stuck > 1.1) path = null; }

      const look = document.pointerLockElement === rig.canvas ? 30 : 16;
      me.yaw += turn(me.yaw, go.yaw) * (1 - Math.exp(-dt * look)); me.pitch = damp(me.pitch, go.pitch, look, dt);
      if (floor) me.eye = damp(me.eye, floor.y, 18, dt);
      const pitchOf = 2.55 + Math.min(moving, 9) * 0.09, before = gait; // ft per step
      gait += went / pitchOf; if (Math.floor(gait) !== Math.floor(before) && moving > 1) steps++;

      wait -= dt;
      if (wait <= 0) { wait = 0.25; const p = placeName(); if (p !== place) { place = p; rig.emit('place', { name: p }); } lookNear(); }
    },
    frame(out) {
      let x = me.x, z = me.z, y = me.eye + EYE, roll = 0, pitch = me.pitch;
      if (hop) { hop.t += rig.dt; const k = state.motion ? glide(hop.t / 0.7) : 1; x = lerp(hop.x, x, k); z = lerp(hop.z, z, k); if (k >= 1) hop = null; }
      if (state.motion) {
        const amp = clamp(moving / PACE, 0, 1.25);
        y += Math.sin(gait * 2 * Math.PI) * 0.055 * amp; // one rise a step
        const side = Math.sin(gait * Math.PI) * 0.035 * amp; x += Math.cos(me.yaw) * side; z += Math.sin(me.yaw) * side;
        if (floor && !/quay|breakwater/.test(kindOf(floor.name))) {
          const k = kindOf(floor.name) === 'gangway' ? clamp(z / 80, 0, 1) * 0.6 : 1;
          ctx.motion(me.x, me.z, rig.world.time, mo);
          y += mo.y * 0.7 * k;
          roll = clamp((-mo.sx * Math.cos(me.yaw) - mo.sz * Math.sin(me.yaw)) * 0.8 * k, -0.03, 0.03);
          pitch += clamp((mo.sx * Math.sin(me.yaw) - mo.sz * Math.cos(me.yaw)) * 0.5 * k, -0.02, 0.02);
        }
      }
      out.pos.set(x, y, z); e.set(pitch, -me.yaw, roll); out.quat.setFromEuler(e); out.fov = rig.fov('walk');
    },
    status: () => ({ place: place || placeName(), floor: floor ? kindOf(floor.name) : null, x: me.x, z: me.z, speed: moving, near, following: !!path }),
  };
  /** Which way to look on arrival: along the pier if you are on one, out to sea if you are not. */
  function outlook({ x, z }) {
    const rock = map.arms.find((q) => q.name === floorAt(x, z)?.name);
    if (rock) { const q = map.along(rock, x, z), away = q.s < rock.length / 2 ? 1 : -1; return Math.atan2(q.nz * away, q.nx * away); }
    const a = arm(x, z); if (!a) return Math.PI;
    if (Math.abs(x - a.x) > 8) return x > a.x ? Math.PI / 2 : -Math.PI / 2;
    return z > (a.z0 + a.z1) / 2 + 160 ? 0 : Math.PI;
  }
  return api;
}
