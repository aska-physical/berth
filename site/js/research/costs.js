// What it would cost to build, and the three-step phase picture. Every number is
// worked out here from js/model/sizer.js; nothing is typed in.

import { esc } from '../shared/ui.js';
import { estimate, verdict, COMPARABLES } from '../model/sizer.js';
import { CALC_DEFAULTS } from '../model/reference.js';
import { money, pct } from '../model/finance.js';
import { LAYOUT } from '../model/layout.js';
import { chartTable, sources } from './chart.js';

export const m0 = (n) => `$${Math.round(n / 1e6)}m`;
export const m1 = (n) => `$${(n / 1e6).toFixed(1)}m`;
const k0 = (n) => `$${Math.round(n / 1e3)}k`;
const TEST = CALC_DEFAULTS.build;
const GROUPS = [['Water', 'Breakwater, dredging, quay'], ['Docks', 'Docks, piles, services, fuel'], ['Land', 'Buildings, parking, dry stack, yard'], ['On top', 'Design, permits, contingency']];

/** Four sites, one marina. */
export function mountSites(el) {
  const v = verdict();
  const max = Math.ceil(Math.max(...v.cases.map((c) => c.mid.build)) / 10e6) * 10e6;
  el.innerHTML = chartTable({
    caption: 'Build cost, return and rent needed for four kinds of site',
    first: 'Kind of site',
    axis: { min: 0, max, ticks: [0, 20e6, 40e6, 60e6, 80e6, 100e6].filter((t) => t <= max), fmt: m0, title: 'Build cost, low to middle case' },
    refs: [{ v: TEST, label: `Test figure ${m0(TEST)}` }],
    cols: ['Build cost', 'Return', 'Monthly rent for 8.4%'],
    rows: v.cases.map((c) => ({
      name: `<b>${c.name}</b>`, sub: c.note,
      mark: { lo: c.low.build, hi: c.mid.build, color: 'var(--c1)', tip: `${c.name}|Low case ${m1(c.low.build)}, ${money(c.low.perBerth)} a berth|Middle case ${m1(c.mid.build)}, ${money(c.mid.perBerth)} a berth|Test figure ${m0(TEST)}` },
      cells: [`${m0(c.low.build)} to ${m0(c.mid.build)}`, `${pct(c.low.returnOnBuild)} to ${pct(c.mid.returnOnBuild)}`, `${money(c.low.rentNeeded)} to ${money(c.mid.rentNeeded)}`],
    })),
  });
}

/** Where the $22m runs out: the four parts of the job stacked in building order. */
export function mountStack(el) {
  const e = estimate();
  const sum = (g, k) => e.lines.filter((l) => l.group === g).reduce((t, l) => t + l[k], 0);
  const max = e.total.mid;
  const bar = (k, name) => {
    let run = 0;
    const segs = GROUPS.map(([g, note], i) => {
      const v = sum(g, k);
      const from = run;
      run += v;
      return `<span class="seg s${i + 1}${from + v * 0.2 < TEST && run > TEST ? ' cut' : ''}" style="width:${(v / max) * 100}%" tabindex="0" role="img" aria-label="${g}, ${m1(v)}" data-tip="${g}, ${m1(v)}|${note}|Running total ${m1(from + v)}"><b>${g}</b><em>${m1(v)}</em></span>`;
    }).join('');
    return `<div class="stack-row"><p><strong>${name}</strong> <span class="num">${m1(e.total[k])}</span></p><div class="stack">${segs}<i class="ref" style="left:${(TEST / max) * 100}%"></i></div></div>`;
  };
  el.innerHTML = `<div class="stack-key">${GROUPS.map(([g, note], i) => `<span><i class="sw s${i + 1}"></i><b>${g}</b> ${esc(note[0].toLowerCase() + note.slice(1))}<em class="num">${m1(sum(g, 'low'))} to ${m1(sum(g, 'mid'))}</em></span>`).join('')}</div>
    <div class="stack-chart"><p class="stack-ref" style="left:${(TEST / max) * 100}%">The ${m0(TEST)} test figure ends here</p>${bar('low', 'Low case')}${bar('mid', 'Middle case')}</div>`;
}

