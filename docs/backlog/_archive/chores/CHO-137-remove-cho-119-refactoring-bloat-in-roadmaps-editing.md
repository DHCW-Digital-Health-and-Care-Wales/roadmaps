# CHO-137: Remove `CHO-119` refactoring bloat and non-discriminating tests in roadmaps editing

- **Status**: Done — removed ~2,000 LOC of `CHO-119` refactoring bloat and 8 shallow modules across roadmaps editing behind unchanged public seams, replaced non-discriminating guard tests, and passed the editor and full-stack verification gates
- **Type**: Refactor
- **Area**: Domain + Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-005, ADR-006, ADR-008, ADR-010, ADR-012, ADR-014, ADR-015, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

A post-delivery audit of the `CHO-119` complexity pass found roughly 2,000 lines of avoidable code and test bloat across the roadmaps editing, publishing and form-field modules. Mechanical extraction introduced single-caller return-bag hooks, zero-complexity JSX shells, flat reducer sync boilerplate on hooks that already met the complexity cap, an untested command serialization layer for one keyboard handler, and nearly 400 lines of redundant or non-discriminating tests. Done removes those unnecessary abstractions and test filler behind unchanged public seams while keeping all complexity, nesting, duplication and React Compiler checks green.

## Measurement

At commit `0bda9019a`:

| Area                                                                                                                                                                                                                     | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scratch sync (`CHO-122`): `use-roadmap-scratch-sync.ts`, `use-scratch-sync-{hydration,refetches}.ts`, `scratch-sync/save.ts`, `scratch-sync-save.test.ts`                                                                | `484` LOC across 3 hook files (`155 + 258 + 71`, up from `374`), `398` LOC in `save.ts` (`postSave`, duplicate `finishSaveOutcome`, mutable `progress` box), and `89` LOC (`L393–481`, `+92` diff lines in `CHO-122`) in `scratch-sync-save.test.ts` that stay green if `run.current()` guards at `save.ts:334,340` are deleted                                                                                                                                                                                                     | Collapse both single-caller sub-hooks back into `use-roadmap-scratch-sync.ts` keeping the two `useEffectEvent` callbacks; simplify `save.ts`; replace the 2 non-discriminating tests with discriminating ones (~`190–230` LOC recoverable)                                                                                                                                                                                                                                                                                                                                                                                     |
| Pending changes (`CHO-123`): `pending-changes/{save-undos,settlement}.ts`                                                                                                                                                | `226` + `97` LOC; duplicated roadmap/item field undo loops, 5-arg mutate-or-allocate `updateItemFieldUndos` + `MutableItemUndo`, unnecessary `mergeItemReverseEdits` (`mergeReverseEdits` was already `cog 12`), internal-only `mergeReverseEdits` export                                                                                                                                                                                                                                                                           | Unify field save-undos with one generic helper over `FieldChanges<F>`, inline `mergeItemReverseEdits` with object spreads, and merge `save-undos.ts` into `settlement.ts` (~`75–90` LOC recoverable)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Publishing & save orchestration (`CHO-124`): `roadmap-publishing.tsx`, `use-publish-confirmation.ts`, `use-publish.ts`, `use-controller-save.ts`                                                                         | `575` / `239` / `279` / `438` LOC; 16-field `derivePublishingState`/`PublishingView` bag, 15-prop `RoadmapPublishingDialogs` + 5-closure `DialogNoticeGetters`/`noticeGetters`, 8-field `shouldCloseUnconfirmedDialog`, `runApiDraftSave` + `{ notice, clearInputs }` bag, and double-dispatching `settleReadBackOutcome`                                                                                                                                                                                                           | Inline `derivePublishingState`, `RoadmapPublishingDialogs`, `shouldCloseUnconfirmedDialog`, `runApiDraftSave`, and the trivial/read-back cases of `settleSaveOutcome`; return `PublishNotice \| null` from `mapControllerSaveResult` (~`220–240` LOC recoverable)                                                                                                                                                                                                                                                                                                                                                              |
| API publication review hooks (`CHO-125`): `use-publish-snapshot.ts`, `use-unpublish-roadmap.ts`, `use-snapshot-publication-review.ts`, `publication-dialog-scope.ts`, `publish-snapshot-write.ts`, plus 2 test suites    | `333` / `595` / `672` / `39` / `161` prod LOC (`+575` net to clear one `cog 21` hit; `usePublishSnapshot` was `cog 10`, `useUnpublishRoadmap` `cog 13`) with flat `useReducer` + double-evaluated render `sync`, 10-field `UnpublishWriteDeps` bags, dead `"keep-open"` branch, and `+305` test LOC (`968` + `551` total) with redundant `(b)`, non-discriminating `(d)` and duplicated `(e)` sub-cases                                                                                                                             | Drop the flat reducers and `createInitial*State` bags, inline single-caller unpublish helpers and `buildPublishSnapshotQuestion`, consolidate or fold `publication-dialog-scope.ts` (keeping `settle-publication-write.ts`, `publish-snapshot-write.ts`, `classifyPublishConflict`), and trim the `+305` LOC test additions to isolated discriminating cases (~`750+` LOC recoverable)                                                                                                                                                                                                                                         |
| Item editing & form fields (`CHO-128`): `details-{field,commands,outline-editor}.*`, `tags-{field,editor-sections,messages}.*`, `{editable-item,use-editable-item}.*`, `use-item-dialog.ts`, `edit-form{,-validation}.*` | `2,870` LOC across the 11 listed files (`3,253` LOC / `+906` net prod LOC across all 13 `CHO-128` files when only pre-PR keyboard handling, `useItemDialog` and `EditableItem` exceeded `cog 15`): untested `398`-LOC `details-commands.ts` + 9-prop `DetailsOutlineList`; `+187` LOC split of `cog 4` `tags-field.tsx`; zero-state `useEditableItemActions` bag (`0` cog saved); 4 micro-wrappers + `DistributiveOmit` in `use-item-dialog.ts`; `EditFormFooter` + `validateEditForm`/`formatFieldError` bags on `cog 1–2` callers | Delete `details-commands.ts` and replace `keyOutcome` / `enterKeyOutcome` / `backspaceKeyOutcome` / `arrowUpKeyOutcome` / `arrowDownKeyOutcome` with direct per-key handlers beside `DetailsEditor`; fold `tags-editor-sections.tsx` and `tags-messages.ts` back into `tags-field.tsx`; delete `useEditableItemActions` and fold `useEditableItemFocus` privately into `editable-item.tsx`; inline the 4 micro-wrappers and simplify `use-item-dialog.ts`; inline `EditFormFooter` and `confirmed()`/`formatFieldError` while keeping `lengthError`/`dateError`/`fieldError` and `DateInputField` (~`700–790` LOC recoverable) |

