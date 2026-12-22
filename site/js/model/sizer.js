// The marina sizer: takes quantities off the drawn layout and prices them with
// published unit rates. This is a desk estimate to find out which costs matter,
// not a quote. Every rate names its basis; "allowance" means nobody has priced
// it and the number is ours.

import { DOCK, HEADLINE, CALC_DEFAULTS } from './reference.js';
import { LAYOUT } from './layout.js';
import { calculate, rentFor, berthYield } from './finance.js';

export const COST_NOTE = 'US dollars, mostly 2022–2026 US prices. Older prices are not raised to today’s; a US building index rose about 22% between 2022 and late 2026. Land purchase, loan interest and tax are left out.';

/** Quantities, straight from the geometry. */
export function quantities(L = LAYOUT, phase = 2) {
  const piers = L.piers.filter((p) => p.phase <= phase);
  const walk = piers.reduce((t, p) => t + (p.z1 - p.z0) * DOCK.mainWalk, 0);
  const heads = piers.length * DOCK.tHeadLength * DOCK.tHead;
  const fingers = piers.flatMap((p) => p.fingers).reduce((t, f) => t + f.length * f.width, 0);
  const fuelDock = (L.fuel.z1 - L.fuel.z0) * L.fuel.width;
  const berths = L.berths.filter((b) => b.phase <= phase).length;
  return {
    berths,
    dock: walk + heads + fingers + fuelDock, walk, heads, fingers, fuelDock,
    fingerCount: piers.reduce((t, p) => t + p.fingers.length, 0),
    piles: Math.round((walk + heads + fingers + fuelDock) / 300), // St Petersburg's estimate has one pile per ~300 sq ft
    gangways: piers.length + 1,
    breakwater: L.breakwater.length,
    quay: L.basin.at(-1).x - L.basin[0].x,
    basinAcres: L.basinArea / 43560,
    dredge3: (L.basinArea * 3) / 27, // cubic yards for a 3 ft average cut
    building: L.land.clubhouse.area + L.land.shop.area,
    cars: phase >= 2 ? HEADLINE.carSpaces : 150,
    racks: phase >= 2 ? HEADLINE.dryStack : 0,
  };
}

