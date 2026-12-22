// The chart margin along the bottom: a live bearing scale, the four ways to
// look round, short hints for the one in use, and the tools. Also the top right
// slip with the plain / engineering switch and the menu.

import { el, key, GLYPH, segments, fit2d } from './ui-kit.js';

export const MODES = [
  { id: 'tour', name: 'Tour', way: 'Show me round', line: 'Sit back and be flown past every part, with a short note at each.' },
  { id: 'walk', name: 'Walk', way: 'Walk it', line: 'Stroll the quay, go down a gangway and out along the piers.' },
  { id: 'helm', name: 'Helm', way: 'Bring a boat in', line: 'Take the wheel out at sea and find your way to a guest berth.' },
  { id: 'orbit', name: 'Above', way: 'Look from above', line: 'Turn the marina under you and open any part of it.' },
];

export const HINTS = {
  keys: {
    tour: [[['←', '→'], 'stop to stop'], [['Space'], 'pause']],
    walk: [[['W', 'A', 'S', 'D'], 'walk'], [['Shift'], 'faster'], [['drag'], 'look round'], [['click'], 'walk there']],
    helm: [[['W', 'S'], 'throttle'], [['A', 'D'], 'wheel'], [['V'], 'from above'], [['R'], 'start again']],
    orbit: [[['drag'], 'turn'], [['scroll'], 'closer'], [['click'], 'open a berth or a tag']],
  },
  // More keys for the same ways, for the help only: the bar has one line
  more: {
    walk: [[['Q', 'E'], 'turn']],
    helm: [[['X'], 'neutral']],
    orbit: [[['↑', '↓', '←', '→'], 'turn'], [['+', '−'], 'closer or further'], [['W', 'A', 'S', 'D'], 'move across']],
  },
  touch: {
    tour: 'Drag the picture to stop and look round.',
    walk: 'Left thumb walks, right thumb looks round.',
    helm: 'Lever for speed, wheel to steer.',
    orbit: 'One finger turns, two fingers zoom. Tap a berth or tag.',
  },
};
export const hintHTML = (list) => list.map(([ks, what]) => `<span class="hint">${ks.map(key).join('')} ${what}</span>`).join('');