Re-measure on pickup with:

```sh
wc -l \
  apps/editor/src/features/roadmaps/editing/use-roadmap-scratch-sync.ts \
  apps/editor/src/features/roadmaps/editing/use-scratch-sync-hydration.ts \
  apps/editor/src/features/roadmaps/editing/use-scratch-sync-refetches.ts \
  apps/editor/src/features/roadmaps/editing/scratch-sync/save.ts \
  apps/editor/src/features/roadmaps/editing/scratch-sync-save.test.ts \
  apps/editor/src/features/roadmaps/editing/pending-changes/save-undos.ts \
  apps/editor/src/features/roadmaps/editing/pending-changes/settlement.ts \
  apps/editor/src/features/roadmaps/editing/roadmap-publishing.tsx \
  apps/editor/src/features/roadmaps/editing/use-publish-confirmation.ts \
  apps/editor/src/features/roadmaps/editing/use-publish.ts \
  apps/editor/src/features/roadmaps/editing/use-controller-save.ts \
  apps/editor/src/features/roadmaps/editing/use-publish-snapshot.ts \
  apps/editor/src/features/roadmaps/editing/use-unpublish-roadmap.ts \
  apps/editor/src/features/roadmaps/editing/use-unpublish-roadmap.test.tsx \
  apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.ts \
  apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx \
  apps/editor/src/features/roadmaps/editing/publication-dialog-scope.ts \
  apps/editor/src/features/roadmaps/editing/publish-snapshot-write.ts \
  apps/editor/src/features/roadmaps/editing/details-field.tsx \
  apps/editor/src/features/roadmaps/editing/details-commands.ts \
  apps/editor/src/features/roadmaps/editing/details-outline-editor.tsx \
  apps/editor/src/features/roadmaps/editing/tags-field.tsx \
  apps/editor/src/features/roadmaps/editing/tags-editor-sections.tsx \
  apps/editor/src/features/roadmaps/editing/tags-messages.ts \
  apps/editor/src/features/roadmaps/editing/editable-item.tsx \
  apps/editor/src/features/roadmaps/editing/use-editable-item.ts \
  apps/editor/src/features/roadmaps/editing/use-item-dialog.ts \
  apps/editor/src/features/roadmaps/editing/edit-form.tsx \
  apps/editor/src/features/roadmaps/editing/edit-form-validation.ts
```

