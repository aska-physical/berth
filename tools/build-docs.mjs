// Writes the docs that report model results, so their numbers cannot drift from
// the website: docs/layout-check.md, docs/build-cost.md, docs/evidence.md.
// Run after changing anything in site/js/model/: npm run docs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { LAYOUT, buildLayout } from '../site/js/model/layout.js';
import { BANDS, PIER_PROGRAMME, ASSUMED } from '../site/js/model/reference.js';
import { runChecks, tally, STATUS } from '../site/js/model/checks.js';
import { estimate, verdict, phaseOne, COMPARABLES, COST_NOTE, RESTAURANT_RENT } from '../site/js/model/sizer.js';
import { calculate, sensitivity, withLoan, berthYield, money, pct } from '../site/js/model/finance.js';
import { EVIDENCE, EV } from '../site/js/model/evidence.js';

// With --check nothing is written; it fails if a doc no longer matches the model.
const CHECK = process.argv.includes('--check');
const out = async (name, raw) => {
  const path = fileURLToPath(new URL(`../docs/${name}`, import.meta.url));
  const text = raw.replace(/\n{3,}/g, '\n\n');
  if (!CHECK) return writeFile(path, text);
  if (await readFile(path, 'utf8') !== text) { console.error(`docs/${name} is out of step with the model. Run: npm run docs`); process.exitCode = 1; }
};
const table = (head, rows, align = []) => [`| ${head.join(' | ')} |`, `|${head.map((_, i) => (align[i] === 'r' ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '/')).join(' | ')} |`)].join('\n');
const m1 = (n) => `$${(n / 1e6).toFixed(1)}m`;
const n0 = (n) => Math.round(n).toLocaleString('en-US');
const cite = (ids) => ids.filter((i, k) => ids.findIndex((j) => EV[j].url === EV[i].url) === k).map((i) => `[${EV[i].publisher.replace(/ \(.*$/, '')}${EV[i].year ? `, ${EV[i].year.slice(0, 4)}` : ''}](${EV[i].url})`).join('; ');
const NOTE = '<!-- Written by tools/build-docs.mjs from site/js/model/. Edit the model, then run npm run docs. -->\n';

