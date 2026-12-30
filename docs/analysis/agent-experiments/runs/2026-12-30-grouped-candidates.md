# Candidate wording for the 30 December grouped plan

**These are proposals under test. None of them is in force.** The live guides are
unchanged. The [grouped plan](2026-12-30-grouped-plan.md) says how to test
each one, and only the owner can adopt it.

## Assembling the arms

- Baseline: `eeb5fda6b8c4e02b0117903219920ddb488b920b`.
- Make one local scratch branch per question from that commit, named as below.
  Apply only that question's diff and commit it. Never push or merge it.
- Keep the questions on separate branches. The 28 December bundle combined its
  edits, so no single edit could be credited with the difference.
- Leave `scripts/agent/eval/rules.txt` alone on these branches. Refresh it if a wording is adopted.
- Before a run, `git diff --stat eeb5fda6 <branch>` must list only the files
  below. The runner drops anything outside its `guidance` list without testing it.
- Wording authors see development results only. A changed wording is a new
  candidate and starts again at the first check.

Each diff applies to these files as they stand at the baseline:

| File                                       | First 12 digits of its SHA-256 |
| ------------------------------------------ | ------------------------------ |
| `.agents/skills/orchestrate-slim/SKILL.md` | `76b4ce5fa919`                 |
| `docs/operations/t3-tools.md`              | `d8d6aa67563d`                 |
| `docs/operations/run-summary-slim.md`      | `341e586a6e22`                 |
| `docs/operations/validation-slim.md`       | `32d1fc652bc2`                 |
| `.agents/skills/grilling-slim/SKILL.md`    | `9465d7dc8f11`                 |

The wording has to fit the character limits that `build/agent-guides.test.ts` holds these
guides to. That is why the edits are terse. On a temporary copy of the baseline all
five edited files passed that test and Prettier. They leave almost no room to grow.

## Question 1: Queue succession

Branch `try/queue-succession`. The relay becomes the default and the owner can
still ask one thread to coordinate throughout.

`.agents/skills/orchestrate-slim/SKILL.md`:

```diff
 Own the delivery queue for the work I named. Establish the order, dependencies and
-stopping point, or resume from the handoff. Invoking this skill requests a fresh
-top-level thread per item. In each, delegate delivery to a fresh agent using
-`implement-story-slim` and `docs/operations/delegation-slim.md`.
+stopping point, or resume from the handoff. Invoking this skill requests a relay. A
+fresh top-level orchestrator takes the queue for each item and delegates delivery to a
+fresh agent using `implement-story-slim` and `docs/operations/delegation-slim.md`. If I
+ask you to coordinate it all, keep the queue and launch each item's thread.
```

```diff
-Keep the handoff yourself. On every `t3_thread_launch`, including retries, set
-`notifyOnCompletion: true` to request a wake when the first run ends. For a thread
-resumed with `t3_thread_send`, arrange separately to check its result.
+After your item, pass one successor the handoff, remaining queue, stopping point, my
+authority and the final report. On every `t3_thread_launch`, including retries, set
+`notifyOnCompletion` to `false` for a successor, otherwise `true`. For a thread
+resumed with `t3_thread_send`, arrange separately to check its result.
```

`docs/operations/t3-tools.md`, under `t3_thread_launch`:

```diff
 - If status is `preparing`, creation can still fail. Check `threadId` with `t3_thread_read`.
+- Set `notifyOnCompletion` to `false` when the new thread takes over your queue.
```

## Question 2: Final orchestrator triage

Branch `try/run-triage`. `docs/operations/run-summary-slim.md`, at the end:

```diff
 observations as the template describes. Reuse each item's observation key
 if the summary needs to cite the same incident.
+
+Then triage the run with `pnpm experiments` where available. Record only missing
+coordinator observations. Add a dated synthesis to each affected experiment, propose
+tests for recurring decisions and chores for concrete follow-up. Leave one-offs here
+and each status, reviewed key and budget to me.
```

## Question 3: Gate timing

Branch `try/gate-timing`. `docs/operations/validation-slim.md`:

```diff
-as you work, including each Playwright spec you add or change. Before submitting the
-change, run `pnpm verify:gate --skip-e2e` against the current base. It leaves the
-browser suites to CI, but keeps full-stack for a change to sign-in, a migration or the
-containers. Understand what the gate leaves unverified and decide what further
-evidence the change warrants. Refresh the evidence after fixes.
+as you work, including each Playwright spec you add or change. Before submitting, once
+reviews finish and fixes are committed, run `pnpm verify:gate --skip-e2e` against the
+current base. It leaves the browser suites to CI, but keeps full-stack for a change to
+sign-in, a migration or the containers. Understand what the gate leaves unverified and
+decide what further evidence the change warrants. Refresh the evidence after fixes.
```

This reverses the order in CHO-028 D1 and D2, which had round 1 wait for the gate.
The slim guides don't state that order today. The last sentence, which already asks
for fresh evidence after fixes, is unchanged.

## Question 4: Settled decisions

Branch `try/settled-decisions`. `.agents/skills/grilling-slim/SKILL.md`:

```diff
-I must accept. Resolve implementation details using the code, ADRs and your
-engineering judgement. List those choices separately. Ask all the questions I
-can answer now.
+I must accept. Where my answers settle a new case, say how. Resolve implementation
+details using the code, ADRs and your engineering judgement. List those choices
+separately. Ask all the questions I can answer now.
```

Open PR #850 edits two of these files, the orchestrate and grilling skills. #872 changes
the delegation guide beside them. If either merges first, pin the new
baseline, rebase the diffs and repeat the first check.
