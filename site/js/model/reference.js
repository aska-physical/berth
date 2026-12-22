// The reference design, in one place. Every number here comes from docs/, or is
// marked as an assumption this model had to add so the design could be drawn.
// Units: feet, unless a name says otherwise.

export const HEADLINE = {
  inWater: 240,
  dryStack: 80,
  totalBoats: 320,
  carSpaces: 225,
  guestSpaces: 12,
  flexFingers: 20,
  seatsInside: 140,
  seatsTerrace: 80,
  phases: 3,
};

// Boat-size mix, docs/concept.md. `slip` is the finger length used to draw the
// berth. The top band has no upper limit in the docs, so a 60 ft design boat is
// assumed: a fairway cannot be sized against "and over".
export const BANDS = [
  { id: 's30', label: 'Up to 30 ft', short: '≤30', count: 60, width: 12, slip: 30, finger: 4 },
  { id: 's35', label: '31–35 ft', short: '31–35', count: 70, width: 14, slip: 35, finger: 4 },
  { id: 's40', label: '36–40 ft', short: '36–40', count: 55, width: 16, slip: 40, finger: 4 },
  { id: 's50', label: '41–50 ft', short: '41–50', count: 35, width: 18, slip: 50, finger: 5 },
  { id: 's60', label: '51 ft and over', short: '51+', count: 20, width: 22, slip: 60, finger: 5 },
];
export const BAND = Object.fromEntries(BANDS.map((b) => [b.id, b]));

// How the mix is shared between the four piers. The docs fix the totals (240,
// and 140 on A and B in Phase 1), and that the largest boats sit on Pier D and
// the end ties. This split is the one that satisfies all of those at once.
// `tie` is the end-tie berth on the T-head, taken from the 51 ft+ band.
export const PIER_PROGRAMME = {
  A: { phase: 1, s30: 60, s35: 9, s40: 0, s50: 0, s60: 0, tie: 1 },
  B: { phase: 1, s30: 0, s35: 61, s40: 8, s50: 0, s60: 0, tie: 1 },
  C: { phase: 2, s30: 0, s35: 0, s40: 47, s50: 0, s60: 0, tie: 1 },
  D: { phase: 2, s30: 0, s35: 0, s40: 0, s50: 35, s60: 16, tie: 1 },
};

export const DOCK = {
  mainWalk: 8,
  deckAboveWater: 21 / 12, // middle of the 18–24 in range
  deckMinIn: 18,
  deckMaxIn: 24,
  tHead: 10,
  tHeadLength: 66,
};

// Assumptions the docs leave open. Shown on the site as "assumed".
export const ASSUMED = {
  designBoatMax: 60, // longest boat, ft
  fairwayFactor: 1.5, // docs/concept.md starting rule
  turningFactor: 2.25, // clear water beyond the T-heads, × longest boat
  gangwayLength: 80,
  quayAboveHighWater: 4,
  tideRange: 4,
  basinDepth: 10, // below low water
  breakwaterCrest: 8, // above high water
  breakwaterCrestWidth: 14,
  breakwaterSlope: 1.5, // run per rise
  carsPerBoat: 0.6,
};

// docs/investor-pitch.md, "Calculator, test figures"
export const CALC_DEFAULTS = {
  spaces: 240,
  filled: 0.85,
  rent: 850,
  other: 900000,
  costShare: 0.38,
  build: 22000000,
};
export const CALC_RANGES = {
  spaces: { min: 80, max: 400, step: 5 },
  filled: { min: 0.4, max: 1, step: 0.01 },
  rent: { min: 200, max: 2000, step: 10 },
  other: { min: 0, max: 2000000, step: 25000 },
  costShare: { min: 0.2, max: 0.7, step: 0.01 },
  build: { min: 5000000, max: 80000000, step: 500000 },
};

export const PHASES = [
  {
    id: 1,
    name: 'Open the doors',
    berths: 140,
    dryStack: 0,
    cars: 150,
    adds: ['Breakwater and entrance', 'Piers A and B', 'Clubhouse, restaurant and shop', '150 car spaces', 'Fuel and pump-out', 'Gates, lights and cameras'],
    line: 'A complete, working marina from day one, not half of one.',
  },
  {
    id: 2,
    name: 'Grow income',
    berths: 100,
    dryStack: 80,
    cars: 75,
    adds: ['Piers C and D', 'Dry stack for 80', '75 more car spaces', 'Service bays', 'Events lawn'],
    line: 'Bolts on to Phase 1 without rebuilding it.',
  },
  {
    id: 3,
    name: 'Only if proved',
    berths: 0,
    dryStack: 0,
    cars: 0,
    adds: ['12 cabins or rooms', 'A bigger terrace', 'Boat club and training', 'More electric car and boat charging'],
    line: 'Outside the headline counts and outside the calculator.',
  },
];

export const TEAM = [
  { role: 'Manager', count: '1', jobs: 'Money, tenants, safety, permits, investor reporting' },
  { role: 'Office and bookings', count: '1', jobs: 'Berth bookings, payments, guest boats, owner questions' },
  { role: 'Maintenance', count: '2', jobs: 'Docks, utilities, grounds, small repairs, meter reading' },
  { role: 'Seasonal dock hands', count: '4–6', jobs: 'Busy-season berthing help, fuel, pump-out, cleaning, events' },
];

// The proof ladder, docs/research-questions.md
export const PROOF = {
  assumed: { rung: 1, label: 'Assumed', note: 'Test figures, reference dimensions, starting rules' },
  calculated: { rung: 2, label: 'Calculated', note: 'Model outputs with stated inputs' },
  site: { rung: 3, label: 'Site-proved', note: 'Survey, wave and depth data, local demand evidence' },
  signed: { rung: 4, label: 'Signed off', note: 'Licensed engineering, environmental consent, permits' },
};
