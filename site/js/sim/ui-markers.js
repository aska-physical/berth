// Station markers: real buttons that stand over the 3D marina like tags on a
// chart. They are placed every frame, step up out of each other's way, and go
// when they are far off, behind you or under a panel.

import { STATIONS } from '../model/stations.js';
import { flag } from '../shared/ui.js';
import { el, esc } from './ui-kit.js';
import { opensIn } from './orbit.js';

const RISE = [18, 52, 86]; // stem lengths in px: low, middle, high
// A lens puts its own labels on these parts, so their tags step aside
const UNDER = { fairways: ['entrance', 'pierA', 'pierD', 'guest', 'dock', 'fuel'], yield: ['pierA', 'pierD', 'guest', 'dock'], proof: STATIONS.map((s) => s.id) };

export function createMarkers(host, { world, modes, onPick }) {
  const v = new world.THREE.Vector3();
  const items = STATIONS.filter((s) => s.marker !== false).map((s) => {
    const node = el(`<button type="button" class="mk" data-id="${s.id}" hidden><span class="mk-stem"></span><span class="mk-dot"></span><span class="mk-tag">${s.pier ? flag(s.pier, '') : ''}<span class="${s.water ? 'wet' : 'dry'}">${esc(s.short)}</span></span></button>`);
    node.querySelector('.flag')?.setAttribute('aria-hidden', 'true');
    node.querySelector('.flag')?.removeAttribute('role');
    node.setAttribute('aria-label', `${s.name}. Open.`);
    node.addEventListener('click', (e) => onPick(s.id, e.detail === 0));
    node.style.zIndex = 3;
    host.append(node);
    return { s, node, phase: opensIn(world.layout, s.id), w: 0, h: 0, level: 0, wait: 0, shown: false };
  });
  let blocked = []; // screen rectangles covered by panels
  let selected = null;
  let enabled = true;

  const measure = () => items.forEach((m) => { const t = m.node.querySelector('.mk-tag'); const was = m.node.hidden; m.node.hidden = false; m.w = t.offsetWidth; m.h = t.offsetHeight; m.node.hidden = was; });
  measure();
  document.fonts?.ready.then(measure);

  const hit = (a, b, pad) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
  const show = (m, on) => { if (m.shown !== on) { m.shown = on; m.node.hidden = !on; } };

  /** How far off a tag may stand, by mode. */
  const reach = (mode) => (mode === 'walk' ? 420 : mode === 'orbit' ? 2600 : mode === 'tour' ? 4000 : 0);

  return {
    items,
    set enabled(on) { enabled = on; if (!on) items.forEach((m) => show(m, false)); },
    set blocked(rects) { blocked = rects; },
    select(id) { selected = id; items.forEach((m) => m.node.classList.toggle('on', m.s.id === id)); },
    focus(id) { const m = items.find((q) => q.s.id === id); if (m && !m.node.hidden) m.node.focus(); },
    measure,
    update() {
      if (!enabled) return;
      const W = innerWidth, H = innerHeight;
      const mode = modes.mode, far = reach(mode);
      const tourAt = mode === 'tour' ? modes.status()?.id : null;
      const cam = world.camera.position;
      const wet = world.waterY();
      const placed = [];
      const order = selected ? [...items].sort((a, b) => (b.s.id === selected) - (a.s.id === selected)) : items;
      for (const m of order) {
        const a = m.s.anchor;
        const y = a.y + (m.s.water ? wet : 0);
        const d = Math.hypot(a.x - cam.x, a.z - cam.z, y - cam.y);
        if (d > far || d < 22 || world.state.phase < m.phase || (mode === 'tour' && m.s.id !== tourAt) || (mode === 'orbit' && UNDER[world.state.lens]?.includes(m.s.id))) { show(m, false); continue; }
        v.set(a.x, y, a.z).project(world.camera);
        const x = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
        if (v.z > 1 || x < m.w / 2 + 4 || x > W - m.w / 2 - 4 || sy < 40 || sy > H - 40) { show(m, false); continue; }
        const rect = (lv) => ({ x0: x - m.w / 2, x1: x + m.w / 2, y0: sy - RISE[lv] - m.h, y1: sy - RISE[lv] });
        const free = (lv, pad) => { const r = rect(lv); return r.y0 > 4 && !placed.some((q) => hit(r, q, pad)); };
        let lv = m.level;
        if (!free(lv, 5)) { lv = [0, 1, 2].find((n) => free(n, 5)) ?? -1; m.wait = 30; }
        else if (lv > 0 && --m.wait < 0) { const lower = [0, 1, 2].find((n) => n < lv && free(n, 12)); if (lower !== undefined) { lv = lower; m.wait = 30; } }
        if (lv < 0 || blocked.some((b) => hit(rect(lv), b, -2))) { show(m, false); continue; }
        if (lv !== m.level) { m.level = lv; m.node.style.setProperty('--rise', `${RISE[lv]}px`); m.node.style.zIndex = 3 - lv; } // a tall stem passes behind a low tag
        placed.push(rect(lv));
        show(m, true);
        m.node.style.transform = `translate(${Math.round(x * 2) / 2}px,${Math.round(sy * 2) / 2}px)`;
        m.node.style.setProperty('--near', d < 260 ? 1 : d > 1500 ? 0.86 : 0.94);
      }
    },
  };
}
