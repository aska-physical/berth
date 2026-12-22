Title: Build the Berth display website — master plan, tide section, calculator, proof ladder

## What we need

A display website for Berth, the efficient marina. It is the public face of
this repository: Shahid's marina pattern shown clearly enough that Shahid can
react to it in plain words, and an investor can judge it with numbers.

Shahid is a visual learner. Show things in action first: animation and
interactive drawings before long text. Check every visual on a black or dark
background with bright, thick, high-contrast lines. Nothing dark blue sinking
into black.

Full brief: `docs/website-brief.md`. Design source: `docs/concept.md`.
Pitch and calculator: `docs/investor-pitch.md`. Running plan:
`docs/operations.md`. Open questions: `docs/research-questions.md`.

## The concept to display

Concept only, no site fixed, test figures labelled as test figures.

- 240 in-water spaces, 80 dry stack, 320 total boats, 225 car spaces.
- One basin, four piers A–D, curved breakwater, one marked entrance.
- Central clubhouse, restaurant (about 140 seats inside, 80 terrace) and
  boat shop; fuel and pump-out at the far end, away from food.
- Boat-size mix table, 12 guest spaces, 20 removable flex fingers.
- Floating dock section: 8 ft main walk, 4–5 ft fingers, deck 18–24 in above
  water, covered service trench, metered pedestal per boat, guide piles,
  gangway, edge lights, life rings and fire points at pier gates.
- Lean operations: 1 manager, 1 office and bookings, 2 maintenance, 4–6
  seasonal dock hands; book and pay by phone.
- Three phases: open the doors (140 spaces), grow income (to 240 plus dry
  stack), only if proved (cabins, bigger terrace, training, charging).
- Investor calculator with the starting test figures and formulas from
  `docs/investor-pitch.md`, including the 60% filled bad-case test.

## Must be on the site

1. **Hero** — name, one plain line ("Every berth has to earn its place"),
   headline numbers, concept-only label visible without scrolling.
2. **Tappable master plan** — drawn plan with tappable zones (piers,
   clubhouse and restaurant, fuel and pump-out, parking, dry stack, service
   yard, entrance and breakwater). Tapping a zone shows its plain-words
   detail. Keyboard and touch both work.
3. **Floating dock tide section** — side drawing with a tide slider showing
   dock and gangway moving with the water.
4. **Boat-size mix** — table plus a simple visual of space widths.
5. **Land side** — restaurant, clubhouse, shop, parking, dry stack, service
   yard, events lawn.
6. **Operations** — lean team, book and pay by phone, metered utilities,
   safety and clean-water rules, storm plan, winter income.
7. **Phases** — three phases as a step visual, Phase 3 clearly marked "only
   if proved" and outside the headline counts.
8. **Investor calculator** — sliders for spaces, filled share, rent, other
   income, running cost share and build cost, using the ranges and formulas
   in `docs/investor-pitch.md`. Outputs update live. Caveats on the same
   screen: test figures, net before loan and tax, not modelled list.
9. **Proof ladder** — what is assumed, what is calculated, what needs a site
   survey, what needs licensed sign-off. Checks-first list from the pitch.
10. **Plain view / engineering view** toggle — plain words first; engineering
    view adds dimensions, assumptions and open questions.
11. **Spec downloads** — downloadable spec files generated from the repo
    docs (concept, operations, pitch), each carrying the concept-only label
    and date.
12. **Pictures** — aerial illustration, dock illustration, restaurant
    illustration. Image provenance and licence are currently unstated:
    confirm rights or regenerate before publishing, and label illustrations
    as illustrations, not a real place.

## Accessibility and quality

- Works on phone and desktop, no horizontal overflow.
- High contrast on dark background; text readable at arm's length.
- All interactive parts usable by keyboard, with visible focus.
- Alt text or captions for every drawing and picture.
- Fast on a poor connection; drawings as vector where possible.

## Acceptance criteria

- [ ] All twelve sections above present, numbers matching the repo docs.
- [ ] Master plan zones tappable and keyboard reachable, detail updates.
- [ ] Tide slider moves dock and gangway correctly.
- [ ] Calculator defaults reproduce the pitch starting outputs exactly
      (boat rent $2,080,800; net $1,848,096; return 8.4%; payback 11.9
      years), and the 60% filled bad case is one tap away.
- [ ] Concept-only and test-figure caveats visible wherever numbers appear.
- [ ] Plain and engineering views both complete.
- [ ] Spec downloads work and carry the caveat label.
- [ ] Image rights confirmed or images regenerated, recorded in the repo.
- [ ] Checked on phone and desktop, dark background, no broken images, no
      console errors.

## Questions back to Shahid and Ahraz

Reply on this issue with questions, better patterns, and the smallest useful
first version. Findings will be relayed to Shahid in plain words, and his
response will come back as a comment here.
