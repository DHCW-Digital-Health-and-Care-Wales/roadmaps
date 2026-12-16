# STY-195: Cross-roadmap "Save all" sharing a batch reference

- **Status**: Placeholder — follow-on multi-roadmap saving convenience after per-roadmap
  scratch and shared-draft saving ship (`STY-183`, `STY-186`, `STY-187`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: API + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-183 (hard), STY-186 (hard), STY-187 (hard), STY-189 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing, §History (Option 30); ADR-017
- **Suggested model**: Opus — multi-roadmap lock ordering (roadmap key sort), partial
  conflict handling and batch-reference UX

## Summary

Lets a Product Lead or Tenant Admin holding private scratches across several roadmaps
promote all of them to their shared drafts in one "Save all" step (`ADR-015` Option 30),
recording one `'save'` change set per roadmap sharing a single `batch_ref` UUID so
coordinated cross-product updates stay linked in history.

## Why this is a placeholder

Per-roadmap saving (`STY-187`) covers the core MVP workflow; multi-roadmap "Save all"
raises partial-failure and cross-roadmap conflict-review questions and was explicitly
deferred (owner, 2026-12-12, R1 #7a & R2 #5a). Promote to `Needs grilling` (with UX
prototyping and an `EPC-026` API story if batched server-side) once leads are editing
multiple roadmaps in API mode.

## Rough shape of the work

_Not acceptance criteria._

- Decide during grilling whether "Save all" runs as one multi-roadmap API call (locking
  roadmaps in ascending UUID order per `ADR-015` _History_ to prevent deadlocks, all-or-
  nothing vs per-roadmap partial settlement) or sequential per-roadmap `POST …/save` calls
  passing a client-supplied `batchRef`.
- Surface a calm "Save all" entry point on `RoadmapsPage` or the navigation sidebar when
  the signed-in editor holds scratches on two or more roadmaps, reporting each roadmap's
  outcome (saved, conflicted, failed) clearly in English and Welsh.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #7a & R2 #5a): record
  cross-roadmap "Save all" (`batch_ref`) as a persistent `Placeholder` outside the initial
  MVP rollout.
