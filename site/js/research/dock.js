// How the dock works, drawn as two sections to true scale: quay to pier along
// the gangway, and a closer cut across the walk. One tide moves both.
// Slopes come from checks.js; nothing here has its own arithmetic for them.

import { LAYOUT } from '../model/layout.js';
import { ASSUMED, DOCK } from '../model/reference.js';
import { gangway, gangwayTideLimit } from '../model/checks.js';
import { EV } from '../model/evidence.js';
import { esc, reducedMotion, trackFill } from '../shared/ui.js';
import { r1, statusMark, seeded, dimArrow } from './plan.js';

const DECK = DOCK.deckAboveWater, QUAY = ASSUMED.quayAboveHighWater, LEN = ASSUMED.gangwayLength, DEEP = ASSUMED.basinDepth;
const PILE_TOP = DECK + 4; // the least a pile may stand above high water, before any surge
const LIMIT = gangwayTideLimit();
const FLAT = Math.sin(Math.atan(1 / 12)); // rise per foot of gangway at 1 in 12

const PARTS = {
  quay: { name: 'Quay', plain: `The solid edge of the land. It never moves. It is drawn ${QUAY} ft above high water.`, eng: 'Quay height is assumed. It adds to every drop, so half a foot off the quay gives the gangway half a foot more tide.' },
  gangway: { name: 'Gangway', plain: `An ${LEN} ft bridge from the quay to the dock. It hinges at the top and rolls at the bottom, so it tilts as the tide falls.`, eng: `At ${LEN} ft it holds 1 in 12 up to a ${r1(LIMIT)} ft tide range. US rules let a gangway stop at 80 ft even where the slope ends up steeper. Local code decides.`, ev: ['ada-gangway-1-12-80ft'] },
  limit: { name: 'Steepest allowed', plain: 'The dashed line falls 1 ft for every 12 ft along. A wheelchair can manage that. If the gangway drops below the line, it is too steep.', eng: 'Drawn from the hinge at 1 in 12, true scale.', ev: ['ada-gangway-1-12-80ft'] },
  pile: { name: 'Guide pile', plain: 'A post driven into the sea bed. It holds the dock in place sideways and carries none of its weight. The dock slides up and down it.', eng: 'Cut-off rule: top of pile at least 4 ft above the deck at design high water, storm surge included. The drawing shows 4 ft above the deck at normal high water, the bare minimum. Size, spacing and depth in the ground need soil data.', ev: ['guide-pile-cutoff', 'tall-piles-survive-surge'] },
  dock: { name: 'Floating dock', plain: `The part you walk on, ${DOCK.mainWalk} ft wide. It floats, so it moves with the water and the boats, never against them.`, eng: `Deck ${DOCK.deckMinIn} to ${DOCK.deckMaxIn} in above the water, drawn at 21 in. All four piers are over 300 ft long, where guidance asks for an 8 ft walk.`, ev: ['main-walk-width-california', 'deck-height-california'] },
  bed: { name: 'Sea bed', plain: `The floor of the basin, drawn ${DEEP} ft below low water. A depth survey decides the real figure, and how much digging there is.`, eng: 'Basin depth is assumed. A bigger tide range means a deeper cut below the same quay.' },
  boats: { name: 'Berthed boats', plain: 'Boats lie bow to the walk, so from here you see them end on. They rise with the dock.', eng: 'Spacing taken from the first berths on Pier B.' },
  pedestal: { name: 'Power pedestal', plain: 'One for each boat. Power and water, each with a meter, so every boat pays for what it uses.', eng: 'US electrical code also makes each pedestal a safety device: it has to trip on small leakage currents before they reach the water.', ev: ['gfpe-30-100-ma', 'nec-shore-power-demand'] },
  trench: { name: 'Service trench', plain: 'Power, water and data run under the walk in a channel with a lid. Lift the lid to reach them, one section at a time.', eng: 'Yellow is power, blue is water, pink is data. Pipe and cable sizes are not worked out yet.' },
  light: { name: 'Edge light', plain: 'A low light along each edge. It shows where the dock stops at night without shining on to the boats.', eng: 'Light levels and fittings are still to confirm.' },
  ring: { name: 'Life ring', plain: 'One at every pier gate. We propose rings and boarding ladders along the whole pier too.', eng: 'Ladders cut the time anyone spends in the water, where shore-power leakage is an added risk.', ev: ['gfpe-30-100-ma'] },
  fire: { name: 'Fire point', plain: 'The first drawing had one at each gate. That is no use at the far end, so we propose one every 75 ft.', eng: 'Extinguisher every 75 ft, hose connection every 150 ft with its own standing space outside the 8 ft walk.', ev: ['extinguisher-75-ft', 'standpipe-150-ft'] },
  finger: { name: 'Finger', plain: 'A narrow dock between boats, 4 to 5 ft wide. It gives every boat a side to step off.', eng: '4 ft for berths up to 40 ft, 5 ft above that.', ev: ['finger-width-california'] },
  boat: { name: 'Boat', plain: 'It floats beside the dock, so the step aboard is the same height at every tide.', eng: '21 in is a middle figure. 18 in suits small boats, 24 in suits large ones.', ev: ['deck-height-california', 'dock-freeboard-16-24'] },
  float: { name: 'Float', plain: 'Sealed boxes under the deck. They carry the dock, and everything on it.', eng: 'Material is open: concrete, aluminium or timber frame. The choice drives cost and life.', ev: ['dock-service-life-by-material'] },
};

