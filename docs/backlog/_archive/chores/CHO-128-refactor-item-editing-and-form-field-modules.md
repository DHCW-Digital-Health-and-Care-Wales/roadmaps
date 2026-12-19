# CHO-128: Refactor item editing and form field modules (`details-field`, `tags-field`, `edit-form`, `editable-item`, `use-item-dialog`)

- **Status**: Done — refactored all five item-editing and form-field modules (`details-field`, `editable-item`, `use-item-dialog`, `edit-form`, `tags-field`) into thirteen cohesive, strictly acyclic, React Compiler-safe modules behind unchanged public seams and pruned the three violating files from `apps/editor/eslint-suppressions.json`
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

- Hook and function baselines on `origin/main` (`9c22d0f8`) differed slightly from the `3ac112410` summary notes:
  - `details-field.tsx` (`628` LOC, `keyed` `cog 29`) held `4` `useState` / `3` `useRef` / `2` effects (`useLayoutEffect`, `useEffect` + `useEffectEvent`), versus `5/4/2`.
  - `editable-item.tsx` (`384` LOC, `EditableItem` `cog 17`) held `5` `useRef` (plus optional `dialogOpener` ref prop) / `3` effects (`2` `useLayoutEffect`, `1` `useEffect`), versus `6/2`.
  - `edit-form.tsx` (`489` LOC): `EditForm` spanned `272` lines (lines `177`–`448`, `fields.map` callback `cog 11`) while the `cog 15` function sitting on the cap was the module's private `fieldError` helper (lines `461`–`489`).
  - `tags-field.tsx` (`545` LOC): `TagsEditor` spanned `346` lines (lines `165`–`510`), with `4` `useState` / `4` `useRef` / `2` effects across `TagsField` and `TagsEditor` (plus `useRowIcons`), versus `348` lines / `5/5/2`.
- Extracting `DateInputField` out of `EditForm` exposed a latent React Compiler memoisation subtlety in the original `useReducer((count) => count + 1, 0)` redraw trigger: because the reducer state was ignored, React Compiler memoised the `<FormField>` subtree and skipped re-calling `date.today()` on `focus`, caught by `roadmap-detail-page-last-updated.test.tsx`. Replaced the throwaway counter with explicit `useState(() => date.today())` refreshed on focus and on the Today button click, keeping render pure under React Compiler.
- Recorded pre-existing out-of-scope defect [DEF-075](../../defects/DEF-075-item-and-removal-dialogs-collide-on-sibling-numeric-keys.md) (`Needs triage`), spotted in `vitest related` stderr where `RoadmapItems` renders `ItemDialog` and `RemovalDialog` with unprefixed sibling numeric keys.

### Contract for dependents

- Public exports, prop interfaces and hook signatures remain unchanged across all five modules (`CHO-119` D10):
  - `DetailsFieldProps` and `DetailsField` (`apps/editor/src/features/roadmaps/editing/details-field.tsx`);
  - `EditableItemProps`, `ItemControl` and `EditableItem` (`apps/editor/src/features/roadmaps/editing/editable-item.tsx`);
  - `ExpandedQuickAdd`, `ItemDialogOptions`, `PageItemDialog` and `useItemDialog` (`apps/editor/src/features/roadmaps/editing/use-item-dialog.ts`);
  - `EditFormField`, `RequiredError`, `EditFormProps` and `EditForm` (`apps/editor/src/features/roadmaps/editing/edit-form.tsx`);
  - `TagsFieldProps` and `TagsField` (`apps/editor/src/features/roadmaps/editing/tags-field.tsx`).
- **Details field** (`details-field.tsx`, `102` LOC, `maxCog 2`, `maxDepth 1`): retains `OpeningField` disclosure, `asListed` settling and `keptDetails` summary, delegating to:
  - `details-commands.ts` (`402` LOC, `maxCog 5`, `maxDepth 1`): pure framework-free outline commands (`orBlank`, `parentDetailText`, `detailsActionRefusals`, `runDetailsAction`, `undoRemovedDetail`, `applyDetailsTyping`, `applyDetailsKey` handling Enter/Backspace/ArrowUp/ArrowDown, `applyDetailsPaste`), returning discriminated `DetailsCommandResult` / `DetailsInputOutcome` values that preserve synchronous vs post-render focus placement and newline `preventDefault()` semantics.
  - `details-outline-editor.tsx` (`431` LOC, `maxCog 6`, `maxDepth 2`): `DetailsEditor` (announcement state, textarea ref map, caret memory, post-render focus placement and command dispatcher) plus private `DetailsOutlineList`, `DetailsActionBar` and `DetailsStatusLine`.
