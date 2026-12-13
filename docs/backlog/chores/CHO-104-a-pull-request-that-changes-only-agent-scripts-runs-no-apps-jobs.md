# CHO-104: A pull request that changes only agent scripts runs no app's jobs

- **Status**: Proposed — from CHO-103's retrospective; needs the owner's word on
  ADR-007's skip list
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007
- **Suggested model**: Sonnet — one classifier pattern, its tests and an ADR amendment
- **Delivered**: _(PR link in merge history)_

## Summary

`scripts/ci/classify-changes.sh` sends `scripts/agent/` to its fail-closed default, so a
pull request that changes only agent scripts (the screenshot helpers, the preflight, the
PR-state reader) runs every app's jobs, the full-stack image job, its Trivy scan and the
infrastructure checks, locally under `pnpm verify:gate` and in CI. No app or image reads
`scripts/agent/`, and the Repository job, which runs on every pull request, holds what
checks it, as it does for `.agents/`, `.claude/` and `build/` (CHO-062, CHO-072). Done
is `scripts/agent/` in that skip set, with ADR-007 amended to say so.

## Measurement

At commit `d2cc2dae`.

| Area                        | Measurement                                                                                                                                                                                                                                 | Verdict                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| CHO-103's local gate        | `pnpm verify:gate` on a change to `scripts/agent/`, its guide and its record ran every stage: 1,281 s in all, of which the root and repository stages, which hold `scripts/agent/`, took 77 s; it ran twice (the full gate, then `--since`) | About 20 minutes each run   |
| Readers of `scripts/agent/` | Root `package.json` (`agent:preflight`), `.claude/hooks/session-start.sh`, skill references and its own tests; `.dockerignore` admits only `scripts/worktree/dev-ports.ts`; no app config, workflow step or `infra/` file names it          | No app or image reads it    |
| What checks it on every run | The Repository job: `repo:typecheck` (root `tsconfig.json` includes `scripts`), `repo:lint`, `repo:test` (`scripts/**/*.test.ts`), `repo:shellcheck` (every tracked `*.sh`) and knip                                                        | Already covered             |
| ADR-007                     | _Binding rules_ and the CHO-062 amendment list the paths that skip the apps' jobs and say any other path fails closed                                                                                                                       | Needs the owner's amendment |

## Acceptance criteria

### S1: Agent scripts skip the apps' jobs

**Given** a pull request whose only changed paths are under `scripts/agent/`
**When** `scripts/ci/classify-changes.sh` classifies them
**Then** every output is false, as for `.agents/`
**And** a path that only starts as one (such as `scripts/agents/`) and `scripts/ci/` still
run every job, held by `scripts/ci/classify-changes.test.ts`

### S2: The records say so

**Given** the change
**When** an agent reads ADR-007's _Binding rules_, `docs/operations/github-pages-deployment.md`
and the comments that list the skipped paths (the classifier's header, ci.yml's
Repository job)
**Then** each names `scripts/agent/` beside `.agents/`, `.claude/` and `build/`, through an
ADR-007 amendment the owner accepts

## Decisions

- **D1** (agent, 2026-12-13): recorded rather than delivered in CHO-103's retrospective,
  because the skip list is an ADR-007 decision; both earlier widenings (CHO-062,
  CHO-072) were owner-approved chores with an amendment.

## Out of scope

- `scripts/ci/` and `scripts/worktree/`: CI reads the first, and the apps read
  `scripts/worktree/dev-ports.ts`, so both keep failing closed.
