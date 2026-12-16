# STY-236: Manage members, invitations and assignments on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-211, STY-212 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Opus — directory layouts and available actions vary by role

## Summary

Move the Members directory, invitation management and member panels to CSS
Modules. Tenant Admins can still manage roles and roadmap assignments,
distinguish failed changes and find the available recovery actions.

## Acceptance criteria

### S3: Roles still determine available actions

**Given** an invitee, a read-only member and a Tenant Admin
**When** each uses the invitation, Account or directory views available to them
**Then** long names and addresses wrap, expired invitations and failed writes
show their recovery paths and management and assignment controls appear only
where already permitted, including on a narrow display.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves member administration.

## Decisions

- **D1** (owner, 2026-12-16, [STY-211 D1](STY-211-editor-access.md#decisions)):
  share S3 verbatim with STY-235. Cover the directory, sending and managing
  invitations, role changes and assignments here, not Account or acceptance.
- **D2** (agent, 2026-12-16): reuse STY-211's connection controls and
  STY-212's assigned-roadmap links, refresh, error and status treatments
  rather than moving them again for Members.
