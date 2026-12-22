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
  return `<ul class="bars">${Y.map((b) => `<li class="${b.id === id ? 'me' : ''}"><span>${b.id === 's30' ? 'To 30 ft' : b.id === 's60' ? '51 ft up' : `${b.short} ft`}</span><i style="--v:${(b[k] / top).toFixed(3)}"></i><b class="num">${show(b[k])}</b></li>`).join('')}</ul>`;
};

const WIDE = 28; // ft, two small berths with the flex finger between them taken out

export function createBerth(host, app) {
  const node = el('<section class="slip berth" id="berth" tabindex="-1" hidden aria-labelledby="berth-name"><div class="slip-scroll"></div></section>');
  host.append(node);
  const body = node.querySelector('.slip-scroll');
  const sheet = makeSheet(node, { start: 'half' });
  const byId = Object.fromEntries(app.layout.berths.map((b) => [b.id, b]));
  let now = null, said = '';
  const joined = (b) => b.flexPair && app.world.state.fingersOut > 0.5;

  const wide = (b) => (joined(b) ? WIDE : b.width);

  /** What is in the berth at this moment. */
  function today(b) {
    const info = app.world.modules.boats?.berthInfo?.(b.id) || {};
    return `${joined(b) ? `The finger beside it is out, so it is half of one berth ${WIDE}\u00a0ft wide. ` : ''}${info.occupied ? `A ${info.length}\u00a0ft boat is in now, ${Math.round(info.beam)}\u00a0ft wide.` : 'Empty now, so it earns nothing.'}`;
  }
  function html(b) {
    const y = Y.find((q) => q.id === b.band), band = BANDS.find((q) => q.id === b.band);
    const what = [b.tie ? 'End tie, priced as premium' : '', b.guest ? 'Guest berth' : '', b.flexPair ? 'Beside a flex finger' : ''].filter(Boolean).join('. ');
    const w = rank(b.band, 'perSqFtYear'), p = rank(b.band, 'perPierFoot');
    return `
      <header class="slip-head">${flag(b.pier)}<h2 id="berth-name" class="wet">Berth ${esc(b.id)}</h2><button type="button" class="x" aria-label="Close">${CLOSE}</button></header>
      <div class="steps"><button type="button" class="btn line" data-step="-1">Previous berth</button><button type="button" class="btn line" data-step="1">Next berth</button></div>
      <p class="plain">For a boat ${band.id === 's60' ? 'of 51 ft and over' : band.id === 's30' ? 'up to 30 ft' : `of ${band.label}`}. ${what ? `${what}. ` : ''}<span data-today>${said}</span></p>
      <dl class="facts">${b.guest ? '<div><dt>Rent</dt><dd>Let by the night</dd></div>' : ''}<div><dt>${b.guest ? 'This size by the month' : 'Rent a month'}</dt><dd class="num">${money(y.monthly)}</dd></div><div><dt>Berth width</dt><dd class="num" data-width>${wide(b)} ft</dd></div><div><dt>Water it uses</dt><dd class="num">${Math.round(y.water).toLocaleString('en-US')} sq ft</dd></div></dl>
      <h3>Rent a year for each square foot of water</h3>
      <p class="rank">This size earns the <b>${ORD[w]}</b> of the five.</p>
      ${bars(b.band, 'perSqFtYear', (v) => `$${v.toFixed(2)}`)}
      <h3>Rent a month for each foot of pier</h3>
      <p class="rank">By this measure it earns the <b>${ORD[p]}</b>.</p>
      ${bars(b.band, 'perPierFoot', (v) => `$${v.toFixed(2)}`)}
      <p class="finding">So if water is scarce, build more small berths. If pier is scarce, build more large ones.</p>
      <div class="eng eng-notes"><h3>For the engineer</h3><ul><li>The $850 test average, charged by length, is ${money(y.perFoot, 2)} a foot a month.</li><li>Water used is the berth, half the finger beside it, its share of the walk and half the fairway: ${y.frontage} ft of pier by ${Math.round(y.water / y.frontage)} ft out.</li>${b.flexPair ? `<li>Pull the finger and it joins its neighbour as one berth ${WIDE} ft wide. ${HEADLINE.flexFingers} fingers do this.</li>` : ''}</ul></div>
      <footer class="slip-foot"><span class="concept">Test figures</span><a href="research.html#mix">See the whole mix</a></footer>`;
  }
  /** The next berth along, on the same side of the pier first, among those that are built. */
  function along(step) {
    const built = app.layout.berths.filter((b) => b.phase <= app.world.state.phase);
    return built[(built.indexOf(now) + step + built.length) % built.length].id;
  }
  body.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]')?.dataset.step;
    if (!step) return;
    app.openBerth(along(Number(step)), { fly: true, step: true });
    body.querySelector(`[data-step="${step}"]`).focus({ preventScroll: true }); // the card was written afresh
  });
  return {
    node, sheet,
    get id() { return node.hidden ? null : now?.id; },
    show(id) {
      const b = byId[id];
      if (!b) return null;
      now = b;
      said = today(b);
      body.innerHTML = html(b);
      body.querySelector('.x').addEventListener('click', () => app.close('berth'));
      body.scrollTop = 0;
      node.hidden = false;
      app.world.modules.boats?.highlight?.(id);
      return b;
    },
    sync(state) { if (!node.hidden && now.phase > state.phase) app.close('berth'); }, // its pier has gone
    update() { // boats come and go as the shares ease, so watch the berth itself
      if (node.hidden) return;
      const text = today(now);
      if (text === said) return;
      body.querySelector('[data-today]').textContent = said = text;
      body.querySelector('[data-width]').textContent = `${wide(now)} ft`;
    },
    hide() { if (node.hidden) return; node.hidden = true; now = null; app.world.modules.boats?.highlight?.(null); },
    words: (id) => { const b = byId[id]; const y = Y.find((q) => q.id === b?.band); return b ? `Berth ${id}. ${b.guest ? `Guest berth, let by the night. This size earns ${money(y.monthly)} by the month` : `${money(y.monthly)} a month`} at test rents.` : ''; },
  };
}
