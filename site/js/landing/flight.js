// Flies the camera along path.js as the page scrolls. This file knows about
// scroll, frames and speed; path.js knows about the marina.

import { createWorld, pickQuality } from '../scene/world.js';
import { WIDE, TALL, STATE, LENSES, MEASURE } from './path.js';
import { cornerCircle } from './gap.js';
import { bareWater } from './bare.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TALL_BELOW = 0.9; // width over height

/** Where every pass sits on the page, and a way to turn [pass, h] into a scroll position. */
export function readPage(root) {
  const vh = root.querySelector('.hold').clientHeight || innerHeight;
  const top = {};
  const base = root.getBoundingClientRect().top + scrollY;
  root.querySelectorAll('[data-pass]').forEach((el) => { top[el.dataset.pass] = el.getBoundingClientRect().top + scrollY; });
  const end = base + root.offsetHeight - innerHeight; // the ground has covered the picture
  return { vh, top, end, at: ([name, h]) => top[name] + h * vh };
}

/** Numbers of a key laid out flat, so one loop can interpolate all of them. */
const flatCam = (k) => [...k.pos, ...k.target, k.fov, ...(k.shift || [0, 0])];
const flatState = (k) => [k.hour, k.storm, k.filled, ...k.k];

/** Smooth curve through rows of numbers at uneven positions, with no overshoot. */
function track(keys, flat, at) {
  const xs = keys.map((k) => at(k.at));
  const ys = keys.map(flat);
  const n = xs.length, m = ys[0].length;
  const d = ys.map((_, i) => ys[0].map((__, c) => {
    if (i === 0 || i === n - 1) return 0;
    const a = (ys[i][c] - ys[i - 1][c]) / (xs[i] - xs[i - 1]), b = (ys[i + 1][c] - ys[i][c]) / (xs[i + 1] - xs[i]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b); // harmonic mean: eases into every hold
  }));
  const out = new Array(m);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (xs[i + 1] < x) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < m; c++) out[c] = (2 * t3 - 3 * t2 + 1) * ys[i][c] + (t3 - 2 * t2 + t) * h * d[i][c] + (-2 * t3 + 3 * t2) * ys[i + 1][c] + (t3 - t2) * h * d[i + 1][c];
    return out;
  };
}

/**
 * @param {object} o
 * @param {HTMLElement} o.root   the flight section
 * @param {HTMLElement} o.stage  sticky box the canvas lives in
 * @param {HTMLCanvasElement} o.canvas
 * @param {() => void} o.onReady first good frame is on the canvas
 * @param {(why: string) => void} o.onGiveUp the stills should come back
 */
