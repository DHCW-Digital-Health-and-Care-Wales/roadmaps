# STY-201: Switch the editor to shared tokens without changing its appearance

- **Status**: Done — the editor uses the shared CSS with no change to the approved baseline
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: STY-200 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — preserve two themes while replacing the drift checks
- **Delivered**: _(PR link in merge history)_

## Summary

The Product Lead sees the same compact editor in their chosen theme. Maintainers
stop copying values already supplied by the shared package. Tailwind continues
to generate the editor's utilities throughout this change.

## Acceptance criteria

### S1: Switch all covered values in one change

**Given** the source comparison in STY-199
**When** the editor consumes the shared CSS
**Then** each covered semantic role resolves through generated primitives and
the old GitHub pin, duplicate values and corresponding Sass parsing are gone
**And** each remaining local value has a reason and a check appropriate to its
source. The upgrade guide describes the new route.

### S2: Preserve both themes

**Given** a Product Lead opening a roadmap in either theme
**When** the page first paints and they change theme
**Then** type, spacing, focus, navigation, tags and form states match the
pre-switch baseline, including local dark values and dashboard exceptions.

### S3: A broken mapping still fails

**Given** a missing primitive, a circular semantic reference or a theme pair
below the [contrast thresholds](../../EPC-031-design-system-alignment/README.md#evidence-for-each-surface)
**When** the editor checks the resolved theme
**Then** it identifies the affected token or pair and theme
**And** direct use of primitives in components still fails lint.

### S4: Account for values outside the JSON

**Given** a component value still copied from upstream rather than generated
**When** its source changes or disappears on a pin upgrade
**Then** an automated comparison fails with its source and local name. Only
deliberate app-owned differences such as dark overrides are exempt from equality
with upstream, not from contrast checks.
**And** the upgrade review also compares relevant component patterns such as
button geometry and alert spacing, which scalar equality cannot establish.

## Decisions

- **D1** (owner, 2026-12-16, [STY-199 D2–D5](STY-199-agree-the-token-source.md#decisions)):
  use shared DHCW roles by default in S1–S3, including focus yellow. Preserve
  the current monospace stack, staff density and dark theme. The dashboard
  active colour and divider still match upstream Sass and need S4's checks.
- **D2** (owner, 2026-12-16, STY-199 D6–D7): carry all deviations into the
  initial cross-app adoption review in STY-099, not a visual change here.
- **D3** (agent, 2026-12-16, review): apply STY-200 D3 to both editor themes,
  including local roles that reference generated primitives directly. If S4
  flags a changed component value, record the approved value as a temporary
  local deviation for adoption review. Keep tracking the upstream value and
  testing contrast until the deviation is resolved.

## Delivery

### Departures

The owner requested focused local tests and full E2E in CI during the
local gate. The five component comparisons run with the shared package's
pin checks rather than requiring the editor to install DHCW separately.

### Contract for dependents

The editor imports `@roadmaps/design-tokens/tokens.css`. Its semantic utilities,
both themes and `approved.json` are unchanged. STY-099 reviews the exceptions in
[STY-199's comparison](STY-199-agree-the-token-source.md#source-comparison),
including the monospace stack, dark colours, density, shell and focus treatments.
Follow the [upgrade guide](../../../../packages/design-tokens/README.md#review-monthly-and-on-each-upgrade)
for pin changes. No change to data read, written or published.

### Scenario evidence

The UX prototype generators also consume the editor theme. Reading only
`globals.css` left 46 shared names undefined. After including the shared CSS,
Chromium resolved all 208 referenced names in pages from `component-page.mjs`
and `assemble.mjs`. All 148 editor roles emitted on each stage and artboard
matched `approved.json` in both themes.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `pnpm design-tokens:check` resolves the 34 unchanged and 11 moved entries through shared roles and checks all approved values. The editor's GitHub dependency and lock entry are gone; a clean frozen install passed.                                                                                                                                    |
| S2       | Compared production computed styles with `5c4aa4d4` using fake Sheets data on `#/roadmaps/producta` with reduced motion. Both themes matched before React and on the roadmap at 1280px (English and Welsh), 375px (English) and 320px (Welsh, 1280px at 400% equivalent). The English runs also switched themes and compared the focused quick-add form. |
| S3       | `generate.test.ts` failed without the theme on missing and circular references. The lint fixtures failed without the `--dhcw-` restriction. Setting the dark link to the page colour in a scratch copy failed four named dark pairs, including link on background at 1:1. Both themes pass on the shipped CSS.                                           |
| S4       | `editor-components.test.ts` compares all five `--nhsw-*` copies. Changed active colour, shadow and radius, a missing divider variable and a missing backdrop file each failed with the local name and source in a scratch copy. The upgrade guide includes the separate button and notice pattern review.                                                |
