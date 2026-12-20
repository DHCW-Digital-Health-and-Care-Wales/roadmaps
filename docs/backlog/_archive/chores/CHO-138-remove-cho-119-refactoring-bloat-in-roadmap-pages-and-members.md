# CHO-138: Remove `CHO-119` refactoring bloat in roadmap pages, history panel and members

- **Status**: Done — removed ~950 LOC of `CHO-119` refactoring bloat and 10 single-caller modules across roadmap pages, history panel and members behind unchanged public seams, and passed the editor and full-stack verification gates
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

A post-delivery audit of the `CHO-119` complexity pass found roughly 1,100–1,200 lines of avoidable bloat across the roadmap detail page, roadmap header, snapshot viewing page, version-history panel and member management modules. Mechanical splitting introduced 18- and 21-field return-bag hooks, zero-complexity single-use wrapper components, multi-layer prop-drilling chains and a five-file split for one complex error handler. Done collapses those pass-through shells and bags behind unchanged public seams while keeping all complexity, nesting, duplication and React Compiler checks green.

## Measurement

At commit `0bda9019a`:

| Area                                                                                                                                                                                                                                                                                        | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Detail page & header (`CHO-126`): `roadmap-detail-page.tsx`, `roadmap-detail/{use-roadmap-view-state,use-roadmap-publication-controls}.*`, `roadmap-header{,-details,-controls}.tsx`                                                                                                        | `421` + `121` + `187` + `298` + `129` + `175` LOC (`+360` net prod LOC): 18-field `useRoadmapViewState` bag (`RoadmapView` is `cog 7` without it); zero-state `RoadmapHeaderDetails` (`+103` LOC of 12-prop forwarding); 18-prop mirroring to `RoadmapHeaderControls`; 20-line param-bag `deriveHeaderPublishedState`; 22-line `moreMenuPublishedState` around a 1-line ternary                                                                                                                                | Delete `use-roadmap-view-state.ts` and `roadmap-header-details.tsx`; inline `deriveHeaderPublishedState` and `moreMenuPublishedState`; co-locate `RoadmapHeaderControls` privately in `roadmap-header.tsx` passing `header={props}` unless `CHO-136` Q1 already grouped `RoadmapHeaderProps` (~`275` LOC recoverable)                                                                                                                                                                   |
| Snapshot page, history panel & positioning (`CHO-127`): `roadmap-snapshot-page.tsx`, `roadmap-snapshot/{use-roadmap-snapshot-page-state,loaded-snapshot-view,snapshot-status-panels}.*`, `snapshot-history-{panel,body,list}.tsx`, `{use-history-panel-position,history-panel-geometry}.ts` | `149` + `170` + `210` + `236` + `230` + `225` + `130` + `330` + `131` LOC (`+583` net prod LOC, 3 → 9 files, all 6 new files single-caller): 21-field `useRoadmapSnapshotPageState` bag; ~`100` LOC `LoadedSnapshotStaleAlert`/`buildStaleAlert`/`LoadedSnapshotNotices` (`0` cog saved); four `cog 0` wrappers in `snapshot-status-panels.tsx`; 5-component history prop-drilling chain (`+215` LOC); 3 single-use sub-hooks + return-bag coordinator + `createHistoryPanelDom` on a `cog 0` hook             | Replace the 21-field bag with a narrowed phase boundary (or discriminated union); delete `LoadedSnapshotStaleAlert`/`buildStaleAlert`/`LoadedSnapshotNotices` and pass `notice?: ReactNode`; inline the four `cog 0` status panels; delete `snapshot-history-list.tsx`, `SnapshotHistoryBody`, `SnapshotHistoryPagination` and micro-wrappers; collapse the 3 positioning sub-hooks and `createHistoryPanelDom` back into `useHistoryPanelPosition` (~`450–500` LOC recoverable)        |
| Members (`CHO-129`): `manage-member-{panel,sections}.tsx`, `use-invitation-controls.tsx`, `invitation-dialogs.tsx`, `pending-invitations.tsx`, `use-member-write.ts`, `member-write-{types,cache,session,settlement}.ts`                                                                    | `362` + `305` + `170` + `215` + `197` + `165` + `115` + `116` + `60` + `360` LOC (`+571` net prod LOC across 3 clusters): `ManageMemberRoadmapsSection` homonym wrapper + `MemberRoleSection`/`RemoveMemberSection` + stacked `deriveAccessState`→`useManageMemberAccess` bags + `useUnassignConfirmation`; `cog 0` `InvitationPendingSection` + `InvitationNoticeKey` + 11-prop `InvitationDialogs` + `deriveInvitationView`/`activeFocusTarget`; 5-file `use-member-write` split + `settleNonRefusalFailure` | Inline the 3 member sections and `useUnassignConfirmation` into `ManageMemberPanel`, fold `deriveAccessState` into `useManageMemberAccess`, and delete `manage-member-sections.tsx`; delete `InvitationPendingSection`, `InvitationNoticeKey`, `InvitationDialogs`, `deriveInvitationView` and `activeFocusTarget`; collapse `member-write-{types,cache,session}.ts` into `member-write-settlement.ts` (2-file split) and inline `settleNonRefusalFailure` (~`400–450` LOC recoverable) |

