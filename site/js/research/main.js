// Research page: fills the live numbers, mounts the drawings, runs the section bar.

import { $, $$, view } from '../shared/ui.js';
import { estimate, phaseOne, verdict } from '../model/sizer.js';
import { calculate, withLoan, berthYield, money, pct } from '../model/finance.js';
import { runChecks, tally } from '../model/checks.js';
import { EVIDENCE } from '../model/evidence.js';
import { HEADLINE, CALC_DEFAULTS } from '../model/reference.js';
import { startTips } from './chart.js';
import { mountFleet, mountCars } from './fleet.js';
import { mountSites, mountStack, mountLines, mountComparables, mountPhases, m0, m1 } from './costs.js';
import { mountCalculator } from './calculator.js';
import { mountEvidence } from './evidence-table.js';
import { mountDownloads } from './downloads-list.js';

const LOW_BUILD = Math.round(estimate().total.low / 1e5) * 1e5;

/** Numbers used inside sentences. The HTML holds the same values for readers without script. */
export function values() {
  const v = verdict();
  const { open, calm, tenant } = v.by;
  const [p1, all] = [estimate({ phase: 1 }), estimate()];
  const checks = runChecks();
  const n = Object.fromEntries(tally(checks).map((t) => [t.key, t.n]));
  const y = berthYield();
  const loan = withLoan(calculate());
  const dear = withLoan(calculate({ build: LOW_BUILD }));
  const read = (k) => EVIDENCE.filter((e) => e.checked === k).length;
  const need = Math.round(0.6 * HEADLINE.inWater + 0.2 * HEADLINE.dryStack + 0.5 * 10);
  const one = phaseOne();
  const noGuests = calculate({ spaces: CALC_DEFAULTS.spaces - HEADLINE.guestSpaces }); // guest berths out of the monthly rent, their nightly fees kept
  return {
    'p1.ret': pct(one.low.returnOnBuild), 'p1.retmid': pct(one.mid.returnOnBuild), 'p1.lean': pct(one.leanLow.returnOnBuild), 'p1.leanmid': pct(one.leanMid.returnOnBuild), 'guest.out': pct(noGuests.returnOnBuild), 'calm.saves': m1(open.mid.build - calm.mid.build),
    checks: checks.length, pass: n.pass, tight: n.tight, change: n.change, site: n.site,
    'open.low': m0(open.low.build), 'open.mid': m0(open.mid.build), 'tenant.low': m0(tenant.low.build), 'tenant.mid': m0(tenant.mid.build), 'tenant.rent': money(tenant.low.rentNeeded),
    'p1.low': m1(p1.total.low), 'p1.mid': m1(p1.total.mid), 'p2.low': m1(all.total.low - p1.total.low), 'p2.mid': m1(all.total.mid - p1.total.mid),
    'p1.share': pct(p1.total.low / all.total.low, 0), 'p1.berths': pct(140 / 240, 0), 'all.low': m1(all.total.low), 'all.mid': m1(all.total.mid), 'all.n': all.lines.length,
    'y.small': `$${y[0].perSqFtYear.toFixed(2)}`, 'y.big': `$${y[4].perSqFtYear.toFixed(2)}`, 'd.small': money(y[0].perPierFoot, 2), 'd.big': money(y[4].perPierFoot, 2),
    'loan.cover': loan.cover.toFixed(2), 'loan.even': pct(loan.breakEvenFilled, 0), 'loan.dear': pct(dear.breakEvenFilled, 0), 'loan.build': m1(LOW_BUILD),
    'ev.n': EVIDENCE.length, 'ev.src': new Set(EVIDENCE.map((e) => e.url)).size, 'ev.confirmed': read('confirmed'), 'ev.corrected': read('corrected'), 'ev.single': read('single'),
    'cars.need': need, 'cars.left': HEADLINE.carSpaces - need,
  };
}

const safely = (name, fn) => { try { return fn(); } catch (e) { console.warn(`Berth: ${name} did not draw.`, e); return null; } };
const state = {};

