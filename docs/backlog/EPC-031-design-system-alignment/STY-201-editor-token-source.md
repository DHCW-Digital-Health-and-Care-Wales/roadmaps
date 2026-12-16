# STY-201: Switch the editor to shared tokens without changing its appearance

- **Status**: Proposed — switch sources after STY-200 without adopting visible changes
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-200 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — preserve two themes while replacing the drift checks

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
below the [contrast thresholds](README.md#evidence-for-each-surface)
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

- **D1** (owner, 2026-12-16, [STY-199 D2–D5](../_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#decisions)):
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