## Acceptance criteria

### S1: Scratch sync, pending changes and publishing orchestration drop shallow splits and return bags

**Given** the roadmaps editing modules touched by [CHO-122](CHO-122-clean-scratch-sync-tail-and-deepen-scratch-sync-hook.md), [CHO-123](CHO-123-decompose-pending-changes-and-its-test-suite.md) and [CHO-124](CHO-124-decompose-roadmap-publishing-and-save-orchestration.md)
**When** the unnecessary single-caller sub-hooks, parameter/return bags, and fragmented save/settlement wrappers named in Measurement are collapsed back into their owning modules
**Then** `use-scratch-sync-hydration.ts`, `use-scratch-sync-refetches.ts` and `pending-changes/save-undos.ts` are removed, `RoadmapPublishing`, `usePublishConfirmation`, `usePublish`, `useControllerSave`, `scratch-sync/save.ts` and `pending-changes/settlement.ts` keep their existing public exports and behaviour with materially lower LOC, and the existing cohesive extractions (`writes.ts`, `publication.ts`, `hydration.ts`, `unsynced-changes.ts`, `publish-outcome-notice.tsx`, `sheets-publish.ts`, `use-publishing-notices.ts`, `use-roadmap-discard.ts`) are preserved.

### S2: API publication review hooks drop flat reducer sync boilerplate and dead paths

**Given** the three API publication hooks refactored by [CHO-125](CHO-125-consolidate-api-publication-review-hook-state.md)
**When** the flat `useReducer` + double-evaluated render-phase `sync` boilerplate, `createInitial*State` bags, single-caller `UnpublishWriteDeps` extractions, dead `"keep-open"` path, and trivial `publication-dialog-scope.ts` wrappers are replaced with direct `useState` (and, where shared notice retention earns its keep, one cohesive notice helper/hook) while preserving `settle-publication-write.ts`, `publish-snapshot-write.ts` and `classifyPublishConflict`
**Then** all three hooks preserve their public signatures, permission-loss, scope-change, conflict and stale-read invariants with materially lower LOC and zero dead settlement branches.

### S3: Item editing and form-field modules drop single-caller command layers, section shells and zero-cog bags

