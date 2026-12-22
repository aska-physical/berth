// The overview camera: circle the marina, slide across it, move in and out, and
// fly to a place. Also holds the few helpers the other cameras share.

import { inPolygon } from '../model/measure.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Slow away, slow in, no jolt at either end. */
export const glide = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Move a value towards another at a rate that does not depend on frame rate. */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
/** Shortest way round from angle a to angle b. */
export const turn = (a, b) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

/** The phase in which a station's part of the marina opens. */
export const opensIn = ({ piers, land }, id) => ({ pierD: piers.at(-1), stack: land.stack, yard: land.yard })[id]?.phase || 1;

/**
 * The lowest height a camera may have over (x, z): roofs with sloping skirts, so
 * a camera is lifted over a building early and gently instead of at the wall.
 */
export function skyline(layout) {
  const { clubhouse, shop, stack, cabins, yard } = layout.land;
  const tall = [[clubhouse, 50, 1], [shop, 34, 1], [stack, 70, 2], [yard, 40, yard.phase], ...cabins.map((c) => [c, 24, 3])];
  return (x, z, phase = 2) => {
    let y = 0;
    for (const [r, h, p] of tall) {
      if (p > phase) continue;
      const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
      y = Math.max(y, h - d * 1.15);
    }
    if (z < 0) y = Math.max(y, 12 + Math.max(0, -450 - z) * 0.07); // the ground climbs inland
    return y;
  };
}

const LIMIT = { near: 38, far: 1750, up: 0.1, down: 1.5 };

