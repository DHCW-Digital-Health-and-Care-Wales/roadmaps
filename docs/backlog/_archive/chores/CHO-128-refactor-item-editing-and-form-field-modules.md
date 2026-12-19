# CHO-128: Refactor item editing and form field modules (`details-field`, `tags-field`, `edit-form`, `editable-item`, `use-item-dialog`)

- **Status**: Done — refactored all five item-editing and form-field modules (`details-field`, `editable-item`, `use-item-dialog`, `edit-form`, `tags-field`) into cohesive, strictly acyclic, React Compiler-safe modules behind unchanged public seams and pruned the three violating files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-005, ADR-006, ADR-008, ADR-010, ADR-014
- **Suggested model**: Opus — interactive accessible form controls (bilingual outline editor, keyboard/paste tag editor, item dialog and inline item reordering/travel focus)
- **Delivered**: _(PR link in merge history)_

## Summary

The item-editing and form-field cluster holds three `cog > 15` modules — `details-field.tsx` (`628` LOC, `cog 29`), `use-item-dialog.ts` (`267` LOC, `cog 21`) and `editable-item.tsx` (`384` LOC, `cog 17`, `20/8` commits, `#10` hotspot) — alongside two wide, high-churn monolithic functions at or below the cap: `edit-form.tsx` (`EditForm` spans `285` lines at `cog 15`, `19/7` commits) and `tags-field.tsx` (`TagsEditor` spans `348` lines with `5` states / `5` refs / `2` effects). Done refactors all five modules into cohesive React Compiler-safe hooks, pure helpers and subcomponents behind unchanged component/hook interfaces, preserves all keyboard/focus/a11y behaviour, and prunes the violating files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                           | Measurement                                                                                                              | Verdict                                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/editing/details-field.tsx`  | Keyboard/outline handler (`cog 29`, `628` LOC, `5` states / `4` refs / `2` effects)                                      | Extract cohesive pure outline-editing commands and focused subcomponents                             |
| `apps/editor/src/features/roadmaps/editing/editable-item.tsx`  | `EditableItem` (`cog 17`, `384` LOC, `6` refs / `2` effects, `20/8` commits, `#10` hotspot)                              | Extract focused action/reorder/focus helpers behind unchanged `EditableItemProps`                    |
| `apps/editor/src/features/roadmaps/editing/use-item-dialog.ts` | `useItemDialog` (`cog 21`, `267` LOC, `11/8` commits)                                                                    | Extract focused dialog-state/submission helpers behind unchanged hook signature                      |
| `apps/editor/src/features/roadmaps/editing/edit-form.tsx`      | `EditForm` (`285` lines in one function, `cog 15` on the cap, `489` LOC, `19/7` commits; sub-15 target per `CHO-119` D6) | Extract cohesive validation/submission/focus helpers and layout sections behind unchanged `EditForm` |
| `apps/editor/src/features/roadmaps/editing/tags-field.tsx`     | `TagsEditor` (`348` lines in one function, `545` LOC, `5/5/2` hooks; sub-15 target per `CHO-119` D6)                     | Extract cohesive tag-input/suggestion/chip helpers behind unchanged `TagsField`                      |

## Acceptance criteria

### S1: All five item-editing and form-field modules are cleanly refactored with React Compiler coverage

