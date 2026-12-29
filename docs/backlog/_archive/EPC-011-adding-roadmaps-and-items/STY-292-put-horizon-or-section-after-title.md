# STY-292: Put Horizon or section immediately after Title

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + Domain + E2E
- **Epic**: EPC-011-adding-roadmaps-and-items
- **Depends on**: STY-044 (hard), STY-046 (hard)
- **Binding ADRs**: ADR-006, ADR-008, ADR-014
- **Delivered**: _(PR link in merge history)_

## Summary

A Product Lead can enter the two values needed for a new item without passing
through optional fields. The same fields come first when editing an item.

## Acceptance criteria

### S1: Add an item

**Given** a Product Lead opens Add an item
**When** they enter a Title and press Tab
**Then** Horizon or section is directly below Title and has focus
**And** they can add the item with just a title and a placement.

### S2: Edit an item

**Given** a Product Lead opens Edit on a roadmap item
**When** they press Tab from Title
**Then** Horizon or section comes next on screen and has focus with the current placement
**And** Description follows it, with the remaining fields in their existing order.

### S3: Match the width of Title (owner follow-up)

**Given** a Product Lead is adding or editing an item on a desktop or phone
**When** the form opens
**Then** Horizon or section spans the same width as Title.

## Decisions

- **D1** (owner, 2026-12-29, delivery request): Group Title and Horizon or section
  first in both forms because they are the only fields needed to add an item.
- **D2** (agent, 2026-12-29): Keep existing validation, including the ability to
  edit an older unplaced item without choosing a placement (ADR-014).
- **D3** (agent, 2026-12-29): Reorder the controls only. The existing item field
  order also governs publishing and conflict review, which stay unchanged.
- **D4** (owner, 2026-12-29, delivery follow-up): Match the width of Title in
  both forms. Adds S3.

## Delivery

### Departures

None.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `adding-an-item.spec.ts` checks Tab from Title. `roadmap-detail-page-adding.test.tsx` adds an item with just a title and Next. |
| S2 | `editing.spec.ts` checks Tab from Title in “opens, ticks and shuts by keyboard on a phone”. |
| S1, S2 | `structure.spec.ts` checks field order and selected placement in the Add and Edit dialogs. |
| S3 | Browser captures of both forms on desktop and phone, including Welsh, with the dropdown and Title aligned. |
