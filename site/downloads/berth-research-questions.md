> **Concept only. No site is fixed. Figures are test figures, not a quote, a site design or an investment promise. Not approved for construction.**
> Berth, the efficient marina. Open questions. 2026-12-22.

# Research questions — what to prove, and how

Plain words first. The pattern looks efficient. Now prove it with numbers,
check the layout like an engineer, and list what only a real site can tell
us. Nothing here is settled until it is calculated, surveyed or signed off.

## Useful first prototypes

First versions of all three now run on the website in `site/`. What each one
does and does not do yet is noted below.

### 1. Marina sizer

Plain-language tool. In: berth count and boat-size mix. Out: water area,
dock and finger lengths, gangways, utility loads, parking, building areas,
staffing, capital cost range, running cost and income range.

- Start from the reference mix in `concept.md` and the calculator in
  `investor-pitch.md`.
- Show every assumption next to its result. No hidden defaults.
- Sensitivity built in: shift ten spaces between size bands, drop occupancy
  to 60%, move rent and build cost across their ranges.

**Status: part built.** Measures water area, docks, fingers, piles, parking
and buildings from the drawing, and gives a build-cost range at US prices
(`build-cost.md`). Still missing: utility loads, staffing and running cost line
by line, and any local price.

### 2. Layout checker

Checks a drawn layout before anyone falls in love with it:

- Fairway width against the longest boat on each pier (starting rule: about
  1.5 times boat length).
- Turning room at pier ends and at the entrance.
- Dock and finger spacing, guest berth access, fuel queue clear of fairways.
- Fire and service access, gangway slopes across the tide range.
- Phase joints: Phase 1 must work alone; Phase 2 must bolt on without
  rebuilding Phase 1.

**Status: built for the reference drawing.** It runs 19 checks
(`layout-check.md`). It cannot yet read a layout drawn by someone else.

### 3. Proof ladder

Every claim in the repo sits on a rung, labelled:

1. **Assumed** — test figures, reference dimensions, starting rules.
2. **Calculated** — sizer and checker outputs with stated inputs.
3. **Site-proved** — survey, wave and depth data, local demand evidence.
4. **Signed off** — licensed engineering, environmental consent, permits.

The display website shows the ladder next to the numbers. See
`website-brief.md`.

**Status: in use.** Nothing in this repo has passed the second rung. Rungs 3
and 4 need a real site.

## Site data needed before any real design

- Depth survey and dredging need; tide range; currents.
- Wind, wave and flood behaviour; storm history and design event.
- Soil and ground conditions for buildings, dry stack and piles.
- Services: power capacity, water, sewage, road access, drainage.
- Local fleet: boat sizes, ownership trend, waiting lists, rival marinas and
  their rents and occupancy.
- Land and water rights, lease or purchase terms, planning status.

## Codes, permits and consent, to confirm per site

- Navigation rules and entrance marking.
- Environmental consent, habitat, water quality, dredging disposal.
- Building, fire and accessibility codes for clubhouse, gangways and piers.
- Fuel storage and dispensing rules; pump-out and waste rules.
- Insurance requirements and storm design standards.
- Employment, food, alcohol and events licensing for tenants.

No code is cited here because no country or site is fixed. Citing the wrong
code would be worse than listing the question.

## Open questions for the team

1. What local fleet data should set the boat-size mix, and how often should
   flex fingers move?
2. Which dock module material and connection system gives the lowest whole
   life cost, including storm damage and replacement?
3. Pile guides: spacing, embedment and inspection routine for a given soil
   and wave climate?
4. Utility sizing: peak electrical load with charging, water demand, sewage
   and pump-out capacity at 240 plus 80 boats?
5. Breakwater form: curved fixed structure, floating attenuator, or hybrid,
   and at what wave height does the answer change?
6. Dry stack economics: rent, launch charge, forklift size and staffing
   against in-water rent?
7. Tenant model: lease lengths, sales-share terms, fit-out split for
   restaurant and shop?
8. Money model gaps: loan, tax, depreciation, reserves, ramp-up,
   seasonality, phase timing. In what order do we add them?
9. What occupancy and rent break even at a real site, and how would we know
   early if demand is not coming?
10. Image rights for the concept pictures: **resolved.** The old pictures are
    not used. Every picture on the website is rendered from our own model in
    `site/js/`, so no outside licence applies. See the README.
11. Is there a site with water that is already calm? The cost estimate says
    this matters more than any other choice.
12. Does Shahid accept the changes the layout check suggests? They are listed
    in `concept.md`.
13. How are 240 berths split across the four piers? The drawing uses 70, 70, 48
    and 52. The concept only fixed 140 for Piers A and B.

Reply in issues. Findings go back to Shahid in small plain pieces, proof
level stated, and his response returns as a comment.
