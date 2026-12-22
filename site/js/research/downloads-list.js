// The spec files. js/model/downloads.js is written by tools/build-downloads.mjs;
// until it exists the static list in the page, which links to the repository, stays.

import { $, $$, esc, saveFile } from '../shared/ui.js';
import { markdown, csv } from './markdown.js';

const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const ABOUT = {
  concept: 'The reference design in depth: layout, sizes, docks, services, land side.',
  'investor-pitch': 'The proposal: problem, pattern, income, costs, phases, calculator, limits.',
  operations: 'Who runs it, and the daily, weekly and seasonal routine.',
  'layout-check': 'The checks run on the drawing, with guidance and fixes.',
  'build-cost': 'How the build cost was estimated, and what it means for the site.',
  evidence: 'Every published source, what it says and what it means here.',
  'research-questions': 'What is still open, and what only a site can answer.',
  'berth-schedule': 'One row for each of the 240 berths: size, pier, side, phase, position.',
  'cost-lines': 'Every line of the estimate: quantity, low, middle and high.',
  'layout-checks': 'Every check: result, measured value, guidance, what to do.',
};

export async function mountDownloads(el) {
  let data;
  try { data = await import('../model/downloads.js'); } catch { return false; }
  const { DATE, LABEL, DOWNLOADS } = data;
  if (!DOWNLOADS?.length) return false;
  const day = new Date(`${DATE}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  el.innerHTML = `<ul class="files">${DOWNLOADS.map((d) => {
    const key = d.file.replace(/^berth-|\.\w+$/g, '');
    const id = `file-${d.file.replace(/\W+/g, '-')}`;
    return `<li class="file" data-file="${esc(d.file)}"><div class="file-head"><h3>${esc(d.title)}</h3>${ABOUT[key] ? `<p>${ABOUT[key]}</p>` : ''}
      <p class="small soft">${esc(d.kind)}, ${size(d.bytes)}. ${day}. Concept only, no site is fixed.</p></div>
      <div class="file-do"><button type="button" class="btn line" data-read aria-expanded="false" aria-controls="${id}" aria-label="Read it here: ${esc(d.title)}">Read it here</button>
      <a class="btn" href="downloads/${esc(d.file)}" download data-save aria-label="Download ${esc(d.title)}">Download</a></div>
      <p class="file-say small" role="status"></p><div class="file-text" id="${id}" hidden></div></li>`;
  }).join('')}</ul><p class="concept files-label">${esc(LABEL)}</p>`;

  const texts = new Map();
  const get = async (file) => {
    if (!texts.has(file)) {
      const r = await fetch(`downloads/${file}`);
      if (!r.ok) throw new Error(String(r.status));
      texts.set(file, await r.text());
    }
    return texts.get(file);
  };
  const read = async (li, open) => {
    const box = $('.file-text', li);
    const b = $('[data-read]', li);
    if (open && !box.innerHTML) {
      const t = await get(li.dataset.file);
      box.innerHTML = `<div class="file-page">${li.dataset.file.endsWith('.csv') ? csv(t) : markdown(t)}</div>`;
    }
    box.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    b.textContent = open ? 'Close' : 'Read it here';
    b.setAttribute('aria-label', `${b.textContent}: ${$('h3', li).textContent}`);
  };
  el.addEventListener('click', async (e) => {
    const li = e.target.closest('.file');
    if (!li) return;
    const say = $('.file-say', li);
    if (e.target.closest('[data-read]')) {
      try { await read(li, $('.file-text', li).hidden); say.textContent = ''; } catch { say.textContent = 'The file did not load. Check your connection and try again.'; }
      return;
    }
    if (e.target.closest('[data-save]')) {
      e.preventDefault();
      try {
        const t = await get(li.dataset.file);
        const ok = await saveFile(li.dataset.file, t, li.dataset.file.endsWith('.csv') ? 'text/csv' : 'text/markdown');
        if (ok) { say.textContent = `Saved ${li.dataset.file}.`; return; }
        await read(li, true);
        say.textContent = 'This viewer does not allow downloads, so the file is open here.';
      } catch (err) {
        if (err?.name === 'AbortError') return;
        try { await read(li, true); say.textContent = 'The download was refused, so the file is open here.'; } catch { say.textContent = 'The file did not load. Check your connection and try again.'; }
      }
    }
  });
  addEventListener('beforeprint', () => $$('.file-text', el).forEach((b) => { if (b.innerHTML) b.hidden = false; }));
  return true;
}