export function createBar(host, app) {
  const node = el(`<div class="bar" id="bar">
    <canvas class="scale" aria-hidden="true"></canvas>
    <div class="bar-row">
      <div class="modes" role="group" aria-label="Ways to look round">${MODES.map((m, i) => `<button type="button" data-mode="${m.id}" title="${m.way} (${i + 1})">${GLYPH[m.id]}<span>${m.name}</span></button>`).join('')}</div>
      <p class="hints" aria-hidden="true"></p>
      <div class="tools" role="group" aria-label="Tools">
        <button type="button" data-tool="lens" aria-expanded="false" aria-controls="lens" title="Colour the marina by what we found (L)">Lenses</button>
        <button type="button" data-tool="tray" aria-expanded="false" aria-controls="tray" title="Change the tide, the weather, the build and the money (T)">Try it</button>
        <button type="button" data-tool="map" aria-expanded="false" aria-controls="map" title="Map (M)">Map</button>
      </div>
    </div>
    <p class="concept bar-concept">Concept only. No site is fixed. Test figures.</p>
  </div>`);
  host.append(node);
  node.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => app.go(b.dataset.mode)));
  node.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', (e) => app.toggle(b.dataset.tool, b, e.detail === 0)));
  const hints = node.querySelector('.hints');
  const scale = node.querySelector('.scale');

  let shown = { heading: 999, fov: 0, w: 0 };
  /** Bearing scale: each mark sits under the part of the view that lies on that bearing. */
  function drawScale(force) {
    const cam = app.world.camera, e = cam.matrixWorld.elements;
    let dx = -e[8], dz = -e[10];
    if (Math.hypot(dx, dz) < 0.12) { dx = e[4]; dz = e[6]; } // looking straight down: use the top of the screen
    const heading = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const w = scale.clientWidth;
    if (!w || (!force && Math.abs(heading - shown.heading) < 0.04 && cam.fov === shown.fov && w === shown.w && (cam.view?.offsetX || 0) === shown.off)) return;
    shown = { heading, fov: cam.fov, w, off: cam.view?.offsetX || 0 };
    const { g, h } = fit2d(scale);
    const f = innerHeight / 2 / Math.tan((cam.fov * Math.PI) / 360);
    const mid = w / 2 - (cam.view?.enabled ? cam.view.offsetX : 0); // panels push the middle of the view aside
    const at = (b) => { const d = ((b - heading + 540) % 360) - 180; return Math.abs(d) > 80 ? null : mid + f * Math.tan((d * Math.PI) / 180); };
    const ink = '#f6f0dc', first = Math.floor((heading - 80) / 5) * 5;
    g.fillStyle = ink;
    g.fillRect(0, 0, w, 1.5);
    const labels = h > 16;
    for (let b = first; b < heading + 80; b += 5) {
      const x0 = at(b), x1 = at(b + 5);
      if (x0 === null || x1 === null || x1 < 0 || x0 > w) continue;
      if ((((b / 5) % 2) + 2) % 2 === 0) g.fillRect(x0, 0, x1 - x0, 5.5);
      if (!labels || b % 15) continue;
      const n = ((b % 360) + 360) % 360;
      const name = { 0: 'North', 45: 'NE', 90: 'East', 135: 'SE', 180: 'South', 225: 'SW', 270: 'West', 315: 'NW' }[n];
      g.fillRect(x0 - 0.75, 0, 1.5, name ? 9 : 8);
      g.font = `${name ? 720 : 520} 11.5px Archivo, Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText(name || String(n).padStart(3, '0'), x0, 10);
    }
    g.fillRect(0, 5.5, w, 1);
    // where you are looking
    g.fillStyle = '#ff69ae';
    g.beginPath(); g.moveTo(mid, 9); g.lineTo(mid - 5, 0); g.lineTo(mid + 5, 0); g.closePath(); g.fill();
  }

  return {
    node,
    setMode(mode) {
      node.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      hints.innerHTML = app.touch ? HINTS.touch[mode] || '' : hintHTML(HINTS.keys[mode] || []);
    },
    setTool(name, on) { node.querySelector(`[data-tool="${name}"]`)?.setAttribute('aria-expanded', String(on)); },
    badge(lens) { node.querySelector('[data-tool="lens"]').classList.toggle('live', !!lens); },
    update: drawScale,
  };
}

export function createTop(host, app) {
  const node = el(`<div class="top">
    <div class="switch" role="group" aria-label="How much detail"><button type="button" data-view-set="plain">Plain</button><button type="button" data-view-set="engineering">Engineering</button></div>
    <button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu">Menu</button>
    <div class="slip menu" id="menu" hidden>
      <div class="menu-row menu-view"><span>Detail</span><div class="switch" role="group" aria-label="How much detail"><button type="button" data-view-set="plain">Plain</button><button type="button" data-view-set="engineering">Engineering</button></div></div>
      <div class="menu-row"><span>Sound</span><div data-slot="sound"></div></div>
      <div class="menu-row"><span>Picture</span><div data-slot="quality"></div></div>
      <p class="menu-note" data-slot="note"></p>
      <button type="button" class="menu-item" data-do="full"><span>Full screen</span></button>
      <button type="button" class="menu-item" data-do="clear"><span>Clear the view</span>${key('C')}</button>
      <button type="button" class="menu-item" data-do="help"><span>${app.touch ? 'Help' : 'Help and keys'}</span>${key('H')}</button>
    </div>
  </div>`);
  host.append(node);
  const btn = node.querySelector('.menu-btn'), menu = node.querySelector('.menu');
  const open = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', String(on)); app.reflow(); };
  btn.addEventListener('click', () => open(menu.hidden));
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !node.contains(e.target)) open(false); }, { signal: app.signal });
  const sound = segments({ label: 'Sound', value: 'off', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }], onPick: (v) => app.setSound(v === 'on') });
  const quality = segments({ label: 'Picture quality', value: app.quality, options: [{ value: 'auto', label: 'Auto' }, { value: 'low', label: 'Light' }, { value: 'high', label: 'Full' }], onPick: (v) => app.setQuality(v) });
  node.querySelector('[data-slot="sound"]').append(sound.node);
  node.querySelector('[data-slot="quality"]').append(quality.node);
  const note = node.querySelector('[data-slot="note"]');
  const full = node.querySelector('[data-do="full"]');
  if (!document.fullscreenEnabled) full.remove();
  node.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => { open(false); app.menu(b.dataset.do); }));
  return {
    node, open,
    get isOpen() { return !menu.hidden; },
    setSound: (on) => sound.set(on ? 'on' : 'off'),
    setQuality: (q, words) => { quality.set(q); note.textContent = words; },
    setFull: (on) => { full.querySelector('span').textContent = on ? 'Leave full screen' : 'Full screen'; },
  };
}
