# STY-211: Sign in and manage membership on the converted editor

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-210 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — different shells and member roles expose different actions

## Summary

Convert the home, sign-in, Account, invitation and member screens to CSS
Modules. Staff retain the same access and can tell when a session is ending
or an invitation cannot be used.

## Acceptance criteria

### S1: Signing in or recovering remains clear

**Given** a signed-out user in either data mode
**When** connection is in progress, fails or succeeds
**Then** the applicable status, recovery action or destination is visible
without a layout shift that obscures the next action.

### S2: Session actions stay distinct

**Given** a signed-in user with a session warning or sign-out confirmation
**When** the session is extended or expires
**Then** the warning, time information, available actions and subsequent
notice retain their existing prominence, focus and announcement behaviour.

### S3: Roles still determine available actions

**Given** an invitee, a read-only member and a Tenant Admin
**When** each uses the invitation, Account or directory views available to them
**Then** long names and addresses wrap, expired invitations and failed writes
show their recovery paths and management and assignment controls appear only
where already permitted, including on a narrow display.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves access and membership screens.
