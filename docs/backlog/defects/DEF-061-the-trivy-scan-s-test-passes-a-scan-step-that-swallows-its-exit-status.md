# DEF-061: The Trivy scan's test passes a scan step that swallows its exit status

- **Status**: Needs triage — found by the CHO-088 delivery's security review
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

## Open questions _(while Needs grilling)_

- Whether this is a defect or a hardening chore is the owner's call: no written scenario
  is broken, since CHO-070 S4 names only `continue-on-error`.

## Decisions