/** Every line of the estimate. */
export function mountLines(el) {
  const e = estimate();
  const qty = (l) => (l.rate ? `${Math.round(l.qty).toLocaleString('en-US')} ${l.unit} at ${money(l.rate[0])} low, ${money(l.rate[1])} middle, ${money(l.rate[2])} high. ` : '');
  const rows = [];
  for (const [g] of GROUPS) {
    const i = GROUPS.findIndex((q) => q[0] === g);
    rows.push({ group: g });
    for (const l of e.lines.filter((q) => q.group === g)) {
      rows.push({
        name: esc(l.name), sub: l.allowance ? 'Our allowance' : '',
        eng: `${qty(l)}${esc(l.basis)}${l.evidence.length ? ` Sources: ${sources(l.evidence)}.` : ''}`,
        mark: { lo: l.low, hi: l.mid, color: `var(--c${i + 1})`, tip: `${l.name}|Low ${money(l.low)}|Middle ${money(l.mid)}|High ${money(l.high)}` },
        cells: [l.low ? m1(l.low) : '$0', m1(l.mid)],
      });
    }
  }
  rows.push({ cls: 'total', name: 'Total', sub: `${money(e.perBerth.low)} to ${money(e.perBerth.mid)} a berth`, eng: `High case ${m1(e.total.high)}, ${money(e.perBerth.high)} a berth.`, cells: [m1(e.total.low), m1(e.total.mid)] });
  const max = Math.ceil(Math.max(...e.lines.map((l) => l.mid)) / 5e6) * 5e6;
  el.innerHTML = chartTable({ caption: 'Every line of the build-cost estimate, low and middle case', first: 'Line', axis: { min: 0, max, ticks: [0, 5e6, 10e6, 15e6, 20e6].filter((t) => t <= max), fmt: m0, title: 'Low to middle case' }, cols: ['Low', 'Middle'], rows, cls: 'lines' });
}

/** Real marinas, per berth, beside our own numbers. */
export function mountComparables(el) {
  const e = estimate();
  const list = [
    ...COMPARABLES.map((c) => ({ name: `<a href="#ev-${c.id}">${esc(c.name)}</a>`, sub: `${c.year}. ${esc(c.note)}`, v: c.perBerth, tip: `${c.name}|${money(c.perBerth)} a berth|${c.berths.toLocaleString('en-US')} berths, ${m1(c.cost)}` })),
    { name: '<b>Berth, test figure</b>', sub: 'The pitch, $22m over 240 berths.', v: TEST / CALC_DEFAULTS.spaces, ours: true, tip: `Berth, test figure|${money(TEST / CALC_DEFAULTS.spaces)} a berth` },
    { name: '<b>Berth, our low case</b>', sub: 'Open coast, everything included.', v: e.perBerth.low, ours: true, tip: `Berth, low case|${money(e.perBerth.low)} a berth` },
    { name: '<b>Berth, our middle case</b>', sub: 'Open coast, everything included.', v: e.perBerth.mid, ours: true, tip: `Berth, middle case|${money(e.perBerth.mid)} a berth` },
  ].sort((a, b) => a.v - b.v);
  const max = Math.ceil(list.at(-1).v / 50000) * 50000;
  el.innerHTML = chartTable({
    caption: 'Build cost per berth, four real projects and three Berth figures, lowest first', first: 'Project',
    axis: { min: 0, max, ticks: [0, 100000, 200000, 300000], fmt: k0, title: 'Cost per berth' }, cols: ['Per berth'],
    rows: list.map((r) => ({ name: r.name, sub: r.sub, cls: r.ours ? 'ours' : '', mark: { bar: true, lo: 0, hi: r.v, color: r.ours ? 'var(--text)' : 'var(--c1)', tip: r.tip }, cells: [money(r.v)] })),
    cls: 'comps',
  });
}

