# STY-191: Keep the open roadmap current when a co-lead saves or publishes

- **Status**: Placeholder — agree when to apply a change.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-186 (hard), STY-187 (hard), STY-188 (preferred order), STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Leave a roadmap open and see a co-lead’s changes without hunting for Refresh. Keep the item being read, the open form and the work already done in this tab safe.

## Why this is a placeholder

The original suggestion was a banner asking people to refresh. Decide how to handle a change that would move, replace or remove the item in use.

## Rough shape of the work

_Not acceptance criteria._

- Coordinate the roadmap, items, leads and publication status with the sidebar. Retire Refresh in More and the standalone header action.
- Keep the bases needed for server conflict review. Cover read-only views, loss of edit rights, moves, reordering and open dialogs.
- Coordinate with STY-299 before applying changes around private edits.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #3a, #7a & R2 #5a):
  record background polling for co-lead draft-update awareness as a persistent
  `Placeholder` outside the initial MVP rollout.
- **D2** (owner request, 2026-12-30): remove manual refresh throughout API mode and interrupt only when necessary. This replaces the suggested refresh banner. The agent moved this placeholder from EPC-027 to EPC-033 and separated session activity and shared checks into STY-295 and STY-296.