// ── Label placing ────────────────────────────────────────────────
/**
 * Flags on poles. Each label sits left or right of its pole, in a row. A label
 * never touches another label, and no pole runs through a label nearer the
 * drawing. Searches for the fewest rows that manage it.
 * @param {{x:number, w:number}[]} items pole position and label width, px
 */
export function placeFlags(items, W, gap = 12) {
  const list = items.map((it, i) => ({ ...it, i })).sort((a, b) => a.x - b.x);
  const span = (it, side) => (side > 0 ? [it.x, it.x + it.w] : [it.x - it.w, it.x]);
  for (let rows = 1; rows <= 7; rows++) {
    const put = [];
    let budget = 30000;
    const ok = (a, b) => {
      if (a.row === b.row) return a.s[1] + gap <= b.s[0] || b.s[1] + gap <= a.s[0];
      const [far, near] = a.row > b.row ? [a, b] : [b, a];
      return far.x < near.s[0] - 5 || far.x > near.s[1] + 5;
    };
    const go = (k) => {
      if (k === list.length) return true;
      if (budget-- < 0) return false;
      for (let row = 0; row < rows; row++) for (const side of [1, -1]) {
        const s = span(list[k], side);
        if (s[0] < 0 || s[1] > W) continue;
        const c = { x: list[k].x, s, row, side, i: list[k].i };
        if (put.every((q) => ok(q, c))) { put.push(c); if (go(k + 1)) return true; put.pop(); }
      }
      return false;
    };
    if (go(0)) return { rows, places: put.sort((a, b) => a.i - b.i) };
  }
  return null;
}

// ── Drawing pieces, feet with y up ───────────────────────────────
const P = (pts, close = true) => 'M' + pts.map(([x, y]) => `${r1(x)} ${r1(-y * 10) / 10}`).join('L') + (close ? 'Z' : '');
const box = (x0, y0, x1, y1) => P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const pt = (d, cls = '') => `<path class="${cls}" d="${d}"/>`;
const mark = (x, y, t, cls = 'dimt', anchor = 'middle', dx = 0, dy = 4) => `<g class="lab" data-x="${x}" data-z="${-y}"><text class="${cls}" text-anchor="${anchor}" x="${dx}" y="${dy}">${t}</text></g>`;
const arrow = (x0, y0, x1, y1, h = 1) => `<path class="dim" d="${dimArrow(x0, -y0, x1, -y1, h)}"/>`;

function person(x, y, k = 1) { // 5.8 ft tall, walking
  return `<g class="person" transform="translate(${x} ${-y}) scale(${k} 1)"><circle cx="0.1" cy="-5.2" r=".56"/><path d="M0 -4.5Q.9 -4.3 .75 -2.9L.6 -2.4L1.1 -.05H.55L.05 -2L-.55 -.05H-1.1L-.5 -2.5L-.55 -3.7Q-.6 -4.4 0 -4.5Z"/></g>`;
}
function chair(x) { // on the gangway, facing down
  return `<g class="person" transform="translate(${x} 0)"><circle class="wheel" cx="0" cy="-1.05" r="1"/><circle class="wheel" cx="1.75" cy="-.35" r=".32"/><circle cx=".35" cy="-4.15" r=".52"/><path d="M-.25 -3.5Q.7 -3.7 .75 -2.6L.85 -1.95L2 -1.85L2.35 -.6L1.9 -.5L1.55 -1.3L-.1 -1.35Z"/></g>`;
}
/** Bow-on boat, water line at 0. */
const bowOn = (b) => pt(P([[-b / 2, 3.4], [-b * 0.44, 1.2], [-b * 0.3, -0.6], [0, -2], [b * 0.3, -0.6], [b * 0.44, 1.2], [b / 2, 3.4], [b * 0.2, 4.3], [0, 4.6], [-b * 0.2, 4.3]]), 'bh') + pt(P([[-b * 0.32, 4], [-b * 0.25, 6.6], [b * 0.25, 6.6], [b * 0.32, 4]]), 'bc') + pt(P([[-b * 0.24, 4.9], [-b * 0.2, 6], [b * 0.2, 6], [b * 0.24, 4.9]]), 'bw') + pt(P([[0, 4.6], [0, -2]], false), 'bl');
/** Motor boat from the side, bow at x = 0 heading left, water line at 0. */
const sideOn = () => `<path class="bh" d="M0 -4.7Q9 -4.1 17 -3.5T28 -3.3L27.6 1.1Q20 2.3 10 2.1Q4 1.8 2.4 -.4Q1 -2.4 0 -4.7Z"/><path class="stripe" d="M1.7 -1.5Q14 -.9 27.8 -.9V-.2Q14 -.2 2.3 -.6Z"/><path class="bc" d="M6.6 -4.3L10.2 -7.2H18.8L20.6 -3.4Q13 -3.8 6.6 -4.3Z"/><path class="bw" d="M8.8 -5L10.7 -6.6H13.4V-4.8ZM14.1 -6.6H18.3L19 -4.6L14.1 -4.75Z"/><path class="bl" d="M.4 -4.7L.2 -6.3Q3 -6.4 6.2 -5.9V-4.4M3.2 -4.5V-6.2M20.6 -3.5V-5H27.4V-3.4"/>`;