**Given** `details-field.tsx`, `editable-item.tsx`, `use-item-dialog.ts`, `edit-form.tsx` and `tags-field.tsx`
**When** each module is decomposed into cohesive pure helpers, React Compiler-safe hooks and subcomponents without changing props, keyboard navigation, focus management, ARIA attributes or copy (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `details-field.tsx`, `editable-item.tsx` and `use-item-dialog.ts` are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage, and focused Vitest suites (`details-outline.test.ts`, `item-tags.test.ts`, `roadmap-detail-page-editing.test.tsx`, `roadmap-detail-page-details.test.tsx`, `roadmap-detail-page-tags.test.tsx`, `roadmap-detail-page-items.test.tsx`, `roadmap-detail-page-ordering.test.tsx` and `vitest related` for touched files) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- User-visible form behaviour, copy, validation rules or focus-ring changes.
- Touching `quick-add.tsx` (`maxCog 11`) or `save-draft-dialog.tsx` (`maxCog 14`).

## Delivery

### Departures

- **Date midnight refresh (`EditForm` / `DateInputField`)**: extracting `DateInputField` out of `EditForm` exposed a latent React Compiler memoisation subtlety in the original `useReducer((count) => count + 1, 0)` redraw trigger (because the reducer state was ignored, React Compiler memoised the `<FormField>` subtree and skipped re-calling `date.today()` on focus, caught by `roadmap-detail-page-last-updated.test.tsx`). Replaced the throwaway counter with explicit `useState(() => date.today())` refreshed on focus and on the Today button click, keeping render pure under React Compiler and preserving the midnight `max` refresh behaviour.
- **Pre-existing defect logged out of scope**: recorded [DEF-075](../../defects/DEF-075-item-and-removal-dialogs-collide-on-sibling-numeric-keys.md) (`Needs triage`), spotted in `vitest related` stderr where `RoadmapItems` renders `ItemDialog` and `RemovalDialog` with unprefixed sibling numeric keys.

### Contract for dependents

- Public exports, prop interfaces and hook signatures remain unchanged across all five target modules (`CHO-119` D10), except `edit-form.tsx`'s `RequiredError`, which had no importer outside `edit-form-fields.ts` (see below):
  - `DetailsFieldProps` and `DetailsField` (`apps/editor/src/features/roadmaps/editing/details-field.tsx`);
  - `EditableItemProps`, `ItemControl` and `EditableItem` (`apps/editor/src/features/roadmaps/editing/editable-item.tsx`);
  - `ExpandedQuickAdd`, `ItemDialogOptions`, `PageItemDialog` and `useItemDialog` (`apps/editor/src/features/roadmaps/editing/use-item-dialog.ts`);
  - `EditFormField`, `EditFormProps` and `EditForm` (`apps/editor/src/features/roadmaps/editing/edit-form.tsx`);
  - `TagsFieldProps` and `TagsField` (`apps/editor/src/features/roadmaps/editing/tags-field.tsx`).
- `apps/editor/src/features/roadmaps/editing/edit-form-fields.ts` now owns the edit-form field schema types (`EditFormField`, `FieldError`, `ChangedValues`, `FieldControl`, and private `RequiredError`, whose sole importer had been `edit-form-fields.ts` itself) beside `editFormFields`; `edit-form.tsx` re-exports `EditFormField` for existing callers, so `edit-form-fields.ts` no longer imports from `edit-form.tsx` and `pnpm knip` stays clean.
- Internal dependency order across the refactored editing modules is strictly acyclic (verified across value, type-only and re-export edges across `editing/`) and respects `ADR-002` layer boundaries:
  - **Details**: `details-outline.ts` ← `details-messages.ts` ← `details-commands.ts` ← `details-outline-editor.tsx` ← `details-field.tsx` (with `opening-field.tsx`).
  - **Tags**: `item-tags.ts` ← `tags-messages.ts` ← `tags-editor-sections.tsx` ← `tags-field.tsx` (with `tag-row-buttons.tsx`, `use-row-icons.ts`, `tag-list.tsx`, `opening-field.tsx`).
  - **Edit form**: `edit-form-fields.ts` (depends on `choice-field.tsx`, `item-tags.ts`) ← `edit-form-validation.ts` ← `edit-form.tsx`; `edit-form-field-row.tsx` (depends on `edit-form-fields.ts`, `details-field.tsx`, `tags-field.tsx`, `choice-field.tsx`, `fixed-field.tsx`, `opening-field.tsx`) ← `edit-form.tsx`.
  - **Editable item**: `use-editable-item.ts` ← `editable-item.tsx`.
  - **Item dialog**: `use-item-dialog.ts` (self-contained hook with pure dialog-state helpers; `opener` stays inside the hook for `react-hooks/refs`).
- Zero new `ALLOWED` entries were added to `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), and `details-field.tsx`, `editable-item.tsx` and `use-item-dialog.ts` were pruned from `apps/editor/eslint-suppressions.json` (`CHO-119` D5).
- Existing test suites pass intact with zero edits (1:1 baseline parity across all focused editing/details/tags/ordering/items/last-updated suites and `vitest related`; full commands and counts live in the PR's Verification section).
- Interface-change candidates logged (also appended to `CHO-119` `## Interface-change candidates`, `CHO-119` D10):
  - **CHO-128 — `apps/editor/src/features/roadmaps/editing/edit-form-fields.ts` (re-exported from `edit-form.tsx`)**: `EditFormField<F>` is a flat interface of optional mutually-exclusive mode flags (`fixed?`, `options?`, `many?`, `tags?`, `details?`, `date?`) plus a required `multiline: boolean` on non-text fields -> discriminated union by `kind` (`"text" | "choice" | "many" | "tags" | "details" | "date" | "fixed"`) sharing `{ name, label }`; makes invalid flag combinations unrepresentable at compile time, drops boilerplate `multiline: false` across `item-form.tsx`, `edit-roadmap-form.tsx` and `use-roadmap-choices.tsx`, and replaces implicit precedence chains in `EditFormFieldRow` and `fieldError` with exhaustive `switch` dispatch.
  - **CHO-128 — `apps/editor/src/features/roadmaps/editing/editable-item.tsx`**: `EditableItemProps` takes 18 flat props (including 4 focus/opener props and 4 move/reorder/action callbacks that `ItemList` already bundles as `cardHandlers` and unpacks per row, only for `EditableItem` to re-pack them into `useEditableItemFocus` and `useEditableItemActions`) -> group focus/opener (`focus`) and item callbacks (`handlers`) into cohesive prop objects beside `EditableItem`; trims `EditableItemProps` from 18 flat props to ~10 cohesive props and eliminates prop re-threading between `ItemList`, `EditableItem` and its internal hooks.

### Scenario evidence

- [x] S1 — All five item-editing and form-field modules are cleanly refactored with React Compiler coverage.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`details-field.tsx`, `editable-item.tsx` and `use-item-dialog.ts` pruned); `apps/editor/build/lint-exceptions.test.ts`; `apps/editor/build/react-compiler-coverage.test.ts`; observed run: `editor:lint`, `editor:typecheck`, `editor:build`, `knip`, `format:check`, `test:docs` and acyclic import-graph check across `editing/`.                              |
| S1       | Existing suites untouched with 1:1 parity: `details-outline.test.ts`, `item-tags.test.ts`, `item-travel.test.ts`, `roadmap-detail-page-items.test.tsx`, `roadmap-detail-page-details.test.tsx`, `roadmap-detail-page-ordering.test.tsx`, `roadmap-detail-page-tags.test.tsx`, `roadmap-detail-page-editing.test.tsx`, `roadmap-detail-page-last-updated.test.tsx`, and observed run of `vitest related`. |
