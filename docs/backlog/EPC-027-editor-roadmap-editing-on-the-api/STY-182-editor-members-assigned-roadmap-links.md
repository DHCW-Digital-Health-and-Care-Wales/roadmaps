# STY-182: See assigned roadmaps in the Members directory

- **Status**: Proposed
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-113 (hard), STY-168 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-019 §What members and
  assigned leads may do
- **Suggested model**: Sonnet — shared query state and role transitions
- **Delivered**: _(PR link in merge history)_

## Summary

Members can follow links from a Product Lead to their roadmaps, without misleading
warnings for Admins or Viewers.

## Scope

Add desktop and phone links, sorting, Show all after three, partial failures, bounded
stale-data refresh and assignment invalidation on role changes, removal and Refresh.
Include read fixtures and passive empty states. Defer the actionable zero-roadmap cue
until assignment is available. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S1: Every member sees who leads which roadmaps on the Members page

**Given** a signed-in member (Admin, Product Lead or Viewer) opening `/$tenantSlug/members`
in API mode
**When** the page loads
**Then** each eligible Product Lead displays their active assigned roadmaps (linked to
each roadmap's detail page), while Admins (who edit every roadmap without assignments) and
Viewers (who hold no edit right) are represented clearly without false "no roadmaps"
warnings
**And** non-admins see no assign/unassign controls

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-169](STY-169-editor-members-page-roadmap-assignments.md#decisions). Its D2–D5, D8
  and D11–D12 govern this scope.