Re-measure on pickup with:

```sh
wc -l \
  apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx \
  apps/editor/src/features/roadmaps/pages/roadmap-detail/use-roadmap-view-state.ts \
  apps/editor/src/features/roadmaps/pages/roadmap-detail/use-roadmap-publication-controls.tsx \
  apps/editor/src/features/roadmaps/components/roadmap-header.tsx \
  apps/editor/src/features/roadmaps/components/roadmap-header-details.tsx \
  apps/editor/src/features/roadmaps/components/roadmap-header-controls.tsx \
  apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.tsx \
  apps/editor/src/features/roadmaps/pages/roadmap-snapshot/use-roadmap-snapshot-page-state.ts \
  apps/editor/src/features/roadmaps/pages/roadmap-snapshot/loaded-snapshot-view.tsx \
  apps/editor/src/features/roadmaps/pages/roadmap-snapshot/snapshot-status-panels.tsx \
  apps/editor/src/features/roadmaps/components/snapshot-history-panel.tsx \
  apps/editor/src/features/roadmaps/components/snapshot-history-body.tsx \
  apps/editor/src/features/roadmaps/components/snapshot-history-list.tsx \
  apps/editor/src/features/roadmaps/hooks/use-history-panel-position.ts \
  apps/editor/src/features/roadmaps/hooks/history-panel-geometry.ts \
  apps/editor/src/features/members/components/manage-member-panel.tsx \
  apps/editor/src/features/members/components/manage-member-sections.tsx \
  apps/editor/src/features/members/components/use-invitation-controls.tsx \
  apps/editor/src/features/members/components/invitation-dialogs.tsx \
  apps/editor/src/features/members/components/pending-invitations.tsx \
  apps/editor/src/features/members/use-member-write.ts \
  apps/editor/src/features/members/member-write-types.ts \
  apps/editor/src/features/members/member-write-cache.ts \
  apps/editor/src/features/members/member-write-session.ts \
  apps/editor/src/features/members/member-write-settlement.ts
```

## Acceptance criteria

### S1: Roadmap detail page and header drop return-bag and zero-state prop-mirroring shells

**Given** the roadmap detail and header modules touched by [CHO-126](CHO-126-deepen-roadmap-detail-page-and-header.md)
**When** `use-roadmap-view-state.ts` and `roadmap-header-details.tsx` are removed and inlined, `deriveHeaderPublishedState` and `moreMenuPublishedState` are inlined, and `RoadmapHeaderControls`'s 18-prop mirroring is removed (co-locating it privately in `roadmap-header.tsx` if `RoadmapHeaderProps` remains flat, while keeping `useRoadmapPublicationControls` and `roadmap-items-area.tsx`)
**Then** `RoadmapHeader` and `RoadmapDetailPage` preserve their public props and sticky/focus/publication behaviour with materially lower LOC, and if [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) is still live its Q1 Measurement paths stay accurate.

### S2: Snapshot page, history panel and positioning hook drop multi-layer wrappers and flat bags

**Given** the snapshot viewing and history panel modules touched by [CHO-127](CHO-127-deepen-snapshot-viewing-and-history-panel.md)
**When** `useRoadmapSnapshotPageState`'s 21-field flat bag is replaced with a narrowed phase boundary (or discriminated union), `LoadedSnapshotStaleAlert`/`buildStaleAlert`/`LoadedSnapshotNotices` and `snapshot-status-panels.tsx`'s four `cog 0` wrappers are inlined, the history panel drops `snapshot-history-list.tsx`, `SnapshotHistoryBody`, `SnapshotHistoryPagination` and its three micro-wrappers (retaining `HistoryContent` and `HistoryPaginationFooter`), and `useHistoryPanelPosition` collapses its three single-use sub-hooks and `createHistoryPanelDom`
**Then** snapshot loading, stale-read alerts, history pagination, scroll/reading-position restoration and focus-return behaviour remain identical with materially fewer files and lower LOC.

