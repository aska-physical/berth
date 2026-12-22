// Just enough Markdown to read our own spec files in place: headings, lists,
// tables, quotes, bold, code and links. Everything is escaped before it is marked up.

import { esc } from '../shared/ui.js';

const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

export function markdown(src) {
  const lines = src.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  const out = [];
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const b = []; i++; while (i < lines.length && !/^```/.test(lines[i])) b.push(lines[i++]); i++; out.push(`<pre>${esc(b.join('\n'))}</pre>`); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { const n = Math.min(6, m[1].length + 3); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
    if (/^>/.test(l)) { const b = []; while (i < lines.length && /^>/.test(lines[i])) b.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote><p>${inline(b.join(' '))}</p></blockquote>`); continue; }
    if (/^\s*\|/.test(l) && /^\s*\|?[\s:|-]+$/.test(lines[i + 1] || '')) {
      const head = cells(l); i += 2; const body = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) body.push(cells(lines[i++]));
      out.push(table(head.map(inline), body.map((r) => r.map(inline)))); continue;
    }
    if ((m = l.match(/^\s*([-*]|\d+\.)\s+/))) {
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul'; const items = [];
      while (i < lines.length && lines[i].trim()) {
        const q = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)/);
        if (q) items.push(q[2]); else if (items.length) items[items.length - 1] += ` ${lines[i].trim()}`;
        i++;
      }
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`); continue;
    }
    const b = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|>|\s*\||```|\s*([-*]|\d+\.)\s)/.test(lines[i])) b.push(lines[i++].trim());
    if (!b.length) b.push(lines[i++]);
    out.push(`<p>${inline(b.join(' '))}</p>`);
  }
  return out.join('');
}

const table = (head, rows) => `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** A CSV with quoted cells; short leading lines become a note above the table. */
export function csv(src) {
  const rows = [[]];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell) rows.at(-1).push(cell);
  const full = rows.filter((r) => r.some((c) => c.trim()));
  const at = full.findIndex((r) => r.length > 2);
  const notes = full.slice(0, Math.max(0, at)).map((r) => `<p><strong>${esc(r.join(' '))}</strong></p>`).join('');
  return notes + table((full[at] || []).map(esc), full.slice(at + 1).map((r) => r.map(esc)));
}