- **Editable item** (`editable-item.tsx`, `273` LOC, `maxCog 9`, `maxDepth 1`): retains `EditableItemProps`, re-exports `ItemControl` and renders `CompactItemRow` / `RoadmapItemCard`, delegating to:
  - `use-editable-item.ts` (`255` LOC, `maxCog 4`, `maxDepth 1`): `ItemControl`, pure `itemEditState` (editability, drop/remove hold and pending-tag derivation), `useEditableItemFocus` (control refs, `focusRequest` layout effect, and `revealMoved` mark-scroll effects in unchanged order) and `useEditableItemActions` (pending-store mutations, view-transition `travel`, and order announcements).
- **Item dialog hook** (`use-item-dialog.ts`, `332` LOC, `maxCog 9`, `maxDepth 1`): stays one self-contained hook module; extracts pure helpers `cardKeyOf`, `shouldDismissOpening`, `tagsUsedElsewhere`, `movedPlacement` and `buildItemDialogProps` (replacing the 3-level nested ternary while keeping `cardOpenerRef` out of plain helper calls for `react-hooks/refs` and React Compiler).
- **Edit form** (`edit-form.tsx`, `222` LOC, `maxCog 2`, `maxDepth 1`): retains `EditFormProps`, re-exports `EditFormField` and `RequiredError`, and coordinates form state, focus and submission with private `EditFormFooter`, delegating to:
  - `edit-form-validation.ts` (`213` LOC, `maxCog 5`, `maxDepth 1`): schema types (`EditFormField`, `FieldError`, `RequiredError`, `ChangedValues`, `FieldControl`), pure `validateEditForm` (decomposing `fieldError` into `lengthError` and `dateError`, cutting `cog 15 -> 4`) and `formatFieldError`.
  - `edit-form-field-row.tsx` (`251` LOC, `maxCog 10`, `maxDepth 1`): `EditFormFieldRow` (flat early-return dispatch across all seven field modes) plus private `ManyChoiceField` (preserving functional `setValues` checkbox toggles) and `DateInputField` (pure `useState(() => date.today())` midnight refresh).
- **Tags field** (`tags-field.tsx`, `114` LOC, `maxCog 2`, `maxDepth 1`): retains `OpeningField` disclosure, `shutNotes` hint and `inUse` spell-sync effect, delegating to:
  - `tags-messages.ts` (`62` LOC, `maxCog 3`, `maxDepth 1`): pure `TagsMessage`, `tagsChangeMessage`, `withPasted`, `tagsNotesText` and `tagsMessageText` (mirroring `details-messages.ts`).
  - `tags-editor.tsx` (`175` LOC, `maxCog 2`, `maxDepth 1`): `TagsEditor` coordinating status announcements, `useRowIcons`, post-render focus return and tag add/remove/undo/rename commands.
  - `tags-editor-sections.tsx` (`381` LOC, `maxCog 2`, `maxDepth 1`): `TagRowsList` (with private `TagRenameRow` and `TagDisplayRow`), `TagAddInput`, `TagsStatusLine` and `TagSuggestionsList`.
- Cognitive complexity across all thirteen edited/added production modules sits at `<= 10` (limit `15`) and nesting depth at `<= 2` (limit `4`), with zero new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), and `details-field.tsx`, `editable-item.tsx` and `use-item-dialog.ts` are pruned from `apps/editor/eslint-suppressions.json` (`CHO-119` D5).
- Internal dependency graph across all nineteen editing-cluster modules is strictly acyclic (verified across value, type-only and re-export edges) and respects `ADR-002` layer boundaries:
  1. Leaves (no edges into the cluster): `details-outline.ts`, `item-tags.ts`, `opening-field.tsx`, `tag-row-buttons.tsx`, `use-editable-item.ts`, `use-row-icons.ts`.
  2. `details-messages.ts` → `details-outline.ts`; `tags-messages.ts` → `item-tags.ts`; `edit-form-validation.ts` → `item-tags.ts`; `use-item-dialog.ts` → `item-tags.ts`; `editable-item.tsx` → `use-editable-item.ts`.
  3. `details-commands.ts` → `details-messages.ts`, `details-outline.ts`; `tags-editor-sections.tsx` → `item-tags.ts`, `tag-row-buttons.tsx`, `tags-messages.ts`.
  4. `details-outline-editor.tsx` → `details-commands.ts`, `details-messages.ts`, `details-outline.ts`; `tags-editor.tsx` → `item-tags.ts`, `tags-editor-sections.tsx`, `tags-messages.ts`, `use-row-icons.ts`.
  5. `details-field.tsx` → `details-commands.ts`, `details-outline.ts`, `details-outline-editor.tsx`, `opening-field.tsx`; `tags-field.tsx` → `item-tags.ts`, `opening-field.tsx`, `tags-editor.tsx`, `tags-messages.ts`.
  6. `edit-form-field-row.tsx` → `details-field.tsx`, `edit-form-validation.ts`, `opening-field.tsx`, `tags-field.tsx`.
  7. `edit-form.tsx` → `edit-form-field-row.tsx`, `edit-form-validation.ts`.
