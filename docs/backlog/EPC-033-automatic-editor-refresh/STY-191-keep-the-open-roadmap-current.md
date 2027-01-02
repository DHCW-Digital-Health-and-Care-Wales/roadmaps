# STY-191: Keep the open roadmap current when a co-lead saves or publishes

- **Status**: Placeholder — shape how to recover work on a removed item.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-186 (hard), STY-187 (hard), STY-188 (preferred order), STY-296 (hard), STY-297 (preferred order), STY-306 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Leave a roadmap open and see a co-lead’s changes without hunting for Refresh. Keep the item being read, the open form and the work already done in this tab safe.

## Why this is a placeholder

Decide how someone can recover wording without reintroducing an item a co-lead removed. Cover moves and reordering around the active item.

## Rough shape of the work

_Not acceptance criteria._

- Coordinate the roadmap, items, leads and publication status with the sidebar. Retire **Refresh** in **Manage** (formerly **More**) and the standalone header action.
- Keep the bases needed for server conflict review. Cover read-only views, loss of edit rights, moves, reordering and open dialogs.
- Coordinate with STY-299 before applying changes around private edits.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #3a, #7a & R2 #5a):
  record background polling for co-lead draft-update awareness as a persistent
  `Placeholder` outside the initial MVP rollout.
- **D2** (owner request, 2026-12-30): remove manual refresh throughout API mode and interrupt only when necessary. This replaces the suggested refresh banner. The agent moved this placeholder from EPC-027 to EPC-033 and separated session activity and shared checks into STY-295 and STY-296.
- **D3** (owner, 2026-12-30, EPC-033 R1 Q8): when a co-lead removes an
  item, keep the person’s edits available for recovery while authorised.
  Explain the removal when they next act on the item or try to save.
  Never silently drop the wording or restore the item during a check.
  Coordinate with STY-299 before reconciling private edits.
- **D4** (agent, 2026-12-30, applying D2): remove the Viewer’s **Refresh**
  button from STY-306 S2 once automatic checks cover the roadmap. Keep the
  Cards and Compact switch. If this ships first, STY-306 must leave Refresh out.
- **D5** (agent, 2027-01-02, from STY-296 D4, D6, D8): reuse the editor-wide
  **Update automatically** setting, paused status line, **Check now** and
  **Turn on** once the roadmap page opts in; leave **Check now** (while
  updates are off) out of D2’s removal of manual refresh. Until this story
  ships, the roadmap page keeps its existing **Refresh** controls and the
  setting does nothing there.
- **D6** (agent, 2027-01-02, from STY-297 D2, D4, D5): once this story opts
  the roadmap page into automatic checks, retire `AssignedLeads`’s data-only
  **Retry** button, hold routine automatic data checks and commits while
  `AssignedLeadsPanel` (or its confirmation dialog) is visibly open—keeping
  passive `/me` (adding it here if `STY-297` has not shipped yet), session
  checks, initial-load recovery and `STY-295 S8` rechecks live and catching up
  on close—and apply `STY-297 D4`’s access-loss notice when `canManageLeads`
  is lost mid-visit (covering both read and write `403` refusals, and
  confirming via agreed fresh `roadmaps` + `assignments` reads alongside `/me`,
  excluding brief `useLeadsCheck` disagreements; while held open, per-roadmap
  unassignment of a Product Lead whose `/me` stays unchanged is learned on
  submit `403` or the close catch-up—test that case, including notice and
  focus behaviour, and review `RR-13` wording at delivery for the held window).
