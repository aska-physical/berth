// Small pieces every page uses.

import { PROOF } from '../model/reference.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The mark: a pier with its fingers, one berth filled. */
export const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M3 1h6v30H3zM9 1h20v4H9zM9 14h20v4H9zM9 27h20v4H9z"/><path fill="var(--magenta)" d="M12 7.5h11.5l4.5 2-4.5 2H12z"/></svg>';

/** International Code of Signals flags for the four piers. */
export function flag(letter, title = `Pier ${letter} flag`) {
  const art = {
    A: '<path fill="#fff" d="M0 0h12v18H0z"/><path fill="#1f5fa8" d="M12 0h12l-5 9 5 9H12z"/>',
    B: '<path fill="#d8352a" d="M0 0h24l-6 9 6 9H0z"/>',
    C: '<path fill="#1f5fa8" d="M0 0h24v18H0z"/><path fill="#fff" d="M0 3.6h24v10.8H0z"/><path fill="#d8352a" d="M0 7.2h24v3.6H0z"/>',
    D: '<path fill="#f5c02c" d="M0 0h24v18H0z"/><path fill="#1f5fa8" d="M0 4.5h24v9H0z"/>',
  }[letter];
  return art ? `<svg class="flag" viewBox="0 0 24 18" role="img" aria-label="${esc(title)}">${art}</svg>` : '';
}

/** Proof rung chip: 'assumed' | 'calculated' | 'site' | 'signed'. */
export function proofChip(key) {
  const p = PROOF[key] || PROOF.assumed;
  return `<span class="proof" title="${esc(p.note)}"><i aria-hidden="true">${[1, 2, 3, 4].map((n) => `<b class="${n <= p.rung ? 'on' : ''}"></b>`).join('')}</i>${p.label}</span>`;
}

/** Plain / engineering view, remembered between pages. */
const KEY = 'berth-view';
export const view = {
  get() { try { return localStorage.getItem(KEY) === 'engineering' ? 'engineering' : 'plain'; } catch { return 'plain'; } },
  set(v) {
    try { localStorage.setItem(KEY, v); } catch { /* private mode: the switch still works for this page */ }
    document.documentElement.dataset.view = v;
    $$('[data-view-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.viewSet === v)));
    document.dispatchEvent(new CustomEvent('viewchange', { detail: v }));
  },
  init() {
    this.set(this.get());
    document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-view-set]'); if (b) this.set(b.dataset.viewSet); });
  },
};

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keep a slider's filled track in step with its value. */
export function trackFill(el) {
  const set = () => el.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
  el.addEventListener('input', set);
  set();
  return set;
}

/** Save a text file: normal browsers by link, claude.ai through its download capability. */
export async function saveFile(filename, text, type = 'text/markdown') {
  const claude = globalThis.claude;
  if (claude?.use) {
    const d = await claude.use('downloads');
    if (d) { await d.save({ filename, data: text }); return true; }
    return false;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
