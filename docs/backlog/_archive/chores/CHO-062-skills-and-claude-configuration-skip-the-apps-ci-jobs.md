# CHO-062: The skills and the Claude configuration skip the apps' CI jobs

- **Status**: Done
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007, ADR-016
- **Suggested model**: Sonnet — one classifier rule and its table-driven test
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/365

## Summary

`scripts/ci/classify-changes.sh` skips an app's jobs only for Markdown, `docs/` and
another app's directory, and fails closed on anything else. A pull request that changes
only a skill or the Claude configuration therefore runs every app's jobs, both
Playwright suites, Lighthouse and the full-stack E2E included, when one non-Markdown
file (a skill's `agents/openai.yaml`, a skill's script, `.claude/settings.json`) is
among its files. No app reads `.agents/` or `.claude/`, and the Repository job, which
runs on every pull request, checks them (Prettier, the root's lint and tests, the
skills' script tests, knip). Done is that such a pull request runs no app's jobs.

## Measurement

At commit `44467dcb`, the classifier on main's last 100 squash merges:

| Area                                | Measurement                                                                                                                          | Verdict                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| PRs changing only skills, `.claude` | 3 of 100 ran every app's jobs (#302, #307, #360) and would run none after this                                                       | The cost this chore closes |
| App code reading either directory   | 0 code or configuration references under `apps/` or `packages/` (2 Markdown links to skills); `knip.jsonc` names the skills' scripts | Safe to skip the apps      |
| Checks on either directory          | The Repository job: `format:check`, `repo:lint`, `repo:test`, the skills' `node --test` runs                                         | Unchanged, on every run    |

## Acceptance criteria

### S1: A pull request changing only skills or the Claude configuration runs no app's jobs

Given changed paths only under `.agents/` or `.claude/`, whatever their extension, when
the classifier runs, then it marks no app and no full-stack E2E.

### S2: Any other path still fails closed

Given a path under a directory whose name only starts as `.agents` or `.claude`, when
the classifier runs, then it runs every app's jobs.

## Decisions

- **D1** (owner, 2026-11-30, chat): Asked why every CI job ran on a docs-only skill PR,
  chose a new PR adding `.agents/* | .claude/*` to the classifier's paths that affect
  no app: "yes new PR please".

## Delivery

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scripts/ci/classify-changes.test.ts` (`skips every app's jobs for the skills, their scripts included`, `… for the Claude configuration`), red before |
| S2       | `scripts/ci/classify-changes.test.ts` (`runs every app's jobs for a directory whose name starts as .agents`, `… as .claude`)                          |
