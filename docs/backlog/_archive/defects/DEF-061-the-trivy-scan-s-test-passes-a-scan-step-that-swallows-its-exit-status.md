# DEF-061: The Trivy scan's test passes a scan step that swallows its exit status

- **Status**: Done — 2026-12-08; `build/ci-workflow.test.ts` holds that both workflows invoke `scripts/container/trivy-scan.sh` directly under the default `bash` shell
- **Severity**: Low — an edit could let an image with fixable findings merge with CI
  green; nothing in the repository does so today
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — one assertion in the workflow test
- **Delivered**: _(PR link in merge history)_

## Summary

The test that holds the images' Trivy scan finds the scan step by its command naming the
scan script, then holds the step's condition and that neither step nor job sets
`continue-on-error`. It never holds that the command's exit status reaches the step, so
an edit appending `|| true` (or `; true`) to the command would let a scan with findings
pass on a pull request, and the test stays green. The workflow is correct today; the gap
is in the guard.

## Reproduce

At commit `53f69e75` on the default branch:

1. Append ` || true` to the `run:` of the "Scan the images with Trivy" step in
   `.github/workflows/ci.yml`, and the same to the dependency audit's scan step in
   `.github/workflows/dependency-audit.yml`.
2. Run `./node_modules/.bin/vitest run build/ci-workflow.test.ts`.

**Expected**: the Trivy scan's tests fail.
**Actual**: every test passes.

## Cause

Verified by the security review of CHO-088: `theScan` in `build/ci-workflow.test.ts`
selects the step with `step.run?.includes(SCRIPT)` and asserts nothing else about `run`.

- `rg -n 'trivy-scan.sh' .github/workflows` — 2 sites: the container-verify job's scan
  step and the dependency audit's.

## Acceptance criteria

### S1: A scan step that swallows its exit status fails the test

**Given** either workflow's scan step runs `scripts/container/trivy-scan.sh`
**When** its command is followed by anything that could replace the script's exit status
(`|| …`, `; …`)
**Then** `build/ci-workflow.test.ts` fails, naming the step

## Decisions

- **D1** (owner, 2026-12-08, defect triage): fix — promoted to Proposed and delivered in this PR.
- **D2** (agent, 2026-12-08): allowlist a single direct invocation of `scripts/container/trivy-scan.sh` with simple image/variable arguments and require the default `bash` shell (no custom `shell:` wrapper on step, job or workflow), over blocklisting `||`/`;`, because shell has many other exit-status-swallowing forms (`&&`, `|`, `&`, `!`, `if`, subshells, comments, multi-line commands, command substitutions, custom shells).

## Delivery

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `build/ci-workflow.test.ts` (`runs on a pull request or manual run that can change an image, in container-verify` and `runs on each push to main and weekly in the dependency audit` via `assertExitStatusReachesStep`, plus table-driven tests of `run:` forms, custom `shell` wrappers and `continue-on-error`). Red-first: before the fix, appending ` \|\| true` to both workflows passed 14/14 and the 17 new regression assertions failed; after the fix, mutating `.github/workflows/ci.yml` with ` \|\| true` and `.github/workflows/dependency-audit.yml` with `; true` failed both workflow tests naming `Scan the images with Trivy`. |
