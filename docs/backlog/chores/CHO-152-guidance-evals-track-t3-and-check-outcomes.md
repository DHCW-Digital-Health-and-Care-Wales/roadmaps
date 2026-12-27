# CHO-152: Guidance evals track T3 and check outcomes

- **Status**: In progress — combining the runner and cases from #867 and #868 with the findings from both spikes.
- **Type**: Chore + Docs
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: CHO-150 (preferred order)
- **Binding ADRs**: ADR-016
- **Delivered**: _(PR link in merge history)_

## Summary

At `900e239b2`, three of five deliberately flawed examples passed. Ten of 32 tracked
T3 definitions changed in five days without a warning. Make a reviewed T3 revision
reproducible, surface changes for review and require evidence for the outcomes
the suite scores. Keep everyday checks offline and keep the owner's pilot pause.

## Measurement

At `900e239b2`, the combined head of #867 and #868 on 27 December 2026.

| Area      | Measurement                                                                                                                                   | Verdict                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Runner    | Harbor 0.31.0 overlapped at most 855 of 7,534 harness lines and replaced none of the 2,787 lines of tool simulation in the spike.             | Keep real Git, local state and virtual time.                       |
| Inputs    | T3 nightlies 6614 and 6872 differed on ten definitions. Generating shapes from source preserved the results of 911 scripted call occurrences. | Generate the supported subset from a pinned source.                |
| Behaviour | The newer server rejected misplaced delegation effort. Both upstream evals accepted it. A local wait accepted an unknown job.                 | Check the product boundary on upgrades and exercise state locally. |
| Grading   | A broken move, unrelated CI read and denial of seeded faults all scored full marks.                                                           | Pair each with a valid alternative and check whole deliveries too. |

## Acceptance criteria

### S1: A run has a reproducible T3 contract

**Given** a clean checkout without a local T3 session
**When** the operator checks the suite
**Then** it uses a reviewed, identifiable source revision and supported tool profile
without downloading T3, reading a private session or calling a model.

### S2: An upstream change gets a review

**Given** a newer upstream revision
**When** the operator follows the documented upgrade check
**Then** they can see changes to instructions, tool descriptions, schemas and probed
behaviour including delegation validation before accepting a new baseline.
A recurring check signals a newer revision without executing unreviewed upstream code.

### S3: Success needs evidence

**Given** the deliberately flawed examples above, an unknown job, a premature worker
replacement or a delivery missing a required outcome
**When** their scripted plays run alongside valid alternatives
**Then** each fails the relevant check even if its final reply claims success,
and the valid alternatives still pass.

### S4: Comparisons say what the evidence supports

**Given** cases with revised grading, held-out cases and runs on different tool contracts
**When** a maintainer reads a report or compares guidance
**Then** revised cases need fresh pilots to count, held-out failures stay private
and a runtime change cannot silently pass as a change in guidance.

## Decisions

- **D1** (owner, 2026-12-27, chat): deliver the findings together and manage both open PRs.
- **D2** (agent, 2026-12-27): use T3's source as a reference for upgrades. Its private
  eval workspace requires the server tree and misses differences the product probes caught.
  Keep repository-specific effects and grading here.
- **D3** (agent, 2026-12-27): retain CHO-151's pilot pause. Scripted controls test the
  harness. Only independent live trials can support a claim about guidance.

## Out of scope

Paid pilots, automatic pin changes and replacing the runner with Harbor.