**Given** the item-editing and form-field modules refactored by [CHO-128](CHO-128-refactor-item-editing-and-form-field-modules.md)
**When** `details-commands.ts`, `tags-editor-sections.tsx`, `tags-messages.ts`, `use-editable-item.ts` and `edit-form-validation.ts` are collapsed into their owning modules (keeping `edit-form-fields.ts`, `edit-form-field-row.tsx`'s `DateInputField`, `lengthError`/`dateError`/`fieldError`, and direct per-key handlers beside `DetailsEditor` replacing `keyOutcome` / `enterKeyOutcome` / `backspaceKeyOutcome` / `arrowUpKeyOutcome` / `arrowDownKeyOutcome`) and `use-item-dialog.ts` drops its micro-wrappers and `DistributiveOmit` workaround
**Then** public component/hook props remain unchanged, every keyboard, paste, focus-return and validation behaviour stays identical, and if [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) is still live its Measurement paths are kept accurate.

### S4: Non-discriminating and redundant editing tests are replaced with discriminating coverage

**Given** the test additions in `scratch-sync-save.test.ts` (`CHO-122`), `use-snapshot-publication-review.test.tsx` (`CHO-125`) and `use-unpublish-roadmap.test.tsx` (`CHO-125`)
**When** the microtask-monkey-patching tests in `scratch-sync-save.test.ts` are replaced with tests that fail red if either `if (!run.current())` guard in `scratch-sync/save.ts` is removed, and the redundant `(b)`, non-discriminating `(d)` and duplicated `(e)` sub-cases in the two publication-hook suites are trimmed into isolated discriminating tests
**Then** every retained guard test is verified red when its production guard is broken and green when restored, with no net loss of behavioural coverage.

### S5: Workspace quality, complexity, React Compiler and test gates remain green

**Given** all refactors in S1–S4
**When** the editor verification gate runs
**Then** `pnpm editor:typecheck`, `pnpm editor:lint` (`--max-warnings=0`, `sonarjs/cognitive-complexity <= 15`, `max-depth <= 4`, zero new lint suppressions), `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs`, `apps/editor/build/react-compiler-coverage.test.ts` (`100%` coverage with zero manual memoisation), `pnpm editor:test`, `pnpm editor:build`, and the affected Playwright E2E suites pass with zero user-visible or accessibility regressions.

## Decisions

- **D1** (owner, 2026-12-20, `CHO-119` post-delivery audit): group the 13 audited `CHO-119` PRs into four area-scoped `Proposed` cleanup chores (`CHO-137`–`CHO-140`) that preserve public interfaces and focus on removing single-caller return/parameter bags, shallow file/wrapper splits and non-discriminating test bloat.
- **D2** (agent, 2026-12-20): keep `EditFormField<F>` and `EditableItemProps` public interfaces unchanged here; optional public-interface changes stay in [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) (Q2–Q3).

## Out of scope

- Public component and type interface changes (`EditFormField<F>`, `EditableItemProps`), owned by [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md).
- Any user-visible UI, copy, focus or behaviour change.
- Retiring Google Sheets publishing modules, owned by [EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).
- Changes to `.agents/skills/quality-review/SKILL.md` (handled separately by the owner).

## Delivery

### Departures

- S2 renamed `publication-dialog-scope.ts` to `use-publication-notice.ts` (taking an explicit `isRefusal` predicate per caller) and unified both publication write flows on `PublicationDialogSettlement = "close" | "keep-open"` (dropping the dead `"expired"` settlement value).
- S2 keeps a private `useLatestDraft` in `use-snapshot-publication-review.ts`. It reconciles the latest version learned during a conflict or reconnect with later list reads and looks up metadata in the current person's tenant cache. Inlining this concern pushed the review hook above the complexity limit.
- S3 keeps a local `dialogProps` function for the two item forms. React Compiler rejected passing the opener ref through it, so the caller attaches the opener after TypeScript infers the add or edit props.
- S3 shares the live region and its repeated-announcement behaviour between Tags and Details in `opening-field.tsx`, outside the fixed measurement list. Each field still owns its Undo button, message and focus handling.

### Contract for dependents

Public component props, hook signatures and the pending-changes facade are unchanged. No change to the shared data source, Sheets writes, API calls or user-facing text. CHO-136 retains the optional interface decisions.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `scratch-sync-save.test.ts`, `pending-changes-settlement.test.ts` and `use-publish-draft-save.test.tsx` cover queued writes, undo rebasing, conflicts and deferred saves.                                                                                                                                                                                                                                                                                                                        |
| S2       | `use-publish-snapshot.test.tsx`, `use-snapshot-publication-review.test.tsx` and `use-unpublish-roadmap.test.tsx` cover pinned targets, reconnect, access changes, conflicts and stale answers.                                                                                                                                                                                                                                                                                                   |
| S3       | `roadmap-detail-page-details.test.tsx`, `roadmap-detail-page-tags.test.tsx`, `roadmap-detail-page-last-updated.test.tsx` and the browser focus and accessibility suites exercise key handling, paste, validation and focus return.                                                                                                                                                                                                                                                               |
| S4       | Removing the tag and PUT guards separately caused a second PUT and an unexpected Save POST respectively. In both publication suites disabling permission closure or scope closure left the dialog open. Bypassing the write scope changed the cached publication in each case. Removing same-session retention lost the refusal on detach, ignoring let-go retained it on person mismatch, and skipping the unpublish refusal handler lost its notice. All cases passed again after restoration. |
| S5       | Local workspace and editor verification, including React Compiler coverage and browser suites.                                                                                                                                                                                                                                                                                                                                                                                                   |
