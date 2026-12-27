# CHO-152: Guidance evals track T3 and check outcomes

- **Status**: Done — the runner, cases and pinned T3 profile ship together on #867.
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

### S5: The regressions found during review stay covered

**Given** the counterexamples on #867 and #868
**When** the suite checks delivery
**Then** a late look after merging, ignored worker starts, a needless permission
request, a partial gate, a diff summary alone, placeholder documentation and an
unfinished recheck cannot earn full credit. The example tie-break test runs on
the real code and detects removal of the tie-break. The box outlives a long trial.

### S6: A planned comparison cannot leak a partial verdict

**Given** a planned claim
**When** trials are outstanding or the graders have changed
**Then** no interim outcome escapes through a report or its export, and a regrade
cannot stand as the original claim. Evidence of grader validity is independent
of whether the guidance helped. A small routing check separates explicit and
implicit skill requests from near misses.

## Decisions

- **D1** (owner, 2026-12-27, chat): deliver the findings together and manage both open PRs.
- **D2** (agent, 2026-12-27): use T3's source as a reference for upgrades. Its private
  eval workspace requires the server tree and misses differences the product probes caught.
  Keep repository-specific effects and grading here.
- **D3** (agent, 2026-12-27): retain CHO-151's pilot pause. Scripted controls test the
  harness. Only independent live trials can support a claim about guidance.
- **D4** (owner, 2026-12-27, chat): include incidental findings from both reviews.
  Preserve the earlier pilot results as history. Independent calibration, fresh
  held-out trials and retesting changed guidance remain in CHO-151.
- **D5** (owner, 2026-12-27, chat): allow limited confidence checks with
  Opus and Neon. Formal calibration and held-out runs stay in CHO-151.

## Out of scope

Formal pilots, automatic pin changes and replacing the runner with Harbor.

## Delivery

### Departures

None. D2 replaces CHO-150 D3 for Claude. The trial now uses a reviewed public
source profile. Antigravity still needs its local prompt. S6 replaces the
selection threshold in CHO-150 S7. A useful case can detect harm.

### Contract for dependents

A profile change starts another series. The nightly 6872 profile changed the
instructions and tool descriptions seen in every trial, so no earlier pilot
qualifies for a new claim. CHO-151 keeps the live work and historical evidence.
Each pilot key binds a case to the runtime, grading code and model. Planning
freezes the eligible cases. Regrading cannot promote an earlier exploratory run.
A trial that lacks observations a grader now needs must be reported with its
original checkout. In an offline comparison, 92 of 754 previously recorded
development trials changed from pass to fail when missing observations counted
against the agent. The incompatible recordings prevent a comparison of agent performance.

The offline controls below establish how the graders behave on known examples.
As the validation guide requires the gate, the grader requires a gate run.
Replaying only its pnpm commands skipped Actionlint, shell checks and image work.
Four pairs of review fixtures now share a patch with a small second patch for
the differing case. All eight Git trees matched the original fixtures at the
pinned base. The change removed 1,630 lines from the fixtures.

### Live confidence check

On 2026-12-27 each model ran the three development skill-routing cases once
against guidance from `5d690e31e`, on T3 nightly 6872. Opus used `Skill`.
Neon used `read_file` with `Path`. Each asked for the intended skill on the
explicit delivery request, the implicit request and the review. Neither edited
the checkout. The grader missed all three Neon calls until it recognised that
event. Regrading the same recordings then passed all six trials. This tests
recognition of the observed calls. It cannot establish a model ranking, the
effect of the guidance, or comprehension of a skill.

The six trials used 1,681,173 tokens, estimated at $2.22 at list price, excluding
startup checks. The agent prompts and transcripts remain private. No case was
promoted to the pilot registry. Use `87ede69e5` to replay these recordings.
The next evidence version records the working directory of each command
and requires proof of review completion and the actual pushed contents.

### Isolation and resource limits

The sorting check now sends seven source files to a separate, disposable
container. The host grades observations. A valid delivery passed in rootless
Docker and a spec that printed its own success verdict failed. The runner
bounds requests, replies, command output and the final Git snapshot per
trial. Its cleanup only sweeps marked trial folders in a private directory.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1, S2   | `scripts/agent/eval/t3-text.test.ts` and regeneration against 6614 and 6872. The latter rejects misplaced delegation effort. The read-only tag check found 6872.                                                                                                    |
| S3, S5   | `scripts/agent/eval/scenarios.test.ts` plays, background wait tests in `kits/plays.test.ts`, and editor Vitest on the corrected example with and without the tie-break. The container lifetime is derived from the longer trial cap plus setup and collection time. |
| S4, S6   | `scripts/agent/eval/report.test.ts`, `run.test.ts` and the `skill-routing` plays for an explicit request, implicit delivery and a review.                                                                                                                           |
