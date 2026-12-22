// The layout checker from docs/research-questions.md, run on the layout that is
// actually drawn. Each check returns what it measured, what published guidance
// says, and what to do about it. Guidance is a yardstick here, not a code claim:
// no country is fixed, so no code is adopted.

import { BANDS, BAND, DOCK, ASSUMED, HEADLINE } from './reference.js';
import { LAYOUT, buildLayout, turningRoom } from './layout.js';

export const STATUS = {
  pass: { label: 'Holds', icon: '✓', note: 'Meets the rule and published guidance' },
  tight: { label: 'Tight', icon: '!', note: 'Meets the starting rule, short of better guidance' },
  change: { label: 'Change it', icon: '×', note: 'The concept needs an addition or a correction' },
  site: { label: 'Needs a site', icon: '?', note: 'Cannot be answered without survey data' },
};

const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;

/** Published clear width for a berth holding two powerboats, per boat, ft. */
export const GUIDE_WIDTH = {
  // California Division of Boating and Waterways, 2026 edition, tables B-5 and B-6:
  // recommended minimum widths at each band's top length
  power: { s30: 14, s35: 15, s40: 16, s50: 18, s60: 20 },
  sail: { s30: 12, s35: 14, s40: 15, s50: 18, s60: 20 },
};

export function gangway({ tideRange = ASSUMED.tideRange, length = ASSUMED.gangwayLength, quay = ASSUMED.quayAboveHighWater, tide = 0 } = {}) {
  const deck = -tideRange * (1 - tide) + DOCK.deckAboveWater;
  const drop = quay - deck;
  const run = Math.sqrt(Math.max(1, length * length - drop * drop));
  return { drop, slope: drop / run, oneIn: run / drop, degrees: (Math.atan2(drop, run) * 180) / Math.PI, ok: drop / run <= 1 / 12 + 1e-9 };
}
/** Largest tide range an 80 ft gangway can serve at 1 in 12. */
export function gangwayTideLimit(length = ASSUMED.gangwayLength, quay = ASSUMED.quayAboveHighWater) {
  const drop = length * Math.sin(Math.atan(1 / 12));
  return drop - quay + DOCK.deckAboveWater;
}

/** Longest boat a berth with its flex finger removed can take, fairway rule intact. */
export function flexLimit(layout = LAYOUT, factor = layout.factor) {
  const A = layout.piers.find((p) => p.id === 'A');
  const near = layout.fairways.filter((f) => f.between.includes('A'));
  let L = BAND.s30.slip;
  const ok = (len) => near.every((f) => f.width - Math.max(0, len - A.longest) >= factor * Math.max(f.longest, len) - 1e-9);
  while (ok(L + 0.5) && L < 80) L += 0.5;
  return { width: 2 * BAND.s30.width + BAND.s30.finger, byFairway: L, byOverhang: BAND.s30.slip + 3, longest: Math.min(L, BAND.s30.slip + 3) };
}