export function createOrbit(rig) {
  const { THREE, layout, camera, state } = rig.world;
  const roof = skyline(layout);
  const B = layout.bounds;
  const box = { x0: B.x0 - 40, x1: B.x1 + 90, z0: B.z0 + 40, z1: B.z1 + 60 };
  const keys = ['x', 'y', 'z', 'd', 'az', 'pol'];
  const goal = { x: 380, y: 0, z: 210, d: 1200, az: 0.8, pol: 1.1 }; // where the visitor has asked to be
  const now = { ...goal }; // where the camera is
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), mat = new THREE.Matrix4();
  const v = new THREE.Vector3(), ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3();
  let flight = null, touched = false, station = null, drift = 0;

  /** A phone held upright sees a narrow slice, so stand further back. */
  const fit = () => {
    const wide = Math.tan((rig.fov('orbit') * Math.PI) / 360) * camera.aspect;
    return clamp(Math.pow(0.7 / wide, 0.78), 1, 2.1);
  };
  const floorUnder = (x, z) => Math.max(rig.world.waterY() + 7, roof(x, z, state.phase) + (z < 0 ? 2 : 0));

  function place(s, lift = 0) {
    const r = s.d * Math.sin(s.pol);
    pos.set(s.x + r * Math.sin(s.az), s.y + s.d * Math.cos(s.pol) + lift, s.z + r * Math.cos(s.az));
    look.set(s.x, s.y, s.z);
    return pos;
  }
  function rein(s) {
    s.d = clamp(s.d, LIMIT.near, LIMIT.far);
    s.pol = clamp(s.pol, LIMIT.up, LIMIT.down);
    s.x = clamp(s.x, box.x0, box.x1); s.z = clamp(s.z, box.z0, box.z1); s.y = clamp(s.y, -30, 40);
  }
  function fromView(view, scale = fit()) {
    const [px, py, pz] = view.pos, [tx, ty, tz] = view.target;
    const d = Math.hypot(px - tx, py - ty, pz - tz);
    return { x: tx, y: ty, z: tz, d: d * scale, az: Math.atan2(px - tx, pz - tz), pol: Math.acos(clamp((py - ty) / d, -1, 1)) };
  }
  /** Pick up from wherever the camera is, so a new move starts without a cut. */
  function fromCamera() {
    camera.updateMatrixWorld();
    pos.copy(camera.position);
    camera.getWorldDirection(v);
    // look at the water if we are looking down, otherwise at something a short walk ahead
    const drop = pos.y - rig.world.waterY();
    const far = v.y < -0.08 ? Math.min(drop / -v.y, 900) : 90;
    look.copy(pos).addScaledVector(v, Math.max(LIMIT.near, far));
    const d = pos.distanceTo(look);
    Object.assign(now, { x: look.x, y: look.y, z: look.z, d, az: Math.atan2(pos.x - look.x, pos.z - look.z), pol: Math.acos(clamp((pos.y - look.y) / d, -1, 1)) });
  }

  // ── Flights ─────────────────────────────────────────────────────
  // The path is worked out in the target's own terms (distance, bearing, height
  // angle), which turns the head smoothly and never swings past the subject.
  function along(f, e) {
    const w = Math.sin(Math.PI * e) ** 2, s = f.at, a = f.from, b = f.to;
    s.x = lerp(a.x, b.x, e); s.y = lerp(a.y, b.y, e); s.z = lerp(a.z, b.z, e);
    s.d = Math.exp(lerp(Math.log(a.d), Math.log(b.d), e)) * (1 + f.back * w);
    s.az = a.az + f.turn * e; s.pol = lerp(a.pol, b.pol, e) - f.high * w;
    s.pol = Math.max(LIMIT.up, s.pol);
    return f.lift * w;
  }
  function fly(to, { seconds, instant, then } = {}) {
    if (instant || !state.motion) { Object.assign(goal, to); goal.az = now.az + turn(now.az, to.az); rein(goal); Object.assign(now, goal); flight = null; then?.(); return; }
    const from = { ...now };
    const travel = Math.hypot(to.x - from.x, to.z - from.z), sweep = turn(from.az, to.az);
    const size = from.d + to.d;
    const back = clamp((travel / size) * 0.55, 0, 0.9);
    const f = { from, to: { ...to }, at: {}, turn: sweep, back, high: clamp(travel / size, 0, 1) * 0.28, lift: 0, t: 0, then };
    f.seconds = seconds || clamp(1.5 + travel / 420 + Math.abs(sweep) * 0.55 + Math.abs(Math.log(to.d / from.d)) * 0.5, 1.7, 4.6);
    // Rise until the whole path clears the roofs, and the masts in the middle of it
    const masts = (x, z) => (z > 60 && z < layout.pierEnd + 20 && x > 20 && x < layout.fuel.x + 20 ? 40 : 0);
    for (let k = 0; k < 24; k++) {
      let short = 0;
      for (let i = 1; i < 40; i++) {
        const t = i / 40, lift = along(f, t); place(f.at, lift);
        const need = Math.max(floorUnder(pos.x, pos.z) + 6, masts(pos.x, pos.z) * smooth(0.06, 0.3, Math.min(t, 1 - t)));
        const w = Math.sin(Math.PI * t) ** 2;
        if (pos.y < need && w > 0.04) short = Math.max(short, Math.min(160, (need - pos.y) / w));
      }
      if (short < 0.5) break;
      f.lift = Math.min(420, f.lift + Math.min(short, 60) + 2);
    }
    flight = f;
  }
  /** Stop a flight where it is and hand the camera to the visitor. */
  function land() {
    if (!flight) return;
    const lift = along(flight, glide(flight.t / flight.seconds)); place(flight.at, lift);
    const d = pos.distanceTo(look);
    Object.assign(now, { x: look.x, y: look.y, z: look.z, d, az: flight.at.az, pol: Math.acos(clamp((pos.y - look.y) / d, -1, 1)) });
    Object.assign(goal, now); rein(goal); flight = null;
  }

  function ground(clientX, clientY, y) {
    rig.toNdc(clientX, clientY, ndc);
    ray.setFromCamera(ndc, camera);
    plane.set(up, -y);
    return ray.ray.intersectPlane(plane, hit);
  }
  function zoom(f, clientX, clientY) {
    const d = clamp(goal.d * f, LIMIT.near, LIMIT.far), k = d / goal.d;
    // Move towards what is under the pointer, not only towards the middle
    if (clientX !== undefined && k < 1) {
      const g = ground(clientX, clientY, goal.y);
      if (g && g.distanceTo(camera.position) < goal.d * 3) { goal.x = lerp(goal.x, clamp(g.x, box.x0, box.x1), 1 - k); goal.z = lerp(goal.z, clamp(g.z, box.z0, box.z1), 1 - k); }
    }
    goal.d = d;
    if (goal.d > 90) goal.y = lerp(goal.y, 0, 0.04);
  }
  function pan(dx, dy) {
    const per = (2 * goal.d * Math.tan((camera.fov * Math.PI) / 360)) / rig.size.h;
    const fwd = Math.min(3, 1 / Math.max(0.2, Math.cos(goal.pol)));
    const s = Math.sin(goal.az), c = Math.cos(goal.az);
    goal.x -= (dx * c + dy * fwd * s) * per; goal.z -= (-dx * s + dy * fwd * c) * per;
  }

  const api = {
    get flying() { return !!flight; },
    get station() { return station; },
    get target() { return goal; },
    fit, fromView, fromCamera, land,
    /** Any input at all: stop drifting, stop flying. */
    wake() { touched = true; land(); },
    set drift(k) { drift = k; },
    get drift() { return drift; },
    set idle(k) { touched = !k; },
    set station(id) { station = id; },
    fly,
    settle(to) { fly(to, { instant: true }); },
    drag(dx, dy, how) {
      if (how.pan) pan(dx, dy);
      else { goal.az -= (dx / rig.size.h) * 3.3; goal.pol -= (dy / rig.size.h) * 2.5; }
      rein(goal);
    },
    pinch(scale, dx, dy, twist, cx, cy) { zoom(1 / scale, cx, cy); pan(dx, dy); goal.az += twist; rein(goal); },
    wheel(dy, x, y) { zoom(Math.exp(dy * 0.0011), x, y); rein(goal); },
    update(dt) {
      if (flight) {
        flight.t += dt;
        const lift = along(flight, glide(flight.t / flight.seconds));
        Object.assign(now, flight.at); now.lift = lift;
        if (flight.t >= flight.seconds) { const then = flight.then; Object.assign(goal, flight.to); goal.az = flight.from.az + flight.turn; flight = null; now.lift = 0; rein(goal); Object.assign(now, goal); then?.(); }
        return;
      }
      now.lift = 0;
      const k = rig.keys;
      const sx = k.axis('ArrowLeft', 'ArrowRight'), sy = k.axis('ArrowUp', 'ArrowDown'), zz = k.axis('+', '-');
      if (sx) goal.az += sx * dt * 0.9;
      if (sy) goal.pol += sy * dt * 0.7;
      if (zz) zoom(Math.exp(zz * dt * 0.95));
      const mx = k.axis('KeyA', 'KeyD'), mz = k.axis('KeyW', 'KeyS');
      if (mx || mz) { const step = goal.d * 0.55 * dt, s = Math.sin(goal.az), c = Math.cos(goal.az); goal.x += (mx * c + mz * s) * step; goal.z += (-mx * s + mz * c) * step; }
      if (state.motion) goal.az += (touched ? 0 : 0.011) * dt + drift * dt;
      rein(goal);
      const rate = state.motion ? 7.5 : 40;
      for (const n of keys) now[n] = damp(now[n], goal[n], rate, dt);
    },
    frame(out) {
      place(now, now.lift || 0);
      pos.y = Math.max(pos.y, floorUnder(pos.x, pos.z));
      out.pos.copy(pos); out.quat.setFromRotationMatrix(mat.lookAt(pos, look, up)); out.fov = rig.fov('orbit');
    },
    status: () => ({ station, flying: !!flight, x: now.x, z: now.z, distance: now.d, inBasin: inPolygon(layout.basin, now.x, now.z) }),
  };
  return api;
}