- Test parity: all ten baseline suites (`details-outline.test.ts` `20`, `item-tags.test.ts` `23`, `item-travel.test.ts` `7`, `roadmap-detail-page-items.test.tsx` `21`, `roadmap-detail-page-details.test.tsx` `38`, `roadmap-detail-page-ordering.test.tsx` `34`, `roadmap-detail-page-tags.test.tsx` `39`, `roadmap-detail-page-editing.test.tsx` `68`, `build/lint-exceptions.test.ts` `4`, `build/react-compiler-coverage.test.ts` `5`; `259/259` baseline and post-refactor, plus `roadmap-detail-page-last-updated.test.tsx` `15/15` -> `11` files / `274/274`) pass intact with zero edits.
- Interface-change candidates logged (also appended to `CHO-119` `## Interface-change candidates`, `CHO-119` D10):
  - **CHO-128 — `apps/editor/src/features/roadmaps/editing/edit-form.tsx`**: `EditFormField<F>` is a flat interface of optional mutually-exclusive mode flags (`fixed?`, `options?`, `many?`, `tags?`, `details?`, `date?`) plus a required `multiline: boolean` on non-text fields -> discriminated union by `kind` (`"text" | "choice" | "many" | "tags" | "details" | "date" | "fixed"`) sharing `{ name, label }`; makes invalid flag combinations unrepresentable at compile time, drops boilerplate `multiline: false` across `item-form.tsx`, `edit-roadmap-form.tsx` and `use-roadmap-choices.tsx`, and replaces implicit precedence chains in `EditFormFieldRow` and `fieldError` with exhaustive `switch` dispatch.
  - **CHO-128 — `apps/editor/src/features/roadmaps/editing/editable-item.tsx`**: `EditableItemProps` takes 18 flat props (including 4 focus/opener props and 4 move/reorder/action callbacks that `ItemList` already bundles as `cardHandlers` and unpacks per row, only for `EditableItem` to re-pack them into `useEditableItemFocus` and `useEditableItemActions`) -> group focus/opener (`focus`) and item callbacks (`handlers`) into cohesive prop objects beside `EditableItem`; trims `EditableItemProps` from 18 flat props to ~10 cohesive props and eliminates prop re-threading between `ItemList`, `EditableItem` and its internal hooks.

### Scenario evidence

- [x] S1 — All five item-editing and form-field modules are cleanly refactored with React Compiler coverage.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`details-field.tsx`, `editable-item.tsx` and `use-item-dialog.ts` pruned); `apps/editor/build/lint-exceptions.test.ts` (`4/4`); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5`, `100%` coverage with zero bailouts); observed static checks (`pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs`) and verified acyclic import graph across all 19 editing-cluster modules.                                                                  |
| S1       | Focused Vitest suites (`details-outline.test.ts` `20/20`, `item-tags.test.ts` `23/23`, `item-travel.test.ts` `7/7`, `roadmap-detail-page-items.test.tsx` `21/21`, `roadmap-detail-page-details.test.tsx` `38/38`, `roadmap-detail-page-ordering.test.tsx` `34/34`, `roadmap-detail-page-tags.test.tsx` `39/39`, `roadmap-detail-page-editing.test.tsx` `68/68`, `roadmap-detail-page-last-updated.test.tsx` `15/15`; `11` files / `274/274` with compiler-coverage and lint-exceptions), plus `vitest related` across `105` affected test files (`1,693/1,693`). |