// rate: [low, middle, high] in US$ per unit
const LINES = [
  { id: 'breakwater', name: 'Breakwater and entrance', group: 'Water', q: 'breakwater', unit: 'ft', rate: [6000, 6000, 10000], phase: 1, evidence: ['breakwater-unit-rates-michigan-2023', 'breakwater-ocean-reef-new-build', 'dunkirk-breakwater-rehab-2026'], basis: 'Low and middle: rock at a 2023 planning rate, for a wall 15 ft high. Ours would stand about 22 ft. High is our allowance for taller rock on an exposed site.' },
  { id: 'dredge', name: 'Dredging', group: 'Water', q: 'dredge3', unit: 'cu yd', rate: [0, 45, 70], phase: 1, evidence: ['dredging-brisbane-marina-35-50', 'usace-great-lakes-dredging-7-70'], basis: 'Low: deep enough already. Middle: a California marina estimate, with bringing the equipment in. Both the middle and high assume a 3 ft average cut.' },
  { id: 'quay', name: 'Quay wall', group: 'Water', q: 'quay', unit: 'ft', rate: [1700, 3000, 6000], phase: 1, evidence: ['shoreline-wall-michigan-rates', 'breakwater-unit-rates-michigan-2023'], basis: 'Low: Michigan steel sheet-pile rates. Middle and high are our allowances for tides, salt water and poor ground. It was missing from the pitch until the pattern was drawn.' },
  { id: 'docks', name: 'Floating docks and fingers', group: 'Docks', q: 'dock', unit: 'sq ft', rate: [165, 215, 300], phase: 0, evidence: ['st-pete-aluminium-floating-dock-165-sf', 'juneau-floating-dock-300-sf'], basis: 'Low: aluminium frame. Middle: concrete. High: heavy timber floats in Alaska.' },
  { id: 'piles', name: 'Guide piles', group: 'Docks', q: 'piles', unit: 'piles', rate: [20000, 20000, 25000], phase: 0, evidence: ['st-pete-steel-guide-pile-20000'], basis: 'Low and middle: one Florida estimate, for steel piles 70 ft long. High is our allowance for deep or hard ground.' },
  { id: 'gangways', name: 'Gangways and gates', group: 'Docks', q: 'gangways', unit: 'gangways', rate: [100000, 130000, 200000], phase: 0, evidence: ['gangway-cost-165-sf'], basis: 'About $79,000 for an 80 ft aluminium gangway, plus our allowance for the landing and gate.' },
  { id: 'utilities', name: 'Power, water, lighting, fire, cameras', group: 'Docks', q: 'berths', unit: 'berths', rate: [9000, 18000, 33800], phase: 0, evidence: ['clearwater-marina-electrical-per-slip'], basis: 'High: Clearwater’s electrical contract. Low and middle are our allowances for private berths.' },
  { id: 'fuel', name: 'Fuel dock and pump-out', group: 'Docks', fixed: [800000, 1800000, 4000000], unit: 'job', phase: 1, evidence: ['small-fuel-dock-parts-michigan', 'everett-fuel-dock-8-8m'], basis: 'Low: a small fuel dock priced part by part. Middle and high are our allowances. A very large one for naval craft too was put at $9.8m.' },
  { id: 'building', name: 'Clubhouse, restaurant and shop', group: 'Land', q: 'building', unit: 'sq ft', rate: [300, 610, 860], phase: 1, evidence: ['marina-building-edmonds-12000-sf', 'everett-restaurant-buildings-15m'], basis: 'Low: our allowance for a plain single-storey building. Middle: the building contract for a marina building about this size. High: that whole project, close to new restaurants in Everett. No fit-out.' },
  { id: 'parking', name: 'Parking', group: 'Land', q: 'cars', unit: 'spaces', rate: [5000, 9000, 19000], phase: 0, evidence: ['parking-asphalt-michigan-2023', 'ucf-surface-parking-18947'], basis: 'Low: a Michigan harbour review’s price for asphalt, at our own 330 sq ft a space. High: a small Florida car park. Middle is our allowance.' },
  { id: 'stack', name: 'Dry stack and forklift', group: 'Land', q: 'racks', unit: 'boats', rate: [21000, 43500, 58000], phase: 2, evidence: ['dry-stack-des-moines-2025', 'brunswick-dry-stack-7m-180', 'dry-stack-vero-beach-2026', 'marine-forklift-boat-lift-cost'], basis: 'Three US projects at $16,500, $39,000 and $53,000 a boat, plus one marine forklift at about $360,000. The two cheaper ones were proposals, not bids.' },
  { id: 'yard', name: 'Service yard, lift and wash pad', group: 'Land', fixed: [800000, 1400000, 2600000], unit: 'job', phase: 2, evidence: ['lift-well-michigan-rates', 'marine-forklift-boat-lift-cost'], basis: 'Low: $500,000 for a lift and its well, $100,000 for a wash-water system, and $200,000 of our own for paving and drains. Middle and high are our allowances.' },
  { id: 'site', name: 'Roads, services and landscape', group: 'Land', fixed: [900000, 2000000, 4000000], unit: 'job', phase: 1, evidence: [], basis: 'Our allowance. A site without power, water or sewage nearby costs far more.' },
];
/** A light wall instead of rock. Only for mild water, so it is never the default. */
export const LIGHT_BREAKWATER = {
  rate: [1700, 2800, 5000], evidence: ['breakwater-unit-rates-michigan-2023', 'floating-attenuator-140-sf', 'light-breakwater-michigan-rates', 'floating-breakwater-4ft-4s'],
  basis: 'Low: a single steel wall. Middle: a floating breakwater, at our own width of 20 ft. High: a double steel wall. For mild water only. Floating ones stop working in waves above about 4 ft.',
};
export const ON_TOP = { soft: [0.12, 0.2, 0.25], contingency: [0.15, 0.2, 0.3] };

/**
 * @param {object} [o]
 * @param {number} [o.phase] 1 = Phase 1 only, 2 = the full 240
 * @param {boolean} [o.light] a mild coast, where a light wall can stand in for rock
 * @param {boolean} [o.sheltered] a site that is already calm and deep: no breakwater, no dredging
 * @param {boolean} [o.tenantBuilds] the restaurant tenant or a partner pays for the buildings
 */
export function estimate({ layout = LAYOUT, phase = 2, light = false, sheltered = false, tenantBuilds = false } = {}) {
  const Q = quantities(layout, phase);
  const skip = new Set([...(sheltered ? ['breakwater', 'dredge'] : []), ...(tenantBuilds ? ['building'] : [])]);
  const lines = LINES.map((l) => (light && l.id === 'breakwater' ? { ...l, ...LIGHT_BREAKWATER } : l)).filter((l) => l.phase <= phase && !skip.has(l.id)).map((l) => {
    const qty = l.q ? Q[l.q] : 1;
    const [low, mid, high] = (l.rate || l.fixed).map((r) => r * qty);
    return { id: l.id, name: l.name, group: l.group, qty, unit: l.unit, rate: l.rate || null, low, mid, high, basis: l.basis, evidence: l.evidence, allowance: !l.evidence.length };
  }).filter((l) => l.qty > 0);
  const works = { low: 0, mid: 0, high: 0 };
  for (const l of lines) for (const k of Object.keys(works)) works[k] += l[k];
  const extra = (name, id, share, base, basis, evidence = []) => ({ id, name, group: 'On top', qty: 1, unit: '', rate: null, low: base.low * share[0], mid: base.mid * share[1], high: base.high * share[2], share, basis, evidence, allowance: !evidence.length });
  const soft = extra('Design, permits and management', 'soft', ON_TOP.soft, works, 'Low is our allowance at 12%. High is a Florida engineer’s 25%. Middle leaves out that city’s own 5% fee.', ['soft-costs-contingency-st-pete']);
  const sum = { low: works.low + soft.low, mid: works.mid + soft.mid, high: works.high + soft.high };
  const cont = extra('Contingency', 'contingency', ON_TOP.contingency, sum, '15 to 30%. The same Florida estimate used 20 to 30% by type of work. Early marine estimates move a lot.', ['soft-costs-contingency-st-pete']);
  const total = { low: sum.low + cont.low, mid: sum.mid + cont.mid, high: sum.high + cont.high };
  return { quantities: Q, lines: [...lines, soft, cont], works, total, perBerth: { low: total.low / Q.berths, mid: total.mid / Q.berths, high: total.high / Q.berths } };
}