const rippleLine = (x0, x1, amp, len) => { let d = `M${x0 - len * 2} 0`; for (let x = x0 - len * 2; x < x1 + len; x += len) d += `q${len / 4} ${-amp} ${len / 2} 0t${len / 2} 0`; return d; };
const dots = (x0, x1, y0, y1, n, seed) => { const r = seeded(seed); let d = ''; for (let i = 0; i < n; i++) d += `M${r1(x0 + r() * (x1 - x0))} ${r1(-(y0 + r() * (y1 - y0)))}h.01`; return d; };

function pilePath(x, w) { return pt(box(x - w / 2, -40, x + w / 2, PILE_TOP), 'pile') + pt(P([[x - w / 2 - 0.12, PILE_TOP], [x, PILE_TOP + w * 0.7], [x + w / 2 + 0.12, PILE_TOP]]), 'cap'); }

const VIEWS = {
  long: { wide: { x: -25, w: 162, top: 13, h: 38 }, slim: { x: -13, w: 119, top: 13, h: 38 } },
  cross: { wide: { x: -17, w: 57, top: 12, h: 31 }, slim: { x: -8.6, w: 50, top: 12, h: 31 } },
};

function longSection(id) {
  const B = LAYOUT.berths.filter((b) => b.pier === 'B' && b.side === 'W').sort((a, b) => a.z - b.z).slice(0, 4);
  const pile = [96, 118, 139];
  let truss = ''; for (let x = 0; x < LEN; x += 8) truss += `M${x} -.1V-3.5M${x} -3.5L${x + 8} -.1`;
  let scale = ''; for (let y = -12; y < QUAY; y += 1) if (y % 2 === 0) scale += box(0.35, y, 1.65, y + 1);
  return `
    <rect class="air" x="-60" y="-40" width="260" height="90"/>
    <g data-part="boats" data-float>${B.map((b) => `<g transform="translate(${b.z} 0)">${bowOn(b.width - 3.4)}</g>`).join('')}</g>
    <g data-water>
      <rect class="sea" x="0" y="0" width="200" height="60"/>
    </g>
    <path class="hw" d="M0 0H200"/><path class="hw" data-low d="M0 0H200"/>
    <g data-part="pile">${pile.map((x) => pilePath(x, 1.5)).join('')}</g>
    <g data-part="bed" data-bed><rect class="bed" x="-1" y="0" width="210" height="50"/><path class="grit" d="${dots(2, 150, -13, -0.8, 130, 9)}"/><path class="bedline" d="M0 0H200"/></g>
    <g data-part="quay"><path class="quay" d="${box(-60, -60, 0, QUAY)}"/><path class="fill" d="${dots(-26, -1.5, -26, QUAY - 1.4, 90, 4)}"/><path class="sheet" d="M0 ${-QUAY}V40"/><path class="cope" d="${box(-3.4, QUAY - 1.1, 0.25, QUAY)}"/><path class="staff" d="${box(0.35, -12, 1.65, QUAY)}"/><path class="staff-on" d="${scale}"/></g>
    <g class="furn"><path d="${P([[-6.2, QUAY], [-6.2, QUAY + 7.4], [-5.8, QUAY + 7.4], [-5.8, QUAY]])}"/><path class="thin" d="M-6 ${-QUAY - 7.2}h3.2M-6 ${-QUAY - 6.6}h3.2M-6 ${-QUAY - 1}h3.2M-5.2 ${-QUAY - 6.6}V${-QUAY - 1}M-4.4 ${-QUAY - 6.6}V${-QUAY - 1}M-3.6 ${-QUAY - 6.6}V${-QUAY - 1}M-2.8 ${-QUAY - 7.2}V${-QUAY - 1}"/></g>
    ${person(-15.5, QUAY)}
    <path class="limit" data-part="limit" d="M0 ${-QUAY}L${r1(LEN * Math.cos(Math.atan(1 / 12)))} ${r1(-QUAY + LEN * FLAT)}"/>
    <g data-float>
      <g data-part="dock">
        <path class="floatbox" d="${[84, 101, 118, 135].map((x) => box(x - 0.2, -2.2, x + 14, DECK - 0.7)).join('')}"/>
        <path class="deck" d="${box(76, DECK - 0.75, 200, DECK)}"/><path class="joint" d="M82.8 ${-DECK}v.75M99.8 ${-DECK}v.75M116.8 ${-DECK}v.75M133.8 ${-DECK}v.75"/>
        <path class="guide" d="${pile.map((x) => box(x - 1.5, DECK - 0.9, x + 1.5, DECK + 0.35)).join('')}"/>
      </g>
      <g class="furn small"><path d="${box(87.9, DECK, 88.3, DECK + 4)}"/><circle class="ringo" cx="88.1" cy="${-DECK - 3.7}" r="1.15"/><path class="firebox" d="${box(91.2, DECK + 1.6, 92.8, DECK + 4)}"/><path d="${box(91.8, DECK, 92.2, DECK + 1.6)}"/>${[104, 111, 124, 131].map((x) => `<path class="ped" d="${box(x - 0.45, DECK, x + 0.45, DECK + 3.3)}"/><path class="lit" d="${box(x - 0.45, DECK + 3.3, x + 0.45, DECK + 3.8)}"/>`).join('')}</g>
      ${person(107.4, DECK, -1)}
    </g>
    <g class="roomy">${mark(3, 0, 'High water', 'wetl', 'start', 0, -4)}</g><g data-lowlab>${mark(3, 0, 'Low water', 'wetl', 'start', 0, 14)}</g>
    <g data-part="gangway" data-gang><path class="gbeam" d="${box(0, -0.35, LEN, 0.1)}"/><path class="gtruss" d="${truss}M0 -3.5H${LEN}M${LEN} -.1V-3.5"/><circle class="hinge" cx="0" cy="0" r=".7"/><circle class="hinge" cx="${LEN - 0.5}" cy=".1" r=".5"/>${chair(34)}</g>
    <clipPath id="${id}-sea"><rect x="0" y="-40" width="200" height="90"/></clipPath><g clip-path="url(#${id}-sea)"><g data-water class="surface"><g class="rip"><path class="wline" d="${rippleLine(0, 150, 0.14, 9)}"/></g></g></g>
    <g class="eng">
      <g class="roomy">${arrow(-11.4, 0, -11.4, QUAY, 0.8)}${mark(-10.4, QUAY / 2 - 0.6, `${QUAY} ft`, 'dimt inkt', 'start')}</g>
      <g data-float>${arrow(143.4, 0, 143.4, DECK, 0.6)}</g>
      <g data-drop></g>
      <g data-depth></g>
    </g>
    `;
}

