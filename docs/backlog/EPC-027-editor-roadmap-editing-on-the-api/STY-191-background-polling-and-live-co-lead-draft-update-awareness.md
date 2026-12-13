# STY-191: Background polling and live co-lead draft-update awareness

- **Status**: Placeholder — follow-on multi-user drafting enhancement after core
  conflict-safe saving and version guards (`STY-183`–`STY-188`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: Features/UI + Infrastructure + API + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-186 (hard), STY-187 (hard), STY-188 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing; ADR-017; ADR-018 §Sessions,
  §The editor; ADR-019; ADR-020
- **Suggested model**: Sonnet — periodic/focus revision polling and calm non-disruptive
  refresh notice without disrupting open edit forms

## Summary

Notifies a Product Lead, Tenant Admin or Viewer sitting on an idle roadmap page in API
mode when a co-lead saves a newer shared draft or changes the roadmap's published
snapshot, showing a calm refresh cue so co-leads spot overlapping work earlier rather than
only when saving or refreshing manually.

## Why this is a placeholder

The initial API-mode drafting and publishing rollout (`STY-183`–`STY-189`; owner,
2026-12-12, R1 #3a & #7a) prevents multi-user errors natively through field-level
three-way merge + `ConflictReviewDialog` on Save, `expectedVersion` on `PUT …/scratch`,
explicit `snapshotId` on `POST …/publish` and manual Refresh (`createQueryClient` keeps
`refetchOnWindowFocus: false`). Background polling while a tab sits idle is deferred to
keep the MVP minimal.
Promote to `Needs grilling` once multi-user feedback shows leads need proactive idle
awareness.

## Rough shape of the work

_Not acceptance criteria._

- Evaluate lightweight revision polling (reusing `GET /roadmaps` / `GET …/items` with
  conditional `ETag`/`304`, or a minimal revision-check endpoint if needed) paused while
  the tab is hidden or an edit dialog/panel is open. Because `ADR-018` _The editor_
  currently states "Any request to the API counts as activity", preventing background
  polling from extending the 60-minute idle session timeout requires a **server-side**
  exemption and an `ADR-018` amendment (not a client-only guard).
- When the server's shared-draft revision or published snapshot advances ahead of what the
  page loaded, show a calm, accessible banner ("Updated by a co-lead — Refresh to see the
  latest draft") without discarding open form input or private scratch edits.
- Keep Google Sheets mode untouched and provide complete English and Welsh copy.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #3a, #7a & R2 #5a):
  record background polling for co-lead draft-update awareness as a persistent
  `Placeholder` outside the initial MVP rollout.
