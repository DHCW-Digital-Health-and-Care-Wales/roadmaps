# DEF-071: The Members page `Show all` and `Show fewer` toggle looks like another roadmap link

- **Status**: Done
- **Severity**: Low — members with more than three roadmaps have an expand/collapse action that blends into the list of roadmap links
- **Area**: Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Suggested model**: Sonnet — restyle the toggle in `AssignedRoadmapsCell` with a neutral `Button` variant and rotating chevron
- **Delivered**: _(PR link in merge history)_

## Summary

On the API-mode Members page, when a Product Lead is assigned to more than three roadmaps,
the `Show all N` / `Show fewer` button under their roadmap links is styled identically to
the roadmap links themselves (same 16px regular link-blue underlined text, at the same 6px
vertical spacing). When scanning a row — especially when expanded to `Show fewer` — the
control is hard to spot and reads like another roadmap name rather than an inline list
toggle.

## Reproduce

At commit `f786ac39` on the default branch:

1. Build the editor in API mode and open `/#/dhcw/members` with a member assigned to more
   than three roadmaps (both desktop table at 1280px and phone cards at 375px).
2. Inspect the `Assigned roadmaps` cell when collapsed (`Show all 5`), then click it to
   expand (`Show fewer`).

**Expected**: the `Show all N` / `Show fewer` control is visually distinct from the
underlined blue roadmap links above it, clearly reads as an inline disclosure control at
rest, and stays visually lighter than the row's boxed `Manage` button.
**Actual**: `Show all 5` and `Show fewer` render with the exact same 16px regular
underlined link-blue text and 6px vertical gap as the roadmap links, with no icon or
button surface.

## Cause

_Verified._ `AssignedRoadmapsCell` applies `textLinkClasses` to both each roadmap `<Link>`
and the `<button>` below the `<ul>`, inside a flex column using the same `gap-1.5` as the
list itself.

- `rg -n 'text-link|textLinkClasses' apps/editor/src` — 3 `<button>` sites in the editor
  (all other matches are `<Link>` / `<a>` elements):
  - `apps/editor/src/features/members/components/assigned-roadmaps-cell.tsx:82` — affected
    (used by both desktop `MemberTable` and phone `MemberCards` in `member-list.tsx`).
  - `apps/editor/src/features/roadmaps/components/cut-field.tsx:92` — `CutControl`
    (`Show more` / `Show less`) sits beneath plain dark prose or detail text, not links
    (unaffected).
  - `apps/editor/src/features/roadmaps/components/product-details.tsx:83` — `Product
details` sits beside plain muted facts and already carries a rotating `ChevronDownIcon`
    (unaffected).

## Acceptance criteria

### S1: The `Show all` / `Show fewer` toggle is visually distinct from roadmap links in light and dark themes

**Given** the API-mode Members page showing a member assigned to more than three roadmaps
on desktop (table) or phone (cards), in light or dark theme, English or Welsh
**When** the cell renders collapsed (`Show all N`) and expanded (`Show fewer`)
**Then** the toggle renders as a subtle neutral small `Button` (`variant="subtle"`,
`size="sm"`, dark `--secondary-foreground` text on `--secondary` fill, `--secondary-hover`
on hover, no underline, `focus-visible:focus-fill`) with a trailing decorative
`ChevronDownIcon` that rotates 180° when expanded, separated from the roadmap `<ul>` by a
wider gap than the links use
**And** the roadmap links remain plain underlined `textLinkClasses` links, the row's
`Manage` button stays visually primary among the row's buttons, existing accessible names
and focus-retention behaviour stay unchanged (no redundant `aria-expanded`), and Welsh
layouts at 1024px and 375px still reflow without horizontal overflow or axe violations.

## Decisions

- **D1** (owner, 2026-12-13, side-by-side mocks review): fix with Option 1 — a subtle
  neutral disclosure button (`bg-secondary text-secondary-foreground hover:bg-secondary-hover`,
  14px bold, no underline, `focus-visible:focus-fill`) with a trailing rotating chevron
  and extra vertical separation below the roadmap list, implemented as a `subtle` `Button`
  variant at `size="sm"` (32px, ADR-010) rather than link-styled text or a boxed
  `secondary` button that competes with `Manage`.

## Delivery

### Departures

None.

### Contract for dependents

- `Button` (`apps/editor/src/components/ui/button.tsx`) now provides `variant="subtle"`
  (`bg-secondary text-secondary-foreground hover:bg-secondary-hover`), a low-emphasis
  filled button sitting visually between `ghost` and `secondary` without `--input` border
  or bottom shadow bar; its light and dark contrast pairs (`secondary-foreground` on
  `secondary` and `secondary-hover`, plus `focus-fill` over `secondary`) are already held
  by `apps/editor/src/styles/contrast.test.ts`.
- `STY-197` (`RoadmapLinkList` extracted from `AssignedRoadmapsCell` for `Members` and
  `AccountPage`, `STY-170` `D14`) inherits this `Button variant="subtle" size="sm"` +
  rotating trailing `ChevronDownIcon` + `gap-2.5` toggle automatically.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/src/features/members/pages/members-page-roadmaps.test.tsx` (`links each roadmap to its page, by title, the first three until Show all, named for whose they are`: asserts `data-slot="button"`, decorative `svg[aria-hidden="true"]`, unchanged accessible names, focus retention and absence of `aria-expanded` — observed failing red before the fix, then green); `apps/editor/tests/e2e/api/members.spec.ts` (`the assigned-roadmaps Show all / Show fewer toggle looks like a subtle button rather than a roadmap link in light/dark (DEF-071)`: asserts computed `--secondary` / `--secondary-foreground` / `textDecorationLine: none`, `focus-fill`, `180deg` chevron rotation on expand, and underlined `--link` roadmap links in both themes, plus existing Welsh 1024px table and 375px phone reflow checks); `apps/editor/tests/e2e/api/accessibility.spec.ts` (light and dark axe scans of Members with `Show all` expanded); `apps/editor/src/styles/contrast.test.ts` (113 contrast checks including `secondary-foreground` on `secondary` / `secondary-hover` and `focus-fill`). |
