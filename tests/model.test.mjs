// The drawing, the calculator and the checks must keep agreeing with docs/.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, HEADLINE, PIER_PROGRAMME, PHASES } from '../site/js/model/reference.js';
import { LAYOUT, buildLayout, bandCounts, turningRoom } from '../site/js/model/layout.js';
import { calculate, withLoan, berthYield, sensitivity, filledFor, rentFor } from '../site/js/model/finance.js';
import { runChecks, gangway, gangwayTideLimit, flexLimit, STATUS } from '../site/js/model/checks.js';
import { estimate, verdict, phaseOne, RESTAURANT_RENT } from '../site/js/model/sizer.js';
import { EV } from '../site/js/model/evidence.js';
import { STATIONS } from '../site/js/model/stations.js';
import { makeWalk } from '../site/js/model/walk.js';
import { inPolygon } from '../site/js/model/measure.js';

const L = buildLayout();
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('the drawn marina holds exactly the boats in the concept', () => {
  assert.equal(L.berths.length, HEADLINE.inWater);
  assert.deepEqual(bandCounts(L.berths).map((b) => b.n), [60, 70, 55, 35, 20]);
  assert.equal(L.berths.filter((b) => b.phase === 1).length, 140);
  assert.equal(L.berths.filter((b) => b.guest).length, HEADLINE.guestSpaces);
  assert.equal(L.piers.flatMap((p) => p.fingers).filter((f) => f.flex).length, HEADLINE.flexFingers);
  assert.equal(L.land.parking.rows.reduce((t, r) => t + r.n, 0), HEADLINE.carSpaces);
  assert.equal(L.land.parking.rows.filter((r) => r.phase === 1).reduce((t, r) => t + r.n, 0), 150);
  assert.equal(PHASES.reduce((t, p) => t + p.berths, 0), HEADLINE.inWater);
  assert.equal(BANDS.reduce((t, b) => t + b.count, 0), HEADLINE.inWater);
});

test('the largest boats sit on Pier D and the end ties', () => {
  for (const b of L.berths.filter((q) => q.band === 's60')) assert.ok(b.pier === 'D' || b.tie, b.id);
  assert.equal(Object.values(PIER_PROGRAMME).reduce((t, p) => t + p.tie, 0), 4);
});

test('berth names are unique and berths do not overlap', () => {
  assert.equal(new Set(L.berths.map((b) => b.id)).size, L.berths.length);
  for (const p of L.piers) for (const side of ['W', 'E']) {
    const row = L.berths.filter((b) => b.pier === p.id && b.side === side).sort((a, b) => a.z - b.z);
    for (let i = 1; i < row.length; i++) assert.ok(row[i].z - row[i].width / 2 >= row[i - 1].z + row[i - 1].width / 2 - 1e-6, `${row[i - 1].id} and ${row[i].id}`);
  }
});

test('every berth lies in sheltered water', () => {
  for (const b of L.berths) assert.ok(inPolygon(L.basin, b.x, b.z), b.id);
});

test('calculator reproduces the pitch outputs exactly', () => {
  const c = calculate();
  assert.equal(c.boatRent, 2080800);
  assert.equal(c.income, 2980800);
  assert.equal(Math.round(c.running), 1132704);
  assert.equal(Math.round(c.net), 1848096);
  assert.equal((c.returnOnBuild * 100).toFixed(1), '8.4');
  assert.equal(c.payback.toFixed(1), '11.9');
  assert.equal(Math.round(c.buildPerSpace), 91667);
  assert.equal((calculate({ filled: 0.6 }).returnOnBuild * 100).toFixed(1), '6.7');
});

test('loan, break-even and inverse formulas agree with the calculator', () => {
  const base = calculate();
  const l = withLoan(base);
  near(withLoan(calculate({ filled: l.breakEvenFilled })).cash, 0, 1);
  near(calculate({ filled: filledFor(0.05) }).returnOnBuild, 0.05, 1e-9);
  near(calculate({ rent: rentFor(0.1) }).returnOnBuild, 0.1, 1e-9);
  assert.equal(sensitivity().rows.length, 5);
});

test('berth yields add back up to the average rent', () => {
  const y = berthYield();
  near(y.reduce((t, b) => t + b.monthly * b.count, 0) / 240, 850, 1e-6);
  assert.ok(y[0].perSqFtYear > y[4].perSqFtYear, 'small berths earn more per square foot of water');
  assert.ok(y[4].perPierFoot > y[0].perPierFoot, 'large berths earn more per foot of pier');
});

test('gangway and flex-finger limits', () => {
  assert.ok(gangway({ tideRange: 4 }).ok);
  assert.ok(!gangway({ tideRange: 6 }).ok);
  near(gangway({ tideRange: gangwayTideLimit() }).oneIn, 12, 0.01);
  assert.deepEqual([flexLimit(L).width, flexLimit(L).longest], [28, 33]);
});

