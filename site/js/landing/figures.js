// Fills the numbers on the page from the model. The HTML already holds the same
// values as plain text, so nothing is missing if this never runs.

import { HEADLINE, PHASES, CALC_DEFAULTS, ASSUMED } from '../model/reference.js';
import { LAYOUT, turningRoom } from '../model/layout.js';
import { berthYield, pct } from '../model/finance.js';
import { runChecks, tally } from '../model/checks.js';
import { verdict, phaseOne } from '../model/sizer.js';

const put = (key, value) => document.querySelectorAll(`[data-fig="${key}"]`).forEach((el) => { if (el.textContent !== String(value)) el.textContent = value; });
const usd = (n) => '$' + n.toFixed(2);
const round = (n) => '$' + Math.round(n / 1e6) + 'm';

export function fillFigures() {
  for (const k of ['inWater', 'dryStack', 'totalBoats', 'carSpaces', 'phases']) put(k, HEADLINE[k]);
  const [p1, p2] = PHASES, alone = phaseOne();
  put('p1Berths', p1.berths); put('p1Cars', p1.cars);
  put('p1Low', pct(alone.low.returnOnBuild)); put('p1Mid', pct(alone.mid.returnOnBuild));
  put('p2Berths', p1.berths + p2.berths); put('p2Stack', p2.dryStack); put('p2Cars', p1.cars + p2.cars);
  put('gap', Math.round(LAYOUT.breakwater.entrance.width));

  const y = berthYield(), small = y[0], big = y.at(-1);
  put('waterSmall', usd(small.perSqFtYear)); put('waterBig', usd(big.perSqFtYear));
  put('pierSmall', usd(small.perPierFoot)); put('pierBig', usd(big.perPierFoot));

  const checks = runChecks(), t = Object.fromEntries(tally(checks).map((s) => [s.key, s.n]));
  put('checks', checks.length);
  for (const [k, n] of Object.entries(t)) { const el = document.querySelector(`#tally .${k}-s`); if (el) { el.querySelector('b').textContent = n; el.style.setProperty('--n', n); } }
  // The corner our first breakwater pinched
  put('headroom', Math.round(turningRoom(LAYOUT).find((c) => c.pier === 'A').width));
  put('headNeed', Math.round(ASSUMED.turningFactor * ASSUMED.designBoatMax));

  // Each bar names its own case: data-bar="open.low" is verdict().by.open.low
  const v = verdict();
  const cost = (key) => { const [id, k] = key.split('.'); return k ? v.by[id][k] : { ...v.test, perBerth: v.test.build / CALC_DEFAULTS.spaces }; };
  const bars = [...document.querySelectorAll('#bars li')].map((li) => ({ li, ...cost(li.dataset.bar) }));
  const top = Math.max(...bars.map((b) => b.build));
  for (const { li, build, perBerth, returnOnBuild } of bars) {
    put(li.dataset.bar, round(build));
    li.style.setProperty('--w', `${(build / top) * 100}%`);
    li.tabIndex = 0;
    li.dataset.tip = `${round(build).replace('m', ' million')}, $${Math.round(perBerth / 1000)},000 a berth. Simple return ${pct(returnOnBuild)} a year.`;
  }
}

/** The evidence file is large, so its count is read last of all. */
export const fillSources = async () => put('sources', (await import('../model/evidence.js')).EVIDENCE.length);