/** A small plan of the marina showing what one phase adds. */
function miniPlan(now) {
  const L = LAYOUT;
  const B = L.bounds;
  const x0 = B.x0 - 14; const z0 = L.land.parking.z0 - 24;
  const w = B.x1 - x0 + 10; const h = B.z1 - z0 + 20;
  const cls = (p) => (p === now ? 'new' : p < now ? 'done' : 'later');
  const f = (n) => Math.round(n);
  const line = (pts, p) => `<polyline class="rock ${cls(p)}" points="${pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1).map((q) => `${f(q.x)},${f(q.z)}`).join(' ')}"/>`;
  const rect = (r, p, c = '') => `<rect class="${c} ${cls(p)}" x="${f(r.x0)}" y="${f(r.z0)}" width="${f(r.x1 - r.x0)}" height="${f(r.z1 - r.z0)}"/>`;
  const pier = (p) => (p.phase > now ? rect({ x0: p.x - p.half - p.longest, x1: p.x + p.half + p.longest, z0: p.z0, z1: p.z1 }, p.phase) : `<path class="dock ${cls(p.phase)}" d="M${f(p.x)} 0V${f(p.z1 + 5)}M${f(p.x - 33)} ${f(p.z1 + 5)}h66${p.fingers.filter((_, i) => i % 2 === 0).map((q) => `M${f(p.x)} ${f(q.z)}h${q.side === 'W' ? -q.length : q.length}`).join('')}"/>`);
  return `<svg viewBox="${f(x0)} ${f(z0)} ${f(w)} ${f(h)}" aria-hidden="true">${line(L.breakwater.main, 1)}${line(L.breakwater.spur, 1)}
    <path class="shore" d="M${f(x0)} 0H${f(x0 + w)}"/>${L.piers.map(pier).join('')}<path class="dock ${cls(1)}" d="M${f(L.fuel.x)} 0V${f(L.fuel.z1)}"/>
    ${rect(L.land.clubhouse, 1, 'solid')}${rect(L.land.shop, 1, 'solid')}${L.land.parking.rows.map((r) => rect({ x0: r.x0, x1: r.x0 + r.n * 9, z0: r.z0, z1: r.z1 }, r.phase)).join('')}
    ${rect(L.land.stack, 2, 'solid')}${rect(L.land.yard, 2)}${rect(L.land.lawn, 2)}${now < 3 ? rect({ x0: L.land.cabins[0].x0, x1: L.land.cabins[3].x1, z0: L.land.cabins[11].z0, z1: L.land.cabins[0].z1 }, 3) : L.land.cabins.map((c) => rect(c, 3, 'solid')).join('')}</svg>`;
}

/** Phases as steps: each step is as high as the money spent by then. */
export function mountPhases(el) {
  const [a, b] = [estimate({ phase: 1 }).total, estimate({ phase: 2 }).total];
  const h = (v) => `--h:${(v / b.low).toFixed(4)}`;
  el.innerHTML = `<ol class="stairs">
    <li><div class="mini">${miniPlan(1)}</div><div class="riser"><div class="fill s1" style="${h(a.low)}"><b>${m1(a.low)}</b><span>low case</span></div></div></li>
    <li><div class="mini">${miniPlan(2)}</div><div class="riser"><div class="fill s2" style="${h(b.low - a.low)}"><b>+ ${m1(b.low - a.low)}</b><span>low case</span></div><div class="fill was" style="${h(a.low)}"><span>Phase 1</span></div></div></li>
    <li><div class="mini">${miniPlan(3)}</div><div class="riser"><div class="fill maybe"><b>Not priced</b></div><div class="fill was" style="${h(b.low)}"><span>Phases 1 and 2</span></div></div></li>
  </ol>`;
}