// ── Layout check ──────────────────────────────────────────────────
const checks = runChecks();
const t = tally(checks);
const SAY = { pass: (n) => `${n} hold`, tight: (n) => `${n} are tight`, change: (n) => `${n} ask for a change`, site: (n) => `${n} need a real site` };
const wide = buildLayout({ fairwayFactor: 1.75 });
const need = checks.filter((c) => c.fix);
await out('layout-check.md', `${NOTE}# Layout check — the drawing, tested

Plain words first. We turned the concept into a measured drawing, with every
berth, finger, lane and parking stall in its place, then checked it the way an
engineer would. ${checks.length} checks: ${t.map((s) => `**${SAY[s.key](s.n)}**`).join(', ')}.

Concept only. No site is fixed. Published guidance is used here as a yardstick,
not adopted as a code. Local code decides on a real site.

## What the check caught in our own drawing

The first breakwater curve came within 45 ft of the boat tied at the end of
Pier A. The largest boat needs a circle ${n0(ASSUMED.turningFactor * ASSUMED.designBoatMax)} ft wide to turn. It looked fine by
eye. The curve was moved out, and the breakwater grew by about 150 ft.

A second review found the entrance measured at high water. The rock slopes out
under water, so at low tide the clear gap was 96 ft, not 108. We pulled the short
arm back. It is now ${n0(LAYOUT.breakwater.entrance.width)} ft clear with ${ASSUMED.navDepth} ft of water at low tide.

## Results

${table(['Check', 'Result', 'Measured', 'Guidance'], checks.map((c) => [c.name, STATUS[c.status].label, c.value, c.need]))}

${Object.entries(STATUS).map(([, s]) => `- **${s.label}:** ${s.note}.`).join('\n')}

## Proposed changes to the concept

These wait for Shahid's answer. None has been made to the headline numbers.

${need.map((c) => `### ${c.name}\n\n${c.plain}\n\n**Proposed:** ${c.fix}\n\n${c.evidence.length ? `Sources: ${cite(c.evidence)}.` : ''}`).join('\n\n')}

## What each check rests on

${checks.map((c) => `- **${c.name}.** ${c.eng}${c.evidence.length ? ` Sources: ${cite(c.evidence)}.` : ' Measured from the drawing; no outside source.'}`).join('\n')}

## How the 240 berths are shared out

The concept fixes the mix, 140 berths on Piers A and B, and the largest boats on
Pier D and the end ties. This is the split that satisfies all three.

${table(['Pier', 'Phase', ...BANDS.map((b) => b.label), 'Total'], Object.entries(PIER_PROGRAMME).map(([id, p]) => { const row = BANDS.map((b) => (p[b.id] || 0) + (b.id === 's60' ? p.tie : 0)); return [id, p.phase, ...row, row.reduce((a, b) => a + b, 0)]; }), ['', 'r', 'r', 'r', 'r', 'r', 'r', 'r'])}

## Dimensions the drawing had to add

The concept leaves these open, so the drawing assumes them. All sit on the
first rung of the proof ladder.

- Longest boat ${ASSUMED.designBoatMax} ft. "51 ft and over" has no upper end, and a lane cannot be sized against "and over".
- Tide range ${ASSUMED.tideRange} ft, quay ${ASSUMED.quayAboveHighWater} ft above high water, ${ASSUMED.gangwayLength} ft gangways.
- Basin ${ASSUMED.basinDepth} ft deep at low water. Lanes for boats are measured where there is ${ASSUMED.navDepth} ft.
- Breakwater crest ${ASSUMED.breakwaterCrest} ft above high water, ${ASSUMED.breakwaterCrestWidth} ft wide, sides at ${ASSUMED.breakwaterSlope} to 1.
- Drawn breakwater length ${n0(LAYOUT.breakwater.length)} ft. At 1.75 × fairways it would be ${n0(wide.breakwater.length)} ft.
`);

// ── Build cost ────────────────────────────────────────────────────
const e = estimate();
const one = estimate({ phase: 1 });
const v = verdict();
const p1 = phaseOne();
const { open, mild, calm, tenant: lean } = v.by;
await out('build-cost.md', `${NOTE}# Build cost — a first desk estimate

Plain words first. The pitch uses a test build cost of $22,000,000. Nobody had
itemised it. We took quantities off the measured drawing and priced them with
published rates. **At US prices, $22m does not build this marina on an open
coast.** The nearest it gets is ${m1(lean.low.build)}, on water that is already calm, if a
tenant or partner pays for the buildings. Choosing the site is the design
decision that matters most.

Concept only. No site is fixed. This is a desk estimate to find out which costs
matter. It is not a quote. ${COST_NOTE} Prices in other countries can be very
different, so redo this with local rates before relying on any of it.

## Four kinds of site

${table(['Site', 'Low', 'Middle', 'Return at low', 'Return at middle', 'Rent needed for 8.4%, low'], v.cases.map((c) => [`${c.name}. ${c.note}`, m1(c.low.build), m1(c.mid.build), pct(c.low.returnOnBuild), pct(c.mid.returnOnBuild), `${money(c.low.rentNeeded)} a month`]), ['', 'r', 'r', 'r', 'r', 'r'])}

Returns use the pitch calculator with only the build cost changed, before loan
and tax. The test case is $22.0m and 8.4% at $850 a month.

The drawing shows rock, so the open coast is priced with rock, low end included.
A light steel or floating breakwater costs far less but only suits mild water, so
it is a case of its own. Where a tenant pays for the buildings, other income
drops by one restaurant lease, ${money(RESTAURANT_RENT)} a year. A tenant who has paid for the
building will not also pay full rent on it.

## The lines

${table(['Item', 'Quantity', 'Low', 'Middle', 'High', 'Basis'], e.lines.map((l) => [l.name, l.unit && l.unit !== 'job' ? `${n0(l.qty)} ${l.unit}` : '', m1(l.low), m1(l.mid), m1(l.high), l.basis]), ['', 'r', 'r', 'r', 'r', ''])}
| **Total** | | **${m1(e.total.low)}** | **${m1(e.total.mid)}** | **${m1(e.total.high)}** | High assumes everything goes wrong at once. |

Per berth: ${money(e.perBerth.low)} low, ${money(e.perBerth.mid)} middle.

## Phase 1 on its own

Phase 1 is the weakest moment. It pays for the whole breakwater with ${p1.spaces} of the
smaller boats and no dry stack. Rent averages ${money(p1.rent)} a month if priced by
length at the same rate per foot. Other income is about ${money(p1.other)}, using what
one US port earns from fuel, guests, parking and a restaurant lease. Where the
tenant builds, the lease comes out and ${money(p1.leanOther)} is left.

${table(['Phase 1 site', 'Low', 'Middle', 'Return at low', 'Return at middle'], [['Open coast', m1(one.total.low), m1(one.total.mid), pct(p1.low.returnOnBuild), pct(p1.mid.returnOnBuild)], ['Sheltered, tenant builds', m1(p1.leanLow.build), m1(p1.leanMid.build), pct(p1.leanLow.returnOnBuild), pct(p1.leanMid.returnOnBuild)]], ['', 'r', 'r', 'r', 'r'])}

These assume 85% filled from the start. A new marina needs time to fill, so the
first years would be lower.

## Real projects, for comparison

${table(['Project', 'When', 'Berths', 'Cost', 'Per berth', 'Notes'], COMPARABLES.map((c) => [`[${c.name}](${EV[c.id].url})`, c.year, n0(c.berths), m1(c.cost), money(c.perBerth), c.note]), ['', '', 'r', 'r', 'r', ''])}

The test figure works out at $91,667 a berth.

## What would bring it down

1. **Find calm water.** No breakwater and no dredging takes about ${m1(open.low.build - calm.low.build)} off the low case and ${m1(open.mid.build - calm.mid.build)} off the middle.
2. **Let someone else build the buildings.** A tenant or partner takes about ${m1(calm.low.build - lean.low.build)} to ${m1(calm.mid.build - lean.mid.build)} more off, and the restaurant rent goes with it.
3. **Accept a light breakwater, if the sea allows.** On a mild coast it takes about ${m1(open.low.build - mild.low.build)} off.
4. **Draw a tighter breakwater.** The curve wraps about twice the water the berths need.
5. **Repeat one dock module,** and get real quotes for it. Docks and piles are the largest line after the breakwater.

## Still missing

Land or water lease, loan interest while building, tax, prices rising, a fit-out
budget, and any local price at all. Lines marked "our allowance" have no
published source behind them.
`);

// ── Evidence ──────────────────────────────────────────────────────
const S = calculate();
const sens = sensitivity();
const loan = withLoan(S);
const y = berthYield();
const STANCE = { holds: 'Backs the concept', tight: 'Only just, or partly', against: 'The concept should change', adds: 'Fills a gap' };
const topics = [...new Set(EVIDENCE.map((q) => q.topic))];
await out('evidence.md', `${NOTE}# Evidence — what published sources say

Plain words first. ${EVIDENCE.length} published findings, set against the concept. An AI
research pass opened each source and wrote down what it says. A second AI pass
opened it again and tried to prove the claim wrong. ${EVIDENCE.filter((q) => q.checked === 'corrected').length} were corrected on the way.
${((n) => (n ? `${n === 1 ? 'One late addition has' : `${n} late additions have`} been opened once and ${n === 1 ? 'is' : 'are'} marked. ` : ''))(EVIDENCE.filter((q) => q.checked === 'single').length)}Open a source yourself before you rely on it.

Most sources are from the United States, with a few from the UK, Australia,
France and India. No country is fixed for Berth, so treat them as yardsticks,
not rules.

**Not opened, because they are paid documents:** ASCE Manual 50, the PIANC marina
reports, AS 3962:2020 and NFPA 303. An engineer on a real site will need them.

## What the numbers say about the pitch

- **What moves the return most.** Nudge each input by 10% and build cost swings
  the return by ${(sens.rows.find((r) => r.key === 'build').even.swing * 100).toFixed(1)} points, rent and filled share by ${(sens.rows.find((r) => r.key === 'rent').even.swing * 100).toFixed(1)} each, running costs by ${(sens.rows.find((r) => r.key === 'costShare').even.swing * 100).toFixed(1)}, other income by ${(sens.rows.find((r) => r.key === 'other').even.swing * 100).toFixed(1)}.
- **With a loan.** Borrow ${pct(loan.loanShare, 0)} at ${pct(loan.rate)} over ${loan.years} years, set aside ${pct(loan.reserveShare, 0)} of income for repairs, and
  the test case covers its loan ${loan.cover.toFixed(2)} times and breaks even at ${pct(loan.breakEvenFilled, 0)} filled. Loan terms are our assumption.
- **Which berth earns its place.** Price rent by length and the smallest berths earn
  $${y[0].perSqFtYear.toFixed(2)} a year for each square foot of water, the largest $${y.at(-1).perSqFtYear.toFixed(2)}. Per foot of pier the
  order flips: $${y[0].perPierFoot.toFixed(0)} a month against $${y.at(-1).perPierFoot.toFixed(0)}. Where water is dear, small boats win. Where
  docks are dear, large boats win.

## What we looked for and did not find

- A breakwater price matched to wave height and water depth. Every price found
  belongs to one site, so this line stays the widest guess.
- A new marina's fill rate, year by year, from a source we could open. The time
  Phase 1 takes to fill is still an assumption.
- The running costs of a professionally run US marina of 200 to 700 berths.
- What it costs to bring power, water and sewage to a site.
- Loan terms for building a marina. These need a lender.
- An insurance quote for docks on a storm coast.

${topics.map((tp) => `## ${tp}\n\n${EVIDENCE.filter((q) => q.topic === tp).map((q) => `- **${STANCE[q.stance]}.** ${q.says} *For Berth:* ${q.means} [${q.publisher}, ${q.source}${q.year ? `, ${q.year}` : ''}](${q.url})${q.checked === 'single' ? ' (opened once)' : ''}`).join('\n')}`).join('\n\n')}
`);
if (!CHECK) console.log('docs written');