function crossSection(id) {
  const lights = [-3.75, 3.75, 14, 24, 33];
  return `
    <defs><radialGradient id="${id}-glow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient></defs>
    <rect class="air" x="-60" y="-40" width="160" height="90"/>
    <rect class="sea" data-sea x="-60" y="0" width="160" height="60"/>
    <g data-float><g class="far-boat" transform="translate(-6.4 0) scale(-1 1)">${sideOn()}</g></g>
    <g data-part="pile">${pilePath(-5.35, 1.15)}</g>
    <g data-float>
      <g data-part="boat" transform="translate(5.4 0)">${sideOn()}</g>
      <g data-part="finger"><path class="floatbox" d="${[6.2, 13.4, 20.6, 27.8].map((x) => box(x, -1.2, x + 5.4, DECK - 0.5)).join('')}"/><path class="deck" d="${box(4, DECK - 0.55, 34, DECK)}"/><path class="cleats" d="${[10, 18, 26, 32].map((x) => `M${x - 0.6} ${-DECK - 0.35}h1.2M${x} ${-DECK}v-.35`).join('')}"/></g>
      <g data-part="float"><path class="floatbox big" d="${box(-3.8, -1.5, -1.45, DECK - 0.5)}${box(1.45, -1.5, 3.8, DECK - 0.5)}"/></g>
      <g data-part="dock"><path class="deck" d="${box(-4, DECK - 0.55, -1.3, DECK)}${box(1.3, DECK - 0.55, 4, DECK)}"/><path class="guide" d="${box(-6.25, DECK - 0.75, -4, DECK - 0.15)}"/></g>
      <g data-part="trench"><path class="chan" d="${P([[-1.3, DECK], [-1.3, 0.2], [1.3, 0.2], [1.3, DECK]], false)}"/><circle class="t-power" cx="-.72" cy="-.72" r=".36"/><circle class="t-water" cx=".2" cy="-.72" r=".36"/><circle class="t-data" cx=".9" cy="-.6" r=".2"/><path class="lid" d="${box(-1.3, DECK - 0.22, 1.3, DECK + 0.02)}"/></g>
      <g data-part="light">${lights.map((x) => `<circle fill="url(#${id}-glow)" cx="${x}" cy="${-DECK - 0.1}" r="1.7"/><path class="bulb" d="${box(x - 0.24, DECK, x + 0.24, DECK + 0.22)}"/>`).join('')}</g>
      <g data-part="ring" class="furn"><path d="${box(-3.35, DECK, -3.05, DECK + 5)}"/><circle class="ringo" cx="-3.2" cy="${-DECK - 4}" r="1.05"/></g>
      <g data-part="fire" class="furn"><path d="${box(7.9, DECK, 8.2, DECK + 1.8)}"/><path class="firebox" d="${box(7.25, DECK + 1.7, 8.85, DECK + 4.3)}"/><path class="fmark" d="M8.05 ${-DECK - 3.7}q.75 .8 .35 1.45q-.35 .35 -.7 0q-.4 -.65 .35 -1.45z"/></g>
      <g data-part="pedestal" class="furn"><path class="ped" d="${P([[2.5, DECK], [2.5, DECK + 3.1], [2.75, DECK + 3.4], [3.35, DECK + 3.4], [3.55, DECK + 3.1], [3.55, DECK]])}"/><path class="lit" d="${box(2.62, DECK + 2.8, 3.42, DECK + 3.15)}"/><path class="sock" d="M2.8 ${-DECK - 2.1}h.44M2.8 ${-DECK - 1.5}h.44"/></g>
      ${person(-0.2, DECK, 1)}
    </g>
    <rect class="sea over-water" data-sea x="-60" y="0" width="160" height="60"/>
    <g data-part="bed" data-bed><rect class="bed" x="-60" y="0" width="160" height="50"/><path class="grit" d="${dots(-20, 42, -8, -0.6, 70, 3)}"/><path class="bedline" d="M-60 0H100"/></g>
    <g data-water class="surface"><g class="rip"><path class="wline" d="${rippleLine(-20, 60, 0.13, 6)}"/></g></g>
    <g data-float>${arrow(35.6, 0, 35.6, DECK, 0.55)}<path class="ext" d="M34 ${-DECK}h2.6"/>${mark(36.4, DECK / 2, '21 in', 'dimt halo2', 'start')}</g>
    <g class="eng"><g data-float>${arrow(-4, 8.2, 4, 8.2, 0.7)}<path class="ext" d="M-4 -2V-8.8M4 -2V-8.8"/>${mark(0, 8.2, `${DOCK.mainWalk} ft`, 'dimt halo2', 'middle', 0, -6)}</g>
      <g class="roomy"><path class="ext" d="M-8 ${-PILE_TOP}h2M-8 ${-DECK}h2"/>${arrow(-7.4, DECK, -7.4, PILE_TOP, 0.6)}${mark(-7.4, (DECK + PILE_TOP) / 2, '4 ft', 'dimt halo2', 'end', -7)}</g></g>`;
}

