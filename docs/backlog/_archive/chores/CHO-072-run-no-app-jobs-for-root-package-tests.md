# CHO-072: A pull request that changes only the root package's tests runs no app's jobs

- **Status**: Done
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007, ADR-016
- **Suggested model**: Haiku — one case in `scripts/ci/classify-changes.sh`, its test and
  the two documents that list the skipping paths
- **Delivered**: [PR #483](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/483)

## Summary

`scripts/ci/classify-changes.sh` fails closed: a changed path it cannot place runs every
app's CI jobs, end-to-end suites included. `build/` holds only the root package's own
tests and their helpers, which `pnpm repo:test` runs in the Repository job on every pull
request and which no app imports, yet a change there falls through to that default. So
a pull request whose only code change is under `build/` runs the editor's, the public
site's and the API's jobs and the image job for nothing, and `implement-story`'s
validation runs their gates locally before each push. Done places `build/*` beside
`.agents/*` and `.claude/*`, so such a pull request runs the Repository job alone, with
ADR-007's list of skipping paths amended to match.

## Measurement

At `c86c2b83` (`main`), over its last 200 commits (from 2026-11-20):

| Area                      | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                     | Verdict                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Commits touching `build/` | 17; in 2 of them every other changed file was documentation or the agents' configuration                                                                                                                                                                                                                                                                                                                                        | Those 2 ran every app's jobs that a classifier case skips                                                     |
| STY-125, PR 413           | Its full local gate on `b0ed7115` took 13 m 29 s across 28 steps, every app's E2E included. Its round-2 diff changed only `infra/`, documentation and `build/infra-step-images.test.ts`, but the branch as a whole also changes the CI workflow and scripts, so this chore would not have shortened that gate. A pull request changing only `build/` and documentation would run the root checks alone, about 90 s on this host | Recurs whenever a pull request adds or edits a repository test and nothing outside `build/` and documentation |
| Readers of root `build/`  | `tsconfig.json`'s `include` and `vitest.config.ts`'s `test.include` at the root; no app or package imports it                                                                                                                                                                                                                                                                                                                   | Safe to place                                                                                                 |

## Acceptance criteria

### S1: The root package's tests alone run the Repository job alone

**Given** a pull request whose changed paths are under `build/`, with or without
documentation
**When** `scripts/ci/classify-changes.sh` classifies them
**Then** it marks no app, `full-stack` or `image-deps` output
**And** a path that only starts with `build` (for example `build-tools/`) still runs every
app's jobs.

- [x] S1

## Decisions

- **D1** (owner, 2026-12-07, agent-readiness delivery brief): deliver it now, in one pull
  request with the classifier's other corrections: each shared fixture runs only the
  jobs of the apps that read it, `osv-scanner.toml` runs none, and a directory under
  `apps/` that is no app fails closed instead of running none.

## Delivery

### Departures

- D1's corrections ship beside S1, and ADR-007's CHO-072 amendment records them with it.
  The deployment runbook (`docs/operations/github-pages-deployment.md`), which also lists
  the skipping paths, is amended to match (agent, 2026-12-07).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scripts/ci/classify-changes.test.ts` (`skips every app's jobs for the root package's tests and their fixtures`, and `… for a directory whose name starts as build`); red against the classifier before it |
| D1       | `scripts/ci/classify-changes.test.ts` (the fixtures', `osv-scanner.toml`'s and `apps/new-app/`'s cases); red against the classifier before it                                                              |

## Out of scope

- `scripts/` (the worktree and CI scripts): `scripts/container/` feeds the image job, and
  `scripts/ci/` decides what runs, so both stay on the fail-closed default.
