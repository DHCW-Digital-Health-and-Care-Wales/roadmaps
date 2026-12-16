# STY-212: Find roadmaps on the editor's list with CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-210 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — responsive cards and shared-list states

## Summary

Convert the roadmap list, shared card layouts and list feedback. Staff keep
their existing grouping, filters, assignments and shortcuts.

## Acceptance criteria

### S1: Cards respond to the space available

**Given** a populated roadmap list on a 1280px desktop
**When** the user folds the default 256px navigation
**Then** the grid moves from two to three columns using the container width
**And** card focus, publication state, assigned leads and the roadmap colour
remain visible. Data colours stay confined to the swatch.

### S2: The next action stays clear

**Given** a list that is loading, empty, filtered to no results or failed
**When** the user opens the page or adjusts a filter
**Then** status, recovery controls and permitted add actions remain reachable
without changing group order or filter behaviour.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves the list and card layouts.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): move S3 verbatim to
  [STY-237](STY-237-editor-shared-lists.md). Keep the shared grid,
  roadmap swatch, refresh, error and status treatments here for reuse
  by later screens, including STY-235–STY-237.
- **D2** (agent, 2026-12-16, sizing review): move the shared assigned-roadmap
  links (`RoadmapLinkList`) here alongside `RoadmapsErrorState`. Check long
  titles, expanding and collapsing the links, and retry feedback in Account
  and Members so neither screen has to migrate the other's shared controls.
