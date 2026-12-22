// Makes the spec files offered on the research page from docs/ and the model.
// Every file carries the concept-only label and a date. Run: npm run downloads
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { LAYOUT } from '../site/js/model/layout.js';
import { BAND } from '../site/js/model/reference.js';
import { runChecks, STATUS } from '../site/js/model/checks.js';
import { estimate, COST_NOTE } from '../site/js/model/sizer.js';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const date = process.argv[2] || new Date().toLocaleDateString('en-CA');
const LABEL = 'Concept only. No site is fixed. Figures are test figures, not a quote, a site design or an investment promise. Not approved for construction.';
const csv = (rows) => rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';

await mkdir(at('site/downloads'), { recursive: true });
const docs = [
  ['concept', 'Concept and specification'], ['investor-pitch', 'Proposal'], ['operations', 'Running plan'],
  ['layout-check', 'Layout check'], ['build-cost', 'Build-cost estimate'], ['evidence', 'Evidence and sources'], ['research-questions', 'Open questions'],
];
const made = [];
for (const [id, title] of docs) {
  const body = (await readFile(at(`docs/${id}.md`), 'utf8')).replace(/^<!--[\s\S]*?-->\n/, ''); // the build note is for us
  const text = `> **${LABEL}**\n> Berth, the efficient marina. ${title}. ${date}.\n\n${body}`;
  await writeFile(at(`site/downloads/berth-${id}.md`), text);
  made.push({ file: `berth-${id}.md`, title, kind: 'Markdown', bytes: Buffer.byteLength(text) });
}
const head = [[`${LABEL} ${date}.`], []];
const berths = [...head, ['Berth', 'Pier', 'Side', 'Boat length band', 'Berth width ft', 'Finger length ft', 'Phase', 'Guest', 'Flex pair', 'x ft', 'z ft'],
  ...LAYOUT.berths.map((b) => [b.id, b.pier, { W: 'West', E: 'East', T: 'End tie' }[b.side], BAND[b.band].label, b.width, b.length, b.phase, b.guest ? 'Yes' : '', b.flexPair || '', Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10])];
const cost = estimate();
const costs = [...head, ['Item', 'Quantity', 'Unit', 'Low US$', 'Middle US$', 'High US$', 'Basis'], ...cost.lines.map((l) => [l.name, Math.round(l.qty), l.unit, Math.round(l.low), Math.round(l.mid), Math.round(l.high), l.basis]), ['Total', '', '', Math.round(cost.total.low), Math.round(cost.total.mid), Math.round(cost.total.high), COST_NOTE]];
const checks = [...head, ['Check', 'Result', 'Measured', 'Guidance', 'What to do'], ...runChecks().map((c) => [c.name, STATUS[c.status].label, c.value, c.need, c.fix || ''])];
for (const [id, title, rows] of [['berth-schedule', 'Berth schedule, all 240', berths], ['cost-lines', 'Build-cost lines', costs], ['layout-checks', 'Layout checks', checks]]) {
  const text = csv(rows);
  await writeFile(at(`site/downloads/berth-${id}.csv`), text);
  made.push({ file: `berth-${id}.csv`, title, kind: 'Spreadsheet (CSV)', bytes: Buffer.byteLength(text) });
}
await writeFile(at('site/js/model/downloads.js'), `// Written by tools/build-downloads.mjs. Do not edit by hand.\nexport const DATE = '${date}';\nexport const LABEL = ${JSON.stringify(LABEL)};\nexport const DOWNLOADS = ${JSON.stringify(made, null, 2)};\n`);
console.log(made.map((m) => `${m.file} ${m.bytes}`).join('\n'));
