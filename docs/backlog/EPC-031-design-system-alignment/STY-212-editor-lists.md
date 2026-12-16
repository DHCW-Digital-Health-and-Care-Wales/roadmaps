# STY-212: Find roadmaps and manage shared lists with CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-210 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — responsive cards and shared-list states

## Summary

Convert the roadmap list, shared card layouts and administration of families,
categories and organisations. Staff keep their existing grouping, filters,
assignments and shortcuts.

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

### S3: Shared lists retain their states

**Given** a user viewing the lists available to their role
**When** they expand a section or use an available family edit action
**Then** counts, names, form errors, conflicts and outcomes fit the converted
layout, and a read-only view gains no editing affordance.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves the list and card layouts.
