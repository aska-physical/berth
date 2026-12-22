// "Try it": the controls that change the marina itself, and what each change
// does to the numbers. Four short pages: tide, sky, phases, money.

import { PHASES, CALC_DEFAULTS, ASSUMED } from '../model/reference.js';
import { calculate, money, moneyShort, pct } from '../model/finance.js';
import { estimate, verdict, phaseOne } from '../model/sizer.js';
import { gangwayTideLimit } from '../model/checks.js';
import { el, esc, slider, segments, clock, CLOSE, makeSheet } from './ui-kit.js';
import { createTideDrawing, createSunPath, createTraces } from './ui-draw.js';

const TABS = [['tide', 'Tide'], ['sky', 'Sky'], ['phases', 'Phases'], ['money', 'Money']];
const WEATHER = (v) => (v < 0.08 ? 'Calm' : v < 0.4 ? 'Breezy' : v < 0.75 ? 'Rough' : 'Storm');
const LIMIT = gangwayTideLimit();
const START = { tide: 0.6, tideRange: ASSUMED.tideRange, hour: 18.7, storm: 0, phase: 2, filled: CALC_DEFAULTS.filled, fingersOut: 0 };

// Build costs the return can be tried against: the pitch's figure, then the desk
// estimate for each kind of site, at its low and middle total. Where a tenant
// builds, the marina also loses that rent, so each case brings its other income.
const V = verdict();
const BUILDS = [{ id: 'test', build: V.test.build, other: CALC_DEFAULTS.other }, ...V.cases.flatMap((c) => ['low', 'mid'].map((k) => ({ id: `${c.id}-${k}`, build: c[k].build, other: c.other, note: c.note })))];
const returns = (q, filled) => calculate({ filled, build: q.build, other: q.other });
const ONE = phaseOne();
const COST = { 1: estimate({ phase: 1 }).total, 2: estimate({ phase: 2 }).total };

