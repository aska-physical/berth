// The places worth stopping at, in the order a visitor walks them. Used by the
// 3D view (markers, tour, panels) and by the plan drawing on the research page.
// `plain` is for everyone. `eng` appears in engineering view.

import { LAYOUT } from './layout.js';
import { HEADLINE } from './reference.js';

const L = LAYOUT;
const pier = Object.fromEntries(L.piers.map((p) => [p.id, p]));
const E = L.breakwater.entrance.mid;
const land = L.land;

export const STATIONS = [
  {
    id: 'entrance', name: 'Entrance and breakwater', short: 'Entrance', water: true, proof: 'assumed', zone: true,
    anchor: { x: L.breakwater.entrance.b.x, y: 34, z: L.breakwater.entrance.b.z },
    view: { pos: [E.x + 330, 74, E.z + 210], target: [E.x - 130, 0, E.z - 110] },
    plain: 'One way in and out. That makes it easy to light, sign and watch. The curved breakwater takes the force out of the waves, and the gap opens along the shore so the sea does not run straight in.',
    eng: ['The breakwater is the largest single cost and the least known. Its length and height come from wave and depth data nobody has yet.', 'Lights drawn red to port and green to starboard coming in from sea (IALA region A). Region B countries, the Americas included, swap them.'],
    facts: [['Clear width', `${Math.round(L.breakwater.entrance.width)} ft`], ['Breakwater', `${Math.round(L.breakwater.length).toLocaleString('en-US')} ft long`]],
    checks: ['entrance', 'turning', 'waves', 'flushing'], act: { kind: 'storm', label: 'Send a storm', off: 'Calm the sea', note: 'Watch the waves outside, then look inside.' }, link: 'plan',
  },
  {
    id: 'pierD', name: 'Pier D, the big boats', short: 'Pier D', pier: 'D', water: true, proof: 'calculated', zone: true,
    anchor: { x: pier.D.x, y: 26, z: pier.D.z0 + (pier.D.z1 - pier.D.z0) * 0.72 },
    view: { pos: [pier.D.x + 260, 62, pier.D.z1 - 60], target: [pier.D.x - 20, 0, pier.D.z0 + 300] },
    plain: 'The largest boats sit nearest the entrance, so they turn once and they are in. They pay the most each. They also use the most water, because long boats need wide lanes.',
    eng: ['Priced by length, a 51 ft+ berth earns the most per foot of pier and the least per square foot of water. Which one is scarce at a real site decides how long this pier should be.'],
    facts: [['Berths', '52'], ['Boats', '41 ft and over'], ['Lane beside it', `${L.fairways.at(-1).width} ft`]],
    checks: ['fairways'], act: { kind: 'lens', lens: 'yield', label: 'Show what each berth earns', off: 'Hide earnings', note: 'Colour shows rent for each square foot of water used.' }, link: 'mix',
  },
  {
    id: 'pierA', name: 'Pier A and the flex fingers', short: 'Pier A', pier: 'A', water: true, proof: 'calculated', zone: true,
    anchor: { x: pier.A.x, y: 24, z: pier.A.z0 + (pier.A.z1 - pier.A.z0) * 0.34 },
    view: { pos: [pier.A.x + 150, 58, pier.A.z0 + 130], target: [pier.A.x - 6, 0, pier.A.z0 + 220] },
    plain: 'Small boats live here. Twenty of the fingers unbolt. Take one out and two small berths become one wide one, so the marina can follow the local fleet without rebuilding a pier.',
    eng: ['With a finger out, the space is 28 ft wide but still 30 ft long. Our check says that suits a catamaran to about 33 ft. It does not make a berth for a longer yacht.'],
    facts: [['Berths', '70'], ['Flex fingers', `${HEADLINE.flexFingers}`], ['Boats', 'Mostly up to 30 ft']],
    checks: ['flex', 'widths'], act: { kind: 'fingers', label: 'Pull the flex fingers', off: 'Put them back', note: 'Twenty fingers out. Forty small berths become twenty wide ones.' }, link: 'mix',
  },
  {
    id: 'dock', name: 'How the dock works', short: 'The dock', water: true, proof: 'assumed', zone: false,
    anchor: { x: pier.B.x, y: 15, z: 46 },
    view: { pos: [pier.B.x + 66, 20, 34], target: [pier.B.x - 4, -1, 66] },
    plain: 'The dock floats. When the tide rises, the dock and the boats rise together, so stepping aboard always feels the same. The gangway hinges at the quay and changes angle. Piles hold it in place sideways and carry no weight. The life rings, ladders and fire points along the piers are our proposal. The concept has them at the gates only.',
    eng: ['Power, water and data run in a covered trench along the walk, with a metered pedestal at each berth.', 'Fire points only at the gates are not enough. They should run every 75 ft along each pier.'],
    facts: [['Main walk', '8 ft wide'], ['Fingers', '4–5 ft wide'], ['Deck', '18–24 in above water']],
    checks: ['gangway', 'deck', 'walks', 'fire', 'escape', 'piles'], act: { kind: 'lens', lens: 'services', label: 'See inside the trench', off: 'Close the trench', note: 'Yellow is power, blue is water, pink is data.' }, link: 'dock',
  },
  {
    id: 'guest', name: 'Pier B and the guest berths', short: 'Pier B', pier: 'B', water: true, proof: 'calculated', zone: true,
    anchor: { x: pier.B.x, y: 22, z: 168 },
    view: { pos: [pier.B.x + 128, 40, 236], target: [pier.B.x, 0, 120] },
    plain: 'Twelve berths for visitors, closest to the restaurant. Guests arrive by boat, eat, buy fuel and tell their friends. Book and pay by phone before you arrive.',
    eng: ['The guest berths are counted inside the 240. The concept did not say, and 240 + 80 = 320 only works if they are.', 'Four accessible berths belong here, next to the clubhouse.', 'How the pier gate opens for a guest is still to confirm.'],
    facts: [['Berths', `70, ${HEADLINE.guestSpaces} for guests`], ['Opens in', 'Phase 1']],
    checks: ['accessible'], act: { kind: 'helm', label: 'Bring a boat in', note: 'Take the wheel from the sea to a guest berth.' }, link: 'mix',
  },
  {
    id: 'clubhouse', name: 'Clubhouse and restaurant', short: 'Clubhouse', water: false, proof: 'assumed', zone: true,
    anchor: { x: land.clubhouse.cx, y: 50, z: land.clubhouse.cz },
    view: { pos: [land.clubhouse.cx + 118, 40, 78], target: [land.clubhouse.cx - 6, 12, land.clubhouse.cz + 10] },
    plain: 'The middle of everything, so every walk goes past the people paying rent. Restaurant, shop, office, showers and laundry share one set of walls and one roof. The restaurant is leased, so the tenant carries the staff.',
    eng: ['12,000 sq ft clubhouse and restaurant, 2,500 sq ft shop. Rent plus a share of sales.', 'Who pays to build and fit out the restaurant is open, and it moves the build cost by millions.'],
    facts: [['Seats', `${HEADLINE.seatsInside} inside, ${HEADLINE.seatsTerrace} outside`], ['Building', '12,000 sq ft'], ['Shop', '2,500 sq ft']],
    checks: ['parking'], act: { kind: 'hour', hour: 21.2, label: 'See it at night', off: 'Back to evening', note: '' }, link: 'land',
  },
  {
    id: 'parking', name: 'Parking', short: 'Parking', water: false, proof: 'calculated', zone: true,
    anchor: { x: land.parking.cx, y: 22, z: land.parking.cz },
    view: { pos: [land.parking.x1 + 90, 120, land.parking.z1 + 60], target: [land.parking.cx, 0, land.parking.cz] },
    plain: 'Cars go behind the clubhouse, so the water’s edge belongs to people on foot. Berth holders get permits, visitors pay, and electric cars charge for a fee.',
    eng: ['Phase 1 opens 150 spaces, Phase 2 adds 75.', 'Boats and staff take about 165. The other 60 have to serve the restaurant.'],
    facts: [['Spaces', `${HEADLINE.carSpaces}`], ['Rule used', '0.6 a berth, 0.2 a dry-stack boat']],
    checks: ['parking'], act: null, link: 'land',
  },
  {
    id: 'stack', name: 'Dry stack', short: 'Dry stack', water: false, proof: 'calculated', zone: true,
    anchor: { x: land.stack.cx, y: 58, z: land.stack.cz },
    view: { pos: [land.lane.x1 + 110, 70, land.stack.z1 + 150], target: [land.stack.cx + 20, 14, land.stack.cz] },
    plain: 'Eighty boats on racks. Phone ahead and a forklift puts yours in the water. It costs less per boat than a berth, the hull stays clean, and it earns from land that cannot hold water.',
    eng: ['The concept did not say how a boat gets from here to the sea. This layout gives the forklift its own lane that never crosses the promenade.', 'Surveys show dry stack filling less than wet berths. The simple calculator does not allow for that.'],
    facts: [['Boats', `${HEADLINE.dryStack}`], ['Opens in', 'Phase 2']],
    checks: ['forklift'], act: { kind: 'launch', label: 'Phone for your boat', note: 'The forklift fetches it.' }, link: 'land',
  },
  {
    id: 'yard', name: 'Service yard', short: 'Service yard', water: false, proof: 'assumed', zone: true,
    anchor: { x: land.yard.cx, y: 34, z: land.yard.cz },
    view: { pos: [land.yard.x1 + 90, 74, 90], target: [land.yard.cx, 4, land.yard.cz] },
    plain: 'The dirty work stays in one place. Boats are lifted out, washed and repaired here. The wash pad drains to an oil trap, never to the sea. Trades rent the repair bays.',
    eng: ['Boat lift, wash pad with oil trap, four repair bays on lease. All of it is built and priced in Phase 2.'],
    facts: [['Repair bays', '4, leased to trades'], ['Opens in', 'Phase 2']],
    checks: [], act: null, link: 'land',
  },
  {
    id: 'fuel', name: 'Fuel and pump-out', short: 'Fuel', water: true, proof: 'calculated', zone: true,
    anchor: { x: L.fuel.x, y: 26, z: (L.fuel.z0 + L.fuel.z1) / 2 },
    view: { pos: [L.fuel.x - 130, 46, L.fuel.z1 + 90], target: [L.fuel.x, 2, L.fuel.z0 + 60] },
    plain: 'As far from the restaurant as it can be and close to the way in. Boats waiting for fuel have their own strip of water, so they never block a lane. Pump-out sits beside it to keep the basin clean.',
    eng: ['One pump-out station serves 300 to 600 boats in US guidance, so one covers this marina.'],
    facts: [['From the terrace', `${Math.round(L.fuel.toTerrace)} ft`]],
    checks: ['fuel'], act: null, link: 'plan',
  },
  {
    id: 'whole', name: 'The whole marina', short: 'Overview', water: false, proof: 'assumed', zone: false, marker: false,
    anchor: { x: 380, y: 60, z: 260 },
    view: { pos: [1120, 420, 980], target: [380, -20, 210] },
    plain: 'One basin, four piers, and nothing built until the part before it has proved itself. Phase 1 is a complete marina. Phase 2 adds to it. Phase 3 waits for proof.',
    eng: ['240 in the water, 80 in dry stack, 225 cars. Phase 3 is outside those counts and outside the calculator.'],
    facts: [['Boats', '320'], ['Phases', '3']],
    checks: ['phase1', 'water'], act: { kind: 'phase', label: 'Build it phase by phase', note: '' }, link: 'phases',
  },
];
export const STATION = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