/** Real projects, cost per berth, for a sanity check on the estimate. */
export const COMPARABLES = [
  { id: 'elmwood-whole-marina-replacement-2023', name: 'Elmwood Township, Michigan', year: '2023 plan', berths: 178, cost: 21760000, note: 'Whole marina with breakwaters. No restaurant, dry stack or fuel rebuild.' },
  { id: 'clearwater-beach-marina-total-2024', name: 'Clearwater Beach, Florida', year: '2024 contract', berths: 165, cost: 46500000, note: 'Rebuild with new raised seawall. No breakwater, dry stack or restaurant.' },
  { id: 'chicago-31st-street-harbor-2012', name: '31st Street Harbor, Chicago', year: '2012', berths: 1000, cost: 85000000, note: 'New basin, breakwater and harbour building, spread over four times the berths, at 2012 prices.' },
  { id: 'alamitos-bay-marina-105m', name: 'Alamitos Bay, California', year: '2011–2018', berths: 1624, cost: 105000000, note: 'Docks and services only, in an existing sheltered basin.' },
].map((c) => ({ ...c, perBerth: c.cost / c.berths }));

/**
 * One good restaurant lease, at Port of Edmonds rates. A tenant who has paid for
 * the building will not also pay full rent on it, so the cases where a tenant
 * builds leave this out altogether. Any ground rent would come on top.
 */
export const RESTAURANT_RENT = 288265;

/** What the estimate does to the pitch's 8.4%, and which site rescues it. */
export function verdict() {
  const target = calculate().returnOnBuild;
  const of = (id, name, note, o) => {
    const e = estimate(o);
    const other = CALC_DEFAULTS.other - (o.tenantBuilds ? RESTAURANT_RENT : 0);
    const r = (k) => ({ build: e.total[k], perBerth: e.perBerth[k], returnOnBuild: calculate({ build: e.total[k], other }).returnOnBuild, rentNeeded: rentFor(target, { build: e.total[k], other }) });
    return { id, name, note, other, low: r('low'), mid: r('mid') };
  };
  const cases = [
    of('open', 'Open coast', 'Build everything, with the rock breakwater as drawn.', {}),
    of('mild', 'Mild coast, light wall', 'Waves small enough for a light steel or floating breakwater.', { light: true }),
    of('calm', 'Already sheltered', 'Calm, deep water. No breakwater, no dredging.', { sheltered: true }),
    of('tenant', 'Sheltered, tenant builds', 'Calm water. The restaurant tenant or a partner pays for the buildings, so they pay no rent on them here.', { sheltered: true, tenantBuilds: true }),
  ];
  return { test: { build: CALC_DEFAULTS.build, returnOnBuild: target }, cases, by: Object.fromEntries(cases.map((c) => [c.id, c])) };
}

// Fuel, guest berths, parking and one restaurant lease at Port of Edmonds rates,
// for 140 boats. No dry stack, boat lift or work yard yet.
export const PHASE_ONE_OTHER = 405000;

/** Phase 1 on its own: its own cost, its own smaller boats, its own other income. */
export function phaseOne({ filled = CALC_DEFAULTS.filled } = {}) {
  const mine = LAYOUT.berths.filter((b) => b.phase === 1);
  const monthly = Object.fromEntries(berthYield().map((b) => [b.id, b.monthly]));
  const rent = mine.reduce((t, b) => t + monthly[b.band], 0) / mine.length;
  const at = (build, other = PHASE_ONE_OTHER) => calculate({ spaces: mine.length, filled, rent, other, build });
  const open = estimate({ phase: 1 }).total;
  const lean = estimate({ phase: 1, sheltered: true, tenantBuilds: true }).total;
  const leanOther = PHASE_ONE_OTHER - RESTAURANT_RENT;
  return { spaces: mine.length, rent, other: PHASE_ONE_OTHER, leanOther, low: at(open.low), mid: at(open.mid), leanLow: at(lean.low, leanOther), leanMid: at(lean.mid, leanOther) };
}
