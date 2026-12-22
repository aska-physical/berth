// The marina as a running scene. This file owns the renderer, the clock and the
// state; each part of the marina is a module that builds itself from the layout
// and reacts to state changes. Nothing here knows about pages, panels or mice.
//
//   const world = await createWorld({ canvas });
//   world.set({ hour: 21, tide: 0.2, phase: 1 });
//
// Units are feet. y = 0 is high water. The quay is at y = +4. x east, z offshore.

import * as THREE from '../../vendor/three.bundle.min.js';
import { LAYOUT } from '../model/layout.js';
import { ASSUMED } from '../model/reference.js';
import { makeMaterials } from './materials.js';
import { makeShelter, waveHeight, waveMotion } from './waves.js';
import { createLamps } from './lamps.js';

export const MODULES = ['sky', 'water', 'shore', 'works', 'docks', 'boats', 'lenses'];

export const DEFAULT_STATE = {
  hour: 18.7, // 0–24, local solar time
  storm: 0, // 0 calm … 1 storm outside the breakwater
  tide: 0.6, // 0 low water … 1 high water
  tideRange: ASSUMED.tideRange, // ft
  phase: 2, // 1, 2 or 3: everything up to and including this phase is built
  build: null, // optional [k1, k2, k3], each 0–1, drives construction directly
  filled: 0.85, // share of berths with a boat in
  lens: null, // null | 'fairways' | 'yield' | 'services' | 'proof'
  fingersOut: 0, // flex fingers removed on Pier A, 0–1 (animated by docks and boats)
  launch: 0, // bump by 1 to run the dry-stack launch once
  motion: true, // false when the visitor prefers reduced motion
};

const ease = (cur, to, dt, rate) => (Math.abs(to - cur) < 1e-4 ? to : cur + (to - cur) * (1 - Math.exp(-dt * rate)));

/** Night factor: 0 in daylight, 1 once it is properly dark. */
export const nightOf = (hour) => {
  const s = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return hour > 12 ? s(17.9, 20.2, hour) : 1 - s(4.6, 6.6, hour);
};

/** Milliseconds between two frames when there is nothing to draw: the screen's own pace. */
const screenBeat = () => new Promise((ok) => {
  const at = [];
  const tick = (now) => {
    if (at.push(now) < 9) requestAnimationFrame(tick);
    else ok(at.slice(1).map((v, i) => v - at[i]).sort((a, b) => a - b)[4]);
  };
  requestAnimationFrame(tick);
  setTimeout(ok, 1200, 16.7); // a hidden page gets no frames
});

export function pickQuality() {
  const small = Math.min(innerWidth, innerHeight) < 620 || matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  return small || cores <= 4 ? 'low' : 'high';
}

