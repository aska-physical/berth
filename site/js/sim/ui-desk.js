// The desk: builds the marina, hands the camera to the modes, and lays the
// paperwork over it. Panels never talk to each other; they ask `app`, and they
// redraw from the marina's own state.

import { createWorld, pickQuality } from '../scene/world.js';
import { LAYOUT } from '../model/layout.js';
import { STATION } from '../model/stations.js';
import { runChecks } from '../model/checks.js';
import { $, view, reducedMotion } from '../shared/ui.js';
import { createModes } from './modes.js';
import { createMap } from './map.js';
import { createTouch } from './touch.js';
import { el, coarse, layoutMode, makeAnnouncer, store, CLOSE } from './ui-kit.js';
import { createMarkers } from './ui-markers.js';
import { createBar, createTop, MODES } from './ui-bar.js';
import { createLens, LENSES, LENS } from './ui-lens.js';
import { createStation } from './ui-station.js';
import { createBerth } from './ui-berth.js';
import { createTray } from './ui-tray.js';
import { createTourNote, createWalkNote, createHelmNote } from './ui-hud.js';
import { createOpening } from './ui-open.js';

const root = $('#main'), stage = $('#stage'), head = $('.site-head');
const announce = makeAnnouncer($('#live'));

/**
 * @param {object} plan the loading drawing, from ui-plan.js
 * @param {(keep: object) => void} again builds everything afresh, for a change of picture quality
 * @param {{ state: object, mode: string, station: string }} [keep] where the visitor was
 */