function start(saved) {
  Object.assign(state, saved && typeof saved === 'object' ? saved : {});
  const reveal = folds();
  holdPlace();
  view.init();
  startTips();
  const V = safely('live numbers', values) || {};
  $$('[data-v]').forEach((e) => { const t = V[e.dataset.v]; if (t !== undefined && e.textContent !== String(t)) e.textContent = t; });

  safely('boat count', () => mountFleet($('#fleet')));
  safely('car count', () => mountCars($('#cars-split'), V['cars.need']));
  safely('phases', () => mountPhases($('#stairs')));
  safely('calculator', () => mountCalculator($('#calculator'), $('#pressure'), state.money, (s) => { state.money = s; }));
  safely('site costs', () => mountSites($('#cost-sites')));
  safely('cost stack', () => mountStack($('#cost-stack')));
  safely('cost lines', () => mountLines($('#cost-lines')));
  safely('real projects', () => mountComparables($('#cost-comps')));
  const evidence = safely('evidence', () => mountEvidence($('#evidence-list'), state.evidence, (s) => { state.evidence = s; }));

  sectionBar();

  // This section was once called #downloads, a word some hosts keep for themselves
  const oldName = () => { if (location.hash === '#downloads') location.replace('#files'); };
  oldName();
  addEventListener('hashchange', oldName);

  // A link to a source opens it, wherever the link was
  const toSource = () => { const id = location.hash.match(/^#ev-(.+)$/)?.[1]; return id ? evidence?.open(id) : false; };
  addEventListener('hashchange', toSource);
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#ev-"]'); if (a && a.hash === location.hash) { e.preventDefault(); toSource(); } });

  // The drawings are separate files; each may be late or missing without harm.
  const drawings = [['./plan.js', 'mountPlan', 'plan-drawing'], ['./dock.js', 'mountDock', 'dock-drawing'], ['./mix.js', 'mountMix', 'mix-drawing'], ['./layout-check.js', 'mountLayoutCheck', 'check-drawing']]
    .map(async ([file, name, id]) => {
      const el = document.getElementById(id);
      const kept = [...el.childNodes];
      try {
        const m = await import(file);
        el.replaceChildren();
        el.classList.add('live');
        await m[name](el);
      } catch (e) {
        el.replaceChildren(...kept);
        el.classList.remove('live');
        el.classList.add('failed');
        console.warn(`Berth: ${file} is not available.`, e?.message || e);
      }
    });
  const files = mountDownloads($('#download-list')).catch(() => false);

  // Late drawings can push the target of a link down the page: settle once they are in
  let moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, () => { moved = true; }, { once: true, passive: true }));
  const settle = () => { if (moved || !location.hash) return; if (!toSource()) reveal(location.hash)?.scrollIntoView(); };
  toSource();
  Promise.allSettled([...drawings, files, document.fonts?.ready]).then(() => { settle(); document.documentElement.dataset.ready = 'yes'; });
}

/** Long lists sit in <details>: closed in plain words, open in engineering and on paper. */
function folds() {
  const all = $$('details.fold');
  let shut = [];
  document.addEventListener('viewchange', (e) => all.forEach((d) => { d.open = e.detail === 'engineering'; }));
  addEventListener('beforeprint', () => { shut = all.filter((d) => !d.open); shut.forEach((d) => { d.open = true; }); });
  addEventListener('afterprint', () => shut.forEach((d) => { d.open = false; }));
  // A link to something inside one opens it first
  const reveal = (hash) => {
    const to = document.getElementById(hash.slice(1));
    const d = to?.closest('details.fold:not([open])');
    if (d) { d.open = true; to.scrollIntoView(); }
    return to;
  };
  addEventListener('hashchange', () => reveal(location.hash));
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#"]'); if (a) reveal(a.hash); });
  return reveal;
}

/** Switching the view adds or removes a lot of text above the reader. Keep what they were reading where it was. */
function holdPlace() {
  const isSwitch = (e) => e.target.closest?.('[data-view-set]');
  const top = (el) => el.getBoundingClientRect().top;
  let seen = [];
  addEventListener('click', (e) => {
    if (!isSwitch(e)) return;
    const bar = $('.secnav').getBoundingClientRect().bottom;
    seen = $$('main :is(h1, h2, h3, h4, p, li, tr, summary, figure)').map((el) => [el, top(el)]).filter(([el, y]) => y >= bar && y < innerHeight && el.checkVisibility());
  }, true);
  addEventListener('click', (e) => { // on the window, so after the switch has done its work
    if (!isSwitch(e) || !seen.length) return;
    const [el, y] = seen.find(([q]) => q.checkVisibility()) || [seen[0][0].closest('details')?.firstElementChild, seen[0][1]];
    if (el) scrollBy({ top: top(el) - y, behavior: 'instant' });
  });
}

/** Marks the section being read and how far through the page it is. */
function sectionBar() {
  const bar = $('.secnav');
  const list = $('.secnav-list');
  const links = $$('a', list);
  const parts = links.map((a) => document.getElementById(a.hash.slice(1)));
  let tops = [];
  let now = -1;
  let tick = 0;
  const read = () => {
    tick = 0;
    const line = scrollY + innerHeight * 0.34;
    let i = 0;
    while (i < tops.length - 1 && tops[i + 1] <= line) i++;
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) i = tops.length - 1;
    const end = tops[i + 1] ?? document.documentElement.scrollHeight;
    const f = Math.max(0, Math.min(1, (line - tops[i]) / (end - tops[i])));
    bar.style.setProperty('--read', `${((i + f) / tops.length) * 100}%`);
    if (i === now) return;
    now = i;
    links.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    const a = links[i];
    const x = a.offsetLeft - (list.clientWidth - a.offsetWidth) / 2;
    list.scrollTo({ left: x, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const measure = () => { tops = parts.map((p) => p.getBoundingClientRect().top + scrollY); read(); };
  new ResizeObserver(measure).observe(document.body);
  addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(read); }, { passive: true });
  measure();
}

const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => state);
if (hot?.ready) hot.ready(start); else start(hot?.data);
