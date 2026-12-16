# STY-211: Sign in and recover an editor session on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-210 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — connection and session states differ between data modes

## Summary

Convert the home, sign-in and session recovery screens to CSS Modules.
Staff retain the same access and can tell when a session is ending or
they need to reconnect.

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

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves sign-in and session screens.

## Decisions

- **D1** (owner, 2026-12-16, EPC-031 sizing): share S3 verbatim between
  [STY-235](STY-235-editor-account-and-invitations.md) (Account and accepting
  invitations) and [STY-236](STY-236-editor-members.md) (Members and issuing
  invitations). Keep shared sign-in, connection and recovery controls here.