export async function startFlight({ root, stage, canvas, onReady = () => {}, onGiveUp = () => {} }) {
  const quality = pickQuality();
  const world = await createWorld({ canvas, quality, width: stage.clientWidth, height: stage.clientHeight, state: { build: [1, 1, 0], phase: 2 } });
  const { camera, THREE } = world;
  const corner = cornerCircle(world), { keepOut } = world.modules.lenses;
  const sheltered = bareWater(world);

  // From this high the labels run into each other at full size. A phone looks from higher still.
  const notes = [];
  world.scene.traverse((o) => { if (o.isSprite && o.userData.h) notes.push([o.userData, o.userData.h]); });

  const copies = root.querySelectorAll('.copy'), bar = document.getElementById('head');
  let page, cam, st, lenses, measured, barH = 0, tall = false;
  let w = 0, h = 0;
  // Sharpness: start careful, sharpen if the machine is quick, soften if it is not.
  const native = Math.min(devicePixelRatio || 1, quality === 'high' ? 2 : 1.5);
  const steps = [0.55, 0.7, 0.85, 1, 1.25, 1.5, 2].filter((r) => r < native).concat(native);
  let step = Math.max(0, steps.findLastIndex((r) => r <= (quality === 'high' ? 1.5 : 1.25)));
  const size = () => {
    // world.resize() always multiplies by the device's own ratio, so ask it for
    // a smaller box instead. The canvas is stretched back by CSS.
    const k = steps[step] / native;
    world.resize(Math.round(w * k), Math.round(h * k));
  };
  function measure() {
    w = stage.clientWidth; h = stage.clientHeight;
    if (!w || !h) return;
    tall = w / h < TALL_BELOW;
    barH = bar?.offsetHeight || 0;
    for (const [u, size] of notes) u.h = size * (tall ? 1.1 : 0.84);
    page = readPage(root);
    cam = track(tall ? TALL : WIDE, flatCam, page.at);
    st = track(STATE, flatState, page.at);
    lenses = LENSES.map((l) => ({ lens: l.lens, a: page.at(l.from), b: page.at(l.to) }));
    measured = [page.at(MEASURE.from), page.at(MEASURE.to)];
    size();
  }

  let pos = scrollY, bob = 0, sway = [0, 0], point = [0, 0];
  const sent = { hour: -1, storm: -1, filled: -1, k: [-1, -1, -1], lens: undefined };
  const look = new THREE.Vector3();
  function place(t = 0) {
    const c = cam(pos);
    // Low over the water you ride the swell a little.
    const low = clamp((60 - c[1]) / 45, 0, 1);
    bob = Math.sin(t * 0.8) * 0.5 * low + Math.sin(t * 1.27 + 1) * 0.3 * low;
    camera.position.set(c[0], c[1] + bob, c[2]);
    camera.lookAt(look.set(c[3] + sway[0] * 10, c[4] + bob * 0.6 - sway[1] * 5, c[5] + sway[0] * 10));
    // Wide keys are composed at 16:10. On squarer screens open the lens so the
    // sides stay in; on very wide ones close it to match a cover-cropped still.
    const a = w / h;
    const half = Math.tan((c[6] * Math.PI) / 360) * (tall ? Math.max(1, 0.462 / a) ** 0.5 : a < 1.6 ? (1.6 / a) ** 0.8 : a > 16 / 9 ? 16 / 9 / a : 1);
    camera.fov = (Math.atan(half) * 360) / Math.PI;
    camera.setViewOffset(w, h, -c[7] * w, -c[8] * h, w, h); // also sets the aspect

    const s = st(pos);
    const patch = {};
    if (Math.abs(s[0] - sent.hour) > 0.004) patch.hour = sent.hour = s[0];
    if (Math.abs(s[1] - sent.storm) > 0.004) patch.storm = sent.storm = clamp(s[1], 0, 1);
    if (Math.abs(s[2] - sent.filled) > 0.004) patch.filled = sent.filled = s[2];
    if (s.slice(3, 6).some((v, i) => Math.abs(v - sent.k[i]) > 0.002)) {
      sent.k = s.slice(3, 6).map((v) => clamp(v, 0, 1));
      patch.build = sent.k; patch.phase = sent.k[2] > 0.5 ? 3 : sent.k[1] > 0.5 ? 2 : 1;
    }
    sheltered(sent.k[0]);
    const on = lenses.find((l) => pos >= l.a && pos <= l.b)?.lens || null;
    if (on !== sent.lens) patch.lens = sent.lens = on;
    if (Object.keys(patch).length) world.set(patch);
    corner.show(pos >= measured[0] && pos <= measured[1]);
    // The words and the shade round them, and the bar across the top
    keepOut.length = 0;
    if (on) {
      keepOut.push([0, 0, 1, barH / h]);
      for (const el of copies) { const b = el.getBoundingClientRect(); if (b.bottom > 0 && b.top < h) keepOut.push([(b.left - 90) / w, (b.top - (tall ? 70 : 100)) / h, (b.right + 90) / w, (b.bottom + 90) / h]); }
    }
  }

  // Frame timing, watched in batches so one hiccup does not change anything.
  const watch = { n: 0, sum: 0, slow: 0, quick: 0 };
  function pace(dt) {
    if (api.hold) return;
    watch.sum += dt; watch.n++;
    if (watch.n < 40 && watch.sum < 2.4) return;
    const ms = (watch.sum / watch.n) * 1000;
    watch.n = watch.sum = 0;
    if (ms > world.slowAt && step > 0) { step = ms > 60 ? Math.max(0, step - 2) : step - 1; watch.quick = -99; size(); }
    else if (ms > 95) { if (++watch.slow >= 3) giveUp('slow'); } // under ten frames a second at the softest setting
    else { watch.slow = 0; if (ms < 14 && step < steps.length - 1 && ++watch.quick >= 3) { watch.quick = 0; step++; size(); } }
  }

  let dead = false;
  function giveUp(why) { if (dead) return; dead = true; world.stop(); off(); onGiveUp(why); }

  function frame(dt, t) {
    const to = scrollY;
    const far = Math.abs(to - pos) > page.vh * 3.5;
    pos = far ? to : pos + (to - pos) * (1 - Math.exp(-dt * 7));
    if (Math.abs(to - pos) < 0.3) pos = to;
    for (const i of [0, 1]) sway[i] += (point[i] - sway[i]) * (1 - Math.exp(-dt * 2));
    place(t);
    pace(dt);
  }

  // Draw only while there is something to see.
  let near = true;
  const wanted = () => !dead && near && !document.hidden && scrollY < page.end;
  const check = () => { if (wanted()) { if (!world.running) { pos = scrollY; world.start(frame); } } else if (world.running) world.stop(); };
  const seen = new IntersectionObserver((e) => { near = e.at(-1).isIntersecting; check(); });
  const sized = new ResizeObserver(() => { measure(); });
  const pointer = (e) => { if (e.pointerType === 'mouse') point = [e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5]; };
  const lost = (e) => { e.preventDefault(); giveUp('context lost'); };
  function off() {
    seen.disconnect(); sized.disconnect();
    removeEventListener('scroll', check); document.removeEventListener('visibilitychange', check);
    removeEventListener('pointermove', pointer); canvas.removeEventListener('webglcontextlost', lost);
  }

  const api = {
    world, pageMap: () => page, hold: false,
    /** Draw one exact frame for a scroll position, no easing. For stills and tests. */
    snap(y = scrollY, steps = 16) { pos = y; place(world.time); world.settle(); for (let i = 0; i < steps; i++) world.step(0.1); world.render(); },
    get sharpness() { return steps[step]; },
    stop: () => giveUp('stopped'),
  };

  measure();
  pos = scrollY;
  place(0);
  world.settle();
  world.step(0.03); world.render();
  await new Promise(requestAnimationFrame);
  if (canvas.getContext('webgl2')?.isContextLost()) { giveUp('context lost'); return api; }
  canvas.addEventListener('webglcontextlost', lost);
  addEventListener('scroll', check, { passive: true });
  addEventListener('pointermove', pointer, { passive: true });
  document.addEventListener('visibilitychange', check);
  seen.observe(stage); sized.observe(stage); sized.observe(root);
  onReady();
  check();
  return api;
}
