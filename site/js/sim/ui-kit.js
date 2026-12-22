// Small parts shared by every panel in the simulation.

import { esc } from '../shared/ui.js';

export { esc };

/** Build one element from an HTML string. */
export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Screen layout: 'phone' uses bottom sheets, 'mid' shows one side panel at a time, 'wide' shows both. */
export const layoutMode = () => (innerWidth < 640 ? 'phone' : innerWidth < 1024 ? 'mid' : 'wide');
export const coarse = () => matchMedia('(pointer: coarse)').matches;

/** localStorage that never throws: private windows and strict frames lose the memory, not the page. */
export const store = {
  get(k, fallback = null) { try { return localStorage.getItem(`berth-${k}`) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(`berth-${k}`, v); } catch { /* the choice still holds for this visit */ } },
};

/** One polite live region for the page. The last message in a burst wins. */
export function makeAnnouncer(node) {
  let timer = 0;
  return (text) => {
    clearTimeout(timer);
    timer = setTimeout(() => { node.textContent = node.textContent === text ? `${text} ` : text; }, 350);
  };
}

// Mode symbols, drawn like chart symbols: a dotted route with a flag, two
// footprints, a hull on its heading line, a pier seen from straight above.
const S = (body) => `<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${body}</svg>`;
export const GLYPH = {
  tour: S('<path d="M3 20c5 0 3-7 8-7 3.6 0 3.4 3 7 1" stroke-dasharray="2.6 2.4"/><path d="M18 14V3"/><path d="M18 3h-7l2 2.7-2 2.7h7" fill="currentColor" stroke="none"/><circle cx="3.2" cy="20" r="1.7" fill="currentColor" stroke="none"/>'),
  walk: S('<path fill="currentColor" stroke="none" d="M8 3.5c2 0 3 2 3 4.2S10 12 10 13H6.4C6.4 11.5 5 10 5 7.7S6 3.5 8 3.5zM6.5 14.5H10c.1 1.5-.5 2.5-1.7 2.5S6.5 16 6.5 14.5z"/><path fill="currentColor" stroke="none" d="M16 7.5c2 0 3 2 3 4.2s-1.4 3.8-1.4 5.3H14c0-1-1-3.1-1-5.3s1-4.2 3-4.2zM14 18.5h3.5c0 1.5-.7 2.5-1.8 2.5S13.9 20 14 18.5z"/>'),
  helm: S('<path d="M12 6.5c3 3 4 6 4 9V21H8v-5.5c0-3 1-6 4-9z" fill="currentColor" stroke="none"/><path d="M12 1v4" stroke-dasharray="1.8 1.4"/><path d="M4 10v11M20 10v11"/>'),
  orbit: S('<path d="M2 7V2h5M17 2h5v5M22 17v5h-5M7 22H2v-5"/><path d="M12 5v14M7 8.5h10M7 13h10M7 17.5h10" stroke-width="1.8"/>'),
};
export const CLOSE = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" stroke-width="2.2"/></svg>';

export const key = (k) => `<kbd>${esc(k)}</kbd>`;

/** A row of buttons where one is pressed. options: [{ value, label, title }] */
export function segments({ label, options, value, onPick, cls = '' }) {
  const node = el(`<div class="seg ${cls}" role="group" aria-label="${esc(label)}"></div>`);
  for (const o of options) {
    const b = el(`<button type="button" data-v="${esc(o.value)}"${o.title ? ` title="${esc(o.title)}"` : ''}>${o.html || esc(o.label)}</button>`);
    b.addEventListener('click', () => onPick(o.value));
    node.append(b);
  }
  const set = (v) => node.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
  set(value);
  return { node, set };
}

/** A labelled slider with its value in words beside it. */
export function slider({ id, label, min, max, step, value, format, onInput, note = '' }) {
  const node = el(`<div class="ctl"><div class="ctl-head"><label for="${id}">${label}</label><output for="${id}" class="num"></output></div><input id="${id}" type="range" min="${min}" max="${max}" step="${step}">${note ? `<p class="ctl-note">${note}</p>` : ''}</div>`);
  const input = node.querySelector('input');
  const out = node.querySelector('output');
  const show = (v) => {
    out.textContent = format(v);
    input.setAttribute('aria-valuetext', format(v));
    input.style.setProperty('--p', `${((v - min) / (max - min)) * 100}%`);
  };
  input.addEventListener('input', () => { const v = Number(input.value); show(v); onInput(v); });
  const set = (v) => { if (document.activeElement !== input || Math.abs(Number(input.value) - v) > step) input.value = v; show(v); };
  set(value);
  return { node, input, set };
}

/** Clock time from an hour such as 18.7. */
export const clock = (h) => {
  const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/**
 * Bottom-sheet behaviour for phones. The handle drags the panel between three
 * heights; a tap or a key press steps it up and then down again.
 */
export function makeSheet(panel, { start = 'half' } = {}) {
  const grab = el('<button type="button" class="grab" aria-label="Show more"><span></span></button>');
  panel.prepend(grab);
  const heights = () => {
    const room = innerHeight - 150; // leaves the title block and the mode bar in view
    return { peek: Math.min(168, room * 0.4), half: Math.min(room, innerHeight * 0.46), full: room };
  };
  let snap = start;
  const go = (name) => {
    snap = name;
    panel.dataset.snap = name;
    panel.style.setProperty('--sheet', `${Math.round(heights()[name])}px`);
    grab.setAttribute('aria-label', name === 'full' ? 'Show less' : 'Show more');
    panel.dispatchEvent(new CustomEvent('sheet', { bubbles: true }));
  };
  let from = null;
  grab.addEventListener('pointerdown', (e) => {
    from = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false };
    grab.setPointerCapture?.(e.pointerId);
  });
  grab.addEventListener('pointermove', (e) => {
    if (!from) return;
    const d = from.y - e.clientY;
    if (Math.abs(d) > 5) from.moved = true;
    if (!from.moved) return;
    panel.classList.add('dragging');
    panel.style.setProperty('--sheet', `${clamp(from.h + d, 96, heights().full)}px`);
  });
  const end = (e) => {
    if (!from) return;
    panel.classList.remove('dragging');
    if (from.moved) {
      const h = panel.getBoundingClientRect().height;
      const hs = heights();
      const best = Object.keys(hs).reduce((a, b) => (Math.abs(hs[b] - h) < Math.abs(hs[a] - h) ? b : a));
      go(best);
      grab.dataset.dragged = '1';
      setTimeout(() => delete grab.dataset.dragged, 0);
    }
    from = null;
    e?.preventDefault?.();
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
  grab.addEventListener('click', () => { if (!grab.dataset.dragged) go(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek'); });
  go(start);
  return { go, get snap() { return snap; }, refresh: () => go(snap) };
}

/** Prepare a canvas for sharp 2D drawing at its displayed size. */
export function fit2d(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
  const g = canvas.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