export async function openDesk(plan, again, keep) {
  const wish = store.get('quality', 'auto');
  const quality = ['low', 'high'].includes(wish) ? wish : pickQuality();
  let world, modes;
  const canvas = el('<canvas id="view" tabindex="0" aria-label="The marina in 3D. Use the buttons below to choose how to look round."></canvas>');
  stage.append(canvas);
  // Show the focus frame when Tab reaches the view, and drop it once the visitor starts to move
  let tabbed = false;
  const sawTab = (e) => { tabbed = e.key === 'Tab'; if (!tabbed) canvas.classList.remove('ring'); };
  addEventListener('keydown', sawTab, true);
  canvas.addEventListener('focus', () => canvas.classList.toggle('ring', tabbed));
  canvas.addEventListener('blur', () => canvas.classList.remove('ring'));
  try {
    world = await createWorld({ canvas, quality, adapt: wish !== 'high', state: { ...keep?.state, motion: !reducedMotion() }, onProgress: (p) => plan.set(0.1 + p * 0.87) });
    modes = createModes({ world, canvas, onEvent: (e) => onEvent(e) });
  } catch (e) { canvas.remove(); throw e; } // main.js turns this into a message with a way on

  // ── The desk: one object the panels ask ─────────────────────────
  const ui = el('<div class="ui"></div>');
  const left = el('<div class="col left"></div>'), right = el('<div class="col right"></div>'), centre = el('<div class="centre"></div>');
  const tags = el('<div class="tags" role="group" aria-label="Places in the marina"></div>');
  ui.append(left, centre, right);
  root.append(tags, ui);

  let ready = false, checks = null, checkedAt = null, wasMode = null, back = null, started = false;
  const app = {
    world, modes, layout: world.layout, announce, quality: ['low', 'high'].includes(wish) ? wish : 'auto', touch: coarse(),
    set: (patch) => world.set(patch),
    checks() { if (checkedAt !== world.state.tideRange) { checkedAt = world.state.tideRange; checks = runChecks({ tideRange: checkedAt }); } return checks; },
    get openId() { return station.id; },

    // Ways to look round
    go(mode, opts) {
      closeAll(['opening', 'station', 'berth', ...(mode === 'orbit' ? [] : ['lens']), ...(mode === 'helm' || layoutMode() !== 'wide' ? ['tray', 'lens'] : [])]);
      if (layoutMode() === 'phone') centre.querySelector('.tip')?.remove();
      if (mode === 'helm') helm.start();
      if (mode === 'helm' || mode === 'tour') app.setLens(null, { quiet: true });
      if (mode === 'orbit' && started) modes.flyTo('whole'); // Above always brings the whole marina back
      else modes.go(mode, opts);
      canvas.focus({ preventScroll: true });
    },
    fly(id, { keep } = {}) {
      chase = false;
      modes.flyTo(id);
      if (layoutMode() === 'phone' && !keep && station.id) station.sheet.go('peek');
    },
    /** Watch the dry-stack launch from rack to water, until the visitor takes hold of the view. */
    followLaunch() {
      app.fly('stack', { keep: true });
      if (layoutMode() === 'phone') station.sheet.go('half');
      chase = true;
    },
    /** The whole plan from straight above, shore at the top, like the drawing. */
    overhead() {
      closeAll(['station', 'berth', 'opening']);
      modes.go('orbit');
      reflow();
      // Stand far enough back for the whole basin to fit what the panels leave free
      const px = Math.max(900 / Math.max(160, innerHeight - pad.top - pad.bottom), 1010 / Math.max(200, innerWidth - pad.left - pad.right));
      const tan = Math.tan((modes.rig.fov('orbit') * Math.PI) / 360);
      modes.orbit.fly({ x: 390, y: 0, z: 400, d: (px * innerHeight) / (2 * tan), az: 0, pol: 0.1 });
    },
    sail(length) {
      if (modes.mode !== 'helm') { app.go('helm', { length }); return; }
      helm.start();
      modes.helm.restart(length);
      canvas.focus({ preventScroll: true });
    },
    stepAshore() { modes.go('walk'); canvas.focus({ preventScroll: true }); }, // the modes know which berth you are in
    pickStation(id, byKey) { app.fly(id); app.openStation(id, { byKey }); },
    openStation(id, { byKey, from } = {}) {
      closeRivals('station');
      station.show(id, { from: from || modes.mode });
      markers.select(id);
      walk.refresh();
      opened('station', byKey);
      if (!byKey) announce(`${STATION[id].name}.`);
    },
    openBerth(id, byKey) {
      closeRivals('berth');
      if (berth.show(id)) { opened('berth', byKey); announce(berth.words(id)); }
    },
    showPhases() { app.open('tray'); tray.pick('phases'); tray.step(1); },

    // Panels
    open(name, byKey) {
      const p = panels[name];
      if (!p || !p.node.hidden) return;
      closeRivals(name);
      p.node.hidden = false;
      if (name === 'opening') opening.show(true);
      if (name === 'lens' && !world.state.lens) app.setLens('fairways');
      opened(name, byKey);
    },
    close(name) {
      const p = panels[name];
      if (!p || p.node.hidden) return;
      const inside = p.node.contains(document.activeElement);
      if (p.hide) p.hide(); else p.node.hidden = true;
      if (name === 'station') { markers.select(null); walk.refresh(); }
      bar.setTool(name, false);
      app.reflow();
      if (inside) { if (back?.isConnected && back.offsetParent) back.focus({ preventScroll: true }); else canvas.focus({ preventScroll: true }); }
    },
    toggle(name, opener) {
      if (panels[name].node.hidden) { if (opener) back = opener; app.open(name); } else app.close(name);
      if (name === 'map') store.set('map', panels.map.node.hidden ? 'off' : 'on');
    },
    setLens(id, { quiet } = {}) {
      world.set({ lens: id });
      if (!quiet) announce(id ? LENS[id].said : 'Lens off.');
    },
    reflow: () => { flow = true; },

    // Menu
    async setSound(on) {
      store.set('sound', on ? 'on' : 'off');
      try {
        if (on && !sound) sound = (await import('./sound.js')).createSound(world, modes);
        if (sound) await (on ? sound.on() : sound.off());
      } catch (e) { on = false; console.warn('Sound could not start.', e); }
      top.setSound(on);
      announce(on ? 'Sound on.' : 'Sound off.');
    },
    setQuality(q) {
      if (q === app.quality) return;
      app.quality = q;
      store.set('quality', q);
      const next = q === 'auto' ? pickQuality() : q;
      top.setQuality(q, qualityWords(q, next));
      if (next !== world.quality) { announce('Redrawing the marina.'); rebuild(); }
    },
    menu(what) {
      if (what === 'help') app.open('opening');
      else if (what === 'clear') bare(true);
      else if (what === 'full') {
        const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        p?.catch?.(() => announce('This browser does not allow full screen here.'));
      }
    },
  };
  let sound = null, chase = false, flow = true, pad = { left: 0, right: 0, top: 0, bottom: 0 };

  const bar = createBar(root, app);
  const top = createTop(root, app);
  view.set(view.get()); // press the right half of the switch just made
  const opening = createOpening(left, app);
  const station = createStation(left, app);
  const berth = createBerth(left, app);
  const tray = createTray(right, app);
  const mapSlip = el(`<section class="slip map" id="map" aria-label="Map" hidden><div class="map-in"></div><button type="button" class="x" aria-label="Close the map">${CLOSE}</button></section>`);
  right.append(mapSlip);
  mapSlip.querySelector('.x').addEventListener('click', () => app.toggle('map'));
  const map = createMap(mapSlip.querySelector('.map-in'), { layout: world.layout, onGo: (to) => goFromMap(to) });
  const lens = createLens(centre, app);
  const tour = createTourNote(centre, app), walk = createWalkNote(centre, app), helm = createHelmNote(centre, app);
  const touch = createTouch($('#touch'), modes);
  const markers = createMarkers(tags, { world, modes, onPick: (id, byKey) => { back = document.activeElement; if (modes.mode === 'walk') app.openStation(id, { byKey, from: 'walk' }); else app.pickStation(id, byKey); } });
  const panels = { opening, station, berth, tray, lens, map: { node: mapSlip } };
  const qualityWords = (q, on) => (q === 'auto' ? `Auto picked ${on === 'high' ? 'full' : 'light'} for this device.` : on === 'high' ? 'Sharper water, shadows and glow.' : 'Lighter on the battery and older machines.');
  top.setQuality(app.quality, qualityWords(app.quality, world.quality));

  ready = true;

  // ── Which panels may stand together ─────────────────────────────
  const LEFT = ['opening', 'station', 'berth'];
  function closeRivals(name) {
    const size = layoutMode();
    const rivals = size === 'phone' ? Object.keys(panels) : size === 'mid' && (LEFT.includes(name) || name === 'tray') ? [...LEFT, 'tray'] : LEFT.includes(name) ? LEFT : [];
    closeAll(rivals.filter((r) => r !== name && !(r === 'opening' && !started)));
  }
  function closeAll(names) { names.forEach((n) => { if (panels[n].node.hidden) return; if (panels[n].hide) panels[n].hide(); else panels[n].node.hidden = true; if (n === 'station') markers.select(null); bar.setTool(n, false); }); app.reflow(); }
  function opened(name, byKey) {
    bar.setTool(name, true);
    if (layoutMode() === 'phone') panels[name].sheet?.go('half');
    app.reflow();
    if (byKey) requestAnimationFrame(() => (panels[name].node.querySelector('[role="tab"][aria-selected="true"], .seg button[aria-pressed="true"]') || panels[name].node).focus({ preventScroll: true }));
  }

  // ── Room for the centre panel, and the parts of the view that are covered ──
  function reflow() {
    flow = false;
    const w = innerWidth, size = layoutMode();
    document.body.dataset.size = size;
    const sheetOpen = size === 'phone' && ['opening', 'station', 'berth', 'tray', 'lens'].some((n) => !panels[n].node.hidden);
    document.body.classList.toggle('sheet-open', sheetOpen);
    mapSlip.classList.toggle('waits', size !== 'phone' && !tray.node.hidden && innerHeight < 940); // the tray needs the height
    let l0 = 0, r0 = 0;
    if (size !== 'phone') {
      const l = LEFT.some((n) => !panels[n].node.hidden) ? left.getBoundingClientRect().right : 0;
      const r = [tray.node, mapSlip].some((n) => !n.hidden) ? w - right.getBoundingClientRect().left : 0;
      l0 = l; r0 = tray.node.hidden ? 0 : r;
      const even = w - 2 * Math.max(l, r);
      const [a, b] = even >= 560 || (!l && !r) ? [Math.max(l, r), Math.max(l, r)] : [l, r];
      centre.style.setProperty('--l', `${a}px`); centre.style.setProperty('--r', `${b}px`);
    } else { centre.style.removeProperty('--l'); centre.style.removeProperty('--r'); }
    const tall = (n) => (n.offsetParent ? n.offsetHeight : 0);
    const under = size === 'phone' ? Math.max(0, ...[opening, station, berth, tray, lens, tour].map((p) => tall(p.node)), tall(helm.result)) : ['helm', 'tour'].includes(modes.mode) || !lens.node.hidden ? centre.offsetHeight * 0.85 : 0;
    pad = { left: l0, right: r0, top: size === 'phone' ? 60 : 0, bottom: bar.node.offsetHeight + under };
    if (!intro) modes.setInsets(document.body.classList.contains('bare') ? {} : pad);
    const cover = [head, top.node, bar.node, opening.node, station.node, berth.node, tray.node, mapSlip, lens.node, tour.node, helm.node, helm.result, walk.node].filter((n) => n && n.offsetParent !== null);
    markers.blocked = cover.map((n) => { const b = n.getBoundingClientRect(); return { x0: b.left, x1: b.right, y0: b.top, y1: b.bottom }; }).filter((b) => b.x1 > b.x0);
  }
  root.addEventListener('sheet', () => app.reflow());

  // ── Modes ───────────────────────────────────────────────────────
  const notes = { tour, walk, helm };
  function setMode(mode) {
    for (const [m, n] of Object.entries(notes)) n.node.hidden = m !== mode;
    if (mode !== 'helm') helm.result.hidden = true;
    if (mode === 'tour' && wasMode !== 'tour') { tour.reset(); closeAll(['station', 'berth']); }
    bar.setMode(mode);
    document.body.dataset.mode = mode;
    if (mode !== wasMode && started && mode !== 'helm' && mode !== 'tour') announce(`${MODES.find((m) => m.id === mode).way}.`);
    wasMode = mode;
    showHint();
    app.reflow();
  }
  let hintTimer = 0;
  function showHint() { document.body.classList.add('hinting'); clearTimeout(hintTimer); hintTimer = setTimeout(() => document.body.classList.remove('hinting'), 9000); }
  function goFromMap(to) {
    if (!to) return;
    if (to.station) { app.pickStation(to.station); return; }
    if (layoutMode() === 'phone') app.close('map');
    closeAll(['opening', 'station']);
    modes.goTo(to);
  }
  function onEvent(e) {
    if (!ready) return;
    if (e.type === 'mode') setMode(e.mode);
    else if (e.type === 'near') walk.setNear(e.id || null);
    else if (e.type === 'berth') { back = canvas; app.openBerth(e.id); }
    else if (e.type === 'helm') {
      if (e.state === 'berthed') helm.berthed(e);
      else if (e.state === 'entered') { helm.start(); setMode('helm'); announce(`At the wheel of a ${e.length} ft boat, out at sea. Your berth is ${e.berth}.`); }
      else if (e.state === 'inside') announce('Inside the breakwater. The water goes calm. The limit is 5 knots.');
      else if (e.state === 'touch') announce('You touched. Ease off.');
    }
  }

  // ── Hiding everything ───────────────────────────────────────────
  const bareSlip = $('#bare');
  function bare(on) {
    document.body.classList.toggle('bare', on);
    bareSlip.hidden = !on;
    markers.enabled = !on;
    announce(on ? 'View cleared. Press C to bring the controls back.' : 'Controls are back.');
    if (on) canvas.focus({ preventScroll: true });
    app.reflow();
  }
  bareSlip.querySelector('button').onclick = () => bare(false);

  // ── Keys ────────────────────────────────────────────────────────
  function onKey(e) {
    if (e.defaultPrevented && e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t.matches?.('input:not([type="range"]):not([type="radio"]), select, textarea')) return;
    const isBare = document.body.classList.contains('bare');
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'Escape') {
      if (isBare) return bare(false);
      if (top.isOpen) { top.open(false); top.node.querySelector('.menu-btn').focus(); return; }
      const name = ['opening', 'berth', 'station', 'lens', 'tray'].find((n) => !panels[n].node.hidden && !(n === 'opening' && !started));
      if (name) app.close(name);
      return;
    }
    const n = '1234'.indexOf(k);
    if (k.length === 1 && n >= 0) app.go(MODES[n].id);
    else if (k === 'c') bare(!isBare);
    else if (k === 'h' || k === '?') { if (isBare) bare(false); else if (started) { back = document.activeElement; if (opening.node.hidden) app.open('opening', true); else app.close('opening'); } }
    else if (isBare) return;
    else if (k === 't') { back = document.activeElement; if (tray.node.hidden) app.open('tray', true); else app.close('tray'); }
    else if (k === 'm') app.toggle('map');
    else if (k === 'l') {
      const ids = [...LENSES.map((q) => q.id), null];
      const next = ids[(ids.indexOf(world.state.lens) + 1) % ids.length];
      if (next && lens.node.hidden && !(layoutMode() === 'phone')) { closeRivals('lens'); lens.node.hidden = false; opened('lens'); }
      app.setLens(next);
      if (!next) app.close('lens');
    } else if (k === 'Enter' && modes.mode === 'walk' && walk.near && (t === canvas || t === document.body)) { back = document.activeElement; app.openStation(walk.near, { from: 'walk', byKey: true }); }
    else return;
    e.preventDefault();
  }
  addEventListener('keydown', onKey);

  // ── State, size, picture ────────────────────────────────────────
  const sync = (s) => { tray.sync(s); lens.sync(s); station.sync(s); bar.badge(s.lens); };
  world.onChange(sync);
  sync(world.state);
  const onResize = () => { world.resize(); markers.measure(); [station, berth, tray].forEach((p) => p.sheet.refresh()); app.reflow(); };
  addEventListener('resize', onResize);
  const onFull = () => top.setFull(!!document.fullscreenElement);
  document.addEventListener('fullscreenchange', onFull);

  // The marina lightens its own picture when a device falls behind (world.rung).
  // If full is still slow after that, offer the light one.
  let slow = 0, seen = 0;
  function pace(dt) {
    if (suggested || world.quality !== 'high' || !world.rung || document.hidden || ++seen < 60) return;
    slow = slow ? slow * 0.97 + dt * 0.03 : dt;
    const busy = layoutMode() === 'phone' && (modes.mode !== 'orbit' || document.body.classList.contains('sheet-open')); // it would cover the controls
    if (seen > 240 && slow > 0.045 && !busy) suggest();
  }
  let suggested = false;
  function suggest() {
    if (suggested) return; suggested = true;
    const tip = el('<div class="slip tip"><p>The picture is running slowly here.</p><button type="button" class="btn">Use the light picture</button><button type="button" class="linkish">Keep it</button></div>');
    tip.querySelector('.btn').addEventListener('click', () => { tip.remove(); app.setQuality('low'); });
    tip.querySelector('.linkish').addEventListener('click', () => { tip.remove(); app.reflow(); });
    centre.prepend(tip);
    document.body.classList.remove('hinting');
    app.reflow();
  }

  // Keep the forklift, and then the boat, in the picture
  const letGo = () => { chase = false; };
  ['pointerdown', 'wheel', 'touchstart'].forEach((n) => canvas.addEventListener(n, letGo, { passive: true }));
  function follow(dt) {
    const works = world.modules.works, s = works?.launchState?.();
    if (!s || modes.mode !== 'orbit') { chase = false; return; }
    if (modes.orbit.flying || (!s.running && s.progress < 1)) return;
    const f = works.focus(), g = modes.orbit.target, still = !world.state.motion;
    const k = still ? 1 : 1 - Math.exp(-dt * 1.6), slow = still ? 1 : 1 - Math.exp(-dt * 0.7);
    g.x += (f.x - g.x) * k; g.y += (f.y - g.y) * k; g.z += (f.z - g.z) * k;
    g.d += (165 - g.d) * slow; g.pol += (1.16 - g.pol) * slow;
    if (!s.running) chase = false;
  }

  // ── The frame ───────────────────────────────────────────────────
  let intro = null, mapClock = 0;
  function frame(dt) {
    if (chase) follow(dt);
    if (intro) intro(dt); else modes.update(dt);
    world.camera.updateMatrixWorld();
    if (flow) reflow();
    if (!intro) {
      markers.update();
      const note = notes[modes.mode];
      if (note && !note.node.hidden) note.update(dt);
      station.update(dt); tray.update(dt);
      mapClock += dt;
      if (!mapSlip.hidden && mapClock > 0.05) { mapClock = 0; map.update(modes.pose(), world.state); }
    }
    bar.update();
    pace(dt);
  }

  let gone = false;
  async function rebuild() {
    gone = true;
    const was = { state: { ...world.state, launch: 0 }, mode: modes.mode, station: station.id };
    document.body.classList.remove('ready');
    removeEventListener('keydown', onKey); removeEventListener('keydown', sawTab, true); removeEventListener('resize', onResize); document.removeEventListener('fullscreenchange', onFull); removeEventListener('hashchange', onHash);
    try { sound?.off(); } catch { /* it goes with the page */ }
    modes.dispose(); touch?.dispose?.(); world.dispose();
    [tags, ui, bar.node, top.node, canvas].forEach((n) => n.remove());
    $('#touch').replaceChildren();
    again(was);
  }

  // ── Opening move: the drawing turns into the place ──────────────
  setMode(modes.mode || 'orbit');
  app.reflow();
  await plan.full();
  if (gone) return;
  // simulation.html#helm or #pierA opens straight there, so other pages can point at a place
  const modeIn = (name) => (MODES.some((m) => m.id === name) ? name : name === 'above' ? 'orbit' : null);
  const wanted = keep ? keep.station || keep.mode : decodeURIComponent(location.hash.slice(1));
  const direct = modeIn(wanted);
  function onHash() { const h = decodeURIComponent(location.hash.slice(1)); if (modeIn(h)) app.go(modeIn(h)); else if (STATION[h]) app.pickStation(h); }
  addEventListener('hashchange', onHash);
  modes.flyTo('whole', { instant: true });
  const welcome = () => {
    document.body.classList.add('ready');
    started = true;
    if (layoutMode() === 'wide' && store.get('map', 'on') === 'on') app.open('map');
    if (direct) app.go(direct);
    else if (STATION[wanted]) app.pickStation(wanted);
    else { started = false; opening.show(false); started = true; app.reflow(); announce('The marina is open. Pick a way in.'); }
  };
  if (reducedMotion() || direct || STATION[wanted]) {
    world.start(frame);
    plan.node.classList.add('leave', 'quick');
    setTimeout(() => plan.remove(), 500);
    welcome();
  } else {
    const { THREE, camera } = world;
    modes.update(0.016);
    const to = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
    // Straight above, at the height where one foot on the water covers as many pixels as on the drawing
    const { k, cx, cz } = plan.view;
    const fov = 40, high = innerHeight / 2 / k / Math.tan((fov * Math.PI) / 360);
    const from = { pos: new THREE.Vector3(cx, high, cz), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), fov };
    const HOLD = 0.75, MOVE = 3.4;
    let t = 0;
    const place = (e) => {
      camera.position.lerpVectors(from.pos, to.pos, e);
      camera.quaternion.slerpQuaternions(from.quat, to.quat, e);
      camera.fov = from.fov + (to.fov - from.fov) * e;
      camera.updateProjectionMatrix();
    };
    place(0);
    intro = (dt) => {
      t += Math.min(dt, 0.05);
      const u = Math.max(0, Math.min(1, (t - HOLD) / MOVE));
      place(u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
      if (u >= 1) { intro = null; welcome(); app.reflow(); }
    };
    // A visitor in a hurry can cut it short
    const skip = () => { if (intro) t = HOLD + MOVE; };
    addEventListener('pointerdown', skip, { once: true }); addEventListener('keydown', skip, { once: true });
    world.start(frame);
    requestAnimationFrame(() => requestAnimationFrame(() => { plan.node.classList.add('leave'); setTimeout(() => plan.remove(), 1500); }));
  }
  if (store.get('sound') === 'on') {
    top.setSound(true);
    addEventListener('pointerdown', () => app.setSound(true), { once: true });
  }
  globalThis.__sim = { app, world, modes, panels, frame, onEvent }; // for the tests and the console
}