export function runChecks({ layout = LAYOUT, tideRange = ASSUMED.tideRange } = {}) {
  const L = layout;
  const out = [];
  const add = (o) => out.push({ proof: 'calculated', evidence: [], ...o });
  const big = L.fairways.reduce((a, b) => (b.longest > a.longest ? b : a));
  const wide = buildLayout({ fairwayFactor: 1.75 });
  const pierLen = (p) => p.z1 + DOCK.tHead - p.z0;
  const longestPier = L.piers.reduce((a, b) => (pierLen(b) > pierLen(a) ? b : a));

  // ── Moving boats ────────────────────────────────────────────────
  add({
    id: 'fairways', where: 'pierD', group: 'Moving boats', name: 'Fairway width',
    status: L.factor >= 1.75 ? 'pass' : 'tight',
    value: `${+L.factor.toFixed(2)} × longest boat`, need: '1.5 × for power, 1.75 × for sail',
    plain: L.factor >= 1.75 ? 'The lanes between piers are wide enough for sailing boats as well as motor boats.' : `The lanes between piers meet the minimum for motor boats. Sailing boats turn wider, and published guidance asks for more.`,
    fix: L.factor >= 1.75 ? null : `Go to 1.75 ×. The basin grows ${r0(wide.fairways.at(-1).x1 - L.fairways.at(-1).x1)} ft wider and the breakwater ${r0(wide.breakwater.length - L.breakwater.length)} ft longer, about ${r1((wide.breakwater.length / L.breakwater.length - 1) * 100)}%.`,
    eng: L.fairways.map((f) => `${f.id}: ${r1(f.width)} ft for a ${f.longest} ft boat`).join('; ') + `. At 1.75 × the widest fairway goes from ${r1(big.width)} to ${r1(big.longest * 1.75)} ft.`,
    evidence: ['fairway-ufc-power-sail', 'fairway-california-1-75'],
  });
  const turn = turningRoom(L).reduce((a, b) => (b.width < a.width ? b : a));
  const turnNeed = ASSUMED.turningFactor * ASSUMED.designBoatMax;
  add({
    id: 'turning', where: 'entrance', group: 'Moving boats', name: 'Turning room past the pier ends',
    status: turn.width >= turnNeed ? 'pass' : 'tight',
    value: `${r0(turn.width)} ft circle off Pier ${turn.pier}, the smallest`, need: `${r0(turnNeed)} ft (2.25 × a 60 ft boat)`,
    plain: 'The biggest boat can turn right round off the end of every pier, even with a boat tied there, and at low water.',
    eng: `Widest clear circle on the line of each pier, with ${ASSUMED.navDepth} ft of water at low tide: ${turningRoom(L).map((t) => `${t.pier} ${r0(t.width)} ft`).join(', ')}. Where onshore winds or single-screw boats are common the same source asks for 150 to 165 ft, so Pier D would then be short.`,
    evidence: ['turning-room-corps'],
  });
  const E = L.breakwater.entrance;
  add({
    id: 'entrance', where: 'entrance', group: 'Moving boats', name: 'Entrance width',
    status: E.width >= 100 ? 'pass' : 'tight',
    value: `${r0(E.width)} ft clear, ${ASSUMED.navDepth} ft deep at low water`, need: '100 ft for two-way traffic, 75 ft one-way',
    plain: 'Two boats can pass in the entrance, even at low water. It opens along the shore, not straight out to sea, so waves do not run directly in.',
    eng: `The tops of the two breakwaters stand ${r0(E.gap)} ft apart, but the rock slopes out under water. A 75 ft gap would keep the basin calmer but make the only way in and out one-way.`,
    evidence: ['entrance-channel-ufc'],
  });
  add({
    id: 'fuel', where: 'fuel', group: 'Moving boats', name: 'Fuel away from food, near the way in',
    status: 'pass', value: `${r0(L.fuel.toTerrace)} ft from the terrace, ${r0(L.fuel.toEntrance)} ft from the entrance`, need: 'Near the entrance, clear of berths',
    plain: 'Fuel is at the far end from the restaurant and on the entrance side, so visiting boats can fill up without passing the piers.',
    eng: `Queue strip ${L.fuel.queueWidth} ft wide sits outside Pier D’s fairway by ${r0(L.fuel.x - L.fuel.width / 2 - L.fuel.queueWidth - L.fairways.at(-1).x1)} ft, so it uses none of it but has no margin either.`,
    evidence: ['fuel-near-entrance', 'pumpout-300-600'],
  });

  // ── Berths and docks ────────────────────────────────────────────
  const short = BANDS.filter((b) => b.width < GUIDE_WIDTH.power[b.id]);
  const extra = buildWider();
  add({
    id: 'widths', where: 'pierA', group: 'Berths and docks', name: 'Berth widths',
    status: short.length ? 'tight' : 'pass',
    value: short.map((b) => `${b.width} ft for boats ${b.id === 's30' ? 'to 30' : b.short} ft`).join(', '), need: short.map((b) => `${GUIDE_WIDTH.power[b.id]} ft`).join(' and ') + ' for motor boats',
    plain: 'The two smallest sizes are narrow for modern motor boats and only just right for sailing boats. The three larger sizes hold.',
    fix: `Give the small berths ${GUIDE_WIDTH.power.s30} and ${GUIDE_WIDTH.power.s35} ft if the local fleet is mostly motor boats. Those 130 berths are more than half the marina. Piers A and B get ${extra.A} and ${extra.B} ft longer.`,
    eng: BANDS.map((b) => `${b.short} ft: ${b.width} drawn, ${GUIDE_WIDTH.power[b.id]} power, ${GUIDE_WIDTH.sail[b.id]} sail`).join('; ') + '. Compared with California’s 2026 minimum widths at each band’s top length.',
    evidence: ['berth-width-california-power', 'berth-width-california-sail', 'berth-width-as3962', 'berth-width-corps-1993'],
  });
  const fx = flexLimit(L);
  add({
    id: 'flex', where: 'pierA', group: 'Berths and docks', name: 'Flex fingers',
    status: 'tight', value: `${fx.width} ft wide, boats to about ${r0(fx.longest)} ft`, need: 'No more than 3 ft past the finger end',
    plain: 'Take a flex finger out and two small berths become one wide one. Wide, not long: it suits a catamaran, not a bigger yacht.',
    fix: 'If longer berths are wanted later, put flex fingers on Pier B, where the fingers are longer.',
    eng: `Fairway rule alone allows ${r0(fx.byFairway)} ft; a 3 ft overhang limit allows ${fx.byOverhang} ft. One wide boat replaces two rents, so it has to pay for both.`,
    evidence: ['overhang-newport-beach'],
  });
  add({
    id: 'walks', where: 'dock', group: 'Berths and docks', name: 'Walk and finger widths',
    status: 'pass', value: `${DOCK.mainWalk} ft walks, 4–5 ft fingers, longest pier ${r0(pierLen(longestPier))} ft`, need: '8 ft walk from 300 to 700 ft long',
    plain: 'Walks and fingers are the right width for piers this long.',
    eng: 'Fire-hose connections need a 4 × 10 ft standing area that does not eat into the 8 ft walk, so each one needs a small bump-out.',
    evidence: ['main-walk-width-california', 'finger-width-california', 'standpipe-150-ft'],
  });
  add({
    id: 'deck', where: 'dock', group: 'Berths and docks', name: 'Deck height above water',
    status: 'pass', value: `${DOCK.deckMinIn}–${DOCK.deckMaxIn} in`, need: '14–24 in unloaded',
    plain: 'High enough to stay dry, low enough to step aboard. Small boats are easier to board from the lower end.',
    eng: 'Consider 18 in on Pier A and 24 in on Pier D: 24 in is a long step down into a low small boat.',
    evidence: ['deck-height-california', 'dock-freeboard-16-24'],
  });
  const g = gangway({ tideRange });
  const lim = gangwayTideLimit();
  add({
    id: 'gangway', where: 'dock', group: 'Berths and docks', name: 'Gangway slope at low water',
    status: g.ok ? (tideRange > lim - 1 ? 'tight' : 'pass') : 'change',
    value: `1 in ${r1(g.oneIn)} at a ${r1(tideRange)} ft tide`, need: '1 in 12 or gentler',
    plain: `An 80 ft gangway stays gentle enough for a wheelchair up to a tide of about ${r1(lim)} ft. Bigger tides need a longer gangway or a landing in between.`,
    eng: `Quay ${ASSUMED.quayAboveHighWater} ft above high water, deck 21 in above the water. US rules do not require more than 80 ft of gangway even when the slope is steeper.`,
    evidence: ['ada-gangway-1-12-80ft'],
  });

  // ── Safety and access ───────────────────────────────────────────
  const ext = L.piers.reduce((t, p) => t + Math.ceil(pierLen(p) / 75), 0);
  const hose = L.piers.reduce((t, p) => t + Math.ceil(pierLen(p) / 150), 0);
  add({
    id: 'fire', where: 'dock', group: 'Safety and access', name: 'Fire points along the piers',
    status: 'change', value: 'Fire points at pier gates only', need: 'Every 75 ft, hose connection every 150 ft',
    plain: `A fire point at the gate is no use if you are ${r0(pierLen(longestPier))} ft down the pier. Put them all the way along. The 3D marina shows them that way.`,
    fix: `About ${ext} extinguisher points and ${hose} hose connections across the four piers.`,
    eng: 'Extinguisher spacing from US military criteria for recreational marinas; hose-connection distance from the International Fire Code. Local code decides.',
    evidence: ['extinguisher-75-ft', 'standpipe-150-ft'],
  });
  add({
    id: 'escape', where: 'dock', group: 'Safety and access', name: 'A second way off each pier',
    status: 'change', value: 'One way off, at the gate', need: 'A way out that a fire near the gate cannot block',
    plain: 'If a boat near the gate burns, people further out are cut off. A 2020 dock fire killed eight people that way.',
    fix: 'Boarding ladders and life rings along every pier, as the 3D marina shows, and a rescue-boat plan. Price a link between pier ends as an option.',
    eng: 'Ladders also shorten time in the water for anyone who falls in, where shore-power leakage is an added risk.',
    evidence: ['ntsb-dock-fire-trapped', 'gfpe-30-100-ma'],
  });
  add({
    id: 'accessible', where: 'guest', group: 'Safety and access', name: 'Accessible berths',
    status: 'change', value: 'None named', need: '5 for 240 berths, 4 for Phase 1',
    plain: 'The concept does not name any berths for disabled boaters. Name five now, while it costs nothing.',
    fix: 'Four at the shore end of Pier B, by the clubhouse, in Phase 1. One on Pier D in Phase 2.',
    eng: 'US rule used as the yardstick. Accessible fingers want 5 ft of width; the drawn ones on Pier B are 4 ft.',
    evidence: ['ada-accessible-slips-5', 'finger-width-california'],
  });

  // ── On land ─────────────────────────────────────────────────────
  add({
    id: 'forklift', where: 'stack', group: 'On land', name: 'Forklift kept away from people',
    status: L.land.lane.x0 >= L.land.promenade.x1 ? 'tight' : 'change', value: 'Clear of the promenade, one crossing for fuel', need: 'Separate routes',
    plain: 'Dry stack sits behind the parking, but its boats still have to reach the water. A straight lane at the working end gets them there without crossing the promenade. Anyone walking to the fuel dock does cross it.',
    fix: 'A gate and a warning light where the fuel dock path crosses the lane, closed while the forklift runs.',
    eng: `Lane starts ${r0(L.land.lane.x0 - L.land.promenade.x1)} ft east of the end of the promenade. The concept had not said how the forklift gets to the water.`,
    evidence: [],
  });
  const staff = 10;
  const carNeed = 0.6 * HEADLINE.inWater + 0.2 * HEADLINE.dryStack + 0.5 * staff;
  add({
    id: 'parking', where: 'parking', group: 'On land', name: 'Parking count',
    status: 'tight', value: `${HEADLINE.carSpaces} spaces`, need: `${r0(carNeed)} for boats and staff`,
    plain: `Boats and staff need about ${r0(carNeed)} spaces, which leaves ${r0(HEADLINE.carSpaces - carNeed)} for ${HEADLINE.seatsInside + HEADLINE.seatsTerrace} restaurant seats, the shop and events. Fine on a weekday. Watch summer Saturdays.`,
    eng: 'Rule used: 0.6 per wet berth, 0.2 per dry-stack berth, 0.5 per marina employee.',
    evidence: ['parking-california-0-60', 'parking-nsw-wet-dry'],
  });
  const acres = L.basinArea / 43560;
  const spread = { w: L.fairways.at(-1).x1 - L.fairways[0].x0, h: L.pierEnd };
  add({
    id: 'water', where: 'entrance', group: 'On land', name: 'Water used per boat',
    status: 'tight', value: `${r1(acres)} acres, ${r1(HEADLINE.inWater / acres)} boats an acre`, need: 'About 7 to 8 acres for the berths alone',
    plain: 'The breakwater wraps about twice the water the berths need. Some is turning room. Some is a chance to save on the dearest thing in the plan.',
    eng: `Piers and fairways fill a ${r0(spread.w)} × ${r0(spread.h)} ft block, ${r1((spread.w * spread.h) / 43560)} acres. The curve encloses the rest.`,
    evidence: ['berths-per-acre-california'],
  });

  // ── Phases ──────────────────────────────────────────────────────
  add({
    id: 'phase1', where: 'whole', group: 'Phases', name: 'Phase 1 works alone',
    status: 'tight', value: '140 berths with every essential service', need: '150 to 200 berths for a marina to pay its way',
    plain: 'Phase 1 has everything it needs to open. It also carries the whole breakwater on 140 boats, which is under the size one feasibility study calls the minimum.',
    eng: 'Phase 1 holds breakwater, entrance, Piers A and B, clubhouse, shop, 150 cars, fuel and pump-out. Piers C and D join at the quay and touch nothing already built.',
    evidence: ['minimum-scale-alexandria-2017'],
  });

  // ── Only a site can say ─────────────────────────────────────────
  add({
    id: 'waves', where: 'entrance', group: 'Only a site can say', name: 'Calm enough to sleep aboard',
    status: 'site', proof: 'assumed', value: 'No wave data', need: 'Under 1 ft bow-on, under 6 in side-on, in a yearly storm',
    plain: 'Boats lie side-on to anything that comes over or through the breakwater from the sea, and side-on is when boats roll. That halves the wave they can accept.',
    eng: 'Piers run straight out from shore, so berthed boats lie parallel to it. Waves through the entrance arrive bow-on; waves passing the main arm arrive on the beam.',
    evidence: ['wave-good-climate-table', 'floating-breakwater-4ft-4s', 'floating-vs-rubble-alaska'],
  });
  add({
    id: 'flushing', where: 'entrance', group: 'Only a site can say', name: 'Clean water behind one entrance',
    status: 'site', proof: 'assumed', value: 'Compact basin, one opening', need: '70 to 90% of the water changed each day',
    plain: 'One entrance is easier to run, but on a coast with little tide the water inside can go stale. A second small opening, too small for boats, may be needed.',
    eng: `Basin shape is about ${r1((spread.w + 100) / (L.bounds.z1 - 100))} to 1, inside the preferred 0.5 to 2. Flushing depends on tide range and needs a water model.`,
    evidence: ['basin-aspect-ratio', 'flushing-70-90-percent', 'single-entrance-flushing'],
  });
  add({
    id: 'piles', where: 'dock', group: 'Only a site can say', name: 'Pile height for storm surge',
    status: 'site', proof: 'assumed', value: 'Not stated', need: 'At least 4 ft above the deck at design high water',
    plain: 'In a big surge, floating docks lift off short piles and sail away with the boats. Tall piles are cheap insurance.',
    eng: 'Set the cut-off from the design surge, not from the tide range.',
    evidence: ['guide-pile-cutoff', 'tall-piles-survive-surge'],
  });
  return out;
}

function buildWider() {
  // Extra pier length if the two small bands go to the powerboat width
  const dA = Math.ceil(60 / 2) * (GUIDE_WIDTH.power.s30 - BAND.s30.width) + Math.ceil(9 / 2) * (GUIDE_WIDTH.power.s35 - BAND.s35.width);
  const dB = Math.ceil(61 / 2) * (GUIDE_WIDTH.power.s35 - BAND.s35.width);
  return { A: r0(dA), B: r0(dB) };
}

export const tally = (checks) => Object.keys(STATUS).map((k) => ({ key: k, ...STATUS[k], n: checks.filter((c) => c.status === k).length }));
