// Ways to look round the marina: from the air, on foot, at the wheel of a boat,
// or on a guided tour. This file owns the camera and the visitor's input and
// hands both to one mode at a time.
//
//   const modes = createModes({ world, canvas, onEvent });
//   world.start((dt) => modes.update(dt));        // before world.step
//
// Headings are compass bearings in radians: 0 looks at the shore (north, −z),
// π/2 looks east (+x), π looks out to sea. status().heading at the helm is the
// same bearing in whole degrees, ready to print.
//
// Events, each { type, … }:
//   mode    { mode }
//   station { id, tour? }      arrived at a station, or a tour stop
//   near    { id | null }      on foot, within reach of a station
//   berth   { id }             a berth was clicked or tapped
//   place   { name }           on foot, somewhere with a new name
//   helm    { state: 'entered', length, berth, berths }   at the wheel, a new run begins
//           { state: 'resumed', length, berth, berths }   back at the wheel, the same run goes on
//           { state: 'gate', time, knots }                between the two lights
//           { state: 'inside', time, knots }              past the breakwater
//           { state: 'touch', what, knots, touches }
//           { state: 'berthed', berth, berths, length, time, touches, tightest,
//             overhang, laneLeft, lane: { id, width, ratio } }   tightest: closest in the lane
//           { state: 'left', berthed }

import { STATION } from '../model/stations.js';
import { inPolygon } from '../model/measure.js';
import { createOrbit, skyline, clamp, lerp, glide, damp } from './orbit.js';
import { createWalk } from './walk.js';
import { createHelm } from './helm.js';
import { createTour } from './tour.js';

const FIELDS = 'input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable=""], [contenteditable=true], dialog[open], [role=dialog], [role=listbox], [role=menu]';
const ARROWS = /^(Arrow|Page)/;
const OURS = /^(Key[WASDQERVX]|Arrow(Up|Down|Left|Right)|Page(Up|Down)|Shift(Left|Right)|Space|[+-])$/;

