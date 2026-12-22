# Website brief — Berth display site

Plain words first. The website shows Shahid's marina so he can see it moving,
tap the plan, slide the tide, and play with the money numbers. Pictures and
drawings first, words second, detail one tap deeper.

The ready-to-post build request is `issues/website-display-issue.md`. This
brief is the fuller reference behind it.

## Audience and manner

- **Shahid first:** visual learner, learns by doing. Animation and
  interactive drawings before text. Plain words, short sentences, one clear
  point at a time.
- **Investor second:** headline numbers, phases, calculator, honest limits,
  all reachable without hunting.
- **Team third:** assumptions, dimensions and open questions in the
  engineering view, linked back to repo docs.

## Visual rules

- Check every visual on a black or dark background.
- Bright, thick, high-contrast lines. Never dark blue sinking into black.
- Drawings as vector where possible, so they stay sharp and load fast.
- Illustrations labelled as illustrations of the pattern, not a real place.
- Image provenance: **resolved.** Every picture is rendered from our own 3D
  model in `site/js/scene/`. No outside image is used.

## Pages and sections

**As built:** three pages in `site/`. A landing page pulls people in, a
simulation page lets them roam the marina, and a research page holds the plan,
specs, proposal and evidence. The 3D scene is heavy, so it loads only where it
is used. Every section below is on one of the three.

1. **Hero.** Berth name, "Every berth has to earn its place", headline
   numbers (240 in-water, 80 dry stack, 320 total, 225 car spaces, 3
   phases), aerial illustration, concept-only label.
2. **Master plan.** Drawn plan, seven tappable zones: piers A–D, clubhouse
   and restaurant, fuel and pump-out, parking, dry stack, service yard,
   entrance and breakwater. Zone detail in plain words, with key figures.
3. **Floating dock and tide.** Side section drawing with tide slider: dock
   floats, gangway angle changes, deck stays 18–24 in above water. Labels
   for 8 ft main walk, 4–5 ft fingers, covered service trench, metered
   pedestal, guide piles, edge lights, life rings and fire points.
4. **Boat-size mix.** Table from `concept.md` plus a width visual; guest
   spaces and flex fingers explained in one line each.
5. **Land side.** Restaurant seats and lease model, clubhouse, shop, toilets
   and showers, laundry, office, events lawn, parking ratio, dry stack
   launch by phone, service yard.
6. **Operations.** Lean team table, book and pay by phone, metered
   utilities, fob gates and cameras, maintenance rhythm, safety, clean
   water, storm plan, winter income.
7. **Phases.** Three-step visual. Phase 3 marked "only if proved", outside
   headline counts and calculator.
8. **Investor calculator.** Sliders and live outputs exactly as
   `investor-pitch.md`: defaults, ranges, formulas, starting outputs, 60%
   filled bad case one tap away, not-modelled list on screen.
9. **Proof ladder and checks first.** Assumed, calculated, site-proved,
   signed off; the six checks-first items from the pitch.
10. **Downloads.** Spec files from repo docs, dated, concept-only label on
    every file.

## Plain view and engineering view

- Plain view is the default: site words, short sentences, numbers with
  units a boat owner would use.
- Engineering view adds dimensions, assumptions, formulas and links to open
  questions. Same numbers in both views; only depth changes.
- Toggle state must not hide caveats. Concept-only and test-figure labels
  show in both views.

## Accessibility

- Phone and desktop, no horizontal overflow, no broken images.
- Keyboard reachable zones, sliders and toggle, visible focus.
- High contrast text and lines on dark background.
- Alt text or captions for drawings and pictures; calculator outputs in text,
  not colour alone.
- Works with reduced motion: animation pauses, sliders still function.

## Content source of truth

Repo docs win over website copy. If a number changes in `docs/`, the site
changes with it, or the difference is flagged on the page. Calculator
defaults must reproduce the pitch starting outputs exactly.
