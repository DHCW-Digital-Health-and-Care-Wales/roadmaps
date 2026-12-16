# STY-235: Accept invitations and use Account on CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-211, STY-212 (hard)
- **Binding ADRs**: ADR-005, ADR-008, ADR-010
- **Suggested model**: Sonnet — invitation recovery and Account share sign-in controls

## Summary

Move invitation acceptance and Account to CSS Modules. Invitees can still
tell when a link cannot be used. Members can read their memberships and
assigned roadmaps without losing access to session actions on small screens.

## Acceptance criteria

### S3: Roles still determine available actions

**Given** an invitee, a read-only member and a Tenant Admin
**When** each uses the invitation, Account or directory views available to them
**Then** long names and addresses wrap, expired invitations and failed writes
show their recovery paths and management and assignment controls appear only
where already permitted, including on a narrow display.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) moves Account and invitation acceptance.

## Decisions

- **D1** (owner, 2026-12-16, [STY-211 D1](STY-211-editor-access.md#decisions)):
  share S3 verbatim with STY-236. Cover the recipient's invitation states,
  including those shown at sign-in, and Account here using STY-211's controls.
  The directory and invitation management belong to STY-236.
- **D2** (agent, 2026-12-16, sizing review): wait for STY-212's assigned-roadmap
  links and error state. Account and Members can then move in either order.
