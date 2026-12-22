// The layout check as something to work with: change the lane rule or the tide,
// and the 19 checks, the basin, the breakwater and the cost are run again.

import { buildLayout, turningRoom, LAYOUT } from '../model/layout.js';
import { DOCK, ASSUMED, CALC_DEFAULTS } from '../model/reference.js';
import { runChecks, tally, STATUS, gangwayTideLimit } from '../model/checks.js';
import { estimate } from '../model/sizer.js';
import { moneyShort } from '../model/finance.js';
import { EV } from '../model/evidence.js';
import { esc, trackFill } from '../shared/ui.js';
import { rectPath, polyPath, ribbon, pointsAlong, dimArrow, segmented, press, statusMark, commas, r1 } from './plan.js';

const RULES = [1.5, 1.75, 2];
const cache = new Map();
const layoutFor = (f) => { if (!cache.has(f)) cache.set(f, f === LAYOUT.factor ? LAYOUT : buildLayout({ fairwayFactor: f })); return cache.get(f); };
const WIDEST = layoutFor(2).bounds.x1;
const spots = new Map(); // slow to find, and wanted again at every hover
const tightest = (L) => { if (!spots.has(L)) spots.set(L, turningRoom(L).reduce((a, b) => (b.width < a.width ? b : a))); return spots.get(L); };