export async function createWorld({ canvas, quality, state: init = {}, layout = LAYOUT, modules = MODULES, onProgress = () => {}, width, height, adapt = true } = {}) {
  quality = quality || pickQuality();
  const high = quality === 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !high, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.6, 9000);
  camera.position.set(1050, 260, 900);
  camera.lookAt(380, 0, 280);

  const state = { ...DEFAULT_STATE, ...init };
  const live = { hour: state.hour, storm: state.storm, tide: state.tide, tideRange: state.tideRange, filled: state.filled, fingersOut: state.fingersOut, k: [0, 0, 0], night: nightOf(state.hour) };
  const targetK = () => state.build || [1, state.phase >= 2 ? 1 : 0, state.phase >= 3 ? 1 : 0];
  live.k = targetK().slice();

  // Six parents: what stands on land and what floats, for each phase.
  const land = [null], float = [null];
  for (let p = 1; p <= 3; p++) {
    land[p] = new THREE.Group(); land[p].name = `land-${p}`;
    float[p] = new THREE.Group(); float[p].name = `float-${p}`;
    scene.add(land[p], float[p]);
  }

  const mats = makeMaterials();
  const lamps = createLamps();
  scene.add(lamps.group);
  const shelter = makeShelter(layout);
  const waterY = () => -live.tideRange * (1 - live.tide);
  let awake = 0; // seconds of drawing still owed when motion is off, see loop()
  function wake() { awake = 1; }

  const ctx = {
    THREE, scene, camera, renderer, layout, state, live, mats, quality, high, land, float, lamps, shelter,
    lamp: lamps.add,
    waterY,
    wave: (x, z, t) => waveHeight(shelter, x, z, t, live.storm),
    motion: (x, z, t, out) => waveMotion(shelter, x, z, t, live.storm, out),
    quayY: ASSUMED.quayAboveHighWater,
    refreshShadows: () => { renderer.shadowMap.needsUpdate = true; },
    wake, // for a part that changes the picture without a change of state
    env: {}, // the sky module publishes sun direction and colours here
  };

  const made = {};
  let done = 0;
  for (const name of modules) {
    const mod = await import(`./${name}.js`);
    made[name] = await mod.create(ctx);
    onProgress(++done / modules.length, name);
    await new Promise((r) => setTimeout(r)); // let the page paint between parts
  }
  lamps.build();

  // A phone saving power shows 30 frames a second. That is its screen, not a slow
  // machine, so a frame only counts as late against the pace the screen can keep.
  const slowAt = Math.max(27, Math.min(await screenBeat(), 34) * 1.3);

  // Post: bloom only where it earns its keep.
  let composer = null, bloom = null;
  if (high) {
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    composer = new THREE.EffectComposer(renderer, rt);
    composer.addPass(new THREE.RenderPass(scene, camera));
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(2, 2), 0.3, 0.7, 0.86);
    composer.addPass(bloom);
    composer.addPass(new THREE.OutputPass());
  }

  // A slow machine gets a lighter picture instead of a stuttering one. Each rung
  // is taken only after two slow seconds in a row, and never undone, so the view
  // does not flicker between the two.
  const RUNGS = [
    { dpr: high ? 2 : 1.5 },
    { dpr: 1.25 },
    { dpr: 1.25, still: true },
    { dpr: 1, still: true },
    { dpr: 0.75, still: true },
  ];
  let rung = 0, slowRuns = 0;
  const times = [];
  function pace(ms) {
    if (!adapt) return; // the visitor asked for this picture by hand
    if (ms > 1500) { times.length = 0; return; } // the tab was away
    times.push(ms);
    if (times.length < 6 || times.reduce((a, b) => a + b, 0) < 1200) return;
    const mid = times.sort((a, b) => a - b)[times.length >> 1];
    times.length = 0;
    slowRuns = mid > slowAt ? slowRuns + 1 : 0;
    if (slowRuns < 2 || rung === RUNGS.length - 1) return;
    slowRuns = 0;
    const was = renderer.getPixelRatio(), mirror = made.water?.reflections;
    do rung++; while (rung < RUNGS.length - 1 && Math.min(devicePixelRatio || 1, RUNGS[rung].dpr) >= was && !(RUNGS[rung].still && mirror));
    if (RUNGS[rung].still) made.water?.setReflections?.(false);
    resize(size.w, size.h);
  }

  const size = { w: 0, h: 0 };
  function resize(w = width || canvas.clientWidth, h = height || canvas.clientHeight) {
    if (!w || !h) return;
    size.w = w; size.h = h;
    const dpr = Math.min(devicePixelRatio || 1, RUNGS[rung].dpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
    wake();
  }

  const listeners = new Set();
  function applyAll(prev) {
    for (const m of Object.values(made)) m.apply?.(state, prev);
    listeners.forEach((f) => f(state, prev));
  }

  let t = 0;
  let shadowClock = 0;
  function step(dt) {
    dt = Math.min(dt, 0.1);
    t += state.motion ? dt : 0;
    const quick = !state.motion;
    const go = (k, to, rate) => (live[k] = quick ? to : ease(live[k], to, dt, rate));
    const h0 = live.hour;
    const by = ((state.hour - live.hour + 36) % 24) - 12; // the short way round the clock
    live.hour = quick || Math.abs(by) < 1e-4 ? state.hour % 24 : (live.hour + by * (1 - Math.exp(-dt * 2.2)) + 24) % 24;
    go('storm', state.storm, 1.2); go('tide', state.tide, 3.5); go('tideRange', state.tideRange, 3.5);
    go('filled', state.filled, 4); go('fingersOut', state.fingersOut, 1.1);
    const tk = targetK();
    for (let i = 0; i < 3; i++) {
      live.k[i] = quick || state.build ? tk[i] : ease(live.k[i], tk[i], dt, 1.9);
      const k = live.k[i];
      const rise = 1 - Math.pow(1 - k, 3);
      land[i + 1].visible = float[i + 1].visible = k > 0.004;
      land[i + 1].position.y = -(1 - rise) * 46;
      float[i + 1].position.y = waterY() - (1 - rise) * 16;
    }
    live.night = nightOf(live.hour);
    for (const [m, v] of mats.night) m.emissiveIntensity = v * live.night;
    lamps.uniforms.uNight.value = live.night;
    lamps.uniforms.uWater.value = waterY();
    lamps.uniforms.uPhase.value.fromArray(live.k);
    if (bloom) bloom.strength = 0.12 + 0.34 * live.night;
    for (const m of Object.values(made)) m.update?.(dt, t);
    shadowClock += dt;
    if (Math.abs(h0 - live.hour) > 0.002 || shadowClock > 0.5) { renderer.shadowMap.needsUpdate = live.night < 0.98; shadowClock = 0; }
  }
  function render() {
    for (const m of Object.values(made)) m.beforeRender?.(renderer, scene, camera);
    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  // With motion off, a view nobody touches is a still picture. It is drawn while
  // something changes and for a second after, so shadows and reflections catch up.
  const drawn = { at: new THREE.Matrix4(), through: new THREE.Matrix4() };
  function stirring(dt) {
    camera.updateMatrixWorld();
    if (!drawn.at.equals(camera.matrixWorld) || !drawn.through.equals(camera.projectionMatrix)) wake();
    drawn.at.copy(camera.matrixWorld); drawn.through.copy(camera.projectionMatrix);
    if (made.works?.launchState?.().running || made.boats?.underWay) wake();
    if (awake <= 0) return false;
    awake -= dt;
    return true;
  }

  let raf = 0, last = 0, onFrame = null;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(last ? (now - last) / 1000 : 0.016, 0.1);
    if (last) pace(now - last);
    last = now;
    onFrame?.(dt, t);
    step(dt);
    if (state.motion || stirring(dt)) render();
  };
  renderer.domElement.addEventListener('webglcontextrestored', wake);

  resize();
  applyAll(null);
  step(0.016);

  return {
    THREE, scene, camera, renderer, layout, state, live, mats, ctx, modules: made, quality, shelter, waterY,
    get time() { return t; },
    resize, step, render, wake,
    /** Milliseconds a frame may take before this screen counts it as late. */
    slowAt,
    /** Change any part of the state. Modules ease towards it. */
    set(patch) { const prev = { ...state }; Object.assign(state, patch); applyAll(prev); wake(); },
    /** Jump straight to the current state, no easing. */
    settle() { Object.assign(live, { hour: state.hour, storm: state.storm, tide: state.tide, tideRange: state.tideRange, filled: state.filled, fingersOut: state.fingersOut }); live.k = targetK().slice(); step(0.001); renderer.shadowMap.needsUpdate = true; wake(); },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    start(frame) { onFrame = frame || onFrame; if (!raf) { last = 0; wake(); raf = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    get running() { return !!raf; },
    /** 0 is the full picture; higher means it was lightened to keep moving. */
    get rung() { return rung; },
    dispose() { this.stop(); renderer.dispose(); if (!renderer.getContext().isContextLost()) renderer.forceContextLoss(); }, // or the browser keeps the old picture's memory
  };
}