### S3: Member management and invitation modules drop pass-through wrappers and over-split plumbing files

**Given** the members modules touched by [CHO-129](CHO-129-refactor-members-and-assignments-modules.md)
**When** `manage-member-sections.tsx` is removed (keeping `MemberPanelHeader` and `ManageMemberAlerts` file-local and inlining `ManageMemberRoadmapsSection`, `MemberRoleSection`, `RemoveMemberSection` and `useUnassignConfirmation`), `deriveAccessState` folds into `useManageMemberAccess`, `InvitationPendingSection`/`InvitationNoticeKey`/`InvitationDialogs`/`deriveInvitationView`/`activeFocusTarget` are removed (keeping `invitationNoticeKey`, `ReissueInvitationQuestion` and `InvitationDialog`), and `member-write-{types,cache,session}.ts` collapse into `member-write-settlement.ts` with `settleNonRefusalFailure` inlined
**Then** all public exports of `ManageMemberPanel`, `PendingInvitations`, `useInvitationControls` and `useMemberWrite` preserve their contracts and focus/access-warning/write-settlement behaviour, while keeping the already-clean `use-lead-write.ts`, `role-change-warnings.tsx` and `assigned-roadmaps.ts` unchanged.

### S4: Workspace quality, complexity, React Compiler and test gates remain green

**Given** all refactors in S1–S3
**When** the editor verification gate runs
**Then** `pnpm editor:typecheck`, `pnpm editor:lint` (`--max-warnings=0`, `sonarjs/cognitive-complexity <= 15`, `max-depth <= 4`, zero new lint suppressions), `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs`, `apps/editor/build/react-compiler-coverage.test.ts` (`100%` coverage with zero manual memoisation), `pnpm editor:test`, `pnpm editor:build`, and the affected Playwright E2E suites pass with zero user-visible or accessibility regressions.

## Decisions

- **D1** (owner, 2026-12-20, `CHO-119` post-delivery audit): group the 13 audited `CHO-119` PRs into four area-scoped `Proposed` cleanup chores (`CHO-137`–`CHO-140`) that preserve public interfaces and focus on removing single-caller return/parameter bags and shallow wrapper splits.
- **D2** (agent, 2026-12-20): keep `RoadmapHeaderProps` flat in this chore; optional grouping into `publication` and `actions` prop objects stays in [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) (Q1).

## Out of scope

- Grouping public `RoadmapHeaderProps` into `publication` and `actions` objects, owned by [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md).
- Any user-visible UI, copy, focus, keyboard or accessibility change.
- Changes to `.agents/skills/quality-review/SKILL.md` (handled separately by the owner).

## Delivery

### Departures

- S2 renamed `snapshot-history-body.tsx` (`HistoryContent`) to `snapshot-history-content.tsx` (`SnapshotHistoryContent`) once `SnapshotHistoryBody` moved into `SnapshotHistoryPanel`, matching sibling `snapshot-history-panel.tsx` and `snapshot-history-row.tsx`.

### Contract for dependents

The public page, header, history, positioning and member interfaces are unchanged. [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) Q1 still owns the choice of grouping header props. The data-source contracts and write behaviour are unchanged.

### Scenario evidence

Measured files dropped from 25 to 15 (5,207 to 4,254 LOC).

| Scenario | Held by                                                                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `roadmap-header.test.tsx`, the roadmap detail page suites, and `roadmap-snapshot-page-publishing.test.tsx` cover sticky controls, focus hand-off, refresh and publication.                        |
| S2       | `roadmap-snapshot-page.test.tsx`, `snapshot-history-panel.test.tsx`, `use-history-panel-position.test.tsx` and the browser history suites cover loading, selective retry, pagination and focus.   |
| S3       | `members-page-assignments.test.tsx`, `members-page-changes.test.tsx`, `members-page-invitations.test.tsx`, `use-member-write.test.tsx` and `use-member-write-assignments.test.tsx` cover members. |
| S4       | Local workspace, editor and full-stack verification, including React Compiler coverage and browser accessibility suites.                                                                          |
