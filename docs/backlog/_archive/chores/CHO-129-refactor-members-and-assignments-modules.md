# CHO-129: Refactor editor members and roadmap assignments modules within complexity limits

- **Status**: Done — refactored all six members and roadmap assignments modules (`use-member-write.ts`, `manage-member-panel.tsx`, `role-change-warnings.tsx`, `use-invitation-controls.tsx`, `assigned-roadmaps.ts`, `use-lead-write.ts`) into cohesive, strictly acyclic, React Compiler-safe units behind unchanged public seams and pruned all six files from `apps/editor/eslint-suppressions.json`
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

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Fixing `DEF-074` (tracked separately as `Needs triage`; preserve current self-unassignment behaviour).
- Changing member/assignment permissions, copy or public hook/component interfaces.

## Delivery

### Departures

- **Measurement wording for `use-invitation-controls.tsx`**: the Measurement table's verdict noted "clipboard/action helpers", whereas clipboard copying already lives in `share-invitation.tsx` (`CopyButton`). `use-invitation-controls.tsx` owns invitation panel state, notice-key derivation and dialog composition, so the refactor extracted pure view-derivation helpers (`invitationNoticeKey`, `deriveInvitationView`, `activeFocusTarget`), placed `InvitationPendingSection` beside `PendingInvitations` in `pending-invitations.tsx`, extracted sibling dialog components (`invitation-dialogs.tsx`, mirroring `member-change-dialogs.tsx`), and exported a shared `InvitationWrite` type alias from `use-invitation-write.ts` reused by `invitation-form.tsx`, `pending-invitations.tsx` and `invitation-dialogs.tsx`.
- **`DEF-074` preserved untouched (Cause pointers refreshed)**: `readAgainFresh` in `apps/editor/src/features/assignments/use-lead-write.ts` keeps its existing `dataUpdatedAt > before...` comparisons verbatim so `DEF-074` remains isolated for its own triage and fix; `DEF-074`'s Cause line pointers and `readAgain(deps, bound)` reference were updated to match `readAgainFresh`'s new module-level location (`docs/AGENTS.md`).

### Contract for dependents

- Public exports, prop interfaces and hook/function signatures remain unchanged across all six target modules (`CHO-119` D10):
  - `MemberChange`, `MemberNotice`, `MemberProblem`, `MemberChangeResult` and `useMemberWrite` (`apps/editor/src/features/members/use-member-write.ts`, re-exporting the public types from `member-write-types.ts`);
  - `ManageMemberPanelProps` and `ManageMemberPanel` (`apps/editor/src/features/members/components/manage-member-panel.tsx`);
  - `RoleChangeWarnings` (`apps/editor/src/features/members/components/role-change-warnings.tsx`);
  - `useInvitationControls` (`apps/editor/src/features/members/components/use-invitation-controls.tsx`);
  - `AssignedRoadmaps`, `AssignmentReads`, `assignedRoadmapsOf` and `namesUnlistedRoadmap` (`apps/editor/src/features/members/assigned-roadmaps.ts`);
  - `LeadChange`, `LeadResult` and `useLeadWrite` (`apps/editor/src/features/assignments/use-lead-write.ts`).
- Internal dependency order across all 42 non-test modules in `apps/editor/src/features/members/` and `apps/editor/src/features/assignments/` is strictly acyclic (0 cycles verified across value, type-only and re-export edges via the TypeScript AST) and respects `ADR-002` layer boundaries:
  - **Member writes**: `member-write-types.ts` ← `member-write-cache.ts` ← `member-write-session.ts` ← `member-write-settlement.ts` ← `use-member-write.ts` (with leaf `assignment-writes.ts` ← `member-write-types.ts`, `member-write-settlement.ts`).
  - **Manage member panel**: `assignment-draft.ts`, `use-member-write.ts` (type `MemberProblem`), `role-change-warnings.tsx` ← `manage-member-sections.tsx` ← `manage-member-panel.tsx` (with `use-access-draft.ts`, `unassign-roadmaps-question.tsx`).
  - **Invitation controls**: `use-invitation-write.ts` (`InvitationWrite`), `invitation-form.tsx`, `share-invitation.tsx` ← `invitation-dialogs.tsx` ← `use-invitation-controls.tsx` (with `pending-invitations.tsx`).
  - **Assigned roadmaps**: `assigned-roadmaps.ts` (self-contained local helpers `mayLeadRoadmaps`, `unledRoadmapsOf`).
  - **Lead writes**: `use-lead-write.ts` (self-contained module-level settlement helpers passing `{ client, auth }` deps outside mutation variables).
- Zero new `ALLOWED` entries were added to `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), and all six resolved files were pruned from `apps/editor/eslint-suppressions.json` (`CHO-119` D5).
- Existing test suites pass intact with zero edits (1:1 baseline parity across all 19 focused suites — `17` under `features/members/` and `features/assignments/` totalling `236` tests, plus `build/react-compiler-coverage.test.ts` (`5`) and `build/lint-exceptions.test.ts` (`4`) = `245` tests — and `106` files / `1,707` tests in `vitest related`; full commands and counts live in the PR's Verification section).
- **Interface-change candidates (`CHO-119` D10)**: none logged — all six exported seams are already clean and single-purpose with no cross-caller prop re-packing or flag-matrix friction.

### Scenario evidence

- [x] S1 — All six members and assignments modules pass complexity checks without behaviour or interface changes.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (all 6 files pruned); `apps/editor/build/lint-exceptions.test.ts`; `apps/editor/build/react-compiler-coverage.test.ts` (`100%` coverage, `0` bailouts); observed run: `editor:lint`, `editor:typecheck`, `editor:build`, `knip`, `format:check`, `test:docs` and AST acyclic import-graph check (`42` modules, `0` cycles).                                                                                                                                              |
| S1       | Existing suites untouched with 1:1 parity: `use-member-write.test.tsx`, `use-member-write-assignments.test.tsx`, `assigned-roadmaps.test.ts`, `assignment-draft.test.ts`, `members-queries.test.ts`, `role-counts.test.ts`, `use-invitation-write.test.tsx`, `use-management-lists.test.tsx`, `use-member-directory.test.tsx`, `use-member-roadmaps.test.tsx`, `members-page*.test.tsx` (5 suites), `use-lead-write.test.tsx`, `assignment-queries.test.ts`, and `vitest related` (`106` files, `1,707` tests). |
