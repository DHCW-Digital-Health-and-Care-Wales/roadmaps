# STY-179: Invite a member and share or reissue their link

- **Status**: Proposed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-110 (hard), STY-178 (hard, Done), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — session boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Admins can invite a colleague, copy the one-time link or a message, and reissue
pending or expired invitations.

## Scope

Extend the directory with roles, provider validation, pending and expired rows,
platform restrictions, invite and reissue. Include replay, token clearing, clipboard
fallback, optional bilingual message and compact checkbox. Extract the full-stack
redemption helper and prove invite → copy → redeem → directory and reissue. Leave
revoke and dismiss for STY-113. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S2: Tenant Admins invite a new user and copy the one-time link

**Given** a signed-in Tenant Admin (`members:manage`) on the Members & Invitations page
**When** they open "Invite a member", enter a colleague's email address, select a role
(e.g. Product Lead, Viewer or Admin) and submit
**Then** the API creates the invitation and the UI prominently displays the one-time
invitation link with a working "Copy link" button (and a selectable read-only field
fallback), stating clearly that the link is shown once, expires in seven days, and works
only for that email address
**And** the new pending invitation appears in the Pending invitations list (showing
email, role, inviter and expiry, never the raw token again)

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S2 verbatim from
  [STY-113](STY-113-editor-members-and-invitations-management.md#decisions). Its D5–D13
  and D15–D18 govern this scope.
