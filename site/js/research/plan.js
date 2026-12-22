// The marina plan, drawn as a nautical chart straight from layout.js.
// Everything on it is measured from the model: change the model and this moves.
// The drawing helpers at the top are shared with mix.js and layout-check.js.

import { LAYOUT, turningRoom } from '../model/layout.js';
import { BAND, HEADLINE, DOCK, ASSUMED, PHASES } from '../model/reference.js';
import { STATION } from '../model/stations.js';
import { runChecks, STATUS } from '../model/checks.js';
import { esc, flag, proofChip, reducedMotion } from '../shared/ui.js';

// ── Drawing helpers ──────────────────────────────────────────────
export const r1 = (n) => Math.round(n * 10) / 10;
export const commas = (n) => Math.round(n).toLocaleString('en-US');
export const rectPath = (x0, z0, x1, z1) => `M${r1(x0)} ${r1(z0)}H${r1(x1)}V${r1(z1)}H${r1(x0)}Z`;
export const polyPath = (pts, close = true) => 'M' + pts.map((p) => `${r1(p.x)} ${r1(p.z)}`).join('L') + (close ? 'Z' : '');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Same numbers every time, so the rocks never move. */
export function seeded(seed = 7) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

/** The strip between two offsets either side of a breakwater arm. */
export function ribbon(arm, a, b) {
  const side = (o) => arm.map((q) => ({ x: q.x + q.nx * o, z: q.z + q.nz * o }));
  return polyPath([...side(a), ...side(b).reverse()]);
}

/** Boat outline from above. (x, z) is the middle, `dir` 1 puts the bow to the east, -1 west, 'n' and 's' up and down. */
export function hull(x, z, len, beam, dir = 1) {
  const L = len / 2, B = beam / 2;
  const at = ([u, v]) => { const [a, b] = dir === 'n' ? [x + v, z - u] : dir === 's' ? [x + v, z + u] : [x + u * dir, z + v]; return `${r1(a)} ${r1(b)}`; };
  return `M${at([-L, -B * 0.84])}L${at([-L * 0.15, -B])}C${at([L * 0.42, -B * 0.98])} ${at([L * 0.76, -B * 0.6])} ${at([L, 0])}C${at([L * 0.76, B * 0.6])} ${at([L * 0.42, B * 0.98])} ${at([-L * 0.15, B])}L${at([-L, B * 0.84])}Z`;
}

/** Armour stones along an arm, one path. */
export function rocks(arm, half, crest, seed = 11, gap = 10.5) {
  const rnd = seeded(seed);
  let d = '';
  const end = arm[arm.length - 1].s;
  for (const side of [-1, 1]) for (const [k, base] of [crest / 2 + 3, crest / 2 + 8.4, half - 0.5].entries()) {
    for (let s = (k % 2) * gap * 0.5; s < end; s += gap * (0.84 + rnd() * 0.3)) {
      let i = 1; while (i < arm.length - 1 && arm[i].s < s) i++;
      const a = arm[i - 1], b = arm[i], t = (s - a.s) / (b.s - a.s || 1);
      const o = side * (base + (rnd() - 0.5) * 2);
      const cx = a.x + (b.x - a.x) * t + b.nx * o, cz = a.z + (b.z - a.z) * t + b.nz * o;
      const n = 5 + Math.floor(rnd() * 2), r = 3.5 + rnd() * 2, turn = rnd() * 6.28;
      d += 'M' + Array.from({ length: n }, (_, j) => { const g = turn + (j / n) * 6.283, q = r * (0.78 + rnd() * 0.36); return `${r1(cx + Math.cos(g) * q * 1.16)} ${r1(cz + Math.sin(g) * q)}`; }).join('L') + 'Z';
    }
  }
  return d;
}

/** Slope ticks from the crest to the toe, long and short in turn, as charts draw a rock bank. */
export function hachures(arm, half, crest) {
  let d = '';
  arm.forEach((q, i) => { for (const s of [-1, 1]) { const a = s * (crest / 2 + 0.5), b = s * (crest / 2 + (half - crest / 2) * (i % 2 ? 0.55 : 1)); d += `M${r1(q.x + q.nx * a)} ${r1(q.z + q.nz * a)}L${r1(q.x + q.nx * b)} ${r1(q.z + q.nz * b)}`; } });
  return d;
}

/** Points along a pier no more than `gap` feet apart, the count the layout check uses. */
export function pointsAlong(pier, gap) {
  const len = pier.z1 + DOCK.tHead - pier.z0;
  const n = Math.ceil(len / gap);
  return Array.from({ length: n }, (_, i) => pier.z0 + ((i + 0.5) * len) / n);
}

/** Status mark: a different shape for each, so colour is never the only sign. */
export function statusMark(key) {
  const art = {
    pass: '<circle cx="10" cy="10" r="9" fill="var(--ok)"/><path d="M5.6 10.4l3 3 5.8-6.4" fill="none" stroke="var(--sea-deep)" stroke-width="2.4"/>',
    tight: '<path d="M10 1.2l9.2 17H.8z" fill="var(--watch)"/><path d="M10 7v5.6M10 14.4v2" stroke="var(--sea-deep)" stroke-width="2.3"/>',
    change: '<path d="M1.5 1.5h17v17h-17z" fill="var(--bad)"/><path d="M6 6l8 8M14 6l-8 8" stroke="var(--sea-deep)" stroke-width="2.4"/>',
    site: '<circle cx="10" cy="10" r="8" fill="none" stroke="var(--text-soft)" stroke-width="2.2" stroke-dasharray="3.4 2.4"/><path d="M7.7 8.1a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.8-1.1 1.6M10 13.6v1.8" fill="none" stroke="var(--text)" stroke-width="1.9"/>',
  }[key];
  return `<svg class="rd-mark" viewBox="0 0 20 20" aria-hidden="true">${art}</svg>`;
}

