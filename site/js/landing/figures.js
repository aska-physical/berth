// Fills the numbers on the page from the model. The HTML already holds the same
// values as plain text, so nothing is missing if this never runs.

import { HEADLINE, PHASES, CALC_DEFAULTS } from '../model/reference.js';
import { LAYOUT } from '../model/layout.js';
import { berthYield, moneyShort } from '../model/finance.js';
import { runChecks, tally } from '../model/checks.js';
import { verdict } from '../model/sizer.js';
import { tightest } from './gap.js';

const put = (key, value) => document.querySelectorAll(`[data-fig="${key}"]`).forEach((el) => { if (el.textContent !== String(value)) el.textContent = value; });
const usd = (n) => '$' + n.toFixed(2);
const round = (n) => '$' + Math.round(n / 1e6) + 'm';

export function fillFigures() {
  for (const k of ['inWater', 'dryStack', 'carSpaces', 'phases']) put(k, HEADLINE[k]);
  const [p1, p2] = PHASES;
  put('p1Berths', p1.berths); put('p1Cars', p1.cars);
  put('p2Berths', p1.berths + p2.berths); put('p2Stack', p2.dryStack); put('p2Cars', p1.cars + p2.cars);
  put('gap', Math.round(LAYOUT.breakwater.entrance.width));

  const y = berthYield(), small = y[0], big = y.at(-1);
  put('waterSmall', usd(small.perSqFtYear)); put('waterBig', usd(big.perSqFtYear));
  put('pierSmall', usd(small.perPierFoot)); put('pierBig', usd(big.perPierFoot));

  const checks = runChecks(), t = Object.fromEntries(tally(checks).map((s) => [s.key, s.n]));
  put('checks', checks.length);
  for (const [k, n] of Object.entries(t)) { const el = document.querySelector(`#tally .${k}-s`); if (el) { el.querySelector('b').textContent = n; el.style.setProperty('--n', n); } }
  const g = tightest(LAYOUT);
  put('headroom', Math.round(g.feet)); put('headNeed', Math.round(g.need));

  const v = verdict();
  const [open, , partner] = v.cases;
  put('test', moneyShort(CALC_DEFAULTS.build));
  const bars = [
    { build: v.test.build, per: v.test.build / HEADLINE.inWater, ret: v.test.returnOnBuild },
    ...[partner.low, open.low, open.mid].map((c) => ({ build: c.build, per: c.perBerth, ret: c.returnOnBuild })),
  ];
  const top = Math.max(...bars.map((b) => b.build));
  document.querySelectorAll('#bars li').forEach((li, i) => {
    li.style.setProperty('--w', `${(bars[i].build / top) * 100}%`);
    li.querySelector('b').textContent = round(bars[i].build);
    li.tabIndex = 0;
    li.dataset.tip = `${round(bars[i].build).replace('m', ' million')}, $${Math.round(bars[i].per / 1000)},000 a berth. Simple return ${(bars[i].ret * 100).toFixed(1)}% a year.`;
  });
}

/** The evidence file is large, so its count is read last of all. */
export const fillSources = async () => put('sources', (await import('../model/evidence.js')).EVIDENCE.length);
