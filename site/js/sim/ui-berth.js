// The slip for a single berth: what it holds and what it earns, set against the
// other four sizes. "Every berth has to earn its place", one berth at a time.

import { BANDS, HEADLINE } from '../model/reference.js';
import { berthYield, money } from '../model/finance.js';
import { flag } from '../shared/ui.js';
import { el, esc, CLOSE, makeSheet } from './ui-kit.js';

const Y = berthYield();
const ORD = ['', 'most', 'second most', 'third most', 'second least', 'least'];
const rank = (id, k) => 1 + Y.filter((b) => b[k] > Y.find((q) => q.id === id)[k] + 1e-9).length;

const bars = (id, k, show) => {
  const top = Math.max(...Y.map((b) => b[k]));
  return `<ul class="bars">${Y.map((b) => `<li class="${b.id === id ? 'me' : ''}"><span>${b.id === 's30' ? 'To 30' : b.id === 's60' ? '51 up' : b.short} ft</span><i style="--v:${(b[k] / top).toFixed(3)}"></i><b class="num">${show(b[k])}</b></li>`).join('')}</ul>`;
};

export function createBerth(host, app) {
  const node = el('<section class="slip berth" id="berth" tabindex="-1" hidden aria-labelledby="berth-name"><div class="slip-scroll"></div></section>');
  host.append(node);
  const body = node.querySelector('.slip-scroll');
  const sheet = makeSheet(node, { start: 'half' });
  const byId = Object.fromEntries(app.layout.berths.map((b) => [b.id, b]));
  let now = null;

  function html(b) {
    const y = Y.find((q) => q.id === b.band), band = BANDS.find((q) => q.id === b.band);
    const info = app.world.modules.boats?.berthInfo?.(b.id) || {};
    const what = [b.tie ? 'End tie, priced as premium' : '', b.guest ? 'Guest berth' : '', b.flexPair ? 'Beside a flex finger' : ''].filter(Boolean).join('. ');
    const w = rank(b.band, 'perSqFtYear'), p = rank(b.band, 'perPierFoot');
    return `
      <header class="slip-head">${flag(b.pier)}<h2 id="berth-name" class="wet">Berth ${esc(b.id)}</h2><button type="button" class="x" aria-label="Close">${CLOSE}</button></header>
      <p class="plain">For a boat ${band.id === 's60' ? 'of 51 ft and over' : band.id === 's30' ? 'up to 30 ft' : `of ${band.label}`}. ${info.occupied ? `A ${info.length} ft boat is in now, ${Math.round(info.beam)}\u00a0ft wide.` : 'Empty now, so it earns nothing.'}${what ? ` ${what}.` : ''}</p>
      <dl class="facts"><div><dt>Rent a month</dt><dd class="num">${money(y.monthly)}</dd></div><div><dt>Berth width</dt><dd class="num">${b.width} ft</dd></div><div><dt>Water it uses</dt><dd class="num">${Math.round(y.water).toLocaleString('en-US')} sq ft</dd></div></dl>
      <h3>Rent a year for each square foot of water</h3>
      <p class="rank">This size earns the <b>${ORD[w]}</b> of the five.</p>
      ${bars(b.band, 'perSqFtYear', (v) => `$${v.toFixed(2)}`)}
      <h3>Rent a month for each foot of pier</h3>
      <p class="rank">By this measure it earns the <b>${ORD[p]}</b>.</p>
      ${bars(b.band, 'perPierFoot', (v) => `$${v.toFixed(2)}`)}
      <p class="finding">So if water is scarce, build more small berths. If pier is scarce, build more large ones.</p>
      <div class="eng eng-notes"><h3>For the engineer</h3><ul><li>The $850 test average, charged by length, is ${money(y.perFoot, 2)} a foot a month.</li><li>Water used is the berth, half the finger beside it, its share of the walk and half the fairway: ${y.frontage} ft of pier by ${Math.round(y.water / y.frontage)} ft out.</li>${b.flexPair ? `<li>Pull the finger and it joins its neighbour as one berth 28 ft wide. ${HEADLINE.flexFingers} fingers do this.</li>` : ''}</ul></div>
      <footer class="slip-foot"><span class="concept">Test figures</span><a href="research.html#mix">See the whole mix</a></footer>`;
  }
  return {
    node, sheet,
    get id() { return node.hidden ? null : now?.id; },
    show(id) {
      const b = byId[id];
      if (!b) return false;
      now = b;
      body.innerHTML = html(b);
      body.querySelector('.x').addEventListener('click', () => app.close('berth'));
      body.scrollTop = 0;
      node.hidden = false;
      app.world.modules.boats?.highlight?.(id);
      return true;
    },
    hide() { if (node.hidden) return; node.hidden = true; now = null; app.world.modules.boats?.highlight?.(null); },
    words: (id) => { const b = byId[id]; const y = Y.find((q) => q.id === b?.band); return b ? `Berth ${id}. ${money(y.monthly)} a month at test rents.` : ''; },
  };
}