/** Two or more buttons, one pressed. */
export function segmented(label, name, items, value, cls = '') {
  return `<div class="rd-seg ${cls}" role="group" aria-label="${esc(label)}">${items.map(([v, t]) => `<button type="button" data-${name}="${v}" aria-pressed="${String(v) === String(value)}">${t}</button>`).join('')}</div>`;
}
export const press = (root, name, value) => root.querySelectorAll(`[data-${name}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[name] === String(value))));

// ── The seven zones ──────────────────────────────────────────────
const L = LAYOUT, land = L.land, E = L.breakwater.entrance;
const TURN = turningRoom(L).reduce((a, b) => (b.width < a.width ? b : a)); // the tightest of the four
const pierOf = Object.fromEntries(L.piers.map((p) => [p.id, p]));
const berthsOn = (id) => L.berths.filter((b) => b.pier === id);
const PIER_STATION = { A: 'pierA', B: 'guest', D: 'pierD' };
const cBerths = berthsOn('C');
const PIER_C = {
  id: 'pierC', name: 'Pier C, one size all the way', proof: 'calculated', hash: 'whole',
  plain: `Pier C opens in Phase 2, once Piers A and B have shown the demand is there. All but one of its berths are the same size, so every finger, pile and pedestal on it is the same part.`,
  eng: [`${cBerths.filter((b) => b.band === 's40').length} berths of ${BAND.s40.width} × ${BAND.s40.slip} ft and one ${BAND.s60.slip} ft end tie. It is the shortest pier, ${Math.round(pierOf.C.z1 + DOCK.tHead - pierOf.C.z0)} ft, because the size mix runs out before the water does.`],
  facts: [['Berths', `${cBerths.length}`], ['Boats', '36–40 ft'], ['Opens in', 'Phase 2']], checks: ['fairways', 'phase1'],
};
const ZONES = [
  { id: 'piers', name: 'Piers A to D', fact: `${HEADLINE.inWater} berths` },
  { id: 'clubhouse', name: 'Clubhouse and restaurant', fact: `${HEADLINE.seatsInside + HEADLINE.seatsTerrace} seats`, station: 'clubhouse', phase: 1 },
  { id: 'fuel', name: 'Fuel and pump-out', fact: 'Far end, near the way in', station: 'fuel', phase: 1 },
  { id: 'parking', name: 'Parking', fact: `${HEADLINE.carSpaces} spaces`, station: 'parking', phase: 1 },
  { id: 'stack', name: 'Dry stack', fact: `${HEADLINE.dryStack} boats`, station: 'stack', phase: 2 },
  { id: 'yard', name: 'Service yard', fact: 'Repairs in one place', station: 'yard', phase: 2 },
  { id: 'entrance', name: 'Entrance and breakwater', fact: `${Math.round(E.width)} ft clear`, station: 'entrance', phase: 1 },
];
const stationFor = (zone, pier) => (zone === 'piers' ? (pier === 'C' ? PIER_C : STATION[PIER_STATION[pier]]) : STATION[ZONES.find((z) => z.id === zone).station]);

const FULL = { x: -170, y: -448, w: 1156, h: 1426 };
const ASPECT = FULL.w / FULL.h;
const LAYERS = [['berths', 'Berths'], ['lanes', 'Lanes'], ['safety', 'Safety'], ['routes', 'Walking routes']];

const firePoints = (gap, phase) => L.piers.filter((p) => p.phase <= phase).reduce((t, p) => t + pointsAlong(p, gap).length, 0);
const routeGap = Math.round(land.lane.x0 - land.promenade.x1);

let uid = 0;

export function mountPlan(el) {
  const id = `rdp${++uid}`;
  const st = { zone: null, pier: null, phase: 2, layer: 'berths', safe: 'proposed', view: { ...FULL }, W: 700, berth: null };
  const checks = Object.fromEntries(runChecks().map((c) => [c.id, c]));

  el.classList.add('rd', 'rd-plan');
  el.innerHTML = `
    <div class="rd-bar">
      <div class="rd-ctl"><span class="rd-lab" id="${id}-l">Show</span>${segmented('What the plan shows', 'layer', LAYERS, st.layer, 'four')}</div>
      <div class="rd-ctl"><span class="rd-lab">Build phase</span>${segmented('Build phase', 'phase', [[1, '1'], [2, '2'], [3, '3']], st.phase)}</div>
    </div>
    <div class="rd-plan-grid">
      <div class="rd-chart-col">
        <div class="rd-note" data-el="note" aria-live="polite"></div>
        <figure class="rd-chart" data-el="chart">
          ${drawing(id)}
          <div class="rd-tip" data-el="tip" hidden></div>
          <div class="rd-zoom"><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="all" class="all" hidden>Whole marina</button></div>
        </figure>
        <p class="concept rd-concept">Concept only. No site is fixed. Drawn from the reference sizes, in feet.</p>
        <p class="sr" aria-live="polite" data-el="say"></p>
      </div>
      <div class="rd-side" data-el="side"></div>
    </div>`;
  const q = (s) => el.querySelector(s);
  const part = (n) => q(`[data-el="${n}"]`);
  const chart = part('chart'), svg = q('svg.rd-map'), tip = part('tip'), side = part('side'), say = part('say');
  const labels = [...svg.querySelectorAll('.lab')].map((g) => ({ g, x: +g.dataset.x, z: +g.dataset.z, rot: +g.dataset.rot || 0, min: +g.dataset.min || 0, max: +g.dataset.max || 99 }));
  const frame = svg.querySelector('.rd-frame'), ring = svg.querySelector('.rd-berth-ring');

  // ── Looking around ─────────────────────────────────────────────
  const scale = () => st.W / st.view.w; // pixels per foot
  const zoomed = () => st.view.w < FULL.w * 0.98;
  function applyView() {
    const v = st.view, s = scale();
    svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    svg.style.setProperty('--u', 1 / s);
    svg.classList.toggle('numbers', s > 1.5); svg.classList.toggle('far-out', s < 0.5);
    for (const l of labels) {
      const show = s >= l.min && s < l.max;
      l.g.style.display = show ? '' : 'none';
      if (show) l.g.setAttribute('transform', `translate(${l.x} ${l.z}) scale(${1 / s})${l.rot ? ` rotate(${l.rot})` : ''}`);
    }
    drawFrame(frame, v, s, st.W);
    chart.classList.toggle('zoomed', zoomed());
    q('[data-zoom="all"]').hidden = !zoomed();
    q('[data-zoom="out"]').disabled = !zoomed();
    if (st.berth) showBerth(st.berth);
  }
  const fit = (r) => { // grow a rectangle to the chart's shape and keep it on the chart
    let w = Math.max(r.w, r.h * ASPECT);
    w = clamp(w, 105, FULL.w);
    const h = w / ASPECT;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    return { x: clamp(cx - w / 2, FULL.x, FULL.x + FULL.w - w), y: clamp(cy - h / 2, FULL.y, FULL.y + FULL.h - h), w, h };
  };
  let raf = 0;
  function goTo(r, quick = reducedMotion()) {
    const to = fit(r), from = { ...st.view };
    cancelAnimationFrame(raf);
    if (quick) { st.view = to; applyView(); return; }
    const t0 = performance.now(), ms = 520;
    const tick = (now) => {
      const t = clamp((now - t0) / ms, 0, 1), e = 1 - Math.pow(1 - t, 3);
      const w = Math.exp(Math.log(from.w) + (Math.log(to.w) - Math.log(from.w)) * e);
      const k = from.w === to.w ? e : (from.w - w) / (from.w - to.w);
      st.view = { w, h: w / ASPECT, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      applyView();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const zoomBy = (f, at) => {
    const v = st.view, c = at || { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const w = clamp(v.w * f, 105, FULL.w), k = w / v.w;
    goTo({ x: c.x - (c.x - v.x) * k, y: c.y - (c.y - v.y) * k, w, h: w / ASPECT }, !!at);
  };
  const zoneRect = (zone, pier) => {
    const pad = (r, p) => ({ x: r.x0 - p, y: r.z0 - p, w: r.x1 - r.x0 + 2 * p, h: r.z1 - r.z0 + 2 * p });
    if (zone === 'piers') { const p = pierOf[pier]; const w = 2 * p.longest + 96; return { x: p.x - w / 2, y: 26, w, h: w / ASPECT }; }
    if (zone === 'clubhouse') return pad({ x0: land.lawn.x1 - 20, x1: land.shop.x1, z0: land.clubhouse.z0, z1: 0 }, 34);
    if (zone === 'fuel') return pad({ x0: L.fuel.x - 60, x1: L.fuel.x + 40, z0: 0, z1: L.fuel.z1 }, 26);
    if (zone === 'entrance') return { x: 610, y: 470, w: 376, h: 376 / ASPECT };
    return pad(land[zone], zone === 'parking' ? 16 : 30);
  };

  // ── The panel beside the drawing ───────────────────────────────
  const checkLine = (cid) => { const c = checks[cid]; return `<li><a href="#check-${cid}">${statusMark(c.status)}<span>${esc(c.name)}: ${STATUS[c.status].label.toLowerCase()}</span></a></li>`; };
  function renderSide(focus) {
    if (!st.zone) {
      side.innerHTML = `<h3 class="rd-pick">Pick a place on the plan</h3>
        <ul class="rd-zones">${ZONES.map((z) => z.id === 'piers'
          ? `<li class="piers"><span class="nm">${z.name}<small>${z.fact}</small></span><span class="fl">${L.piers.map((p) => `<button type="button" data-go="piers" data-pier="${p.id}" aria-label="Pier ${p.id}">${flag(p.id, '')}<b>${p.id}</b></button>`).join('')}</span></li>`
          : `<li><button type="button" data-go="${z.id}"><span class="nm">${z.name}</span><small>${z.fact}</small></button></li>`).join('')}</ul>
        <p class="soft small rd-hint">Point at a berth to read its number and size, or focus the berths and use the arrow keys.</p>`;
      return;
    }
    const s = stationFor(st.zone, st.pier), z = ZONES.find((k) => k.id === st.zone);
    const phase = st.zone === 'piers' ? pierOf[st.pier].phase : z.phase;
    const i = ZONES.indexOf(z), next = ZONES[(i + 1) % ZONES.length], prev = ZONES[(i + ZONES.length - 1) % ZONES.length];
    side.innerHTML = `
      ${st.zone === 'piers' ? `<div class="rd-pier-tabs" role="group" aria-label="Choose a pier">${L.piers.map((p) => `<button type="button" data-go="piers" data-pier="${p.id}" aria-pressed="${p.id === st.pier}">${flag(p.id, '')}<b><span class="pw">Pier </span>${p.id}</b></button>`).join('')}</div>` : ''}
      <h3 tabindex="-1" class="rd-detail-h">${esc(s.name)}</h3>
      ${phase > st.phase ? `<p class="rd-unbuilt">Not built in Phase ${st.phase}. It opens in Phase ${phase}. <button type="button" class="rd-link" data-phase-go="${phase}">Show Phase ${phase}</button></p>` : ''}
      <p>${esc(s.plain)}</p>
      <dl class="rd-facts">${s.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="num">${esc(v)}</dd></div>`).join('')}</dl>
      <div class="eng rd-eng">${s.eng.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      ${s.checks.length ? `<h4>What the layout check says</h4><ul class="rd-checks">${s.checks.map(checkLine).join('')}</ul>` : ''}
      <p class="rd-proof">${proofChip(s.proof)}</p>
      <p class="rd-actions"><a class="btn" href="simulation.html#${s.hash || s.id}">See it in 3D</a><button type="button" class="btn line" data-zoom-zone>Zoom to it</button></p>
      <p class="rd-step"><button type="button" class="rd-link" data-go="${prev.id}">${prev.name}</button><button type="button" class="rd-link" data-back>All places</button><button type="button" class="rd-link" data-go="${next.id}">${next.name}</button></p>`;
    if (focus) side.querySelector('.rd-detail-h').focus({ preventScroll: true });
  }
  function choose(zone, pier, { focus = false, zoom = false } = {}) {
    if (zone === 'piers' && !pier) pier = 'A';
    st.zone = zone; st.pier = zone === 'piers' ? pier : null;
    svg.dataset.zone = zone ? (zone === 'piers' ? `pier${pier}` : zone) : '';
    svg.classList.toggle('chosen', !!zone);
    svg.querySelectorAll('.rd-zone').forEach((g) => { const on = g.dataset.zone === zone && (zone !== 'piers' || g.dataset.pier === pier); g.classList.toggle('on', on); g.setAttribute('aria-pressed', String(on)); });
    renderSide(focus);
    if (zone && (zoom || st.W < 480 || zoomed())) goTo(zoneRect(zone, pier));
    if (!zone && zoomed()) goTo(FULL);
  }

  // ── Layers and phases ──────────────────────────────────────────
  function renderNote() {
    const n = part('note');
    const built = { b: PHASES.slice(0, st.phase).reduce((t, p) => t + p.berths, 0), d: PHASES.slice(0, st.phase).reduce((t, p) => t + p.dryStack, 0), c: PHASES.slice(0, st.phase).reduce((t, p) => t + p.cars, 0) };
    const p = PHASES[st.phase - 1];
    const key = (cls, t) => `<li><i class="k-${cls}" aria-hidden="true"></i>${t}</li>`;
    const body = {
      berths: `<p><strong>Phase ${p.id}, ${p.name.toLowerCase()}.</strong> ${p.line} <span class="num">${built.b} berths, ${built.d} in dry stack, ${built.c} car spaces.</span></p>
        <ul class="rd-key">${key('boat', 'Berth')}${key('guest', 'Guest berth')}${key('flex', 'Flex finger, removable')}${st.phase < 3 ? key('ghost', 'Later phase') : ''}</ul>`,
      lanes: `<p><strong>Every lane is ${L.factor} times the longest boat beside it.</strong> That meets the minimum for motor boats. Sailing boats turn wider, and guidance asks for 1.75. Past the pier ends the tightest spot is off Pier ${TURN.pier}: a ${Math.round(TURN.width)} ft circle, where a ${ASSUMED.designBoatMax} ft boat needs ${L.turning}.<span class="eng"> At 1.75 the widest lane goes from ${r1(Math.max(...L.fairways.map((f) => f.width)))} to ${r1(1.75 * Math.max(...L.fairways.map((f) => f.longest)))} ft.</span></p>
        <ul class="rd-key">${key('lane', 'Lane between piers')}${key('dim', 'Clear width')}${key('track', 'Way in to a guest berth')}</ul>`,
      safety: `<div class="rd-safe">${segmented('Fire points', 'safe', [['concept', 'As first drawn'], ['proposed', 'As we propose']], st.safe)}</div>
        <p>${st.safe === 'concept'
          ? `<strong>Fire points at the gates only.</strong> The gate is at the shore end of an ${ASSUMED.gangwayLength} ft gangway. A 75&nbsp;ft reach stops before the first berth.`
          : `<strong>${firePoints(75, st.phase)} extinguishers and ${firePoints(150, st.phase)} hose connections${st.phase === 1 ? ' on the two Phase 1 piers' : ''}.</strong> Extinguishers sit no more than 75 ft apart, from the shore to the last boat on every pier.`}</p>
        <ul class="rd-key">${st.safe === 'concept' ? key('gate', 'Fire point at a gate') + key('far', 'Out of reach') : key('ext', 'Extinguisher, every 75 ft') + key('hose', 'Hose connection, every 150 ft') + key('near', 'In reach')}</ul>`,
      routes: `<p><strong>The promenade and the forklift lane never cross.</strong> The promenade ends ${routeGap}&nbsp;ft before the lane starts. One crossing is left to solve: the fuel dock gate is beyond the lane, so anyone who walks to it crosses at the quay. It needs a gate and a warning light, closed while the forklift runs. <a href="#check-forklift">See the check</a></p>
        <ul class="rd-key">${key('walk', 'People on foot')}${key('lift', st.phase > 1 ? 'Forklift, dry stack to water' : 'Forklift lane, used from Phase 2')}</ul>`,
    };
    n.innerHTML = body[st.layer];
  }
  function setLayer(v) { st.layer = v; svg.dataset.layer = v; press(el, 'layer', v); renderNote(); }
  function setSafe(v) { st.safe = v; svg.dataset.safe = v; renderNote(); }
  const reveals = [...svg.querySelectorAll('[data-reveal]')].map((r) => ({ r, phase: +r.dataset.reveal, full: +r.dataset.full, now: 0 }));
  let growRaf = 0;
  function setPhase(p, quick = reducedMotion()) {
    st.phase = p; svg.dataset.phase = p; press(el, 'phase', p); renderNote();
    if (st.zone) renderSide();
    svg.querySelector('.carn').textContent = PHASES.slice(0, p).reduce((t, k) => t + k.cars, 0);
    cancelAnimationFrame(growRaf);
    const t0 = performance.now(), from = reveals.map((k) => k.now);
    const tick = (now) => {
      const t = quick ? 1 : clamp((now - t0) / 1100, 0, 1), e = 1 - Math.pow(1 - t, 3);
      reveals.forEach((k, i) => { k.now = from[i] + ((k.phase <= p ? 1 : 0) - from[i]) * e; k.r.setAttribute('height', r1(k.full * k.now)); });
      if (t < 1) growRaf = requestAnimationFrame(tick);
    };
    tick(t0);
  }

  // ── Berths: hover, tap, or arrow keys ──────────────────────────
  const describe = (b) => `${b.tie ? `Pier ${b.pier} end tie` : `Berth ${b.id}`}`;
  const sizeOf = (b) => `${b.width} × ${b.length} ft${b.guest ? ', guest berth' : ''}${b.flexPair ? ', beside a flex finger' : ''}`;
  function showBerth(b, announce) {
    st.berth = b;
    ring.style.display = b ? '' : 'none';
    tip.hidden = !b;
    if (!b) return;
    const w = b.tie ? b.length : b.length, h = b.width;
    Object.entries({ x: b.x - w / 2, y: b.z - h / 2, width: w, height: h }).forEach(([k, v]) => ring.setAttribute(k, v));
    tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: describe(b) }), Object.assign(document.createElement('span'), { textContent: sizeOf(b) }));
    const s = scale(), px = (b.x - st.view.x) * s, py = (b.z - b.width / 2 - st.view.y) * s;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.transform = `translate(${clamp(px - tw / 2, 6, st.W - tw - 6)}px, ${py - th - 10 < 6 ? py + b.width * s + 10 : py - th - 10}px)`;
    if (announce) say.textContent = `${describe(b)}, ${sizeOf(b)}`;
  }
  const world = (e) => { const r = svg.getBoundingClientRect(); return { x: st.view.x + ((e.clientX - r.left) / r.width) * st.view.w, y: st.view.y + ((e.clientY - r.top) / r.height) * st.view.h }; };
  const berthAt = (p) => L.berths.find((b) => b.phase <= st.phase && Math.abs(p.x - b.x) <= b.length / 2 && Math.abs(p.y - b.z) <= b.width / 2) || null;
  function step(b, key) {
    const live = L.berths.filter((k) => k.phase <= st.phase);
    if (!b) return live.find((k) => k.id === 'A1');
    if (key === 'Home') return live.find((k) => k.id === `${b.pier}1`);
    const near = (list) => list.sort((m, n) => Math.abs(m.z - b.z) - Math.abs(n.z - b.z))[0];
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const col = live.filter((k) => k.pier === b.pier && (k.side === b.side || k.tie || b.tie) && (key === 'ArrowDown' ? k.z > b.z : k.z < b.z));
      return near(col) || b;
    }
    const d = key === 'ArrowRight' ? 1 : -1;
    const cols = [...new Set(live.filter((k) => (k.x - b.x) * d > 4).map((k) => `${k.pier}${k.side}`))].filter((c) => c[1] !== 'T');
    const cx = (c) => pierOf[c[0]].x + (c[1] === 'W' ? -1 : 1);
    const best = cols.sort((m, n) => Math.abs(cx(m) - b.x) - Math.abs(cx(n) - b.x))[0];
    return best ? near(live.filter((k) => `${k.pier}${k.side}` === best)) : b;
  }
  const inView = (b) => b.x > st.view.x && b.x < st.view.x + st.view.w && b.z > st.view.y + 10 && b.z < st.view.y + st.view.h - 10;
  const reader = svg.querySelector('.rd-berths-key');
  reader.addEventListener('focus', () => showBerth(st.berth || step(null), true));
  reader.addEventListener('blur', () => showBerth(null));
  reader.addEventListener('keydown', (e) => {
    if (!/^(Arrow|Home)/.test(e.key)) return;
    e.preventDefault();
    const b = step(st.berth, e.key);
    showBerth(b, true);
    if (zoomed() && !inView(b)) goTo({ ...st.view, x: b.x - st.view.w / 2, y: b.z - st.view.h / 2 }, true);
  });

  // ── Pointer: hover, tap, drag, pinch ───────────────────────────
  const ptr = new Map();
  let moved = 0, pinch = 0, downOn = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button) return;
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 1) { moved = 0; downOn = e.target; }
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  svg.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') { const b = berthAt(world(e)); if (b !== st.berth) showBerth(b); } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    moved += Math.abs(dx) + Math.abs(dy);
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomBy(pinch / d, world({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }));
      pinch = d;
    } else if (zoomed() && moved > 6) {
      if (!svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId);
      cancelAnimationFrame(raf);
      const s = scale();
      st.view = fit({ ...st.view, x: st.view.x - dx / s, y: st.view.y - dy / s });
      showBerth(null);
      applyView();
    }
  });
  const up = (e) => {
    const was = ptr.delete(e.pointerId);
    pinch = 0;
    if (!was || e.type === 'pointercancel' || moved > 9 || ptr.size) return;
    const p = world(e), g = downOn?.closest?.('.rd-zone');
    if (g) choose(g.dataset.zone, g.dataset.pier);
    const b = scale() > 0.5 ? berthAt(p) : null;
    if (e.pointerType !== 'mouse' || b) showBerth(b);
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !ptr.size && document.activeElement !== reader) showBerth(null); });
  // Screen readers and voice control send a bare click, with no pointer events before it.
  svg.addEventListener('click', (e) => { const g = !e.detail && e.target.closest?.('.rd-zone'); if (g) choose(g.dataset.zone, g.dataset.pier); });
  svg.addEventListener('dblclick', (e) => zoomBy(0.5, world(e)));
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest?.('.rd-zone');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(g.dataset.zone, g.dataset.pier); say.textContent = `${stationFor(st.zone, st.pier).name}. Details are beside the plan.`; }
    if (e.key === 'Escape' && (st.zone || zoomed())) choose(null);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.layer) setLayer(d.layer);
    else if (d.phase) setPhase(+d.phase);
    else if (d.phaseGo) setPhase(+d.phaseGo);
    else if (d.safe) { setSafe(d.safe); part('note').querySelector(`[data-safe="${d.safe}"]`)?.focus(); }
    else if (d.go) choose(d.go, d.pier, { focus: true });
    else if ('back' in d) { choose(null); side.querySelector('button')?.focus({ preventScroll: true }); }
    else if ('zoomZone' in d) goTo(zoneRect(st.zone, st.pier));
    else if (d.zoom === 'all') { goTo(FULL); q('[data-zoom="in"]').focus({ preventScroll: true }); }
    else if (d.zoom) zoomBy(d.zoom === 'in' ? 0.6 : 1 / 0.6);
  });

  // ── Things that move: one boat on the way in, one forklift ─────
  const movers = [...svg.querySelectorAll('[data-run]')].map((g) => { const p = svg.querySelector(`#${id}-${g.dataset.run}`); return { g, p, len: p.getTotalLength(), secs: +g.dataset.secs, back: g.dataset.back === '1' }; });
  let clock = 0, prevT = 0, seen = false, runRaf = 0;
  const place = () => movers.forEach((m) => {
    let t = reducedMotion() ? 0.52 : (clock / m.secs) % 1;
    let k = m.back ? (t < 0.44 ? t / 0.44 : t < 0.5 ? 1 : t < 0.94 ? 1 - (t - 0.5) / 0.44 : 0) : Math.min(1, t / 0.9);
    k = k * k * (3 - 2 * k);
    const a = m.p.getPointAtLength(k * m.len), b = m.p.getPointAtLength(Math.min(m.len, k * m.len + 2)), c = m.p.getPointAtLength(Math.max(0, k * m.len - 2));
    m.g.setAttribute('transform', `translate(${r1(a.x)} ${r1(a.y)}) rotate(${r1((Math.atan2(b.y - c.y, b.x - c.x) * 180) / Math.PI)})`);
    if (!m.back) m.g.style.opacity = t > 0.94 ? 0 : 1;
  });
  const run = (now) => { runRaf = requestAnimationFrame(run); clock += Math.min(0.1, (now - prevT) / 1000); prevT = now; if (st.layer === 'lanes' || st.layer === 'routes') place(); };
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    svg.classList.toggle('live', seen);
    cancelAnimationFrame(runRaf); runRaf = 0;
    if (seen && !reducedMotion()) { prevT = performance.now(); runRaf = requestAnimationFrame(run); }
  }).observe(chart);
  place();

  new ResizeObserver(() => { const w = svg.getBoundingClientRect().width; if (w && Math.abs(w - st.W) > 0.5) { st.W = w; applyView(); } }).observe(chart);
  st.W = svg.getBoundingClientRect().width || 700;
  setLayer('berths'); setSafe('proposed'); setPhase(2, true); showBerth(null); renderSide(); applyView();
}