const LABELS = {
  long: {
    top: [['quay', -10, () => QUAY], ['gangway', 48, (s) => QUAY - 48 * s.g.slope + 3.5], ['pile', 118, () => PILE_TOP, '', 96], ['boats', 108, (s) => s.y + 6.6, 'wide']],
    bot: [['limit', 60, () => QUAY - 60 / 12], ['dock', 91, (s) => s.y - 2.2], ['bed', 24, (s) => s.bed]],
  },
  cross: {
    top: [['ring', -3.2, (s) => s.y + DECK + 5], ['pedestal', 3, (s) => s.y + DECK + 3.4], ['fire', 8.05, (s) => s.y + DECK + 4.3], ['boat', 20, (s) => s.y + 7.2], ['light', 33, (s) => s.y + DECK + 0.3]],
    bot: [['pile', -5.35, (s) => s.y - 3.4], ['trench', 0, (s) => s.y + 0.2], ['float', 2.6, (s) => s.y - 1.5], ['finger', 23, (s) => s.y - 1.2]],
  },
};

let uid = 0;

export function mountDock(el) {
  const id = `rdd${++uid}`;
  const st = { tide: 0.25, range: ASSUMED.tideRange, auto: !reducedMotion(), part: null, where: null };
  el.classList.add('rd', 'rd-dock');
  const fig = (k, title, text) => `<figure class="rd-sec" data-sec="${k}"><figcaption>${title}</figcaption><div class="rd-stage"><svg class="rd-cut" role="img" aria-label="${text}"></svg><svg class="rd-lead" aria-hidden="true"></svg><div class="rd-flags"></div></div><div class="rd-part" data-slot="${k}" aria-live="polite"></div></figure>`;
  el.innerHTML = `
    ${fig('long', 'From the quay to the pier, true to scale', 'Side view. A quay on the left, an 80 ft gangway sloping down to a floating dock on the right, guide piles, boats seen end on, water and sea bed.')}
    <div class="rd-dock-row">
      <div class="rd-dock-ctl">
        <div class="rd-slide"><label for="${id}-t">Tide now</label><output data-out="tide" class="num" aria-live="off"></output>
          <input type="range" id="${id}-t" min="0" max="1" step="0.01" value="${st.tide}"><div class="ends"><span>Low water</span><span>High water</span></div></div>
        <div class="rd-slide"><label for="${id}-r">Tide range at the site <em>(assumed)</em></label><output data-out="range" class="num"></output>
          <input type="range" id="${id}-r" min="0" max="12" step="0.1" value="${st.range}"><div class="ends"><span>0 ft</span><span>12 ft</span></div></div>
        <button type="button" class="rd-link" data-auto></button>
        <div class="rd-read">
          <p class="big"><span class="num" data-out="slope"></span><small>gangway slope now</small></p>
          <p class="verdict" data-out="verdict"></p>
          <p data-out="worst"></p>
          <dl class="rd-facts"><div><dt>Deck above the water</dt><dd class="num">21 in, always</dd></div><div><dt>Dock, water and boats have moved</dt><dd class="num" data-out="moved"></dd></div><div><dt>Piles and quay have moved</dt><dd class="num">0 ft</dd></div></dl>
          <div class="eng rd-eng"><p>Limit for an ${LEN} ft gangway: <strong class="num">${r1(LIMIT)} ft</strong> of tide at 1 in 12. Slope is drop over run, with the quay ${QUAY} ft above high water and the deck 21 in above the water.</p><p data-out="need"></p></div>
          <p class="sr" aria-live="polite" data-out="say"></p>
        </div>
      </div>
      ${fig('cross', 'Across the walk, closer in', 'Cross-section of the floating walk. A guide pile and life ring on the left, a covered service trench in the middle, a pedestal and fire point on the right, then a finger with a boat beside it and edge lights along it.')}
    </div>
    <p class="concept rd-concept">Concept only. Tide range, quay height and water depth are assumed until a site is chosen.</p>`;
  const q = (s) => el.querySelector(s);
  const out = (k, v) => { const n = q(`[data-out="${k}"]`); if (n.innerHTML !== v) n.innerHTML = v; };
  const secs = [...el.querySelectorAll('.rd-sec')].map((f) => {
    const k = f.dataset.sec, svg = f.querySelector('.rd-cut');
    svg.innerHTML = k === 'long' ? longSection(id) : crossSection(id);
    return { k, f, svg, lead: f.querySelector('.rd-lead'), flags: f.querySelector('.rd-flags'), stage: f.querySelector('.rd-stage'), slot: f.querySelector('.rd-part'), all: (s) => [...svg.querySelectorAll(s)], W: 0 };
  });

  // Labels: build the buttons once, place them whenever the width changes
  for (const s of secs) {
    s.tags = ['top', 'bot'].flatMap((lane) => LABELS[s.k][lane].map(([part, x, y, only, slimX]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'rd-flag', textContent: PARTS[part].name });
      b.dataset.partBtn = part; b.setAttribute('aria-pressed', 'false');
      s.flags.append(b);
      return { b, part, x, y, lane, only, slimX: slimX || x };
    }));
  }
  function size(s) {
    const W = s.stage.clientWidth;
    if (!W) return;
    const slim = W < 520, v = VIEWS[s.k][slim ? 'slim' : 'wide'];
    s.W = W; s.v = v; s.s = W / v.w; s.H = v.h * s.s; s.svg.classList.toggle('slim', slim);
    const rowH = W < 620 || matchMedia('(pointer: coarse)').matches ? 44 : 32;
    s.svg.setAttribute('viewBox', `${v.x} ${-v.top} ${v.w} ${v.h}`);
    const lanes = {};
    for (const lane of ['top', 'bot']) {
      const tags = s.tags.filter((t) => t.lane === lane && !(slim && t.only === 'wide'));
      s.tags.filter((t) => t.lane === lane && slim && t.only === 'wide').forEach((t) => (t.b.hidden = true));
      tags.forEach((t) => { t.b.hidden = false; t.b.style.height = `${rowH}px`; t.px = ((slim ? t.slimX : t.x) - v.x) * s.s; });
      const res = placeFlags(tags.map((t) => ({ x: t.px, w: t.b.offsetWidth })), W) || { rows: tags.length, places: tags.map((t, i) => ({ row: tags.length - 1 - i, side: t.px > W / 2 ? -1 : 1 })) };
      lanes[lane] = res.rows * rowH + 6;
      tags.forEach((t, i) => { t.row = res.places[i].row; t.side = res.places[i].side; });
    }
    s.top = lanes.top; s.rowH = rowH;
    s.stage.style.height = `${lanes.top + s.H + lanes.bot}px`;
    s.svg.style.top = `${lanes.top}px`; s.svg.style.height = `${s.H}px`;
    s.lead.setAttribute('viewBox', `0 0 ${W} ${lanes.top + s.H + lanes.bot}`);
    s.lead.style.height = `${lanes.top + s.H + lanes.bot}px`;
    s.lead.innerHTML = s.tags.filter((t) => !t.b.hidden).map((t) => {
      const y = t.lane === 'top' ? lanes.top - 6 - (t.row + 1) * rowH : lanes.top + s.H + 6 + t.row * rowH;
      t.b.style.transform = `translate(${t.side > 0 ? t.px : t.px - t.b.offsetWidth}px, ${y}px)`;
      t.b.classList.toggle('left', t.side < 0);
      t.y0 = t.lane === 'top' ? y + 5 : y + rowH - 5;
      return `<g data-lead="${t.part}"><path class="lh"/><path class="ll"/><circle r="3.6" cx="${t.px}"/></g>`;
    }).join('');
    s.all('.lab').forEach((g) => g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.z}) scale(${1 / s.s})`));
    s.leads = Object.fromEntries([...s.lead.querySelectorAll('[data-lead]')].map((g) => [g.dataset.lead, g]));
  }

  function draw() {
    const y = -st.range * (1 - st.tide), bed = -(st.range + DEEP);
    const g = gangway({ tideRange: st.range, tide: st.tide }), low = gangway({ tideRange: st.range, tide: 0 });
    const S = { y, bed, g };
    for (const s of secs) {
      if (!s.W) continue;
      s.all('[data-float], [data-water]').forEach((n) => n.setAttribute('transform', `translate(0 ${-y})`));
      s.all('[data-sea]').forEach((n) => n.setAttribute('y', -y));
      s.all('[data-bed]').forEach((n) => n.setAttribute('transform', `translate(0 ${-bed})`));
      s.all('[data-low]').forEach((n) => n.setAttribute('transform', `translate(0 ${st.range})`));
      s.all('[data-lowlab]').forEach((n) => { n.setAttribute('transform', `translate(0 ${st.range})`); n.style.display = st.range < 1 ? 'none' : ''; });
      s.all('[data-gang]').forEach((n) => { n.setAttribute('transform', `translate(0 ${-QUAY}) rotate(${g.degrees})`); n.classList.toggle('steep', !g.ok); });
      s.tags.forEach((t) => {
        if (t.b.hidden) return;
        const py = s.top + (s.v.top - t.y(S)) * s.s, n = s.leads[t.part], d = `M${t.px} ${t.y0}V${py}`;
        n.children[0].setAttribute('d', d); n.children[1].setAttribute('d', d); n.children[2].setAttribute('cy', py);
      });
      if (s.k === 'long') {
        const run = LEN * Math.cos((g.degrees * Math.PI) / 180), foot = QUAY - g.drop;
        s.svg.querySelector('[data-drop]').innerHTML = `<path class="ext" d="M0 ${-QUAY}H${run + 1.6}"/>${arrow(run + 0.9, foot, run + 0.9, QUAY, 0.8)}<g transform="translate(${run + 2.4} ${-(QUAY + 1.6)}) scale(${1 / s.s})"><text class="dimt halo2" text-anchor="middle" y="-4">${r1(g.drop)} ft drop</text></g>`;
        s.svg.querySelector('[data-depth]').innerHTML = `${arrow(42, bed, 42, -st.range, 0.8)}<g transform="translate(43.2 ${-(bed - st.range) / 2}) scale(${1 / s.s})"><text class="dimt" y="4">${DEEP} ft</text></g>`;
      }
    }
    out('tide', `${r1(st.range * st.tide)} ft above low water`);
    out('range', `${r1(st.range)} ft`);
    out('slope', `1 in ${r1(g.oneIn)}`);
    out('verdict', g.ok ? `${statusMark('pass')}<span>Gentle enough for a wheelchair</span>` : `${statusMark('change')}<span>Too steep. The limit is 1 in 12</span>`);
    out('worst', low.ok
      ? `At low water it reaches 1 in ${r1(low.oneIn)}. The limit is 1 in 12, so it holds at every tide.`
      : `At low water it reaches 1 in ${r1(low.oneIn)}. With this much tide it needs a longer gangway, or a landing in between.`);
    out('moved', st.range - st.range * st.tide < 0.05 ? '0 ft' : `${r1(st.range * (1 - st.tide))} ft down`);
    out('need', `To stay at 1 in 12 across a ${r1(st.range)} ft tide, a straight gangway needs about ${Math.round((st.range + QUAY - DECK) / FLAT)} ft.`);
  }

  // ── Learn a part ───────────────────────────────────────────────
  function learn(part, where) {
    st.part = part; st.where = where;
    for (const s of secs) {
      s.svg.classList.toggle('picked', !!part && s.k === where);
      s.all('[data-part]').forEach((n) => n.classList.toggle('on', n.dataset.part === part && s.k === where));
      s.tags.forEach((t) => t.b.setAttribute('aria-pressed', String(t.part === part && s.k === where)));
      Object.entries(s.leads || {}).forEach(([k, n]) => n.classList.toggle('on', k === part && s.k === where));
      const p = PARTS[part];
      s.slot.innerHTML = s.k !== where || !p ? '<p class="soft">Tap a part to see what it does.</p>'
        : `<h4>${p.name}</h4><p>${esc(p.plain)}</p><div class="eng rd-eng"><p>${esc(p.eng)}</p>${p.ev ? `<ul class="rd-src">${p.ev.map((k) => `<li><a href="${esc(EV[k].url)}" target="_blank" rel="noopener">${esc(EV[k].publisher)}</a>${EV[k].year ? `, ${esc(EV[k].year)}` : ''}</li>`).join('')}</ul>` : ''}</div>`;
    }
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-part-btn]');
    if (b) { const w = b.closest('.rd-sec').dataset.sec; learn(st.part === b.dataset.partBtn && st.where === w ? null : b.dataset.partBtn, w); return; }
    const g = e.target.closest('svg.rd-cut [data-part]');
    if (g) { learn(g.dataset.part, g.closest('.rd-sec').dataset.sec); return; }
    if (e.target.closest('[data-auto]')) setAuto(!st.auto);
  });

  // ── Tide: runs by itself until someone takes hold of it ────────
  const tide = q(`#${id}-t`), range = q(`#${id}-r`);
  const fillT = trackFill(tide), fillR = trackFill(range);
  let raf = 0, last = 0, phase = Math.asin(st.tide * 2 - 1), seen = false;
  const speak = () => { const g = gangway({ tideRange: st.range, tide: st.tide }); out('say', `Slope 1 in ${r1(g.oneIn)}, ${g.ok ? 'gentle enough' : 'too steep'}.`); };
  const loop = (now) => { raf = requestAnimationFrame(loop); phase += Math.min(0.1, (now - last) / 1000) * 0.42; last = now; st.tide = 0.5 + 0.5 * Math.sin(phase); tide.value = st.tide; fillT(); draw(); };
  const sayTide = () => tide.setAttribute('aria-valuetext', `${r1(st.range * st.tide)} ft above low water`);
  const sayRange = () => range.setAttribute('aria-valuetext', `${r1(st.range)} ft`);
  const wake = () => { cancelAnimationFrame(raf); raf = 0; if (st.auto && seen) { last = performance.now(); raf = requestAnimationFrame(loop); } secs.forEach((s) => s.svg.classList.toggle('live', seen)); };
  function setAuto(v) { st.auto = v; if (v) phase = Math.asin(Math.max(-1, Math.min(1, st.tide * 2 - 1))); q('[data-auto]').textContent = v ? 'Stop the tide' : 'Let the tide run'; if (v) tide.removeAttribute('aria-valuetext'); else sayTide(); wake(); } // while it runs, a fixed text would go stale
  for (const n of [tide, range]) {
    n.addEventListener('pointerdown', () => setAuto(false));
    n.addEventListener('input', () => { if (st.auto) setAuto(false); st.tide = +tide.value; st.range = +range.value; draw(); });
    n.addEventListener('change', speak);
  }
  tide.addEventListener('input', sayTide);
  range.addEventListener('input', () => { sayRange(); sayTide(); });
  new IntersectionObserver((es) => { es.forEach((e) => (e.target.__in = e.isIntersecting)); seen = secs.some((s) => s.f.__in); wake(); }).observe(secs[0].f);
  const io = new IntersectionObserver((es) => { es.forEach((e) => (e.target.__in = e.isIntersecting)); seen = secs.some((s) => s.f.__in); wake(); });
  secs.forEach((s) => io.observe(s.f));

  const relay = () => { secs.forEach((s) => { if (s.stage.clientWidth) size(s); }); learn(st.part, st.where); draw(); };
  new ResizeObserver(() => { if (secs.some((s) => s.stage.clientWidth !== s.W)) relay(); }).observe(el);
  document.addEventListener('viewchange', relay);
  document.fonts?.ready.then(relay);
  relay(); fillR(); sayRange(); setAuto(st.auto);
}
