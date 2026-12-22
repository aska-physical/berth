# The Berth website

Three pages, no build step. Open them through any static server:

    npm start        # http://localhost:4173

| Page | What it is |
|---|---|
| `index.html` | Landing page. Flies the marina as you scroll. |
| `simulation.html` | The marina in 3D: walk it, fly it, bring a boat in, run the research on it. |
| `research.html` | The idea, plan, specs, proposal, calculator, layout check, evidence, downloads. |

## One source for every number

    docs/*.md  →  js/model/reference.js  →  js/model/layout.js  →  3D scene
                                                               →  plan drawing
                                                               →  sizer and layout checker

| Folder | Holds |
|---|---|
| `js/model/` | The numbers: layout, checks, sizer, finance, evidence |
| `js/scene/` | The 3D marina, shared by the simulation and the landing page |
| `js/sim/` | Ways to move, the panels, the map, sound |
| `js/landing/` | The flight that follows the scroll |
| `js/research/` | The plan, the drawings, the calculator, the evidence list |
| `js/shared/` | Header, tooltips and small helpers |

`js/model/` has no rendering in it and runs in Node, so the numbers are tested
in `tests/`. If a number changes in `docs/`, change it in `reference.js`, run
`npm test`, and every drawing follows.

## The scene

`js/scene/world.js` owns the renderer, clock and state. Each part of the marina
is a module with the same shape:

    export async function create(ctx) {
      // build meshes from ctx.layout and add them to ctx.land[p] or ctx.float[p]
      return {
        apply(state, prev) {},      // state changed (phase, lens, …). prev is null the first time
        update(dt, t) {},           // every frame; read eased values from ctx.live
        beforeRender(r, s, c) {},   // optional
      };
    }

| Module | Holds |
|---|---|
| `sky.js` | Sky, sun, moon, stars, clouds, fog, all real lights, reflections environment |
| `water.js` | The sea |
| `docks.js` | Piers, fingers, piles, gangways, gates, pedestals, trench |
| `boats.js` | Every boat, on the water and moving through it |
| `works.js` | Breakwater, entrance marks, fuel dock, dry stack, forklift, service yard |
| `shore.js` | Quay, promenade, clubhouse, shop, lawn, parking, cars, trees, people |
| `lenses.js` | The research overlays: lanes, water rent, services, proof level |

### Rules every module keeps

- **Units are feet.** x east, z offshore, y up. y = 0 is high water. The quay
  surface is at `ctx.quayY` (+4). Land is z < 0.
- **Positions come from `ctx.layout`.** Never type in a coordinate the layout
  already knows. Work out details (a door, a cleat) relative to it.
- **Parents.** Things on land go in `ctx.land[phase]`. Things that float go in
  `ctx.float[phase]`, whose y = 0 is the water line; the world moves those
  groups with the tide and raises both when a phase is built. Things fixed to
  the sea bed (piles, breakwater) go in `ctx.land[phase]`.
- **Instance and merge.** Repeated parts are one `InstancedMesh`; one-off parts
  are merged by material, painted with `tint()`. Aim for under 25 draw calls
  per module.
- **Lamps** are `ctx.lamp({x, y, z, color, size, float, phase, pool, poolY})`,
  called while building. Never add a real light outside `sky.js`.
- **Night.** `ctx.live.night` runs 0 to 1. `mats.window` and `mats.lampHead`
  already follow it.
- **Reduced motion.** When `ctx.state.motion` is false, `t` stops. Do not run
  your own clock.
- **Lenses.** `ctx.state.lens` turns on a research overlay. See `lens` in each
  module.

## After a change

    npm test                       # model against docs
    npm run docs                   # rewrite the three docs the model writes
    npm run downloads              # rebuild the files visitors can download
    npm run sync                   # put new figures into the plain HTML
    npm run pictures               # redraw every still, or name the ones you want
    npm run check                  # open all three pages at four widths

The last three open a browser. Run `npm install` and
`npx playwright install chromium` once first.

Redraw the pictures whenever the scene, the layout or `js/landing/path.js`
changes. Visitors without WebGL, or with reduced motion, see those pictures
instead of the live marina.

Look at your work with `node tools/shot.mjs --help`-style flags, listed at the
top of that file.
