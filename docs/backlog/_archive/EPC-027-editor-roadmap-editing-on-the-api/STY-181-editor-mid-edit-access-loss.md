# STY-181: Recover when roadmap access changes mid-edit

- **Status**: Done — a lead who loses access sees why the write failed and can
  discard the changes still on the page
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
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
  [STY-168](../../EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions). Its
  D4, D7–D8 and D12 govern this scope.

## Delivery

### Departures

None.

### Contract for dependents

- `STY-168` can reuse the assignments read and the read-only page after an access
  change. The management panel, assignment writes and co-lead journeys stay with
  that story. The recovery here needs only the existing API, with no change to
  what the editor writes.
- Both roadmap mutations use the scope captured at the start. A forbidden write
  checks the session and that tenant's assignments alongside the usual page reads.
  A released scope skips those checks and any later settlement of pending edits.

### Scenario evidence

- **S3.** Before the change, both hook tests missed the assignments and session
  checks after a tenant switch. The page tests still found write controls after
  a read removed access. Removing the release guards also turned the late-answer
  and held read-back tests red. With the guards in place, sign-out and tenant
  removal leave no late notice or settlement.
- **S3.** In `full-stack/mid-edit-access-loss.spec.ts` an Admin ended the lead's
  assignment in another session. Both Save changes and Save and publish received
  a real scratch `403`. The item stayed visible with Discard alone. The page tests
  also cover the Viewer cue after demotion, closing unconfirmed dialogs, and
  dismissing or discarding an open conflict after a read removes access.
- **S5.** The full-stack checks found no axe violations in light or dark. At 375px
  the Welsh notice and Discard fitted without sideways scrolling. Keyboard dismissal
  first left focus behind after Save and publish. It now returns to Discard, then
  to the heading on confirmation. In both write paths a `401` expired the session
  and a retry opened Reconnect with the pending edit intact.
