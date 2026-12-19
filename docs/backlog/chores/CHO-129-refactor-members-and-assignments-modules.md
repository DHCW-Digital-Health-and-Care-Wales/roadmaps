# CHO-129: Refactor editor members and roadmap assignments modules within complexity limits

- **Status**: Proposed — sub-chore of `CHO-119`: refactor 6 violating files across `features/members/` and `features/assignments/`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-018, ADR-019
- **Suggested model**: Sonnet — 6 cohesive member-management and lead-assignment modules with well-bounded existing seams and thorough tests
- **Delivered**: _(PR link in merge history)_

## Summary

Six modules across `apps/editor/src/features/members/` and `apps/editor/src/features/assignments/` exceed `cog > 15`: `manage-member-panel.tsx` (`28`), `use-member-write.ts` (`26`, `673` LOC), `role-change-warnings.tsx` (`22`), `use-invitation-controls.tsx` (`20`), `use-lead-write.ts` (`17`) and `assigned-roadmaps.ts` (`16`). Done refactors all six into cohesive React Compiler-safe helpers/subcomponents (deepening `use-member-write.ts` behind its existing hook exports where warranted), preserves all role-change, last-admin, self-unassignment and tenant-scope invariants, and prunes all six files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                      | Measurement                                   | Verdict                                                                                              |
| ------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/members/use-member-write.ts`                    | `refused` (`cog 26`, `673` LOC)               | Extract clean refusal/settlement helpers (and split submodules behind unchanged exports if cohesive) |
| `apps/editor/src/features/members/components/manage-member-panel.tsx`     | `ManageMemberPanel` (`cog 28`, `422` LOC)     | Extract focused panel sections/state helpers behind unchanged props                                  |
| `apps/editor/src/features/members/components/role-change-warnings.tsx`    | `RoleChangeWarnings` (`cog 22`, `92` LOC)     | Replace nested warning branches with clean guard clauses / pure warning-list derivation              |
| `apps/editor/src/features/members/components/use-invitation-controls.tsx` | `useInvitationControls` (`cog 20`, `251` LOC) | Extract focused clipboard/action helpers                                                             |
| `apps/editor/src/features/members/assigned-roadmaps.ts`                   | `assignedRoadmapsOf` (`cog 16`, `88` LOC)     | Clean local extraction / guard clauses                                                               |
| `apps/editor/src/features/assignments/use-lead-write.ts`                  | `unassigned` (`cog 17`, `341` LOC)            | Clean local refusal/re-read helper extraction                                                        |

## Acceptance criteria

### S1: All six members and assignments modules pass complexity checks without behaviour or interface changes

**Given** the 6 modules listed in Measurement
**When** each module is cleanly refactored into cohesive units behind unchanged exported component/hook/function interfaces (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** all 6 files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage, role/permission/last-admin/tenant-scope behaviour is unchanged, and focused Vitest suites (`features/members/`, `features/assignments/` and `vitest related` for touched files) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Fixing `DEF-074` (tracked separately as `Needs triage`; preserve current self-unassignment behaviour).
- Changing member/assignment permissions, copy or public hook/component interfaces.
