// The working parts of the marina: breakwater and entrance marks, fuel and
// pump-out, dry stack, forklift, service yard. This file wires them together;
// each part lives in its own works-*.js file and reads its position from
// ctx.layout.
//
// Beyond the usual apply/update, the returned object offers:
//   launchState() -> { running, progress 0–1, stage }  the dry-stack launch
//   focus()       -> THREE.Vector3                     where to look during it
//   solids        [[x0, z0, x1, z1, phase], ...]       what a walker cannot pass through

import { Parts, worksMaterial } from './works-kit.js';
import { createFlashes } from './works-flash.js';
import { buildBreakwater, buildEntrance } from './works-breakwater.js';
import { buildFuel } from './works-fuel.js';
import { buildStack } from './works-stack.js';
import { buildForklift } from './works-forklift.js';
import { buildYard } from './works-yard.js';

export async function create(ctx) {
  // One material and one merged mesh per parent keeps the whole module cheap.
  ctx = { ...ctx, worksMat: worksMaterial(ctx) };
  Parts.simple = !ctx.high;
  const land1 = new Parts(), land2 = new Parts(), float1 = new Parts(), float2 = new Parts();
  const flashes = createFlashes(ctx);

  const stones = buildBreakwater(ctx, land1);
  const entrance = buildEntrance(ctx, land1, flashes);
  const fuel = buildFuel(ctx, float1, land1);
  const stack = buildStack(ctx, land2);
  const forklift = buildForklift(ctx, stack, flashes, float2, land2);
  const yard = buildYard(ctx, land1, land2, stack.floor);
  const { gate } = ctx.layout.fuel;

  ctx.land[1].add(land1.mesh(ctx.worksMat, { name: 'works-land-1' }));
  ctx.land[2].add(land2.mesh(ctx.worksMat, { name: 'works-land-2' }));
  ctx.float[1].add(float1.mesh(ctx.worksMat, { name: 'works-float-1' }));
  ctx.float[2].add(float2.mesh(ctx.worksMat, { name: 'works-float-2' }));
  flashes.build(ctx.scene);

  return {
    apply(state) { forklift.apply(state); },
    update(dt, t) {
      stones.update();
      entrance.update(dt, t);
      fuel.update(dt, t);
      forklift.update(dt, t);
      flashes.update(t);
    },
    launchState: forklift.launchState,
    focus: forklift.focus,
    solids: [
      ...yard.solids,
      forklift.parked, // the truck, where it waits
      ...[-1, 1].map((s) => [gate.x + s * 3.3 - 0.3, -3, gate.x + s * 3.3 + 0.3, -2.2, 1]),
    ],
  };
}
