// The opening slip: four ways in. The same slip comes back as help, with keys.

import { STATIONS } from '../model/stations.js';
import { MODES, HINTS, hintHTML } from './ui-bar.js';
import { el, key, GLYPH, CLOSE } from './ui-kit.js';

export function createOpening(host, app) {
  const node = el(`<section class="slip opening" id="opening" tabindex="-1" aria-labelledby="opening-name" hidden>
    <header class="slip-head"><h2 id="opening-name">Walk the marina</h2><button type="button" class="x" aria-label="Close help" hidden>${CLOSE}</button></header>
    <div class="slip-scroll">
      <p class="plain">240 berths, four piers and one way in, drawn to scale from our own plan. Go anywhere, and test what you see.</p>
      <ul class="ways">${MODES.map((m) => `<li><button type="button" data-go="${m.id}">${GLYPH[m.id]}<span><b>${m.way}</b><small>${m.line}</small></span></button></li>`).join('')}</ul>
      <div class="keys" hidden></div>
      <div class="places" hidden><p><b>Go straight to</b></p><ul>${STATIONS.map((s) => `<li><button type="button" class="linkish${s.water ? ' wet' : ''}" data-place="${s.id}">${s.short}</button></li>`).join('')}</ul></div>
    </div>
  </section>`);
  host.append(node);
  node.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) app.go(b.dataset.go); const p = e.target.closest('[data-place]'); if (p) app.pickStation(p.dataset.place, e.detail === 0); });
  const x = node.querySelector('.x'), keys = node.querySelector('.keys'), places = node.querySelector('.places');
  x.addEventListener('click', () => app.close('opening'));
  return {
    node,
    show(help) {
      x.hidden = !help;
      keys.hidden = places.hidden = !help;
      node.classList.toggle('help', !!help);
      node.querySelector('h2').textContent = help ? 'Ways to look round' : 'Walk the marina';
      node.querySelectorAll('[data-go]').forEach((b, i) => {
        const m = MODES[i];
        b.querySelector('b').innerHTML = `${m.way}${help && !app.touch ? key(i + 1) : ''}`;
        b.querySelector('small').innerHTML = !help ? m.line : app.touch ? HINTS.touch[m.id] : hintHTML([...HINTS.keys[m.id], ...(HINTS.more[m.id] || [])]);
      });
      if (help) keys.innerHTML = app.touch
        ? '<p>Lenses colour the marina by what we found. Try it changes the tide, the sky, the build and the money.</p>'
        : `<p><b>Anywhere</b></p><p class="key-row"><span class="hint">${key('L')} lenses</span><span class="hint">${key('T')} try it</span><span class="hint">${key('M')} map</span><span class="hint">${key('C')} clear the view</span><span class="hint">${key('Esc')} close</span></p>`;
      node.hidden = false;
    },
    hide() { node.hidden = true; },
  };
}
