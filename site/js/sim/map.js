// The chart in the corner: land in buff, water dark, the visitor in magenta.
// North is the shore, at the top. Tap anywhere to go there.

import { STATIONS } from '../model/stations.js';
import { opensIn } from './orbit.js';

const NS = 'http://www.w3.org/2000/svg';
const VIEW = { x0: -128, z0: -432, x1: 1012, z1: 938 };
const n1 = (v) => Math.round(v * 10) / 10;
const box = (r, cls, rx = 0) => `<rect class="${cls}" x="${n1(r.x0)}" y="${n1(r.z0)}" width="${n1(r.x1 - r.x0)}" height="${n1(r.z1 - r.z0)}"${rx ? ` rx="${rx}"` : ''}/>`;
const line = (pts) => `M${pts.map((p) => `${n1(p.x)} ${n1(p.z)}`).join('L')}`;

export function createMap(el, { layout, onGo = () => {} }) {
  const L = layout.land, B = layout.breakwater, w = VIEW.x1 - VIEW.x0, h = VIEW.z1 - VIEW.z0;
  const ph = (p, body) => `<g data-phase="${p}">${body}</g>`;
  const marks = STATIONS.filter((s) => s.marker !== false).map((s) => {
    // Fixed spots that keep the marks apart and off the lettering
    const at = { dock: [layout.piers[1].x, 26], guest: [layout.piers[1].x, 158], entrance: [B.entrance.mid.x, B.entrance.mid.z] }[s.id] || [s.anchor.x, s.anchor.z];
    return { id: s.id, name: s.name, x: at[0], z: at[1], land: at[1] < 0, phase: opensIn(layout, s.id) };
  });

  el.innerHTML = `<svg class="simmap" viewBox="${VIEW.x0} ${VIEW.z0} ${w} ${h}" role="group" aria-label="Chart of the marina. Land is at the top. Choose a place to go there.">
    <defs><radialGradient id="simmap-cone" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="230"><stop offset="0" stop-color="#ff69ae" stop-opacity=".72"/><stop offset="1" stop-color="#ff69ae" stop-opacity="0"/></radialGradient></defs>
    <rect class="m-sea" x="${VIEW.x0}" y="${VIEW.z0}" width="${w}" height="${h}"/>
    <path class="m-basin" d="${line(layout.basin)}Z"/>
    <path class="m-land" d="M${VIEW.x0} ${VIEW.z0}H${VIEW.x1}V-62C${VIEW.x1 - 40} -40 ${layout.bounds.x1 + 60} -8 ${layout.bounds.x1} 0H${n1(layout.bounds.x0)}C-104 -4 -118 -12 ${VIEW.x0} -22Z"/>
    ${ph(1, `${box(L.parking, 'm-park', 6)}${box(L.clubhouse, 'm-house')}${box(L.shop, 'm-house')}`)}
    ${ph(2, `${box(L.lawn, 'm-lawn', 8)}${box(L.stack, 'm-house')}${box(L.yard, 'm-yard', 4)}`)}
    ${ph(3, L.cabins.map((c) => box(c, 'm-house')).join(''))}
    <path class="m-rock" d="${line(B.main)}"/><path class="m-rock" d="${line(B.spur)}"/>
    <circle class="m-red" cx="${n1(B.entrance.a.x)}" cy="${n1(B.entrance.a.z)}" r="15"/><circle class="m-green" cx="${n1(B.entrance.b.x)}" cy="${n1(B.entrance.b.z)}" r="15"/>
    ${layout.piers.map((p) => ph(p.phase, `<path class="m-finger" d="${p.fingers.map((f) => `M${n1(p.x)} ${n1(f.z)}h${n1((f.side === 'W' ? -1 : 1) * (p.half + f.length))}`).join('')}"/><path class="m-pier" d="M${n1(p.x)} -4V${n1(p.z1 + 5)}M${n1(p.x - 33)} ${n1(p.z1 + 5)}h66"/><text class="m-letter" x="${n1(p.x)}" y="${n1(p.z1 + 92)}">${p.id}</text>`)).join('')}
    <path class="m-pier" d="M${n1(layout.fuel.x)} -4V${layout.fuel.z1}"/>
    <path class="m-track" d=""/><circle class="m-target" r="24" visibility="hidden"/>
    <g class="m-marks">${marks.map((m, i) => `<g class="m-mark${m.land ? ' on-land' : ''}" data-id="${m.id}" data-phase="${m.phase}" role="button" tabindex="${i ? -1 : 0}" aria-label="${m.name}. Go there." transform="translate(${n1(m.x)} ${n1(m.z)})"><circle class="m-hit" r="46"/><path class="m-dot" d="M0-19 19 0 0 19-19 0Z"/></g>`).join('')}</g>
    <g class="m-me" visibility="hidden"><path class="m-cone" d="" fill="url(#simmap-cone)"/><path class="m-boat" d="M0-34C14-20 17-4 15 26H-15C-17-4-14-20 0-34Z"/><path class="m-arrow" d="M0-40 28 32 0 16-28 32Z"/></g>
  </svg>`;
  const svg = el.firstElementChild, q = (s) => svg.querySelector(s);
  const me = q('.m-me'), cone = q('.m-cone'), arrow = q('.m-arrow'), boat = q('.m-boat'), track = q('.m-track'), target = q('.m-target');
  const nodes = [...svg.querySelectorAll('.m-mark')];

  // Keep the arrow the same size on screen whatever size the chart is drawn
  let unit = 5;
  const fit = () => { const wide = svg.getBoundingClientRect().width; if (wide) unit = w / wide; };
  const watch = new ResizeObserver(fit); watch.observe(svg); fit();

  const toChart = (e) => { const m = svg.getScreenCTM(); if (!m) return null; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, z: p.y }; };
  svg.addEventListener('click', (e) => {
    const p = toChart(e); if (!p) return;
    const open = marks.filter((m) => m.phase <= phase), near = open.map((m) => ({ m, d: Math.hypot(m.x - p.x, m.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < Math.min(34, 9 * unit)) onGo({ x: near.m.x, z: near.m.z, station: near.m.id });
    else onGo({ x: p.x, z: p.z });
  });
  svg.addEventListener('keydown', (e) => {
    const i = nodes.indexOf(e.target.closest('.m-mark')); if (i < 0) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onGo({ x: marks[i].x, z: marks[i].z, station: marks[i].id }); return; }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!dir) return;
    e.preventDefault(); e.stopPropagation();
    // the nearest mark that lies that way
    const a = marks[i]; let best = -1, score = 1e9;
    marks.forEach((m, k) => { if (k === i || m.phase > phase) return; const dx = m.x - a.x, dz = m.z - a.z, f = dx * dir[0] + dz * dir[1], s = Math.abs(dx * dir[1]) + Math.abs(dz * dir[0]); if (f > 8 && f + s * 2.2 < score) { score = f + s * 2.2; best = k; } });
    if (best >= 0) { nodes.forEach((n, k) => n.setAttribute('tabindex', k === best ? 0 : -1)); nodes[best].focus(); }
  });

  let phase = 0, last = '', trackOf = null;
  return {
    svg,
    /** pose from modes.pose(), state from world.state */
    update(pose, state = {}) {
      if (state.phase && state.phase !== phase) {
        phase = state.phase;
        svg.querySelectorAll('[data-phase]').forEach((g) => { const later = +g.dataset.phase > phase; g.classList.toggle('later', later); if (g.classList.contains('m-mark')) g.setAttribute('aria-hidden', String(later)); });
      }
      if (!pose) return;
      const m = 13 * unit, x = Math.max(VIEW.x0 + m, Math.min(VIEW.x1 - m, pose.x)), z = Math.max(VIEW.z0 + m, Math.min(VIEW.z1 - m, pose.z)); // off the chart: wait at its edge
      const off = x !== pose.x || z !== pose.z, helm = pose.mode === 'helm', deg = (pose.heading * 180) / Math.PI;
      const key = `${n1(x)},${n1(z)},${Math.round(deg * 2)},${pose.mode},${n1(unit)}`;
      if (key !== last) {
        last = key;
        const k = (unit * 17) / 72; // arrow about 17 px long
        me.setAttribute('visibility', 'visible');
        me.setAttribute('transform', `translate(${n1(x)} ${n1(z)}) rotate(${n1(deg)})`);
        arrow.setAttribute('transform', `scale(${n1(k * 100) / 100})`); boat.setAttribute('transform', `scale(${n1(k * 100) / 100})`);
        arrow.style.display = helm ? 'none' : ''; boat.style.display = helm ? '' : 'none';
        const r = helm ? 0 : pose.mode === 'walk' ? 40 * unit : 230, a = 0.5;
        cone.setAttribute('d', r ? `M0 0L${n1(-Math.sin(a) * r)} ${n1(-Math.cos(a) * r)}A${n1(r)} ${n1(r)} 0 0 1 ${n1(Math.sin(a) * r)} ${n1(-Math.cos(a) * r)}Z` : '');
        me.classList.toggle('off', off);
      }
      if (pose.track !== trackOf) { trackOf = pose.track; track.setAttribute('d', trackOf ? line(trackOf.filter((_, i) => i % 3 === 0 || i === trackOf.length - 1)) : ''); }
      target.setAttribute('visibility', pose.target ? 'visible' : 'hidden');
      if (pose.target) { target.setAttribute('cx', n1(pose.target.x)); target.setAttribute('cy', n1(pose.target.z)); }
    },
    dispose() { watch.disconnect(); el.replaceChildren(); },
  };
}
