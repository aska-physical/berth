// The lenses: colour laid over the marina by what the research found. Each one
// comes with its key and its finding in one line.

import { berthYield } from '../model/finance.js';
import { YIELD_RAMP } from '../scene/lenses.js';
import { ASSUMED } from '../model/reference.js';
import { el, segments, CLOSE } from './ui-kit.js';

const Y = berthYield();
const lo = Math.min(...Y.map((b) => b.perSqFtYear)), hi = Math.max(...Y.map((b) => b.perSqFtYear));
const usd = (n) => `$${n.toFixed(2)}`;
const swatch = (c, name, kind = '') => `<li><i class="sw ${kind}" style="--c:${c}"></i>${name}</li>`;

export const LENSES = [
  {
    id: 'fairways', name: 'Lanes',
    key: `<ul class="key">${swatch('#ffc05a', 'Width of each lane', 'line')}${swatch('#4fd696', 'Room to turn, to pass, to queue', 'line')}</ul>`,
    finding: `Lanes are ${ASSUMED.fairwayFactor} times the longest boat beside them. That is the minimum for motor boats. Sailing boats want 1.75.`,
    said: 'Lanes. Every gap between piers, measured.',
  },
  {
    id: 'yield', name: 'Earnings',
    key: `<div class="ramp"><span class="num">${usd(lo)}</span><i style="background:linear-gradient(to right,${YIELD_RAMP.join(',')})"></i><span class="num">${usd(hi)}</span></div><p class="ramp-cap">Rent a year for each square foot of water a berth uses</p>`,
    finding: 'Small berths earn the most from water. Large ones earn the most from each foot of pier. Whichever is scarce at the site decides the mix.',
    said: `Earnings. Small berths earn ${usd(hi)} a square foot a year, the largest ${usd(lo)}.`,
  },
  {
    id: 'services', name: 'Services',
    key: `<ul class="key">${swatch('#f5c02c', 'Power', 'line')}${swatch('#8fdbe8', 'Water', 'line')}${swatch('#ff4fa0', 'Data', 'line')}</ul>`,
    finding: 'The lines run under a lid along every walk, with a meter at each berth. A fault shows up as an odd reading, and one section opens to mend it.',
    said: 'Services. Power, water and data inside the pier.',
    goTo: { station: 'dock', label: 'Go down to the trench' },
  },
  {
    id: 'proof', name: 'Proof',
    key: `<ul class="key">${swatch('#ff69ae', 'Assumed')}${swatch('#8fdbe8', 'Calculated')}</ul>`,
    finding: 'Nothing here is site-proved or signed off. That takes a real site, surveys and a licensed engineer.',
    said: 'Proof. Magenta parts are assumed, blue parts are calculated.',
  },
];
export const LENS = Object.fromEntries(LENSES.map((l) => [l.id, l]));

/** Key and finding for one lens, for use inside any slip. */
export const legendHTML = (id) => (LENS[id] ? `<div class="legend" data-lens="${id}">${LENS[id].key}<p class="finding">${LENS[id].finding}</p></div>` : '');

export function createLens(host, app) {
  const node = el(`<section class="slip lens" id="lens" aria-label="Lenses" hidden>
    <div class="lens-head"></div>
    <div class="lens-body"></div>
  </section>`);
  host.append(node);
  const seg = segments({
    label: 'Lenses', value: 'off', cls: 'seg-wide',
    options: [...LENSES.map((l) => ({ value: l.id, label: l.name })), { value: 'off', label: 'Off' }],
    onPick: (v) => app.setLens(v === 'off' ? null : v),
  });
  const head = node.querySelector('.lens-head');
  const x = el(`<button type="button" class="x" aria-label="Close lenses">${CLOSE}</button>`);
  x.addEventListener('click', () => app.close('lens'));
  head.append(seg.node, x);
  const body = node.querySelector('.lens-body');
  let now;
  return {
    node,
    sync(state) {
      if (state.lens === now) return;
      now = state.lens;
      seg.set(now || 'off');
      const l = LENS[now];
      body.innerHTML = l ? legendHTML(now) : '<p class="finding">Pick a lens to colour the marina by what we found.</p>';
      if (l) {
        const b = el(`<button type="button" class="linkish">${l.goTo ? l.goTo.label : 'See it from straight above'}</button>`);
        b.addEventListener('click', () => (l.goTo ? app.fly(l.goTo.station) : app.overhead()));
        body.querySelector('.legend').append(b);
      }
      app.reflow();
    },
  };
}
