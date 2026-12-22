// Charts on the research page are real tables: a name, a drawn bar, and the same
// values as text. That way they read without colour, without a mouse and on paper.

import { esc } from '../shared/ui.js';
import { EV } from '../model/evidence.js';

/** One tooltip for the page. Any element with data-tip="First line|more|more" shows it. */
export function startTips() {
  const box = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
  box.setAttribute('aria-hidden', 'true'); // the same words are in the mark's label
  document.body.append(box);
  let on = null;
  const hide = () => { on = null; box.hidden = true; };
  const show = (el) => {
    on = el;
    box.replaceChildren(...el.dataset.tip.split('|').map((t, i) => Object.assign(document.createElement(i ? 'span' : 'strong'), { textContent: t })));
    box.hidden = false;
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2));
    const y = r.top - b.height - 10 > 118 ? r.top - b.height - 10 : r.bottom + 10;
    box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const find = (e) => e.target.closest?.('[data-tip]');
  document.addEventListener('pointerover', (e) => { const el = find(e); if (el) show(el); else if (on && on !== document.activeElement) hide(); });
  document.addEventListener('focusin', (e) => { const el = find(e); if (el) show(el); else hide(); });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', () => { if (on) hide(); }, { passive: true });
}

const pos = (axis, v) => Math.max(0, Math.min(100, ((v - axis.min) / (axis.max - axis.min)) * 100));

/** The drawn part of a row. mark: {lo, hi, dot, bar, color, tip} in axis units. */
export function plot(axis, mark, refs = []) {
  const a = pos(axis, mark.lo ?? axis.min);
  const b = pos(axis, mark.hi);
  const [l, w] = [Math.min(a, b), Math.abs(b - a)];
  const kind = mark.bar ? 'bar' : 'span';
  return `<span class="plot">${axis.ticks.map((t) => `<i class="grid-line" style="left:${pos(axis, t)}%"></i>`).join('')}${refs.map((r) => `<i class="ref" style="left:${pos(axis, r.v)}%"></i>`).join('')}`
    + `<span class="mark ${kind}${mark.hi > axis.max ? ' over' : ''}" style="left:${l}%;width:${w}%;--c:${mark.color || 'var(--c1)'}" tabindex="0" role="img" aria-label="${esc(mark.tip.replace(/\|/g, '. '))}" data-tip="${esc(mark.tip)}">${mark.bar ? '' : `<i class="end ${a <= b ? 'open' : ''}"></i><i class="end ${a <= b ? '' : 'open'}"></i>`}</span></span>`;
}

/**
 * @param {object} o
 * @param {string} o.caption sentence that names the chart, read out by screen readers
 * @param {string} o.first heading of the name column
 * @param {{min:number,max:number,ticks:number[],fmt:Function,title:string}} o.axis
 * @param {{v:number,label:string}[]} [o.refs]
 * @param {string[]} o.cols headings of the value columns
 * @param {{group?:string,name:string,sub?:string,eng?:string,mark?:object,cells:string[],cls?:string}[]} o.rows
 */
export function chartTable({ caption, first, axis, refs = [], cols, rows, cls = '' }) {
  const head = `<thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col" class="c-name">${esc(first)}</th><th role="columnheader" scope="col" class="c-plot"><span class="sr">${esc(axis.title)}</span><span class="axis" aria-hidden="true">${axis.ticks.map((t, i) => `<i class="${i === 0 ? 'a' : i === axis.ticks.length - 1 ? 'z' : ''}" style="left:${pos(axis, t)}%">${axis.fmt(t)}</i>`).join('')}${refs.map((r) => `<b class="${pos(axis, r.v) > 62 ? 'left' : ''}" style="left:${pos(axis, r.v)}%">${esc(r.label)}</b>`).join('')}</span></th>${cols.map((c) => `<th role="columnheader" scope="col" class="n c-val">${esc(c)}</th>`).join('')}</tr></thead>`;
  const body = rows.map((r) => (r.group
    ? `<tr role="row" class="group"><th role="rowheader" scope="rowgroup" colspan="${cols.length + 2}">${r.group}</th></tr>`
    : `<tr role="row"${r.cls ? ` class="${r.cls}"` : ''}><th role="rowheader" scope="row" class="c-name">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}${r.eng ? `<small class="eng">${r.eng}</small>` : ''}</th><td role="cell" class="c-plot">${r.mark ? plot(axis, r.mark, refs) : ''}</td>${r.cells.map((c, i) => `<td role="cell" class="n c-val" data-l="${esc(cols[i])}">${c}</td>`).join('')}</tr>`)).join('');
  return `<table role="table" class="chart v${cols.length} ${cls}${refs.length ? ' has-ref' : ''}" style="--vals:${cols.length}"><caption class="sr">${esc(caption)}</caption>${head}<tbody role="rowgroup">${body}</tbody></table>`;
}

/** Links from a claim to the source in the evidence list. */
export function sources(ids) {
  const list = ids.map((id) => EV[id]).filter(Boolean);
  if (!list.length) return '';
  const seen = new Map();
  for (const e of list) { const n = shortName(e.publisher); seen.set(n, (seen.get(n) || 0) + 1); }
  const used = {};
  return list.map((e) => {
    const n = shortName(e.publisher);
    used[n] = (used[n] || 0) + 1;
    return `<a href="#ev-${e.id}">${esc(n)}${seen.get(n) > 1 ? ` (${used[n]})` : ''}</a>`;
  }).join(', ');
}
const SHORT = [[/^California/, 'California'], [/^US Department of Defense/, 'US defence criteria'], [/Army Corps/, 'US Army Corps'], [/^McLaren/, 'St. Petersburg, Florida'], [/^J\. Kokolakis|^City of Clearwater/, 'Clearwater, Florida'], [/^Elmwood/, 'Elmwood Township'], [/^Sun Communities/, 'Safe Harbor accounts'], [/^Port of Edmonds/, 'Port of Edmonds'], [/^Miami/, 'Miami-Dade'], [/^San Francisco Board/, 'Bay Area survey'], [/^British Marine/, 'UK survey'], [/^Marina Dock Age/, 'US survey'], [/^Marina Industries/, 'Australian survey'], [/^US Environmental/, 'US EPA'], [/^U\.S\. Bureau/, 'US Reclamation'], [/^Abonmarche/, 'Suttons Bay, Michigan'], [/^City and Borough/, 'Juneau, Alaska'], [/^City of Alexandria/, 'Alexandria, Virginia'], [/^Action News/, 'Brunswick, Georgia'], [/^The Daily Herald|^Port of Everett/, 'Everett, Washington'], [/^University of Central/, 'UCF, Florida'], [/^US Fish|^U\.S\. Fish/, 'US Fish and Wildlife'], [/^International Code/, 'Fire code'], [/^Mike Holt/, 'US electrical code'], [/^US National Trans/, 'NTSB'], [/^Alaska/, 'Alaska'], [/^U\.S\. Coast/, 'US Coast Guard'], [/^Kitsap/, 'Kitsap County'], [/^Vero Beach/, 'Vero Beach, Florida'], [/^Port Denarau/, 'Port Denarau Marina'], [/^Donahue/, 'Dana Point study'], [/^Ministry of Ports/, 'Indian ports ministry'], [/^City of Brisbane/, 'Brisbane, California'], [/^Turner/, 'Turner cost index']];
export const shortName = (p) => SHORT.find(([re]) => re.test(p))?.[1] || p.split(/[(,/]/)[0].trim();