/** What each check lights on the small plan, and the words for it. */
function lights(L) {
  const A = L.piers[0], u = L.fuel, land = L.land, E = L.breakwater.entrance;
  const end = (p) => p.z1 + DOCK.tHead;
  const walks = (w = p => p.half + 2) => L.piers.map((p) => rectPath(p.x - w(p), p.z0, p.x + w(p), end(p))).join('');
  const berth = (list) => list.map((b) => rectPath(b.x - b.length / 2, b.z - b.width / 2, b.x + b.length / 2, b.z + b.width / 2)).join('');
  const shore = (pier, n) => L.berths.filter((b) => b.pier === pier && !b.tie).sort((a, b) => a.z - b.z).slice(0, n);
  const dot = (x, z, r) => `M${x - r} ${z}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const hl = (d, c = '') => `<path class="hl ${c}" d="${d}"/>`;
  const gang = L.piers.map((p) => rectPath(p.x - 5, 0, p.x + 5, p.z0)).join('');
  const water = hl(polyPath(L.basin));
  const turn = tightest(L);
  return {
    fairways: [hl(L.fairways.map((f) => rectPath(f.x0, f.z0, f.x1, f.z1)).join('')), 'The five lanes beside and between the piers.'],
    turning: [hl(dot(turn.x, turn.z, turn.width / 2)), `The tightest spot: off the end of Pier ${turn.pier}.`],
    entrance: [hl(dimArrow(E.a.x, E.a.z, E.b.x, E.b.z, 40), 'line'), 'The one gap in the breakwater.'],
    fuel: [hl(rectPath(u.x - 14, u.z0, u.x + 14, u.z1)) + hl(dimArrow(land.terrace.x1, land.terrace.z1, u.x - 14, u.z0, 34), 'line'), 'From the restaurant terrace to the fuel dock.'],
    widths: [hl(berth(L.berths.filter((b) => b.band === 's30' || b.band === 's35')), 'solid'), 'The 130 smallest berths, on Piers A and B.'],
    flex: [hl(A.fingers.filter((f) => f.flex).map((f) => { const d = f.side === 'W' ? -1 : 1, a = A.x + d * A.half, b = a + d * f.length; return rectPath(Math.min(a, b), f.z - 3, Math.max(a, b), f.z + 3); }).join(''), 'solid'), 'Twenty fingers at the shore end of Pier A.'],
    walks: [hl(walks()), 'The main walk on every pier.'],
    deck: [hl(walks()), 'Every floating deck.'],
    gangway: [hl(gang + rectPath(u.x - 5, 0, u.x + 5, u.z0)), 'The five gangways, quay to dock.'],
    fire: [hl(L.piers.flatMap((p) => pointsAlong(p, 75).map((z) => dot(p.x, z, 9))).join(''), 'solid'), 'Where the extinguishers would go, along every pier.'],
    escape: [hl(walks()) + hl(L.piers.map((p) => dot(p.x, 4, 14)).join(''), 'solid'), `One gate each. The longest pier runs ${Math.round(Math.max(...L.piers.map((p) => end(p) - p.z0)))} ft beyond its gangway.`],
    accessible: [hl(berth([...shore('B', 4), ...shore('D', 1)]), 'solid'), 'Four berths at the shore end of Pier B, one on Pier D.'],
    forklift: [hl(rectPath(land.lane.x0, land.lane.z0, land.lane.x1, 40), 'onland') + hl(rectPath(land.promenade.x0, land.promenade.z0, land.promenade.x1, land.promenade.z1), 'line onland'), 'The forklift lane, clear of the promenade.'],
    parking: [hl(rectPath(land.parking.x0, land.parking.z0, land.parking.x1, land.parking.z1), 'onland'), 'All 225 spaces, behind the clubhouse.'],
    water: [water, 'All the water inside the breakwater.'],
    phase1: [hl(L.piers.filter((p) => p.phase === 1).map((p) => rectPath(p.x - p.half - p.longest, p.z0, p.x + p.half + p.longest, end(p) + 22)).join('') + ribbon(L.breakwater.main, -19, 19) + ribbon(L.breakwater.spur, -19, 19)) + hl(rectPath(land.clubhouse.x0, land.clubhouse.z0, land.shop.x1, land.terrace.z1), 'onland'), 'Piers A and B, the clubhouse and the whole breakwater.'],
    waves: [hl(ribbon(L.breakwater.main, -19, 19) + ribbon(L.breakwater.spur, -19, 19)), 'The breakwater, and every boat lying behind it.'],
    flushing: [water + hl(dimArrow(E.a.x, E.a.z, E.b.x, E.b.z, 40), 'line'), 'The basin, with one way in and out for the water.'],
    piles: [hl(L.piers.flatMap((p) => p.fingers.map((f) => dot(p.x + (f.side === 'W' ? -1 : 1) * (p.half + f.length), f.z, 4.5))).join(''), 'solid'), 'Piles along the piers. Shown at the finger ends for illustration.'],
  };
}

function mini(L, check) {
  const W = WIDEST + 130, land = L.land;
  const [art, words] = lights(L)[check?.id] || ['', 'Choose a check to see where it applies.'];
  const r = (k) => rectPath(land[k].x0, land[k].z0, land[k].x1, land[k].z1);
  const docks = L.piers.map((p) => rectPath(p.x - p.half, 0, p.x + p.half, p.z1) + rectPath(p.head.x - 33, p.z1, p.head.x + 33, p.z1 + 10) + p.fingers.map((f) => { const d = f.side === 'W' ? -1 : 1, a = p.x + d * p.half, b = a + d * f.length; return rectPath(Math.min(a, b), f.z - f.width / 2, Math.max(a, b), f.z + f.width / 2); }).join('')).join('') + rectPath(L.fuel.x - 6, 0, L.fuel.x + 6, L.fuel.z1);
  const boats = L.berths.map((b) => rectPath(b.x - b.length / 2 + 1, b.z - b.width / 2 + 1.5, b.x + b.length / 2 - 1, b.z + b.width / 2 - 1.5)).join('');
  const bw = [L.breakwater.main, L.breakwater.spur];
  return `<figure class="rd-mini"><svg viewBox="-110 -455 ${W} 1375" role="img" aria-label="${esc(`Small plan of the marina. ${words}`)}">
    <path class="m-basin" d="${polyPath(L.basin)}"/><path class="m-land" d="M-900 -900H1900V0H-900Z"/>
    <path class="m-flat" d="${r('parking')}${r('stack')}${r('yard')}${r('lawn')}"/><path class="m-build" d="${r('clubhouse')}${r('shop')}"/>
    <path class="m-bw" d="${bw.map((a) => ribbon(a, -19, 19)).join('')}"/><path class="m-crest" d="${bw.map((a) => ribbon(a, -7, 7)).join('')}"/>
    <path class="m-boats" d="${boats}"/><path class="m-dock" d="${docks}"/>
    ${L.factor !== LAYOUT.factor ? `<path class="m-was" d="${polyPath(LAYOUT.breakwater.main, false)}${polyPath(LAYOUT.breakwater.spur, false)}"/>` : ''}
    <g class="hlg">${art}</g></svg>
    <figcaption>${words}${L.factor !== LAYOUT.factor ? ' <span class="soft">Dashed: the breakwater as drawn, at 1.5.</span>' : ''}</figcaption></figure>`;
}

let uid = 0;

export function mountLayoutCheck(el) {
  const id = `rdc${++uid}`;
  const base = runChecks(), baseStatus = Object.fromEntries(base.map((c) => [c.id, c.status]));
  const baseCost = estimate({ layout: LAYOUT }).total;
  const groups = [...new Set(base.map((c) => c.group))];
  const st = { factor: LAYOUT.factor, tide: ASSUMED.tideRange, status: null, group: '', open: null, hot: base[0].id, wide: true };
  const rank = Object.keys(STATUS), order = ['pass', 'tight', 'change', 'site'];

  el.classList.add('rd', 'rd-lc');
  el.innerHTML = `
    <div class="rd-lc-ctl">
      <div><span class="rd-lab">Lane width <em>(times the longest boat)</em></span>${segmented('Lane width, times the longest boat', 'rule', RULES.map((f) => [f, `${f} ×`]), st.factor)}</div>
      <div class="rd-slide"><label for="${id}-t">Tide range <em>(assumed)</em></label><output class="num" data-el="tide"></output>
        <input type="range" id="${id}-t" min="0" max="12" step="0.1" value="${st.tide}"></div>
    </div>
    <dl class="rd-resp" data-el="resp"></dl>
    <div class="rd-tally" role="group" aria-label="Show checks by result" data-el="tally"></div>
    <div class="rd-lc-sub"><p data-el="count" aria-live="polite"></p>
      <label>Topic <select data-el="group"><option value="">All topics</option>${groups.map((g) => `<option>${esc(g)}</option>`).join('')}</select></label></div>
    <div class="rd-lc-grid"><ul class="rd-lc-list" data-el="list"></ul><div class="rd-lc-aside" data-el="aside"></div></div>
    <p class="concept rd-concept">Concept only. Published guidance is used as a yardstick. No country is fixed, so no code is adopted.</p>`;
  const part = (n) => el.querySelector(`[data-el="${n}"]`);
  const list = part('list'), aside = part('aside');
  let layout, checks;

  function run() {
    layout = layoutFor(st.factor);
    checks = runChecks({ layout, tideRange: st.tide });
    const cost = estimate({ layout }).total, lb = LAYOUT.breakwater.length, bl = layout.breakwater.length;
    const acres = (l) => l.basinArea / 43560;
    const diff = (d, f) => (Math.abs(d) < 1e-6 ? 'as drawn' : `${d > 0 ? '+' : '−'}${f(Math.abs(d))} against the drawing`);
    part('tide').textContent = `${r1(st.tide)} ft`;
    part('resp').innerHTML = `
      <div><dt>Sheltered water</dt><dd class="num">${r1(acres(layout))} acres<small>${diff(acres(layout) - acres(LAYOUT), (n) => r1(n))}</small></dd></div>
      <div><dt>Breakwater</dt><dd class="num">${commas(bl)} ft<small>${diff(bl - lb, (n) => `${commas(n)} ft`)}</small></dd></div>
      <div><dt>Rough build cost, middle case</dt><dd class="num">${moneyShort(cost.mid)}<small>${diff(cost.mid - baseCost.mid, moneyShort)}</small><small class="eng">${moneyShort(cost.low)} low, ${moneyShort(cost.high)} high, open coast, US prices. The pitch test figure is ${moneyShort(CALC_DEFAULTS.build)}.</small></dd></div>
      <div><dt>Gangway at low water</dt><dd class="num">${checks.find((c) => c.id === 'gangway').value.split(' at ')[0]}<small>1 in 12 is the limit, reached at ${r1(gangwayTideLimit())} ft of tide</small></dd></div>`;
    renderTally(); renderList(); renderMini();
  }
  function renderTally() {
    const t = Object.fromEntries(tally(checks.filter((c) => !st.group || c.group === st.group)).map((k) => [k.key, k]));
    part('tally').innerHTML = order.map((k) => `<button type="button" data-status="${k}" aria-pressed="${st.status === k}" title="${esc(STATUS[k].note)}">${statusMark(k)}<b class="num">${t[k].n}</b><span>${STATUS[k].label}</span></button>`).join('');
  }
  const shown = () => checks.filter((c) => (!st.status || c.status === st.status) && (!st.group || c.group === st.group));
  function rowHtml(c) {
    const was = baseStatus[c.id], open = st.open === c.id;
    const moved = was !== c.status ? `<span class="rd-was ${rank.indexOf(c.status) > rank.indexOf(was) ? 'worse' : ''}">Was “${STATUS[was].label.toLowerCase()}” as drawn</span>` : '';
    return `<li id="check-${c.id}" data-check="${c.id}">
      <button type="button" class="rd-row" aria-expanded="${open}" aria-controls="${id}-${c.id}">${statusMark(c.status)}<span><span class="nm">${esc(c.name)}</span> <span class="st">${STATUS[c.status].label}</span></span><span class="chev" aria-hidden="true"></span>
        <span class="pl">${esc(c.plain)}</span>
        <span class="mn num"><span><i>Measured</i><b>${esc(c.value)}</b></span> <span><i>Needed</i><b>${esc(c.need)}</b></span>${moved}</span></button>
      <div class="rd-more" id="${id}-${c.id}" ${open ? '' : 'hidden'}>${open ? more(c) : ''}</div></li>`;
  }
  const more = (c) => `
    ${c.fix ? `<p class="fix"><strong>What to do</strong>${esc(c.fix)}</p>` : ''}
    <div class="eng rd-eng"><p><strong>Engineering note.</strong> ${esc(c.eng)}</p></div>
    ${st.wide ? '' : mini(layout, c)}
    ${c.evidence.length ? `<div class="src"><strong>${c.evidence.length > 1 ? 'Sources' : 'Source'}</strong><ul>${c.evidence.map((k) => EV[k]).filter(Boolean).map((e) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.publisher)}</a>${e.year ? `, ${esc(e.year)}` : ''}<span>${esc(e.means)}</span></li>`).join('')}</ul></div>` : '<p class="soft small">Measured on our own drawing. No outside source used.</p>'}`;
  function renderList() {
    const rows = shown();
    list.innerHTML = rows.map(rowHtml).join('') || '<li class="soft" style="padding:24px 0">No checks match both filters.</li>';
    part('count').textContent = rows.length === checks.length ? `All ${checks.length} checks` : `${rows.length} of ${checks.length} checks`;
  }
  function renderMini() { if (st.wide) aside.innerHTML = mini(layout, checks.find((c) => c.id === (st.hot || st.open))); }
  function toggle(cid, force) {
    const was = st.open;
    st.open = force ? cid : was === cid ? null : cid;
    st.hot = cid;
    for (const k of new Set([was, cid])) {
      const li = k && list.querySelector(`[data-check="${k}"]`); if (!li) continue;
      const on = st.open === k, box = li.querySelector('.rd-more');
      li.querySelector('.rd-row').setAttribute('aria-expanded', String(on));
      box.hidden = !on; box.innerHTML = on ? more(checks.find((c) => c.id === k)) : '';
    }
    renderMini();
  }
  const light = (cid) => { if (cid && cid !== st.hot) { st.hot = cid; renderMini(); } };
  list.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') light(e.target.closest('[data-check]')?.dataset.check); });
  list.addEventListener('focusin', (e) => light(e.target.closest('[data-check]')?.dataset.check));
  list.addEventListener('click', (e) => { const b = e.target.closest('.rd-row'); if (b) toggle(b.parentElement.dataset.check); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rule) { st.factor = +b.dataset.rule; press(el, 'rule', st.factor); if (st.hot !== 'fairways') st.hot = 'fairways'; run(); }
    if (b.dataset.status) { st.status = st.status === b.dataset.status ? null : b.dataset.status; renderTally(); renderList(); part('tally').querySelector(`[data-status="${b.dataset.status}"]`).focus(); }
  });
  part('group').addEventListener('change', (e) => { st.group = e.target.value; renderTally(); renderList(); });
  const tide = el.querySelector(`#${id}-t`);
  const sayTide = () => tide.setAttribute('aria-valuetext', `${r1(st.tide)} ft`);
  trackFill(tide); sayTide();
  tide.addEventListener('input', () => { st.tide = +tide.value; st.hot = 'gangway'; sayTide(); run(); });

  // On paper every check shows its advice, not only the open one
  addEventListener('beforeprint', () => list.querySelectorAll('.rd-more').forEach((box) => { box.innerHTML = more(checks.find((c) => c.id === box.parentElement.dataset.check)); box.hidden = false; }));
  addEventListener('afterprint', renderList);

  // Links elsewhere on the page can open a check: <a href="#check-fire">
  const openFrom = (hash) => {
    const cid = /^#check-(\w+)$/.exec(hash || '')?.[1];
    if (!cid || !baseStatus[cid]) return;
    if (st.status || st.group) { st.status = null; st.group = ''; part('group').value = ''; renderTally(); renderList(); }
    toggle(cid, true);
    list.querySelector(`[data-check="${cid}"]`).scrollIntoView({ block: 'start' });
  };
  addEventListener('hashchange', () => openFrom(location.hash));
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#check-"]'); if (a) setTimeout(() => openFrom(a.getAttribute('href'))); });
  new ResizeObserver(() => { const wide = el.clientWidth >= 860; if (wide !== st.wide) { st.wide = wide; if (st.open) renderList(); renderMini(); } }).observe(el);
  st.wide = el.clientWidth >= 860;
  run();
  if (location.hash) requestAnimationFrame(() => openFrom(location.hash));
}
