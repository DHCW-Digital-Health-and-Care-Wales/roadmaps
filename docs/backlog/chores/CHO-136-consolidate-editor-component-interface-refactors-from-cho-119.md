# CHO-136: Consolidate optional editor component interface refactors logged during `CHO-119`

- **Status**: Needs grilling — three optional editor prop and field-schema interface refactors logged under `CHO-119` D10 await owner scope selection (Q1–Q3)
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002
- **Delivered**: _(PR link in merge history)_

## Summary

Every `CHO-119` sub-chore preserved existing public component and type interfaces so complexity and maintainability refactors stayed behaviour-preserving and low-churn (`CHO-119` D10). Across the 14 sub-chores, `CHO-126` and `CHO-128` identified three optional interface cleanups that would trim wide flat prop lists and eliminate invalid edit-form field-flag combinations at compile time. Done selects which of those three refactors are worth doing (or closes them out as Won't do) and delivers the chosen interface simplifications with zero user-visible, accessibility or React Compiler regressions.

## Measurement

At commit `3732d7df` (post `CHO-126` and `CHO-128`):

| Area                                                                          | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                   | Verdict                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/features/roadmaps/components/roadmap-header.tsx` (`CHO-126`) | `298` LOC; `RoadmapHeaderProps` declares `22` flat props (`6` publication-status props + `7` action props) re-threaded into `roadmap-header-controls.tsx` (`175` LOC) and `roadmap-header-details.tsx` (`129` LOC); `2` callers (`roadmap-detail-page.tsx`, `roadmap-header.test.tsx`)                                                                                                                                                        | Optional grouping into `publication` and `actions` prop objects shrinks `RoadmapHeaderProps` to ~`9` cohesive props and drops duplicated prop declarations (Q1)                                              |
| `apps/editor/src/features/roadmaps/editing/edit-form-fields.ts` (`CHO-128`)   | `132` LOC; `EditFormField<F>` uses `6` optional mutually-exclusive mode flags (`fixed?`, `options?`, `many?`, `tags?`, `details?`, `date?`) plus required `multiline: boolean`; `10` boilerplate `multiline: false` lines across `use-roadmap-choices.tsx` (`3`), `edit-roadmap-form.tsx` (`1`) and `item-form.tsx` (`6`); implicit flag precedence chains in `edit-form-field-row.tsx` (`251` LOC) and `edit-form-validation.ts` (`125` LOC) | Optional discriminated union by `kind` (`"text" \| "choice" \| "many" \| "tags" \| "details" \| "date" \| "fixed"`) makes invalid combinations unrepresentable and enables exhaustive `switch` dispatch (Q2) |
| `apps/editor/src/features/roadmaps/editing/editable-item.tsx` (`CHO-128`)     | `273` LOC (`use-editable-item.ts` `255` LOC); `EditableItemProps` declares `18` flat props (`4` focus/opener props + `4` move/edit/remove callbacks) unpacked per row by `ItemList` (`roadmap-items.tsx`) from its bundled `cardHandlers` and re-packed into `useEditableItemFocus` and `useEditableItemActions`; `1` caller (`roadmap-items.tsx`)                                                                                            | Optional grouping into `focus` and `handlers` prop objects shrinks `EditableItemProps` to ~`10` cohesive props and removes per-row unpack/re-pack plumbing (Q3)                                              |

Re-measure at promotion with:

```sh
wc -l apps/editor/src/features/roadmaps/components/roadmap-header*.tsx apps/editor/src/features/roadmaps/editing/edit-form-*.ts* apps/editor/src/features/roadmaps/editing/*editable-item.ts*
rg -n 'multiline:\s*false' apps/editor/src/features/roadmaps/
```

## Acceptance criteria

### S1: Owner-selected editor component interface refactors simplify public seams without behaviour or visual regressions

**Given** the subset of candidates Q1–Q3 selected by the owner during grilling
**When** each selected interface is refactored and all in-repo callers and unit/component tests are updated in step
**Then** every selected seam compiles cleanly under TypeScript strict mode (`pnpm editor:typecheck`), passes `pnpm editor:lint` (`--max-warnings=0`, including `sonarjs/cognitive-complexity` `≤ 15`, `max-depth` `≤ 4` and `sonarjs` duplication rules), maintains `100%` React Compiler coverage (`apps/editor/build/react-compiler-coverage.test.ts` with zero manual memoisation), keeps internal module imports acyclic, and passes `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs` and all affected editor Vitest and Playwright E2E suites with zero user-visible or accessibility changes.

## Open questions

- **Q1 (`RoadmapHeaderProps`, from [CHO-126](../_archive/chores/CHO-126-deepen-roadmap-detail-page-and-header.md))**: Should `RoadmapHeaderProps` group its publication-status props and header-action props into cohesive `publication` and `actions` objects?
  _Example:_ Today `roadmap-detail-page.tsx` passes `22` flat props to `<RoadmapHeader>`, including `6` publication props (`publishedState`, `hasPrivateEdits`, `publicationActions`, `historyAction`, `publishLatestAction`, `publishRoadmapButton`) and `7` control props, which `RoadmapHeader` destructures and re-declares on `RoadmapHeaderControls` and `RoadmapHeaderDetails`.
  - (a) Group into `publication` and `actions` prop objects declared once beside the child components (recommended) — trims `RoadmapHeaderProps` from `22` flat props to ~`9`, lets `useRoadmapPublicationControls` return the `publication` object directly without 5-prop forwarding, and removes duplicated prop types across `roadmap-header*.tsx`, at the cost of updating `roadmap-detail-page.tsx` and `roadmap-header.test.tsx`.
  - (b) Keep `RoadmapHeaderProps` flat as-is — avoids caller and test churn in `roadmap-detail-page.tsx` and `roadmap-header.test.tsx`, keeping the repeated prop declarations across the three header files.

- **Q2 (`EditFormField<F>`, from [CHO-128](../_archive/chores/CHO-128-refactor-item-editing-and-form-field-modules.md))**: Should `EditFormField<F>` become a discriminated union by `kind` instead of a flat interface of optional mode flags?
  _Example:_ Today `item-form.tsx`, `edit-roadmap-form.tsx` and `use-roadmap-choices.tsx` write `multiline: false` on choice, date, tag and details fields and rely on `EditFormFieldRow`'s `if` chain order (`fixed` → `options && many` → `tags` → `details` → `options` → `date` → text) to interpret mutually-exclusive flags.
  - (a) Convert `EditFormField<F>` to a `kind`-discriminated union (`"text" | "choice" | "many" | "tags" | "details" | "date" | "fixed"`) sharing `{ name, label }` (recommended) — makes invalid flag combinations unrepresentable at compile time, drops all `10` boilerplate `multiline: false` lines across form builders, and replaces implicit precedence chains in `edit-form-field-row.tsx` and `edit-form-validation.ts` with exhaustive `switch` dispatch, at the cost of updating form builders and edit-form tests.
  - (b) Keep the flat optional-flag interface — avoids touching `item-form.tsx`, `edit-roadmap-form.tsx`, `use-roadmap-choices.tsx` and edit-form tests, leaving flag precedence enforced only by runtime order.

- **Q3 (`EditableItemProps`, from [CHO-128](../_archive/chores/CHO-128-refactor-item-editing-and-form-field-modules.md))**: Should `EditableItemProps` group its focus/opener props (`focus`) and item callbacks (`handlers`) into cohesive prop objects?
  _Example:_ Today `ItemList` in `roadmap-items.tsx` already holds a `cardHandlers` bundle, unpacks it into `4` individual callbacks plus `4` focus/opener props per `<EditableItem>`, and `EditableItem` immediately re-packs them for `useEditableItemFocus` and `useEditableItemActions`.
  - (a) Group into `focus` and `handlers` prop objects beside `EditableItem` (recommended) — trims `EditableItemProps` from `18` flat props to ~`10` and removes the unpack/re-pack plumbing between `ItemList`, `EditableItem` and its internal hooks, at the cost of updating its single caller `roadmap-items.tsx` (and any direct tests).
  - (b) Keep `EditableItemProps` flat as-is — avoids touching `roadmap-items.tsx`, keeping the per-row callback/focus re-threading.

## Decisions

- **D1** (owner, 2026-12-19, [CHO-119](../_archive/chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D10 grilling): preserve public interfaces during all `CHO-119` sub-chores and consolidate all logged interface-change candidates into one `Needs grilling` follow-up chore on closeout (`CHO-133`) for explicit owner selection before delivery.

## Out of scope

- Any user-visible UI, copy, focus or behaviour change.
- Changing interfaces in retiring Google Sheets modules (owned by [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) step 4).
- Changing `RoadmapRepository` or `RoadmapScratchRepository` domain ports.
