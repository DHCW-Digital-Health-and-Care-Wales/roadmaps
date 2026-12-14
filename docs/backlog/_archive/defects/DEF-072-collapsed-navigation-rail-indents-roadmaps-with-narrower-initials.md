# DEF-072: Roadmap entries with narrower initials appear indented in the collapsed navigation rail

- **Status**: Done
- **Severity**: Low — roadmap entries in the folded desktop navigation rail stagger horizontally according to the proportional width of their initials
- **Area**: Features/UI + E2E
- **Epic**: [EPC-012](../EPC-012-app-shell-and-navigation/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Suggested model**: Sonnet — start-align roadmap entries in `boxClasses` inside `navigation-link.tsx` and add a Playwright rail alignment regression
- **Delivered**: _(PR link in merge history)_

## Summary

On a desktop with the navigation sidebar folded to its 64px rail, every roadmap entry
shows its colour strip beside its two-letter initials. Because each entry centres its
strip and initials together as one flex row, entries whose initials are narrower in the
proportional font — most noticeably `LI` (Laboratory Information Network) in the seeded
database, and to a lesser extent `CP` and `ND` — shift to the right compared to wider
initials such as `NW`, `WC` and `WN`. The visual column of colour strips and initials
looks jagged, making `LI` appear indented.

## Reproduce

At commit `1dad9779309f12cf3a0dee17ae6fb0a88f47dd8c` on the default branch:

1. Open the editor in API mode on a desktop viewport (`>= 1024px`, e.g. `1280 × 800`)
   against the seeded DHCW roadmaps (`NHS Wales App` / `NW`, `Choose Pharmacy` / `CP`,
   `Laboratory Information Network` / `LI`, `Welsh Clinical Portal` / `WC`,
   `Welsh Nursing Care Record` / `WN`, `National Data Resource` / `ND`). Sheets mode
   shows the same defect for any roadmaps whose initials differ in proportional width.
2. Click "Fold the navigation" to collapse the sidebar to its rail.
3. Inspect the vertical alignment of the colour strips and initials down the rail.

**Expected**: every roadmap entry's colour strip shares the same left edge, and every
roadmap entry's initials start in the same vertical column regardless of letter widths,
while page-icon links and the unpublished-changes count circle remain centred.
**Actual**: `NW` and `WN` place their colour strip at `x = 13.5px` (initials at `27.5px`),
`WC` at `14px`, `ND` at `15px`, `CP` at `15.5px`, and `LI` at `18.5px` (initials at
`32.5px`) — 5px further right than `NW`, making `LI` appear indented.

## Cause

_Verified._ `boxClasses(rail)` in
`apps/editor/src/features/roadmaps/navigation/navigation-link.tsx` applied
`justify-center px-1` unconditionally whenever `rail` was `true`. That centres single
fixed-size marks (page icons and the `size-8` unpublished-changes circle) cleanly, but
for roadmap entries (`EntryLabel`'s `colour` + `initials` branch) it centres the pair
`<RoadmapSwatch>` (`6px`) + `gap-2` (`8px`) + `<span className="text-body-xs font-bold">`
in proportional Roboto (`12px` wide for `LI` vs `22px` for `NW`), shifting narrower
entries right by half the width difference.

- `rg -n 'justify-center' apps/editor/src/features/roadmaps/navigation/ apps/editor/src/components/layout/` — 3 sites:
  - `apps/editor/src/features/roadmaps/navigation/navigation-link.tsx:68` — `boxClasses(rail)`
    (affected; shared by `NavigationLink`, `NavigationText` and `NavigationButton` across
    both API and Sheets modes, all desktop pages inside `AppShell`, both languages and
    both themes).
  - `apps/editor/src/features/roadmaps/navigation/organisation-band.tsx:38,42` — centres
    the single tenant monogram pill at the top of the rail (unaffected).
- `rg -n 'NavigationLink|NavigationText|NavigationButton|RoadmapSwatch|roadmapInitials' apps/editor/src/` —
  only `RoadmapNavigation` (`roadmap-navigation.tsx`) renders rail entries; icon links
  (`All roadmaps`, `Families`, `Members`), the `UnpublishedTotal` count circle, the top
  search/fold icon buttons, and the expanded full sidebar and phone drawer (`rail = false`,
  `px-2`, start-aligned) are unaffected.

## Acceptance criteria

### S1: Roadmap entries in the folded navigation rail align vertically regardless of initials width

**Given** a desktop viewport (`>= 1024px`) with the navigation folded to its rail and
roadmaps whose initials differ in proportional width (such as `NW`, `LI` and `WW`)
**When** the Product Lead views the folded navigation rail
**Then** every roadmap entry's colour strip and initials share the same inline-start
position (narrow initials such as `LI` are not indented relative to wider ones such as
`NW`), and wide initials (such as `WW`) stay within the entry's box
**And** single-symbol rail entries (page icons and the unpublished-changes count circle)
remain centred, and the full desktop sidebar and phone drawer layouts stay unchanged.

## Decisions

- **D1** (owner, 2026-12-14, user report): raise a defect in the backlog for the
  indented `LI` entry in the collapsed navigation rail and fix it immediately in a PR.
- **D2** (agent, 2026-12-14): start-align roadmap entries in the folded rail
  (`ps-1.5 pe-1`, no `justify-center`) rather than applying a fixed width to the initials
  `<span>` inside a centred flex row, because start alignment keeps every colour strip
  and initial flush for any initials width (including wide pairs like `WW` or empty
  initials) without risking overflow on wider glyphs, while keeping icon and count-circle
  entries centred (`justify-center px-1`).

## Delivery

`boxClasses` and `linkClasses` in
`apps/editor/src/features/roadmaps/navigation/navigation-link.tsx` now take `mark`
alongside `rail`: when `rail` is `true`, roadmap marks (`"colour" in mark`) use
`ps-1.5 pe-1` without `justify-center` (placing every colour strip at `x = 14px` and
every initials span at `x = 28px`, matching `WC`'s resting balance while fitting `WW`
within the 47px entry box), whereas icon and count marks keep `justify-center px-1` and
expanded navigation (`rail = false`) keeps `px-2`.

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/tests/e2e/shell-navigation.spec.ts` (`start-aligns roadmap entries in the folded rail while keeping icon entries centred and wide initials in view (DEF-072 S1)` holds non-centred `justify-content` on `NW`, `LI` and `WW`, centred `All roadmaps`, and `WW` fitting within its link; sibling desktop and phone tests in `shell-navigation.spec.ts` and `navigation-welsh.spec.ts` hold the unchanged full sidebar and phone drawer); the unpublished-changes count circle takes the same non-roadmap `justify-center px-1` branch of `boxClasses` that the `All roadmaps` assertion exercises (no E2E test asserts the circle itself); before/after desktop light and dark screenshots of the six seeded DHCW roadmaps confirm every swatch at `x = 14px` and initials at `x = 28px` |
