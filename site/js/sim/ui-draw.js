// Live drawings used inside the slips. Dark ground, bright thick lines.

import { waveHeight } from '../scene/waves.js';
import { gangway } from '../model/checks.js';
import { DOCK, ASSUMED } from '../model/reference.js';
import { LAYOUT } from '../model/layout.js';
import { el, fit2d, lerp } from './ui-kit.js';

const C = { shoal: '#8fdbe8', buff: '#f7e3a0', ok: '#4fd696', watch: '#ffc05a', bad: '#ff7d69', soft: '#b4cccb', text: '#f6f0dc' };
const E = LAYOUT.breakwater.entrance.mid, D = LAYOUT.piers.at(-1);
const SPOTS = [
  { name: 'Open sea', x: E.x + 420, z: E.z + 420, color: C.shoal },
  { name: 'Beside Pier D', x: D.x + D.half + D.longest + 40, z: (D.z0 + D.z1) / 2, color: C.ok },
];

/** Two live wave traces to one scale: outside the breakwater and in. */
export function createTraces(world) {
  const node = el(`<figure class="traces">
    ${SPOTS.map((s, i) => `<div class="trace"><p><span class="wet">${s.name}</span><b class="num" data-h="${i}"></b></p><canvas data-t="${i}" aria-hidden="true"></canvas></div>`).join('')}
    <figcaption>Wave height, both to one scale. This shows the idea of shelter. A real site needs real wave data.</figcaption>
  </figure>`);
  const cv = [...node.querySelectorAll('canvas')], out = [...node.querySelectorAll('b')];
  let clock = 0;
  return {
    node,
    update(dt) {
      clock += dt;
      if (clock < 0.05 || !node.offsetParent) return;
      clock = 0;
      SPOTS.forEach((s, i) => {
        const { g, w, h } = fit2d(cv[i]);
        const n = 90, span = 11;
        let a = Infinity, b = -Infinity;
        const y = Array.from({ length: n }, (_, k) => {
          const v = waveHeight(world.shelter, s.x, s.z, world.time - span * (1 - k / (n - 1)), world.live.storm);
          a = Math.min(a, v); b = Math.max(b, v);
          return v;
        });
        g.strokeStyle = 'rgba(143,219,232,.3)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
        g.strokeStyle = s.color; g.lineWidth = 2.5; g.lineJoin = 'round';
        g.beginPath();
        y.forEach((v, k) => { const px = (k / (n - 1)) * w, py = h / 2 - (v / 3.1) * (h / 2 - 2); if (k) g.lineTo(px, py); else g.moveTo(px, py); });
        g.stroke();
        out[i].textContent = `${(b - a).toFixed(1)} ft`;
      });
    },
  };
}

