# CHO-128: Refactor item editing and form field modules (`details-field`, `tags-field`, `edit-form`, `editable-item`, `use-item-dialog`)

- **Status**: Proposed — sub-chore of `CHO-119`: refactor item-editing complexity hits and monolithic `EditForm` / `TagsEditor` functions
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

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- User-visible form behaviour, copy, validation rules or focus-ring changes.
- Touching `quick-add.tsx` (`maxCog 11`) or `save-draft-dialog.tsx` (`maxCog 14`).
