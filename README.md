# Berth — the efficient marina

**Every berth has to earn its place.**

Berth is a research project for a marina that is efficient to build, simple to
run, and clear enough for an investor to judge with numbers, not pictures
alone. One basin. Floating docks. Boats parked and staying well. Food,
parking, fuel and service in the right places. Built in phases, so money is
only spent as demand is proved.

This repository is the home for the project. It spun out of
[aska-physical/dock#17](https://github.com/aska-physical/dock/issues/17),
where the idea was first routed.

## Shahid's idea, in his words

> For Dock on Aska Physical, can you come up with a very efficient, in terms
> of cost, operation and everything, really good marina design for the boats?
> Parking, staying there, with all the floating docks, restaurants, whatever
> you need for a good marina which can be very useful and attractive for
> investors. Make a very efficient design with drawings, pictures and
> whatever you need. I need a complete, extensive, detailed one.

## See it

The website is in `site/`. Three pages, no build step, nothing loaded from
outside.

| Page | What it is |
|---|---|
| `site/index.html` | The front door |
| `site/simulation.html` | A 3D marina to walk, sail and fly through, with the tide, the hour, the wind and the phases in your hands |
| `site/research.html` | The idea, the plan, specs, proposal, calculator, layout checks, evidence and downloads |

```sh
npm start        # then open http://localhost:4173
npm test         # checks the model against the pitch figures
```

Neither needs anything installed. The tools that open a browser do
(`npm run check`, `npm run pictures`, `npm run sync`). Before those, run
`npm install` and `npx playwright install chromium` once.

Live at https://aska-physical.github.io/berth/. A push to `main` that
touches `site/` republishes it through
[the Pages workflow](.github/workflows/pages.yml). Any other static host
will also serve the `site/` folder as it is.

## The reference design at a glance

Concept only. No site is fixed yet.

| Item | Reference figure |
|---|---|
| In-water spaces | 240 |
| Dry stack spaces | 80 |
| Total boats | 320 |
| Car spaces | 225 |
| Build phases | 3 |
| Layout | One basin, four piers (A–D), curved breakwater, one marked entrance |
| Calculator starting point | 8.4% return on build cost, test figures only |
| First desk estimate of build cost | About $26m on calm water with a tenant building, to $50m on an open coast, both at the low end. US prices. Higher than the $22m test figure |

The clubhouse, restaurant, shop and office sit in the middle. Fuel and
pump-out sit at the far end, away from food. Parking sits behind the
clubhouse, dry stack behind that. A promenade ties the water side together.

## Status and proof level

- **Proof level: concept, partly calculated.** A reference pattern drawn to
  scale, checked against published guidance, with a boat-size mix, an
  operating plan, a simple money model and a first build-cost estimate.
- **Three things the check says to change:** fire points along the piers, a
  second way off each pier, and named accessible berths. See
  `docs/layout-check.md`.
- **No site, country, water depth, tide range, wave climate, soil, permit
  route or boat market has been fixed.**
- Every money figure is a **test figure**, to be replaced with real local
  rents and prices. The calculator's net figure is before loan and tax.
- Nothing here is a site design, a quote, an investment promise, or approved
  for construction. A real site needs survey, local codes, navigation rules,
  environmental consent, fire access, accessibility and storm design, plus
  licensed engineering sign-off.

## Repository map

| File | What it holds |
|---|---|
| `docs/concept.md` | The reference design in depth: layout, boat-size mix, floating docks, utilities, land side |
| `docs/operations.md` | Lean staffing, daily, weekly and seasonal running, maintenance, safety, environment |
| `docs/investor-pitch.md` | The pitch: problem, pattern, income lines, cost drivers, phases, calculator, honest limits |
| `docs/research-questions.md` | Open questions: sizer, layout checker, proof ladder, site data, codes and permits |
| `docs/layout-check.md` | The drawing tested: 19 checks, what holds, what is tight, what should change |
| `docs/build-cost.md` | First itemised build-cost estimate, on four kinds of site |
| `docs/evidence.md` | Published findings behind the checks and the estimate, with links |
| `docs/website-brief.md` | Everything the display website should show |
| `site/` | The website. `site/README.md` explains how it is put together |
| `site/js/model/` | The one set of numbers. The 3D marina, the drawings, the calculator and three of the docs all read it |
| `tests/` | Checks that the model still matches the docs |
| `tools/` | Local server, doc and download builders, picture renderer |
| `issues/website-display-issue.md` | Ready-to-post issue asking the team to build the display website |
| `issues/dock-17-close-comment.md` | Ready comment for closing the original Dock issue |

## How the loop works

Shahid is the civil engineering side and does not use GitHub. Ahraz and the
team are the software and research side.

1. Shahid raises an idea or a correction, in plain words.
2. It lands here as an issue, in his words, with plain context and the
   question for the team.
3. The team replies with questions, research direction, calculations or a
   prototype.
4. Findings go back to Shahid in small plain pieces he can react to, with the
   proof level kept honest: what is assumed, what is calculated, what is
   still untested.
5. His response comes back here as an issue comment. The loop stays
   collaborative.

## Limits, stated plainly

- Pictures are illustrations of the pattern, not a real place. **Image
  provenance is settled:** every picture on the website is rendered from our
  own 3D model in `site/js/scene/`. No outside photo, drawing or generated
  image is used, so there is no licence to clear. Third-party code and the
  typeface carry their own open licences, kept beside them in `site/vendor/`
  and `site/fonts/`.
- The website shows only the reference pattern. It is not a survey, and the
  water, the weather and the hills are scenery.
- The money model is deliberately simple. It does not model loan, tax,
  depreciation, reserves, price rises, ramp-up, seasonality or phase timing.
- Efficiency claims are hypotheses. The sizer and layout checker have tested
  some of them against published figures, mostly from the United States. None
  is proved on a site.