/** Side section of quay, gangway and floating dock, true to scale, following the live tide. */
export function createTideDrawing(world) {
  const K = 2.05, X0 = 34, Y0 = 52; // px per foot, quay edge, high-water line
  const L = ASSUMED.gangwayLength;
  const quayY = Y0 - ASSUMED.quayAboveHighWater * K;
  const node = el(`<figure class="tide-fig">
    <svg viewBox="0 0 324 104" role="img" aria-label="Side view of the quay, the gangway and the floating dock">
      <path class="sea"/><path class="low"/><path class="high" d="M${X0} ${Y0}H324"/>
      <text x="320" y="${Y0 - 5}" text-anchor="end" class="t-soft">High water</text><text x="320" class="t-soft t-low" text-anchor="end">Low water</text>
      <path class="quay" d="M0 ${quayY}H${X0}V104H0Z"/>
      <path class="pile" d="M209 16V104"/>
      <g class="float"><path class="pod" d="M4 2h15v5H4zM30 2h15v5H30z"/><path class="deck" d="M0 0H50"/><path class="boat" d="M24 -3c1 6 5 9.500 11 9.5s10-3.5 11-9.5zM29 -3l2.5-7h7l2.5 7z"/></g>
      <path class="ramp"/><circle class="hinge" r="3" cx="${X0}" cy="${quayY}"/>
      <text class="t-slope" text-anchor="middle"></text>
    </svg>
    <figcaption><b class="num slope"></b> <span class="slope-word"></span></figcaption>
  </figure>`);
  const q = (s) => node.querySelector(s);
  let was = '';
  return {
    node,
    update() {
      const { tide, tideRange } = world.live;
      const sig = `${tide.toFixed(3)}|${tideRange.toFixed(2)}`;
      if (sig === was || !node.offsetParent) return;
      was = sig;
      const g = gangway({ tide, tideRange });
      const water = Y0 + tideRange * (1 - tide) * K;
      const deck = water - DOCK.deckAboveWater * K;
      const low = Y0 + tideRange * K;
      const end = X0 + L * K * Math.cos(Math.atan(g.slope));
      q('.sea').setAttribute('d', `M${X0} ${water}H324V104H${X0}Z`);
      q('.low').setAttribute('d', `M${X0} ${low}H324`);
      q('.t-low').setAttribute('y', low + 11);
      q('.t-low').style.opacity = tideRange > 1.5 ? 1 : 0;
      q('.float').setAttribute('transform', `translate(${end} ${deck})`);
      q('.ramp').setAttribute('d', `M${X0} ${quayY}L${end + 1} ${deck}`);
      const t = q('.t-slope');
      t.setAttribute('x', lerp(X0, end, 0.5)); t.setAttribute('y', (quayY + deck) / 2 - 9);
      t.textContent = `1 in ${g.oneIn.toFixed(1)}`;
      node.classList.toggle('steep', !g.ok);
      q('.slope').textContent = `1 in ${g.oneIn.toFixed(1)}`;
      q('.slope-word').textContent = g.ok ? 'Gentle enough for a wheelchair' : 'Too steep, past 1 in 12';
    },
  };
}

/** The sun's path over the day, with the hour on it. */
export function createSunPath(world) {
  const rise = 5.8, set = 19.2; // the same hours the sky uses
  const W = 300, H = 74, base = 56;
  const x = (h) => 12 + (h / 24) * (W - 24);
  const y = (h) => base - Math.sin(((h - rise) / (set - rise)) * Math.PI) * 44;
  const day = Array.from({ length: 40 }, (_, i) => rise + (i / 39) * (set - rise)).map((h) => `${x(h).toFixed(1)} ${y(h).toFixed(1)}`).join('L');
  const node = el(`<svg class="sun-path" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <path d="M0 ${base}H${W}" class="hor"/><path d="M${day}" class="arc"/>
    ${[6, 12, 18].map((h) => `<path class="tick" d="M${x(h)} ${base}v5"/><text class="t-soft" x="${x(h)}" y="${base + 15}" text-anchor="middle">${h}:00</text>`).join('')}
    <circle class="sun" r="7"/>
  </svg>`);
  const sun = node.querySelector('.sun');
  return {
    node,
    update() {
      const h = world.live.hour;
      const up = h > rise && h < set;
      sun.setAttribute('cx', x(h));
      sun.setAttribute('cy', up ? y(h) : base + 1);
      sun.classList.toggle('down', !up);
    },
  };
}

/** Two small berths with a flex finger between them, or one wide one without. */
export function flexDrawing() {
  return el(`<svg class="flex-fig" viewBox="0 0 300 92" role="img" aria-label="Two small berths with a finger between them become one wide berth">
    <path class="walk" d="M8 4h16v84H8z"/>
    <path class="fing" d="M24 4h90v7H24zM24 81h90v7H24z"/>
    <path class="fing flexf" d="M24 42.5h90v7H24z"/>
    <g class="two"><path d="M112 20c-6-6-16-7-30-7H34v14h48c14 0 24-1 30-7z"/><path d="M112 65c-6-6-16-7-30-7H34v14h48c14 0 24-1 30-7z"/></g>
    <g class="one"><path d="M122 30c-8-5-18-6-32-6H34v12h56c14 0 24-1 32-6zM122 62c-8-5-18-6-32-6H34v12h56c14 0 24-1 32-6z"/><path d="M44 36h42v20H44z"/></g>
    <path class="dim" d="M136 11v31M136 50v31" /><path class="dim dimw" d="M136 11v70"/>
    <text x="146" y="31" class="two">12 ft each</text><text x="146" y="70" class="two">boats to 30 ft</text>
    <text x="146" y="43" class="one">28 ft wide</text><text x="146" y="60" class="one">boats to about 33 ft</text>
  </svg>`);
}