export function createTray(host, app) {
  const { world } = app;
  const node = el(`<section class="slip tray" id="tray" aria-label="Try it" hidden>
    <header class="tray-head"><div class="tabs" role="tablist" aria-label="What to change">${TABS.map(([id, name]) => `<button type="button" role="tab" id="tab-${id}" aria-controls="pane-${id}" data-tab="${id}">${name}</button>`).join('')}</div><button type="button" class="x" aria-label="Close">${CLOSE}</button></header>
    <div class="slip-scroll">${TABS.map(([id]) => `<div class="pane" role="tabpanel" id="pane-${id}" aria-labelledby="tab-${id}" data-pane="${id}" hidden></div>`).join('')}</div>
    <footer class="slip-foot"><span class="concept">Test figures</span><button type="button" class="linkish" data-reset>Put it all back</button></footer>
  </section>`);
  host.append(node);
  const sheet = makeSheet(node, { start: 'half' });
  const pane = (id) => node.querySelector(`[data-pane="${id}"]`);
  node.querySelector('.x').addEventListener('click', () => app.close('tray'));

  // ── Tabs ────────────────────────────────────────────────────────
  let tab = 'tide';
  const tabs = [...node.querySelectorAll('[role="tab"]')];
  function pick(id, focus) {
    tab = id;
    tabs.forEach((t) => { const on = t.dataset.tab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    TABS.forEach(([t]) => (pane(t).hidden = t !== id));
    node.querySelector('.slip-scroll').scrollTop = 0;
    app.reflow();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) { e.preventDefault(); e.stopPropagation(); pick(tabs[(i + step + tabs.length) % tabs.length].dataset.tab, true); }
    });
  });

  // ── Tide ────────────────────────────────────────────────────────
  const drawing = createTideDrawing(world);
  const tide = slider({ id: 's-tide', label: 'Tide', min: 0, max: 1, step: 0.01, value: world.state.tide, format: (v) => { const down = world.state.tideRange * (1 - v); return v >= 0.995 ? 'High water' : v <= 0.005 ? 'Low water' : `${down.toFixed(1)} ft below high`; }, onInput: (v) => app.set({ tide: v }) });
  const range = slider({ id: 's-range', label: 'Tide range', min: 0, max: 12, step: 0.5, value: world.state.tideRange, format: (v) => `${v} ft${v === ASSUMED.tideRange ? ', our reference' : ''}`, onInput: (v) => app.set({ tideRange: v }) });
  const tideSays = el('<p class="finding"></p>');
  pane('tide').append(drawing.node, tide.node, range.node, tideSays, el('<p class="ctl-note">The 4 ft range is assumed. The real one comes with the site.</p>'));
  const tideWords = (r) => {
    if (r <= LIMIT) return `The dock and the boats rise together. Only the gangway tilts, and at this range it never passes 1 in 12, even at low water.`;
    const share = Math.round((1 - LIMIT / r) * 100);
    return `An 80 ft gangway passes 1 in 12 once the range goes over ${LIMIT.toFixed(1)} ft. At ${r} ft it is too steep for the lowest ${share}% of the tide. The fix is a longer gangway or a landing halfway.`;
  };

  // ── Sky ─────────────────────────────────────────────────────────
  const sun = createSunPath(world);
  const traces = createTraces(world);
  const hour = slider({ id: 's-hour', label: 'Time of day', min: 0, max: 23.9, step: 0.1, value: world.state.hour, format: (v) => clock(v), onInput: (v) => app.set({ hour: v }) });
  const quick = el(`<div class="quick" role="group" aria-label="Jump to a time">${[['6.4', 'Dawn'], ['12.5', 'Noon'], ['18.7', 'Evening'], ['21.4', 'Night']].map(([h, n]) => `<button type="button" data-h="${h}">${n}</button>`).join('')}</div>`);
  quick.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { app.set({ hour: Number(b.dataset.h) }); app.announce(`${b.textContent}.`); } });
  const storm = slider({ id: 's-storm', label: 'Weather outside', min: 0, max: 1, step: 0.01, value: world.state.storm, format: WEATHER, onInput: (v) => app.set({ storm: v }) });
  pane('sky').append(sun.node, hour.node, quick, storm.node, traces.node);

  // ── Phases ──────────────────────────────────────────────────────
  const phaseSeg = segments({ label: 'Build phase', value: world.state.phase, cls: 'seg-wide', options: PHASES.map((p) => ({ value: p.id, label: `Phase ${p.id}` })), onPick: (v) => step(Number(v)) });
  const phaseBody = el('<div class="phase"></div>');
  pane('phases').append(phaseSeg.node, phaseBody);
  const says = { 1: 'Phase 1. A complete marina with 140 berths.', 2: 'Phase 2. Piers C and D, dry stack and more parking.', 3: 'Phase 3. Cabins and a bigger terrace, only if proved.' };
  function step(p) { app.set({ phase: p }); app.announce(says[p]); }
  const m = (n) => `$${Math.round(n / 1e6)}m`;
  const axis = Math.ceil((COST[2].mid * 1.04) / 1e7) * 1e7, x = (n) => `${((n / axis) * 100).toFixed(1)}%`;
  function drawPhase(p) {
    const P = PHASES[p - 1];
    const part = p === 1 ? COST[1] : p === 2 ? { low: COST[2].low - COST[1].low, mid: COST[2].mid - COST[1].mid } : null;
    const running = [PHASES[0].berths, 240, 240][p - 1], cars = [150, 225, 225][p - 1], dry = [0, 80, 80][p - 1];
    phaseBody.innerHTML = `
      <header><h3>${esc(P.name)}</h3><button type="button" class="btn" data-next>${p < 3 ? `Build Phase ${p + 1}` : 'Start again'}</button></header>
      <p>${esc(P.line)}</p>
      <ul class="adds">${P.adds.map((a, i) => `<li>${esc(i ? a[0].toLowerCase() + a.slice(1) : a)}</li>`).join('')}</ul>
      <dl class="facts"><div><dt>Berths</dt><dd class="num">${running}</dd></div><div><dt>Dry stack</dt><dd class="num">${dry}</dd></div><div><dt>Cars</dt><dd class="num">${cars}</dd></div></dl>
      ${part ? `<p class="cost-line">${p === 1 ? 'Costs' : 'Adds'} about <b class="num">${m(part.low)} to ${m(part.mid)}</b> on an open coast, low to middle.</p>` : '<p class="cost-line">Not priced. It stays outside the counts and the calculator until Phases 1 and 2 have proved themselves.</p>'}
      <figure class="cost-fig" aria-label="Desk estimate for an open coast against the test build cost">
        <div class="cost-row"><span>Phase 1</span><div><i class="c1" style="left:${x(COST[1].low)};right:calc(100% - ${x(COST[1].mid)})"></i></div><b class="num">${m(COST[1].low)}–${Math.round(COST[1].mid / 1e6)}m</b></div>
        <div class="cost-row ${p < 2 ? 'later' : ''}"><span>1 and 2</span><div><i class="c2" style="left:${x(COST[2].low)};right:calc(100% - ${x(COST[2].mid)})"></i></div><b class="num">${m(COST[2].low)}–${Math.round(COST[2].mid / 1e6)}m</b></div>
        <div class="cost-test" style="--at:${CALC_DEFAULTS.build / axis}"><span>$22m, the test figure</span></div>
      </figure>
      <p class="finding">${p === 1 ? `Phase 1 has to carry the whole breakwater on 140 boats. On its own, on an open coast, it returns about ${pct(ONE.low.returnOnBuild)} a year in the low case and ${pct(ONE.mid.returnOnBuild)} in the middle. That is why a site that is already calm matters most.` : p === 2 ? 'Phase 2 is the cheaper half: the breakwater, the entrance and the clubhouse are already there.' : 'Nothing here is built until the part before it has proved itself.'}</p>
      <p class="ctl-note">A desk estimate from our own drawing at US prices. Not a quote.</p>`;
    phaseBody.querySelector('[data-next]').addEventListener('click', () => { step(p < 3 ? p + 1 : 1); phaseBody.querySelector('[data-next]')?.focus({ preventScroll: true }); });
  }

  // ── Money ───────────────────────────────────────────────────────
  let build = BUILDS[0];
  const filled = slider({ id: 's-filled', label: 'Berths filled', min: 0.4, max: 1, step: 0.01, value: world.state.filled, format: (v) => `${Math.round(v * 100)}%`, onInput: (v) => app.set({ filled: v }) });
  const table = el(`<table class="cash"><thead><tr><td></td><th scope="col" class="n" data-now></th><th scope="col" class="n">Bad case 60%</th></tr></thead><tbody>
    <tr><th scope="row">Rent a year</th><td class="n" data-c="boatRent"></td><td class="n" data-b="boatRent"></td></tr>
    <tr><th scope="row">Net a year</th><td class="n" data-c="net"></td><td class="n" data-b="net"></td></tr>
    <tr class="big"><th scope="row">Return on build</th><td class="n" data-c="returnOnBuild"></td><td class="n" data-b="returnOnBuild"></td></tr></tbody></table>`);
  const cell = (id, words) => { const b = BUILDS.find((q) => q.id === id); return `<label><input class="sr" type="radio" name="build" value="${id}"${id === 'test' ? ' checked' : ''} aria-label="${esc(words)}, ${moneyShort(b.build)}"><b class="num" data-r="${id}"></b><small class="num">$${Math.round(b.build / 1e6)}m</small><i data-v="${id}"></i></label>`; };
  const list = el(`<fieldset class="builds"><legend>Return a year if it costs this to build</legend>
    <div class="b-row"><span>Test figure in the pitch</span>${cell('test', 'Test figure in the pitch')}</div>
    <div class="b-row b-head" aria-hidden="true"><span>Our desk estimate</span><small>Low</small><small>Middle</small></div>
    ${V.cases.map((c) => `<div class="b-row" title="${esc(c.note)}"><span>${esc(c.name)}</span>${cell(`${c.id}-low`, `${c.name}, low`)}${cell(`${c.id}-mid`, `${c.name}, middle`)}</div>`).join('')}</fieldset>`);
  list.addEventListener('change', (e) => { build = BUILDS.find((b) => b.id === e.target.value); drawMoney(); app.announce(`Build cost ${moneyShort(build.build)}. Return ${pct(returns(build, world.state.filled).returnOnBuild)}.`); });
  const caseNote = el('<p class="ctl-note"></p>');
  pane('money').append(filled.node, table, list,
    caseNote, el('<p class="finding">The test build cost does not hold up at US prices. It comes near only where the water is already calm and a tenant pays for the buildings. So the site decides.</p>'),
    el('<p class="ctl-note">240 berths at $850 a month, before loan and tax. Real sites need their own rents and prices.</p>'));
  function drawMoney() {
    const f = world.state.filled;
    const a = returns(build, f), b = returns(build, 0.6);
    caseNote.hidden = !build.note;
    caseNote.textContent = !build.note ? '' : `${build.note}${build.other < CALC_DEFAULTS.other ? ` That takes other income down to ${money(build.other)} a year.` : ''}`;
    table.querySelector('[data-now]').textContent = `Now, ${Math.round(f * 100)}%`;
    for (const [sel, r] of [['c', a], ['b', b]]) table.querySelectorAll(`[data-${sel}]`).forEach((td) => { const k = td.dataset[sel]; td.textContent = k === 'returnOnBuild' ? pct(r[k]) : money(r[k]); });
    for (const q of BUILDS) {
      const r = returns(q, f).returnOnBuild;
      list.querySelector(`[data-r="${q.id}"]`).textContent = pct(r);
      list.querySelector(`[data-v="${q.id}"]`).style.setProperty('--v', (r / 0.1).toFixed(3));
    }
  }

  node.querySelector('[data-reset]').addEventListener('click', () => {
    build = BUILDS[0]; list.querySelector('input').checked = true;
    app.set(START); app.setLens(null); app.announce('Everything is back to where it started.');
  });

  let last = {};
  pick('tide');
  return {
    node, sheet, pick,
    get tab() { return tab; },
    step,
    sync(s) {
      if (s.tide !== last.tide || s.tideRange !== last.tideRange) { tide.set(s.tide); range.set(s.tideRange); tideSays.textContent = tideWords(s.tideRange); }
      if (s.hour !== last.hour) { hour.set(s.hour); quick.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.h) - s.hour) < 0.06))); }
      if (s.storm !== last.storm) storm.set(s.storm);
      if (s.phase !== last.phase) { phaseSeg.set(s.phase); drawPhase(s.phase); }
      if (s.filled !== last.filled) { filled.set(s.filled); drawMoney(); }
      last = { ...s };
    },
    update(dt) {
      if (node.hidden) return;
      if (tab === 'tide') drawing.update(dt);
      else if (tab === 'sky') { sun.update(); traces.update(dt); }
    },
  };
}