// ── The drawing itself ───────────────────────────────────────────
const ZEBRA = [10, 20, 50, 100, 200];

/** Chart border whose black and white bars measure feet, plus scale bar and north arrow. Drawn in pixels. */
function drawFrame(g, v, s, W) {
  const H = W / ASPECT, T = 7;
  const step = ZEBRA.find((n) => n * s >= (W < 480 ? 28 : 38)) || 200;
  g.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${1 / s})`);
  let d = '';
  for (let k = Math.floor(v.x / step); k * step < v.x + v.w; k++) if (k % 2 === 0) { const a = clamp((k * step - v.x) * s, T, W - T), b = clamp(((k + 1) * step - v.x) * s, T, W - T); if (b > a) d += rectPath(a, 0, b, T) + rectPath(a, H - T, b, H); }
  for (let k = Math.floor(v.y / step); k * step < v.y + v.h; k++) if (k % 2 === 0) { const a = clamp((k * step - v.y) * s, T, H - T), b = clamp(((k + 1) * step - v.y) * s, T, H - T); if (b > a) d += rectPath(0, a, T, b) + rectPath(W - T, a, W, b); }
  const bar = step * s, x0 = 24, y0 = H - 30;
  g.innerHTML = `<path class="fr-bg" d="${rectPath(0, 0, W, T)}${rectPath(0, H - T, W, H)}${rectPath(0, T, T, H - T)}${rectPath(W - T, T, W, H - T)}"/><path class="fr-on" d="${d}"/><path class="fr-line" d="${rectPath(T, T, W - T, H - T)}"/>
    <g transform="translate(${x0} ${y0})"><rect class="sb-plate" x="-12" y="-27" width="${bar * 2 + 66}" height="46" rx="4"/>
    <path class="sb" d="M0 0h${bar * 2}v7H0z"/><path class="sb-on" d="M0 0h${bar / 2}v7H0zM${bar} 0h${bar}v7h${-bar}z"/>
    <text x="0" y="-7">0</text><text x="${bar}" y="-7" text-anchor="middle">${step}</text><text x="${bar * 2}" y="-7" text-anchor="middle">${step * 2} ft</text>
    <g transform="translate(${bar * 2 + 34} -4)"><path class="na" d="M0 -20L5 0L0 -4L-5 0z"/><text x="0" y="13" text-anchor="middle">N</text></g></g>`;
}

/** Label that keeps its size at every zoom. (x, z) in feet, contents in pixels, shown from `min` pixels per foot. */
const lab = (x, z, html, o = {}) => `<g class="lab ${o.cls || ''}" data-x="${r1(x)}" data-z="${r1(z)}"${o.rot ? ` data-rot="${o.rot}"` : ''}${o.min ? ` data-min="${o.min}"` : ''}${o.max ? ` data-max="${o.max}"` : ''}>${html}</g>`;
const txt = (t, cls = '', dx = 0, dy = 0, anchor = 'middle') => `<text class="${cls}" x="${dx}" y="${dy}" text-anchor="${anchor}">${t}</text>`;
const lines2 = (a, b, cls = '') => `<text class="${cls}" text-anchor="middle"><tspan x="0" dy="-.15em">${a}</tspan><tspan x="0" dy="1.2em" class="sub">${b}</tspan></text>`;
/** Double-headed measuring arrow. */
export const dimArrow = (ax, az, bx, bz, h = 7) => {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  const head = (x, z, s) => `M${r1(x + s * ux * h - uz * h * 0.42)} ${r1(z + s * uz * h + ux * h * 0.42)}L${r1(x)} ${r1(z)}L${r1(x + s * ux * h + uz * h * 0.42)} ${r1(z + s * uz * h - ux * h * 0.42)}`;
  return `M${r1(ax)} ${r1(az)}L${r1(bx)} ${r1(bz)}${head(ax, az, 1)}${head(bx, bz, -1)}`;
};

function pierArt(p) {
  let walk = rectPath(p.x - p.half, p.z0, p.x + p.half, p.z1) + rectPath(p.head.x - p.head.length / 2, p.z1, p.head.x + p.head.length / 2, p.z1 + p.head.width);
  let fingers = '', flex = '', slots = '', boats = '', guests = '', decks = '', nums = '';
  for (const f of p.fingers) {
    const d = f.side === 'W' ? -1 : 1, a = p.x + d * p.half, b = a + d * f.length;
    const r = rectPath(Math.min(a, b), f.z - f.width / 2, Math.max(a, b), f.z + f.width / 2);
    if (f.flex) flex += r; else fingers += r;
  }
  const rnd = seeded(p.x * 10 | 0 || 3);
  for (const b of berthsOn(p.id)) {
    slots += rectPath(b.x - b.length / 2 + 0.6, b.z - b.width / 2 + 0.6, b.x + b.length / 2 - 0.6, b.z + b.width / 2 - 0.6);
    const len = b.length * (0.84 + rnd() * 0.1), beam = Math.min(b.width - 2.6, len * 0.335), dir = b.tie ? -1 : -b.dir;
    const x = b.tie ? b.x : b.x - b.dir * (b.length / 2 - len / 2 - 1.6);
    const h = hull(x, b.z, len, beam, dir);
    if (b.guest) guests += h; else boats += h;
    // a cabin or a mast, so the boats are not all one stamp
    if (rnd() < 0.42) decks += `M${r1(x + dir * len * 0.1)} ${r1(b.z - 0.7)}a.7 .7 0 1 0 .01 0M${r1(x + dir * len * 0.08)} ${r1(b.z)}h${r1(-dir * len * 0.36)}`;
    else decks += rectPath(x - dir * len * 0.26, b.z - beam * 0.26, x + dir * len * 0.14, b.z + beam * 0.26);
    nums += `<text x="${r1(b.x + (b.dir || 0) * b.length * 0.26)}" y="${r1(b.z + 1.9)}">${b.id}</text>`;
  }
  return { walk, fingers, flex, slots, boats, guests, decks, nums };
}

function drawing(id) {
  const bw = L.breakwater, prom = land.promenade, club = land.clubhouse, pk = land.parking;
  const ink = (d, cls) => `<path class="${cls}" d="${d}"/>`;
  const zone = (z, name, hit, art, extra = '') => `<g class="rd-zone z-${z}" data-zone="${z}" ${extra} role="button" tabindex="0" aria-pressed="false" aria-label="${name}">${art}<path class="hit" d="${hit}"/></g>`;

  // Swell on the open sea. It stops at the breakwater because the basin is drawn over it.
  let swell = '';
  for (let z = 26; z < 1100; z += 27) { const off = (z * 7) % 60; swell += `M${-420 + off} ${z}` + 'q15 -7 30 0t30 0'.repeat(26); }

  // Land
  const coast = 'M-600 -900H1500V-3 L1180 -6 L1100 -14 L1010 -6 L940 -13 L880 -8 L846 0 H-36 L-70 -10 L-128 -4 L-190 -15 L-260 -7 L-600 -12Z';
  const rd = land.road;
  const roads = `M${rd.back.x0 - 400} ${rd.back.z}H${rd.back.x1 + 400}M${rd.main.x} ${rd.back.z}V${land.lawn.z0 - 26}H${pk.x0 + 20}M${rd.service.x} ${rd.back.z}V${land.lane.z0}`;
  const stall = pk.stall;
  const stalls = (ph) => pk.rows.filter((r) => r.phase === ph).map((r) => {
    let d = ''; for (let i = 0; i <= r.n; i++) d += `M${r.x0 + i * stall.w} ${r.z0}V${r.z1}`;
    const back = r.nose > 0 ? r.z1 : r.z0;
    return d + `M${r.x0} ${back}H${r.x0 + r.n * stall.w}`;
  }).join('');
  const rnd = seeded(5);
  const cars = (ph) => pk.rows.filter((r) => r.phase === ph).map((r) => Array.from({ length: r.n }, (_, i) => (rnd() < 0.72 ? `M${r.x0 + i * 9 + 1.7} ${r.z0 + 3.4 + rnd()}h5.6v11.6h-5.6z` : '')).join('')).join('');
  const sk = land.stack;
  let racks = '', rackBoats = '';
  for (const top of [true, false]) {
    const z0 = top ? sk.z0 : sk.z1 - sk.rackDepth, x0 = sk.cx - (sk.bays * sk.bayWidth) / 2;
    racks += rectPath(x0, z0, x0 + sk.bays * sk.bayWidth, z0 + sk.rackDepth);
    for (let i = 0; i < sk.bays; i++) rackBoats += hull(x0 + (i + 0.5) * sk.bayWidth, z0 + sk.rackDepth / 2, 26, 8.6, top ? 's' : 'n');
  }
  const yd = land.yard, lf = land.lift, fu = L.fuel;
  let bays = ''; for (let i = 0; i < yd.bays; i++) bays += rectPath(yd.x0 + 6 + i * 27, yd.z0 + 6, yd.x0 + 31 + i * 27, yd.z0 + 46);
  let tufts = ''; const g2 = seeded(21);
  for (let i = 0; i < 46; i++) { const x = land.lawn.x0 + 8 + g2() * (land.lawn.w - 16), z = land.lawn.z0 + 10 + g2() * (land.lawn.d - 16); if (Math.abs(z - land.lawn.cz) < 13 && Math.abs(x - land.lawn.cx) < 52) continue; tufts += `M${r1(x - 2.4)} ${r1(z - 3)}L${r1(x)} ${r1(z)}L${r1(x + 2.4)} ${r1(z - 3)}M${r1(x)} ${r1(z)}v-4.4`; }

  // Piers
  const piers = L.piers.map((p) => {
    const a = pierArt(p), n = berthsOn(p.id).length;
    const x0 = p.x - p.half - p.longest, x1 = p.x + p.half + p.longest, zEnd = p.z1 + DOCK.tHead + BAND.s60.width;
    const gang = `${rectPath(p.x - 2.6, 0, p.x + 2.6, p.z0)}`;
    let rungs = ''; for (let z = 6; z < p.z0; z += 6) rungs += `M${p.x - 2.6} ${z}h5.2`;
    const later = p.phase > 1;
    const art = `
      ${later ? `<path class="ghost" d="${rectPath(x0, p.z0, x1, zEnd)}${rectPath(p.x - 2.6, 0, p.x + 2.6, p.z0)}"/><clipPath id="${id}-g${p.id}"><rect x="${x0 - 20}" y="-4" width="${x1 - x0 + 40}" height="0" data-reveal="${p.phase}" data-full="${zEnd + 20}"/></clipPath>` : ''}
      <g${later ? ` clip-path="url(#${id}-g${p.id})"` : ''}>
        ${ink(a.slots, 'slot')}${ink(gang, 'gang')}${ink(rungs, 'rung')}${ink(a.walk, 'walk')}${ink(a.fingers, 'finger')}${a.flex ? ink(a.flex, 'flex') : ''}
        ${ink(a.boats, 'boat')}${a.guests ? ink(a.guests, 'guest') : ''}${ink(a.decks, 'deck')}<g class="nums" aria-hidden="true">${a.nums}</g>
        ${safety(p)}
      </g>`;
    const label = p.phase > 1 ? `Pier ${p.id}, ${n} berths, opens in Phase ${p.phase}` : `Pier ${p.id}, ${n} berths`;
    return zone('piers', label, rectPath(x0 - 6, -2, x1 + 6, zEnd + 6), art, `data-pier="${p.id}"`);
  }).join('');
  const pierLabels = L.piers.map((p) => {
    const at = (x, y, w, h) => flag(p.id, '').replace('<svg class="flag"', `<svg x="${x}" y="${y}" width="${w}" height="${h}"`);
    return lab(p.x, 40, `<g class="ph${p.phase}">${at(8, -20, 24, 18)}${txt(`Pier ${p.id}`, 'pn', 7, 13, 'start')}</g>`, { min: 0.52 })
      + lab(p.x, 40, `<g class="ph${p.phase}">${at(5, -9, 17, 13)}</g>`, { max: 0.52 });
  }).join('');

  // Lanes: each fairway, its width, and the ratio behind it
  const laneArt = L.fairways.map((f) => ink(rectPath(f.x0, f.z0, f.x1, f.z1), 'lane') + `<path class="dim" d="${dimArrow(f.x0 + 1, 118, f.x1 - 1, 118, 9)}"/>`).join('')
    + ink(rectPath(fu.x - 6 - fu.queueWidth, fu.z0, fu.x - 6, fu.z1), 'lane queue');
  const laneLabels = L.fairways.map((f) => lab((f.x0 + f.x1) / 2, 118, `<rect class="plate" x="-26" y="-11" width="52" height="22" rx="3"/>${txt(`${r1(f.width)} ft`, 'dimt', 0, 5)}`, { min: 0.42 })
    + lab((f.x0 + f.x1) / 2, 118, `${txt(`${Math.round(f.width)}`, 'dimt halo', 0, -7)}`, { max: 0.42 })
    + lab((f.x0 + f.x1) / 2 - (f === L.fairways[2] ? 12 : 0), 330, txt(`${L.factor} × a ${f.longest} ft boat`, 'wetl', 0, 5), { rot: -90, min: 0.42 })).join('')
    + lab(fu.x - 6 - fu.queueWidth / 2, (fu.z0 + fu.z1) / 2, txt('Fuel queue', 'wetl', 0, 5), { rot: -90, min: 0.5 });
  const guest = L.berths.find((b) => b.id === 'B6') || L.berths.find((b) => b.guest && b.side === 'E');
  const fB = L.fairways[2], fx = (fB.x0 + fB.x1) / 2 + 13, m = E.mid, far = pierOf.D.z1 + DOCK.tHead + BAND.s60.width + 78;
  const track = `M${m.x + 118} ${m.z - 52}L${r1(m.x)} ${r1(m.z)}C${r1(m.x - 80)} ${r1(m.z + 50)} ${r1(m.x - 190)} ${far} ${r1(m.x - 330)} ${far + 4}C${fx + 70} ${far + 8} ${fx} ${far - 30} ${fx} ${far - 130}V${guest.z + 26}Q${fx} ${r1(guest.z)} ${fx - 22} ${r1(guest.z)}H${r1(guest.x + 12)}`;

  // Walking routes
  const alley = (club.x1 + land.shop.x0) / 2, pz = prom.cz;
  const walkLand = `M${alley} ${pk.z1 - 8}V${pz}M${prom.x0 + 8} ${pz}H${prom.x1 - 6}` + L.piers.filter((p) => p.phase === 1).map((p) => `M${p.x} ${pz}V0`).join('');
  const walkLand2 = L.piers.filter((p) => p.phase === 2).map((p) => `M${p.x} ${pz}V0`).join('');
  const walkSea = (ph) => L.piers.filter((p) => p.phase === ph).map((p) => `M${p.x} 0V${p.z1 + 5}`).join('');
  const liftRoute = `M${sk.cx} ${sk.cz}H${r1((land.lane.x0 + land.lane.x1) / 2)}V${land.launch.length - 8}`;

  const entAng = (Math.atan2(E.b.z - E.a.z, E.b.x - E.a.x) * 180) / Math.PI;
  const u = { x: (E.b.x - E.a.x) / E.gap, z: (E.b.z - E.a.z) / E.gap };
  const inset = (E.gap - E.width) / 2;
  const e0 = { x: E.a.x + u.x * inset, z: E.a.z + u.z * inset }, e1 = { x: E.b.x - u.x * inset, z: E.b.z - u.z * inset };
  const flare = (x, z, rot) => `<path class="flare" transform="translate(${r1(x)} ${r1(z)}) rotate(${rot})" d="M0 -9Q9 -30 3 -46Q0 -52 -3 -46Q-9 -30 0 -9Z"/>`;

  const rose = (() => {
    const cx = 904, cz = 884, R = 66; let t1 = '', t2 = '', star = '';
    for (let a = 0; a < 360; a += 5) { const g = (a * Math.PI) / 180, l = a % 30 === 0 ? 11 : a % 10 === 0 ? 7 : 4; t1 += `M${r1(cx + Math.sin(g) * R)} ${r1(cz - Math.cos(g) * R)}L${r1(cx + Math.sin(g) * (R - l))} ${r1(cz - Math.cos(g) * (R - l))}`; }
    for (let a = 0; a < 360; a += 15) { const g = (a * Math.PI) / 180; t2 += `M${r1(cx + Math.sin(g) * 44)} ${r1(cz - Math.cos(g) * 44)}L${r1(cx + Math.sin(g) * 39)} ${r1(cz - Math.cos(g) * 39)}`; }
    for (let k = 0; k < 8; k++) { const g = (k * Math.PI) / 4, len = k % 2 ? 24 : 38, h = Math.PI / 8 * 1.0; const p = (ang, r) => `${r1(cx + Math.sin(ang) * r)} ${r1(cz - Math.cos(ang) * r)}`; star += `M${p(g, len)}L${p(g + h, 8)}L${cx} ${cz}Z`; }
    return `<g class="rose" aria-hidden="true"><circle cx="${cx}" cy="${cz}" r="${R}"/><circle cx="${cx}" cy="${cz}" r="44"/><path d="${t1}${t2}"/><path class="star" d="${star}"/><path class="north" d="M${cx} ${cz - R - 17}l6 13h-12z"/></g>` + lab(cx, cz - R - 21, txt('N', 'rosen', 0, 0), {});
  })();

  const text = `Plan of the marina, north at the top. Land runs along the top with parking, dry stack, clubhouse, shop, lawn and service yard behind a promenade. Four piers, A to D, run south into a basin wrapped by a curved rock breakwater. The entrance is at the south-east, ${Math.round(E.width)} ft wide. Fuel is on the east side.`;
  return `<svg class="rd-map" viewBox="${FULL.x} ${FULL.y} ${FULL.w} ${FULL.h}" role="group" aria-label="${text}">
    <defs><pattern id="${id}-h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="var(--bad)" stroke-width="3.4"/></pattern></defs>
    <rect class="open" x="-900" y="-900" width="3000" height="3000"/>
    <g class="swell"><path d="${swell}"/></g>
    <path class="basin" d="${polyPath(L.basin)}"/>
    ${rose}
    <path class="land-fill" d="${coast}"/>
    <path class="road" d="${roads}"/><path class="road-in" d="${roads}"/>
    <path class="promenade" d="${rectPath(prom.x0, prom.z0, prom.x1, prom.z1)}"/>
    <path class="quay" d="M${L.basin[0].x} 0H${L.basin.at(-1).x}"/>
    <g class="p2 item"><path class="ghost inkg" d="${rectPath(land.lawn.x0, land.lawn.z0, land.lawn.x1, land.lawn.z1)}"/><g class="real"><path class="lawn" d="${rectPath(land.lawn.x0, land.lawn.z0, land.lawn.x1, land.lawn.z1)}"/><path class="tuft" d="${tufts}"/></g></g>
    <g class="p3 item"><g class="real"><path class="cabin" d="${land.cabins.map((c) => rectPath(c.x0, c.z0, c.x1, c.z1)).join('')}"/></g></g>

    ${zone('entrance', `Entrance and breakwater, ${Math.round(E.width)} ft clear`, ribbon(bw.main, -26, 26) + ribbon(bw.spur, -26, 26), `<path class="hit2" d="${polyPath([bw.main.at(-1), bw.main.at(-5), bw.spur.at(-5), bw.spur.at(-1)])}"/>
      <g class="bw">${[bw.main, bw.spur].map((arm, i) => ink(ribbon(arm, -bw.half, bw.half), 'bank') + ink(rocks(arm, bw.half, bw.crestWidth, 11 + i), 'rocks') + ink(hachures(arm, bw.half, bw.crestWidth), 'hach') + ink(ribbon(arm, -bw.crestWidth / 2, bw.crestWidth / 2), 'crest')).join('')}</g>
      <path class="dim entd" d="${dimArrow(e0.x, e0.z, e1.x, e1.z, 12)}"/>
      ${flare(E.a.x, E.a.z, 60)}${flare(E.b.x, E.b.z, 60)}
      <circle class="pad" cx="${E.a.x}" cy="${E.a.z}" r="15"/><circle class="pad" cx="${E.b.x}" cy="${E.b.z}" r="15"/>
      <path class="red lamp" d="M${E.a.x - 7} ${E.a.z - 8}h14v16h-14z"/><path class="green lamp" d="M${E.b.x} ${E.b.z - 10}l9.5 17h-19z"/>`)}

    ${piers}

    ${zone('clubhouse', 'Clubhouse and restaurant', rectPath(club.x0 - 6, club.z0 - 6, land.shop.x1 + 6, land.terrace.z1), `
      <path class="terrace" d="${rectPath(land.terrace.x0, land.terrace.z0, land.terrace.x1, land.terrace.z1)}"/>
      <path class="tables" d="${Array.from({ length: 20 }, (_, i) => `M${land.terrace.x0 + 9 + (i % 10) * 11.3} ${land.terrace.z0 + 9 + Math.floor(i / 10) * 14}m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0`).join('')}"/>
      <path class="build" d="${rectPath(club.x0, club.z0, club.x1, club.z1)}${rectPath(land.shop.x0, land.shop.z0, land.shop.x1, land.shop.z1)}"/><path class="roof" d="${rectPath(club.upper.x0 + 4, club.upper.z0 + 4, club.upper.x1 - 4, club.upper.z1 - 4)}"/>`)}
    ${zone('fuel', 'Fuel and pump-out', rectPath(fu.x - 50, -2, fu.x + 34, fu.z1 + 8), `
      <path class="gang" d="${rectPath(fu.x - 2.6, 0, fu.x + 2.6, fu.z0)}"/><path class="walk" d="${rectPath(fu.x - 6, fu.z0, fu.x + 6, fu.z1)}"/>
      <path class="pumps" d="${[0.3, 0.55, 0.8].map((k) => rectPath(fu.x - 2.4, fu.z0 + k * (fu.z1 - fu.z0) - 4, fu.x + 2.4, fu.z0 + k * (fu.z1 - fu.z0) + 4)).join('')}"/><path class="boat" d="${hull(fu.x - 14, fu.z0 + 96, 36, 11, 'n')}"/>`)}
    ${zone('parking', 'Parking, 225 spaces', rectPath(pk.x0, pk.z0, pk.x1, pk.z1), `
      <path class="tarmac" d="${rectPath(pk.x0, pk.z0, pk.x1, pk.z1)}"/><path class="stalls" d="${stalls(1)}"/><path class="cars" d="${cars(1)}"/>
      <g class="p2 item"><path class="stalls ghostline" d="${stalls(2)}"/><g class="real"><path class="stalls" d="${stalls(2)}"/><path class="cars" d="${cars(2)}"/></g></g>`)}
    ${zone('stack', 'Dry stack, 80 boats', rectPath(sk.x0, sk.z0, sk.x1, sk.z1) + rectPath(land.lane.x0, land.lane.z0, land.lane.x1, land.launch.length), `
      <path class="lift-lane" d="${rectPath(land.lane.x0, land.lane.z0, land.lane.x1, land.lane.z1)}"/>
      <g class="p2 item"><path class="ghost inkg" d="${rectPath(sk.x0, sk.z0, sk.x1, sk.z1)}"/><g class="real"><path class="slab" d="${rectPath(sk.x0, sk.z0, sk.x1, sk.z1)}"/><path class="racks" d="${racks}"/><path class="rboats" d="${rackBoats}"/><path class="walk" d="${rectPath(land.launch.x - 14, 0, land.launch.x - 10, land.launch.length)}${rectPath(land.launch.x + 10, 0, land.launch.x + 14, land.launch.length)}"/></g></g>`)}
    ${zone('yard', 'Service yard', rectPath(yd.x0, yd.z0, yd.x1, yd.z1) + rectPath(lf.x - 18, 0, lf.x + 18, lf.length), `
      <g class="p2 item"><path class="ghost inkg" d="${rectPath(yd.x0, yd.z0, yd.x1, yd.z1)}"/><g class="real"><path class="slab" d="${rectPath(yd.x0, yd.z0, yd.x1, yd.z1)}"/><path class="build" d="${bays}"/><path class="wash" d="${rectPath(lf.x - 17, yd.z1 - 46, lf.x + 17, yd.z1 - 8)}"/><path class="walk" d="${rectPath(lf.x - lf.gap / 2 - 4, 0, lf.x - lf.gap / 2, lf.length)}${rectPath(lf.x + lf.gap / 2, 0, lf.x + lf.gap / 2 + 4, lf.length)}"/></g></g>`)}

    <g class="over o-lanes" aria-hidden="true">${laneArt}
      <circle class="turn" cx="${TURN.x}" cy="${TURN.z}" r="${TURN.width / 2 - 1}"/><path class="dim" d="${dimArrow(TURN.x - TURN.width / 2 + 2, TURN.z, TURN.x + TURN.width / 2 - 2, TURN.z, 10)}"/>
      <path class="track" id="${id}-track" d="${track}"/><g data-run="track" data-secs="17"><path class="mover" d="${hull(0, 0, 34, 11.5, 1)}"/></g>
      ${laneLabels}${lab(TURN.x, TURN.z, `<rect class="plate" x="-68" y="-11" width="136" height="22" rx="3"/>${txt(`Turning room ${Math.round(TURN.width)} ft`, 'dimt', 0, 5)}`, { min: 0.42 })}</g>
    <g class="over o-routes" aria-hidden="true">
      <path class="w-land" d="${walkLand}"/><path class="w-land p2only" d="${walkLand2}"/><path class="w-sea" d="${walkSea(1)}"/><path class="w-sea p2only" d="${walkSea(2)}"/>
      <path class="f-route" id="${id}-lift" d="${liftRoute}"/><g class="p2only"><g data-run="lift" data-secs="16" data-back="1"><path class="fork" d="M-9 -6h12v12h-12zM3 -5h13M3 5h13"/><path class="fboat" d="${hull(19, 0, 9, 26, 1)}"/></g></g>
      <path class="gapd" d="${dimArrow(prom.x1 + 1, pz, land.lane.x0 - 1, pz, 8)}"/>
      ${lab((prom.x1 + land.lane.x0) / 2, pz, txt(`${routeGap} ft apart`, 'landl b', 0, -9), { min: 0.42 })}</g>

    <g class="names" aria-hidden="true">
      ${pierLabels}
      ${lab(club.cx, club.cz, lines2('Clubhouse', 'and restaurant', 'onink'), { min: 0.78 })}${lab(club.cx, club.cz, txt('Clubhouse', 'onink', 0, 4), { min: 0.5, max: 0.78 })}${lab(land.shop.x1 + 14, club.cz + 8, txt('Clubhouse', 'landl', 0, 5, 'start'), { max: 0.5 })}
      ${lab(land.terrace.cx, land.terrace.cz, txt('Terrace', 'landl haloland', 0, 4), { min: 0.72 })}
      ${lab(land.shop.cx, land.shop.cz, txt('Shop', 'onink', 0, 4), { min: 0.56 })}
      ${lab(pk.cx, (pk.rows[0].z0 + pk.rows[1].z1) / 2 + 2, txt('Parking, <tspan class="carn">225</tspan> cars', 'landl haloland', 0, 4), { min: 0.5 })}${lab(pk.cx, pk.cz, `<rect class="plateland" x="-29" y="-10" width="58" height="20" rx="3"/>${txt('Parking', 'landl', 0, 4.5)}`, { max: 0.5 })}
      <g class="ph2">${lab(land.lawn.cx, land.lawn.cz, txt('Events lawn', 'landl', 0, 4), { min: 0.42 })}</g>
      ${lab(prom.x0 + 60, prom.cz, txt('Promenade', 'landl', 0, 4), { min: 0.56 })}
      ${lab(sk.cx, sk.cz, lines2('Dry stack', '80 boats', 'landl'), { min: 0.5 })}${lab(sk.cx, sk.cz, txt('Dry stack', 'landl haloland', 0, 4), { max: 0.5 })}
      ${lab((land.lane.x0 + land.lane.x1) / 2, -118, txt('Forklift lane', 'landl', 0, 4.5), { rot: -90, min: 0.5 })}
      ${lab(yd.cx, yd.cz + 4, lines2('Service', 'yard', 'landl nosub'), { max: 0.9 })}${lab(yd.cx, yd.cz - 4, txt('Service yard', 'landl', 0, 4), { min: 0.9 })}
      ${lab(fu.x + 22, (fu.z0 + fu.z1) / 2, txt('Fuel and pump-out', 'seal', 0, 4), { rot: -90, min: 0.5 })}${lab(fu.x + 4, fu.z1 + 22, txt('Fuel', 'seal halo', 0, 4), { max: 0.5 })}
      ${lab(-5 + 43, -276, `<g class="p3t">${lines2('12 cabins', 'only if proved', 'landl')}</g>`, { min: 0.5 })}
      ${lab(412, 726, txt('Sheltered basin', 'wetl big halo', 0, 0), { min: 0.42 })}${lab(400, 720, txt('Sheltered basin', 'wetl halo', 0, 0), { max: 0.42 })}
      ${lab(412, 726, txt(`${ASSUMED.basinDepth} ft deep at low water, assumed`, 'wetl halo eng depth', 0, 20), { min: 0.5 })}
      ${lab(-118, 520, txt('Open sea', 'wetl big', 0, 0), { rot: -90, min: 0.42 })}
      ${lab(E.mid.x - 52, E.mid.z - 4, `${txt('Entrance', 'wetl b halo', 0, -3, 'end')}${txt(`${Math.round(E.width)} ft clear`, 'wetl halo', 0, 14, 'end')}`, { min: 0.42 })}${lab(E.mid.x - 40, E.mid.z, txt('Entrance', 'wetl halo', 0, 4, 'end'), { max: 0.42 })}
      ${lab(E.a.x + 24, E.a.z + 2, txt('Red light', 'seal small', 0, 0, 'start'), { min: 0.9 })}${lab(E.b.x + 24, E.b.z + 6, txt('Green light', 'seal small', 0, 0, 'start'), { min: 0.9 })}
      <path id="${id}-arc" fill="none" d="${polyPath(bw.main.slice(82, 138).map((p) => ({ x: p.x + p.nx * 44, z: p.z + p.nz * 44 })), false)}"/>
      <text class="wetl arc"><textPath href="#${id}-arc" startOffset="50%" text-anchor="middle">Breakwater, ${commas(bw.length)} ft of rock</textPath></text>
    </g>
    <g class="cartouche lab" data-x="${FULL.x + 34}" data-z="${FULL.y + 108}" data-min="0.5" aria-hidden="true"><text x="0" y="0" class="ct">Berth</text><text x="0" y="22" class="cs">Reference marina</text><text x="0" y="40" class="cs">Distances in feet</text></g>
    <rect class="rd-berth-ring" x="0" y="0" width="1" height="1"/>
    <g class="rd-berths-key" tabindex="0" role="group" aria-label="The ${HEADLINE.inWater} berths. Use the arrow keys to read them one by one."><path d="${rectPath(L.piers[0].x - 46, 70, pierOf.D.x + 72, 700)}"/></g>
    <g class="rd-frame" aria-hidden="true"></g>
  </svg>`;
}

/** Fire points on one pier: at the gate only, or all the way along. */
function safety(p) {
  const ext = pointsAlong(p, 75), hose = pointsAlong(p, 150), end = p.z1 + DOCK.tHead;
  const dot = (z, dx, cls, art) => lab(p.x + dx, z, art, { cls });
  return `<g class="over o-safety" aria-hidden="true">
    <g class="s-concept"><path class="far" d="${rectPath(p.x - 9, 75, p.x + 9, end)}"/><path class="near" d="${rectPath(p.x - 6, 0, p.x + 6, 75)}"/>${dot(4, 0, '', '<circle class="gate" r="8"/>')}</g>
    <g class="s-proposed"><path class="near" d="${rectPath(p.x - 6, 0, p.x + 6, end)}"/>
      ${hose.map((z) => dot(z, 0, '', '<rect class="hose" x="-6.5" y="-6.5" width="13" height="13" rx="2"/>')).join('')}${ext.map((z) => dot(z, 0, '', '<circle class="ext" r="4.6"/>')).join('')}</g></g>`;
}
