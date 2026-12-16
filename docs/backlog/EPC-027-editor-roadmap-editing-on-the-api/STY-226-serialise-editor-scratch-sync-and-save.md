# STY-226: Serialise private edits, Save and Discard in one controller

- **Status**: Proposed — split from STY-186 on 2026-12-16.
- **Type**: Feature
- **Area**: Domain + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-225 (hard), STY-181 (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-018 §The editor; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — ordering, reconciliation and late responses across lifecycle changes
- **Delivered**: _(PR link in merge history)_

## Summary

Give each tenant and roadmap one owner of the scratch version. Prove
the controller independently with controlled asynchronous responses before
STY-186 connects it to the editor. No background writer starts in production
in this delivery.

## Acceptance criteria

### S1: Only one operation owns the version (STY-186 D5–D6, D9, D14)

**Given** a scratch that may need reconciliation on hydration or Refresh
**When** edits, undo, Discard or Save overlap an in-flight write
**Then** requests run one at a time, coalescing edits and passing the returned version forward
**And** reconcile writes back once if changed, zero edits delete only for permitted reasons,
and Save clears the version before settling sent edits, keeping later edits for a new scratch.

### S2: Recovery never overwrites another tab (STY-186 D2–D4, D10–D12)

**Given** a failed write, a stale version or an unreadable scratch
**When** the controller handles the result
**Then** it exposes the appropriate hold and recovery action without a blind write or retry loop
**And** it distinguishes unsynced edits including undo from the last confirmed copy,
checks the server on conflict and only drops local work on explicit recovery.

### S3: Late answers cannot restart a discarded queue (STY-186 D10, D14–D16)

**Given** a read or write in flight during expiry, access loss or a change of person or tenant
**When** access changes or the controller is detached
**Then** it respects the same-person resume rules and never resumes an interrupted Save,
Publish or unconditional delete automatically
**And** detaching resets the generation, version, synced copy and pending tags before
local discard, sends no DELETE and ignores late answers.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract controller behaviour from
  [STY-186](STY-186-editor-live-server-scratch-sync-hydration-and-discard.md) D2–D6 and D8–D16. Include the pure unsynced delta, external store,
  active-tag resolution on Save, failed date-overwrite recovery and both
  pending-edit publication paths. Keep D9's parity behaviour until STY-187.
- **D2** (owner, 2026-12-16, sizing approval): prove the transitions here;
  STY-186 keeps S1–S6 and connects every writer and lifecycle path together.
  Do not activate sync or retire the parity shim in isolation.
