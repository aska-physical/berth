// Every source, searchable. All rows are in the page from the start: filters only
// hide, so print and export still carry the full list.

import { $, $$, esc } from '../shared/ui.js';
import { EVIDENCE } from '../model/evidence.js';

export const STANCE = {
  holds: { word: 'Backs it', note: 'supports the concept' },
  tight: { word: 'Only just', note: 'supports it in part' },
  against: { word: 'Change it', note: 'says the concept should change' },
  adds: { word: 'Fills a gap', note: 'covers something the concept left open' },
};
const FIRST = 10;

export function mountEvidence(el, saved = {}, onChange = () => {}) {
  const topics = [...new Set(EVIDENCE.map((e) => e.topic))];
  const st = { q: '', topic: '', stance: '', all: false, ...saved };
  const n = (f) => EVIDENCE.filter(f).length;
  const chip = (group, val, label, count) => `<button type="button" class="chip${group === 'stance' && val ? ` st-${val}` : ''}" data-f="${group}" data-v="${esc(val)}" aria-pressed="false">${group === 'stance' && val ? '<i aria-hidden="true"></i>' : ''}${esc(label)} <span class="num">${count}</span></button>`;
  el.innerHTML = `
    <div class="ev-tools">
      <div class="ev-search"><label for="ev-q">Search the findings</label><input id="ev-q" type="search" autocomplete="off" placeholder="Try dredging, rent or fire" value=""></div>
      <div class="chips" role="group" aria-label="Topic">${chip('topic', '', 'All topics', EVIDENCE.length)}${topics.map((t) => chip('topic', t, t, n((e) => e.topic === t))).join('')}</div>
      <div class="chips" role="group" aria-label="What it does to the concept">${chip('stance', '', 'All results', EVIDENCE.length)}${Object.entries(STANCE).map(([k, s]) => chip('stance', k, s.word, n((e) => e.stance === k))).join('')}</div>
      <p class="ev-count" id="ev-count" role="status"></p>
    </div>
    <ol class="ev-list" id="ev-list">${EVIDENCE.map(row).join('')}</ol>
    <p class="ev-none" id="ev-none" hidden>Nothing matches. Clear the search or pick another topic.</p>
    <button type="button" class="btn line" id="ev-more"></button>`;
  const items = $$('.ev', el);
  const text = EVIDENCE.map((e) => [e.says, e.means, e.publisher, e.source, e.figure, e.topic, e.region, e.year].join(' ').toLowerCase());

  function apply(tell = true) {
    const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    let hits = 0;
    items.forEach((li, i) => {
      const e = EVIDENCE[i];
      const hit = (!st.topic || e.topic === st.topic) && (!st.stance || e.stance === st.stance) && words.every((w) => text[i].includes(w));
      if (hit) hits++;
      const show = hit && (st.all || shown < FIRST);
      if (show) shown++;
      li.hidden = !show;
    });
    $$('.chip', el).forEach((b) => b.setAttribute('aria-pressed', String(st[b.dataset.f] === b.dataset.v)));
    $('#ev-count', el).textContent = hits === EVIDENCE.length ? `${shown === hits ? `All ${hits}` : `${shown} of ${hits}`} findings` : `${hits} ${hits === 1 ? 'finding matches' : 'findings match'}${shown < hits ? `, ${shown} shown` : ''}`;
    $('#ev-none', el).hidden = hits > 0;
    const more = $('#ev-more', el);
    more.hidden = hits <= FIRST;
    more.textContent = st.all ? `Show the first ${FIRST} only` : `Show all ${hits}`;
    if (tell) onChange({ ...st });
  }
  $('#ev-q', el).value = st.q;
  $('#ev-q', el).addEventListener('input', (e) => { st.q = e.target.value; apply(); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) { st[b.dataset.f] = b.dataset.v; apply(); }
  });
  $('#ev-more', el).addEventListener('click', () => {
    st.all = !st.all;
    apply();
    if (!st.all) $('#ev-count', el).scrollIntoView({ block: 'center' });
  });

  /** Bring one source into view, whatever the filters say. */
  function open(id) {
    const li = document.getElementById(`ev-${id}`);
    if (!li) return false;
    if (li.hidden) { Object.assign(st, { q: '', topic: '', stance: '', all: true }); $('#ev-q', el).value = ''; apply(); }
    items.forEach((x) => x.classList.toggle('hit', x === li));
    li.scrollIntoView({ block: 'start' });
    li.focus({ preventScroll: true });
    return true;
  }
  apply(false);
  addEventListener('claude:export', (e) => e.detail?.setRows?.('#ev-list', EVIDENCE.map((x) => ({ Result: STANCE[x.stance].word, Topic: x.topic, 'What it says': x.says, 'What it means for Berth': x.means, Figure: x.figure, Source: x.source, Publisher: x.publisher, Year: x.year, Link: x.url }))));
  return { open };
}

const curl = (s) => esc(s).replace(/(\w)&#39;/g, '$1’');
function row(e) {
  const s = STANCE[e.stance];
  const second = { confirmed: 'The second pass confirmed it as first written.', corrected: 'The second pass corrected the first reading. This is the corrected version.', single: 'Not opened a second time yet.' }[e.checked];
  return `<li class="ev" id="ev-${e.id}" tabindex="-1">
    <p class="ev-stance st-${e.stance}"><i aria-hidden="true"></i>${s.word}</p>
    <div class="ev-body"><p class="ev-says">${curl(e.says)}</p>${e.checked === 'single' ? '<p class="ev-once">Opened once. The second pass has not checked this one yet.</p>' : ''}
      <div class="eng ev-eng"><p><b>Figure</b> ${esc(e.figure)}</p><p><b>Quotation</b> <q>${esc(e.quote)}</q></p><p><b>Check</b> ${second} ${esc(e.kind)}, ${esc(e.region)}.</p></div></div>
    <div class="ev-side"><p class="ev-means"><b>For Berth</b> ${curl(e.means)}</p>
      <p class="ev-src"><a href="${esc(e.url)}" rel="noopener">${esc(e.publisher)}</a>${e.year ? `, ${esc(e.year)}` : ''}<span class="eng">. ${esc(e.source)}</span></p></div></li>`;
}