export function createModes({ world, canvas, onEvent = () => {} }) {
  const { THREE, camera, layout, state } = world;
  const emit = (type, d = {}) => onEvent({ type, ...d });

  // ── Keys ────────────────────────────────────────────────────────
  const held = new Set(), taps = new Set();
  const keys = {
    has: (k) => held.has(k),
    axis: (neg, pos) => (held.has(pos) ? 1 : 0) - (held.has(neg) ? 1 : 0),
    tap: (k) => taps.delete(k),
    get fast() { return held.has('ShiftLeft') || held.has('ShiftRight'); },
    clear() { held.clear(); taps.clear(); },
  };
  const nameOf = (e) => (e.key === '+' || e.key === '=' ? '+' : e.key === '-' || e.key === '_' ? '-' : e.code || '');
  /** Arrow keys belong to whatever has focus if it scrolls or uses them itself. A slider keeps those and nothing else. */
  const claimed = (t, k) => {
    if (!t?.closest) return false;
    if (t.closest(FIELDS)) return true;
    if (k === 'Space' || k === 'Enter') return t !== document.body && t !== canvas;
    if (!ARROWS.test(k)) return false;
    if (t.closest('[role=tablist], [role=radiogroup], [role=toolbar], [role=slider], input[type=radio], input[type=range]')) return true;
    for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return true;
    return false;
  };
  function onKey(e) {
    const k = nameOf(e);
    if (!enabled || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !OURS.test(k) || claimed(e.target, k)) return;
    if (mode === 'tour') {
      if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) tour[k === 'ArrowRight' ? 'next' : 'prev'](); return; }
      if (k === 'Space') { e.preventDefault(); if (!e.repeat) tour[tour.paused ? 'resume' : 'pause'](); return; }
      if (/^Shift/.test(k)) return;
      tour.interrupt();
    }
    if (ARROWS.test(k) || k === 'Space') e.preventDefault();
    if (!e.repeat) taps.add(k);
    held.add(k);
    if (mode === 'orbit' && !/^Shift/.test(k)) orbit.wake();
  }
  const offKey = (e) => { const k = nameOf(e); held.delete(k); held.delete(e.code); if (k === '+' || k === '-' || e.key === 'Shift') { held.delete('+'); held.delete('-'); } };

  // ── Shared with every mode ──────────────────────────────────────
  const size = { w: canvas.clientWidth || 1280, h: canvas.clientHeight || 720 };
  const rig = {
    world, canvas, emit, keys, size, dt: 0.016,
    stick: { x: 0, y: 0 }, lever: { on: false, value: 0 }, wheel: { on: false, value: 0 }, // touch controls write here
    touch: matchMedia('(pointer: coarse)').matches,
    get wide() { return camera.aspect > 1; },
    mode: () => mode, go: (m, o) => go(m, o),
    /** Field of view, upright. Widened on narrow screens so a phone still sees sideways. */
    fov(m) {
      const [v, across, max] = { orbit: [48, 40, 64], walk: [58, 56, 80], helm: [50, 46, 70] }[m];
      return clamp((2 * Math.atan(Math.tan((across * Math.PI) / 360) / camera.aspect) * 180) / Math.PI, v, max);
    },
    toNdc(x, y, v) { const r = canvas.getBoundingClientRect(); return v.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); },
    cut: () => { blend = null; if (state.motion) handOver(0.9); },
  };

  const orbit = createOrbit(rig), walk = createWalk(rig), helm = createHelm(rig), tour = createTour(rig, orbit);
  const made = { orbit, walk, helm, tour: orbit }; // who draws the frame in each mode
  const roof = skyline(layout);
  let mode = 'orbit', enabled = true;

  // ── Handing the camera from one mode to the next ────────────────
  const frame = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 48 };
  let blend = null;
  function handOver(seconds) { blend = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, t: 0, seconds }; }
  function mix(dt) {
    const f = frame, b = blend;
    b.t += dt; const t = Math.min(1, b.t / b.seconds), k = glide(t);
    if (t >= 1) { blend = null; return; }
    // Going down: get overhead first, then descend. Going up: rise first.
    const dn = b.pos.y > f.pos.y, kh = dn ? glide(Math.min(1, t * 1.18)) : k, kv = dn ? Math.pow(k, 1.5) : 1 - Math.pow(1 - k, 1.5);
    const x = lerp(b.pos.x, f.pos.x, kh), z = lerp(b.pos.z, f.pos.z, kh);
    let y = lerp(b.pos.y, f.pos.y, kv);
    const clear = Math.min(1, Math.hypot(x - f.pos.x, z - f.pos.z) / 40, Math.hypot(x - b.pos.x, z - b.pos.z) / 40);
    y = Math.max(y, (roof(x, z, state.phase) + 5) * clear);
    f.pos.set(x, y, z); f.quat.copy(b.quat.clone().slerp(f.quat, glide(Math.min(1, t * 1.1)))); f.fov = lerp(b.fov, f.fov, k);
  }

  // ── Changing mode ───────────────────────────────────────────────
  function go(next, o = {}) {
    if (!made[next]) return;
    moved = performance.now();
    const was = mode, same = was === next;
    const seat = helm.berthed ? helm.ashore() : null;
    if (!same) { ({ walk, helm, tour })[was]?.leave(); keys.clear(); Object.assign(rig.stick, { x: 0, y: 0 }); rig.lever.on = rig.wheel.on = false; }
    mode = next;
    const move = state.motion && !o.instant;
    const away = (x, z) => Math.hypot(camera.position.x - x, camera.position.z - z);
    if (next === 'walk') {
      let at = o.x === undefined && o.z === undefined ? (same ? walk.me : (was === 'helm' && seat) || walk.last || {}) : o;
      if (same && at === walk.me) return;
      if (at.x !== undefined && !walk.canStand(at.x, at.z, 60)) { mode = same ? 'walk' : was; go('orbit', { x: at.x, z: at.z }); return; }
      walk.enter(at); if (move) handOver(clamp(1.1 + away(walk.me.x, walk.me.z) / 420, 1.1, 3)); else blend = null;
    } else if (next === 'helm') {
      if (same && helm.goesOn(o)) return;
      helm.enter(o); if (move) handOver(clamp(1.4 + away(helm.s.x, helm.s.z) / 480, 1.4, 3.2)); else blend = null;
    } else if (next === 'tour') { blend = null; if (same && !o.restart) tour.resume(); else tour.enter(o); } else {
      blend = null;
      if (!same) orbit.fromCamera();
      if (o.station) flyTo(o.station, o);
      else if (o.x !== undefined) orbit.fly({ x: o.x, y: 0, z: o.z, d: clamp(orbit.target.d, 180, 420), az: orbit.target.az, pol: 1.02 }, { instant: o.instant });
      else if (was === 'walk' || was === 'helm') { const p = was === 'walk' ? walk.me : helm.s; orbit.fly({ x: p.x, y: 0, z: p.z, d: 330 * orbit.fit(), az: was === 'walk' ? Math.atan2(-Math.sin(walk.me.yaw), Math.cos(walk.me.yaw)) : 0.6, pol: 1.0 }, { instant: o.instant }); } else if (!same) Object.assign(orbit.target, { ...orbit.target });
      orbit.idle = false;
    }
    if (!same) emit('mode', { mode });
  }

  /** Fly to a station in the overview. */
  function flyTo(id, { instant } = {}) {
    const s = STATION[id]; if (!s) return;
    moved = performance.now();
    if (mode !== 'orbit') { go('orbit', { station: id, instant }); return; }
    orbit.idle = false; orbit.station = null;
    orbit.fly(orbit.fromView(s.view), { instant, then: () => { orbit.station = id; emit('station', { id }); } });
  }

  // ── Picking a berth ─────────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  /** Where a ray enters an upright box, or null. */
  function slab(o, d, x0, x1, y0, y1, z0, z1) {
    let a = 0, b = Infinity;
    for (const [p, v, lo, hi] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
      if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return null; continue; }
      const t0 = (lo - p) / v, t1 = (hi - p) / v; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1));
    }
    return a <= b ? a : null;
  }
  function pick(clientX, clientY) {
    camera.updateMatrixWorld();
    ray.setFromCamera(rig.toNdc(clientX, clientY, ndc), camera);
    const { origin: o, direction: d } = ray.ray, w = world.waterY();
    let best = null, near = 2600;
    for (const b of layout.berths) {
      if (b.phase > state.phase) continue;
      const hx = b.length / 2, hz = b.width / 2, boat = world.modules.boats?.berthInfo?.(b.id)?.occupied;
      // the water of the berth, and the boat standing in it
      const t = slab(o, d, b.x - hx, b.x + hx, w - 0.2, w + 0.2, b.z - hz, b.z + hz) ?? null;
      const u = boat ? slab(o, d, b.x - hx, b.x + hx, w, w + 7, b.z - hz + 1, b.z + hz - 1) : null;
      const k = t === null ? u : u === null ? t : Math.min(t, u);
      if (k !== null && k < near) { near = k; best = b; }
    }
    if (!best) return null;
    const L = layout.land; // not through a building
    for (const [r, h, p] of [[L.clubhouse, 34, 1], [L.shop, 22, 1], [L.stack, 56, 2]]) { const t = p <= state.phase ? slab(o, d, r.x0, r.x1, 4, h, r.z0, r.z1) : null; if (t !== null && t < near) return null; }
    return { kind: 'berth', id: best.id };
  }

  // ── Pointers ────────────────────────────────────────────────────
  const fingers = new Map();
  let drag = null, pinch = null;
  const mine = () => made[mode];
  function down(e) {
    if (!enabled) return;
    if (e.pointerType === 'mouse' && document.activeElement && document.activeElement !== document.body && document.activeElement !== canvas) document.activeElement.blur?.();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false, pan: e.button === 2 || e.button === 1 || e.shiftKey, button: e.button };
    else { if (drag) drag.moved = true; pinch = span(); }
    if (mode === 'orbit') orbit.idle = false; // a press stops the drift; only a real drag stops a flight
  }
  function span() { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x) }; }
  function shift(e) {
    const f = fingers.get(e.pointerId); if (!f || !enabled) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size >= 2) {
      const n = span(); let twist = n.a - pinch.a; if (twist > Math.PI) twist -= 2 * Math.PI; else if (twist < -Math.PI) twist += 2 * Math.PI;
      if (mode === 'tour') tour.interrupt(); else if (mode === 'orbit') orbit.wake();
      mine().pinch(n.d / pinch.d, n.x - pinch.x, n.y - pinch.y, Math.abs(twist) < 0.3 ? twist : 0, n.x, n.y); pinch = n; return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < (e.pointerType === 'mouse' ? 4 : 9)) return;
      drag.moved = true; canvas.classList.add('is-dragging'); if (mode === 'tour') tour.interrupt(); else if (mode === 'orbit') orbit.wake();
    }
    mine().drag(dx, dy, drag);
  }
  function lift(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size >= 2) { pinch = span(); return; }
    if (fingers.size === 1) { const [id, f] = [...fingers.entries()][0]; drag = { id, x0: f.x, y0: f.y, t: 0, moved: true, pan: false }; return; }
    const d = drag; drag = null; canvas.classList.remove('is-dragging');
    if (d && !d.moved && e.type === 'pointerup' && d.button === 0 && performance.now() - d.t < 600) tapped(e.clientX, e.clientY);
  }
  function tapped(x, y) {
    if (mode === 'helm') return;
    const hit = pick(x, y);
    if (hit) { if (mode === 'tour') tour.pause(); moved = performance.now(); emit('berth', { id: hit.id }); return; }
    if (mode === 'walk') { const p = footing(x, y); if (p) walk.walkTo(p.x, p.z); }
  }
  /** The bit of floor under the pointer, on foot. */
  function footing(x, y) {
    ray.setFromCamera(rig.toNdc(x, y, ndc), camera);
    const { origin: o, direction: d } = ray.ray; if (d.y > -0.01) return null;
    for (const h of [layout.land ? world.ctx.quayY : 4, world.waterY() + 1.75]) {
      const t = (h - o.y) / d.y, px = o.x + d.x * t, pz = o.z + d.z * t;
      if (t < 0 || t > 420) continue;
      const f = walk.floorAt(px, pz); if (f && Math.abs(f.y - h) < 2.6) return { x: px, z: pz };
    }
    return null;
  }
  function wheel(e) {
    if (!enabled) return; e.preventDefault();
    const dy = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 240 : 1) * (e.ctrlKey ? 6 : 1), -240, 240);
    if (mode === 'tour') tour.interrupt();
    if (mode === 'orbit') orbit.wake();
    if (mode === 'helm') helm.wheelZoom(dy); else mine().wheel(dy, e.clientX, e.clientY);
  }
  const noMenu = (e) => e.preventDefault();
  // The second press of a double click would land on whatever the first one opened or uncovered. Drop it.
  let moved = -1e4, press = { x: 0, y: 0 }, echo = false;
  function again(e) {
    if (e.type === 'pointerdown') { echo = performance.now() - moved < 350 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 32; press = { x: e.clientX, y: e.clientY }; }
    else if (!e.detail) return; // the keyboard's own click
    if (echo) { e.stopPropagation(); e.preventDefault(); }
  }
  const letGo = () => { keys.clear(); fingers.clear(); drag = pinch = null; };
  const on = [[window, 'keydown', onKey], [window, 'keyup', offKey], [window, 'blur', letGo], [canvas, 'pointerdown', down], [canvas, 'pointermove', shift], [canvas, 'pointerup', lift], [canvas, 'pointercancel', lift], [canvas, 'lostpointercapture', lift], [canvas, 'contextmenu', noMenu], [window, 'pointerdown', again, true], [window, 'click', again, true]];
  on.forEach(([t, n, f, early]) => t.addEventListener(n, f, early));
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.style.touchAction = 'none';
  const watch = new ResizeObserver(() => { size.w = canvas.clientWidth || size.w; size.h = canvas.clientHeight || size.h; });
  watch.observe(canvas);

  // Panels cover part of the picture: shift the middle of the view out from under them
  const inset = { x: 0, y: 0, tx: 0, ty: 0 };

  const api = {
    get mode() { return mode; }, orbit, walk, helm, tour, keys, rig,
    go, flyTo, pick,
    /** Go to a point on the chart: on foot if there is a floor there, otherwise by air. */
    goTo({ x, z, station } = {}) { if (station) flyTo(station); else if (walk.canStand(x, z, mode === 'walk' ? 14 : 6)) go('walk', { x, z }); else go('orbit', { x, z }); },
    update(dt) {
      dt = Math.min(dt, 0.1); rig.dt = dt;
      const run = enabled ? dt : 0;
      if (mode === 'walk') walk.update(run); else if (mode === 'helm') { if (enabled) helm.update(dt); } else { if (mode === 'tour') tour.update(run); orbit.update(dt); }
      taps.clear();
      mine().frame(frame);
      if (blend) mix(dt);
      camera.position.copy(frame.pos); camera.quaternion.copy(frame.quat);
      let lens = Math.abs(camera.fov - frame.fov) > 0.01; if (lens) camera.fov = frame.fov;
      if (inset.x !== inset.tx || inset.y !== inset.ty || inset.w !== size.w || inset.h !== size.h) {
        const q = state.motion ? 5 : 60; inset.x = damp(inset.x, inset.tx, q, dt); inset.y = damp(inset.y, inset.ty, q, dt); inset.w = size.w; inset.h = size.h;
        if (Math.abs(inset.x - inset.tx) + Math.abs(inset.y - inset.ty) < 0.3) { inset.x = inset.tx; inset.y = inset.ty; }
        if (inset.x || inset.y) camera.setViewOffset(size.w, size.h, inset.x, inset.y, size.w, size.h); else if (camera.view) camera.clearViewOffset();
        lens = false;
      }
      if (lens) camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
    pose() {
      if (mode === 'walk') return { x: walk.me.x, y: camera.position.y, z: walk.me.z, heading: walk.me.yaw, mode };
      if (mode === 'helm') return { x: helm.s.x, y: camera.position.y, z: helm.s.z, heading: helm.s.h, mode, length: helm.length, target: helm.run && !helm.run.done ? { x: helm.run.berth.parkX, z: helm.run.berth.z } : null, track: helm.run && !helm.run.done ? helm.run.track.pts : null };
      const e = camera.matrixWorld.elements; // −z column is where the camera looks
      return { x: camera.position.x, y: camera.position.y, z: camera.position.z, heading: Math.atan2(-e[8], e[10]), mode };
    },
    status: () => (mode === 'walk' ? walk.status() : mode === 'helm' ? helm.status() : mode === 'tour' ? tour.status() : orbit.status()),
    /** false while a dialog is open: input is ignored, walking and steering stand still. */
    setEnabled(v) { enabled = !!v; if (!enabled) letGo(); },
    get enabled() { return enabled; },
    /** Pixels of the canvas covered by panels on each side. The view recentres on what is left. */
    setInsets({ left = 0, right = 0, top = 0, bottom = 0 } = {}) { inset.tx = (right - left) / 2; inset.ty = (bottom - top) / 2; },
    dispose() { on.forEach(([t, n, f, early]) => t.removeEventListener(n, f, early)); canvas.removeEventListener('wheel', wheel); watch.disconnect(); },
  };

  orbit.settle(orbit.fromView(STATION.whole.view)); orbit.station = 'whole';
  api.update(0.001);
  return api;
}
