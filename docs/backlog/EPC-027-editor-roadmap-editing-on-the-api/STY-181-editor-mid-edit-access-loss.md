# STY-181: Recover when roadmap access changes mid-edit

- **Status**: Proposed
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-180 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015 §People, access and
  permissions, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — assignment permissions and pending edits
- **Delivered**: _(PR link in merge history)_

## Summary

When a save or publication fails because access changed, the editor explains why and
lets the person discard pending edits without offering another forbidden write.

## Scope

Cover both write hooks and all save and publication paths. Refresh the starting
tenant’s assignments, roadmaps and session, respect released scopes and handle open
conflict review and pending changes. Prove recovery before the management panel exists
using an API-side access change. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S3: Mid-edit unassignment recovers cleanly from `403`

**Given** an assigned Product Lead holding pending edits on a roadmap who is unassigned by
a Tenant Admin (or demoted) in another session before saving/publishing
**When** their write receives `403 authz.forbidden`
**Then** the editor refetches the roadmaps and assignments queries, switches the page to
its read-only state and explains clearly in English/Welsh why the change could not be
saved, without a raw error code or crash

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S3 verbatim from
  [STY-168](STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions). Its
  D4, D7–D8 and D12 govern this scope.