test('two boats fit through the entrance and the biggest can turn, at low water', () => {
  assert.ok(L.breakwater.entrance.width >= 100, `entrance ${L.breakwater.entrance.width}`);
  for (const t of turningRoom(L)) assert.ok(t.width >= 135, `Pier ${t.pier}: ${t.width}`);
});

test('the estimate prices what is drawn, and every price has a source or says it has none', () => {
  const { open, mild, calm, tenant } = verdict().by;
  assert.ok(open.low.build > mild.low.build && mild.low.build > calm.low.build && calm.low.build > tenant.low.build);
  const rock = estimate().lines.find((l) => l.id === 'breakwater');
  assert.ok(rock.low >= 6000 * L.breakwater.length - 1, 'the open coast is priced as rock');
  assert.equal(tenant.other, 900000 - RESTAURANT_RENT);
  assert.equal(phaseOne().leanOther, 405000 - RESTAURANT_RENT);
  for (const o of [{}, { light: true }]) for (const l of estimate(o).lines) {
    for (const id of l.evidence) assert.ok(EV[id], `${l.id} → ${id}`);
    assert.ok(l.evidence.length || /allowance/i.test(l.basis), l.id);
  }
});

test('Phase 1 is not drawn with anything Phase 2 pays for', () => {
  const priced = new Set(estimate({ phase: 1 }).lines.map((l) => l.id));
  assert.ok(!priced.has('yard') && L.land.yard.phase === 2);
  assert.ok(!priced.has('stack') && L.land.stack.phase === 2);
});

test('every check is complete and points at a real place', () => {
  const checks = runChecks();
  const ids = new Set(STATIONS.map((s) => s.id));
  for (const c of checks) {
    assert.ok(STATUS[c.status], c.id);
    assert.ok(ids.has(c.where), `${c.id} → ${c.where}`);
    assert.ok(c.plain && c.value && c.need, c.id);
  }
  const known = new Set(checks.map((c) => c.id));
  for (const s of STATIONS) for (const id of s.checks) assert.ok(known.has(id), `${s.id} → ${id}`);
  assert.equal(checks.find((c) => c.id === 'turning').status, 'pass');
});

test('a visitor can walk from the quay to the end of every pier, at any tide', () => {
  const w = makeWalk(L);
  for (const waterY of [-4, -1.5, 0]) for (const p of L.piers) {
    let last = w.floorAt(p.x, -4, waterY);
    assert.ok(last, `quay at ${p.id}`);
    for (let z = -3; z <= p.z1 + 6; z += 1) {
      const f = w.floorAt(p.x, z, waterY);
      assert.ok(f, `gap on ${p.id} at z=${z}`);
      assert.ok(Math.abs(f.y - last.y) < 0.7, `step on ${p.id} at z=${z}: ${last.y} to ${f.y}`);
      last = f;
    }
  }
  assert.equal(w.floorAt(L.land.clubhouse.cx, L.land.clubhouse.cz, 0), null);
});

test('the written docs still match the model', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/build-docs.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});

test('the breakwater can be walked end to end, without stepping into the sea', () => {
  const walk = makeWalk(LAYOUT);
  for (const arm of walk.arms) {
    let last = null;
    for (const p of arm.pts) {
      if (p.s < 4 || p.s > arm.length - 12) continue;
      const f = walk.floorAt(p.x, p.z, -2);
      assert.ok(f, `${arm.name} has no floor at ${Math.round(p.s)} ft`);
      if (last !== null) assert.ok(Math.abs(f.y - last) < 1.4, `${arm.name} jumps at ${Math.round(p.s)} ft`);
      last = f.y;
      const off = LAYOUT.breakwater.half;
      if (p.z > 30) for (const s of [-1, 1]) assert.equal(walk.floorAt(p.x + p.nx * off * s, p.z + p.nz * off * s, -2), null);
    }
    assert.equal(last, LAYOUT.breakwater.crest);
  }
});

test('nothing drawn on land sits on top of anything else', () => {
  const { clubhouse, shop, lawn, parking, stack, yard, cabins, road } = LAYOUT.land;
  const main = { x0: road.main.x - road.main.w / 2, x1: road.main.x + road.main.w / 2, z0: road.main.z0, z1: road.main.z1 };
  const all = Object.entries({ clubhouse, shop, lawn, parking, stack, yard, main, ...Object.fromEntries(cabins.map((c, i) => [`cabin ${i + 1}`, c])) });
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const [a, b] = [all[i][1], all[j][1]];
    assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, `${all[i][0]} overlaps ${all[j][0]}`);
  }
});
