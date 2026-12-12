# STY-178: Open the tenant Members directory

- **Status**: Proposed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-109 (hard), STY-112 (hard), STY-176 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — session boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Members can open the directory from the API-mode sidebar. Admins see management
details; other members see only names and roles.

## Scope

Introduce the route, navigation, tenant-scoped query key, members read port and
adapter, responsive directory, refresh and permission drift handling. Cover the Admin
and non-Admin layouts, read-only fixtures, folded rail and phone cards. No action
placeholders or Sheets changes. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S1: Non-admin members see a calm, read-only member list

**Given** a signed-in Product Lead or Viewer in API mode
**When** they open the tenant's Members page
**Then** they see every member's display name and role(s) in alphabetical order, with no
email addresses, last sign-in times, pending invitations section or admin action buttons
(ADR-019 Option 9)

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-113](STY-113-editor-members-and-invitations-management.md#decisions). Its D6,
  D8–D10, D12, D15 and D18 govern this scope.
