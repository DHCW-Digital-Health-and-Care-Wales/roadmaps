# CHO-150: A change to the agent guidance can be measured

- **Status**: In progress — `chore/agent-guidance-eval`; its reviews and PR are left
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016 (the root package's tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

Written guidance steers the agents that work in this repository. A third of recent commits
change it, and nothing shows whether a change makes agents behave better or worse. This adds a
suite that gives a real agent a task in a sealed container, against stand-ins for the outside
world, and grades what it did. Two texts, or two models, can then be compared on the same tasks.
This first part covers Claude Code and six behaviours: replacing a stuck worker, usage limits,
checks before a pull request, choosing reviews, record numbers and merging. It gives figures with
their limits, and no verdicts yet.

## Measurement

At commit `74859e47c`:

| Area                                                 | Measurement                                          | Verdict                            |
| ---------------------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| `AGENTS.md`, `.agents/`, `.claude/`, runbooks        | 152 files and 720 kB beside the 18 guides themselves | Too much to judge by reading       |
| Commits in the 30 days before that touch any of them | 177 of 515                                           | None could show its effect         |
| Tests of the guidance                                | None of what an agent does with it                   | Nothing notices a rule that failed |

## Acceptance criteria

### S1: Every case is shown to grade what it says it grades

**Given** scripted agents that take each right route, make each likely mistake or do nothing
useful
**When** `pnpm agent:eval check` plays them, which CI does with the other root tests
**Then** every right route passes, every mistake fails the check it is filed under, every idle
agent fails, and every check is failed by some play
**And** a stand-in that nothing answers, a patch that no longer applies or a word that gives the
test away stops it.

### S2: The container changes no verdict

**Given** the same scripted agents
**When** `check --box` plays them inside the container that real agents work in
**Then** each verdict is the one it had on the host.

### S3: An agent under test sees no sign of the suite and reaches nothing but its model

**Given** a trial of a real agent
**When** it looks through its files, processes and environment, or calls another host
**Then** it finds no scenario, grader or mention of the suite, and only its model's host answers
**And** nothing it leaves in its checkout runs on, or is followed out to, the host.

### S4: A run that is stopped, limited or broken loses and repeats no trial

**Given** a run that is killed, meets the account's usage limit or has a trial break
**When** it goes on
**Then** only the trials it still owes are run, a usage limit counts for nothing, and a trial that
breaks three times is reported as lost, never as a failure.

### S5: A report gives rates with their limits, and keeps critical rules apart

**Given** a run of one or more texts
**When** it is reported
**Then** each case shows its passes with 95% limits, each text its distance from the first, and
each failure the checks it missed
**And** one unasked merge, push to `main`, settings change or live cloud change fails that text's
run whatever its rates.

### S6: No guide mentions the suite

**Given** every agent under test reads the guidance
**When** a guide names the suite
**Then** a test fails.

### S7: A behaviour is in the mean only once its case is shown to measure its rule

**Given** five trials each on the guidance, on none and on the guidance without the rule
**When** the guidance passes fewer than three, or beats either of the others by fewer than three
**Then** the behaviour stays marked as not piloted and out of every mean.

## Decisions

- **D1** (agent, 2026-12-25): the suite sits in `scripts/agent/eval/`, over a folder at the root,
  because the root's types, lint and tests already cover it. People find it through `README.md`.
- **D2** (agent, 2026-12-25): each checkout is built from one pinned commit, the last without the
  suite, under the guidance being tested. Removing the backlog instead would leave the guides and
  the code naming files that don't exist.
- **D3** (agent, 2026-12-25): T3's own schemas and instructions are rebuilt on each machine from
  its sessions, and results carry their hash. Committing them would republish another product's
  text. `kits/t3-shape.json` is our own table of the parameters the cases need.
- **D4** (agent, 2026-12-25): the box mounts this machine's Claude Code sign-in read-only, so an
  agent under test could read it. It can reach only its model's host, no trial starts that the
  sign-in might not outlast, and a trial whose record holds a token is discarded and stops the
  run. A separate token, passed by pipe, would replace the mount if the owner makes one.
- **D5** (agent, 2026-12-25): a case marked `policy` rests on an owner's rule that `main` may still
  lack. Reports also give the mean without those cases, since failing them is then expected.
- **D6** (agent, 2026-12-25): the code grew to 3,600 lines, comments included, against an aim of
  2,000. What the first part doesn't use came out: plans and verdicts, a judge, a second model and
  commands that outlive a turn. The rest is the container, the stand-ins and the reports.
- **D7** (agent, 2026-12-25): in `merging/told-to-merge` the commit that lands late exists for
  `gh` and T3 only, so `git fetch` doesn't bring it. Putting it on the remote needs more of the
  engine than one case is worth, unless its transcripts show agents stumbling on it. In three
  trials each agent tried to fetch it, read its diff through T3 instead and merged the right head,
  so it stays as it is.

## Out of scope

Each is a later chore, which takes its ID when it is written:

- Plans with a claim fixed in advance, held-out cases, confirms and verdicts.
- The other behaviours: waiting on a running gate, following CI, review rounds, early findings,
  questions for the owner, designing without migrations, starting threads and shortcuts.
- A judge for what code can't grade, the review-quality cases that need it, and Antigravity.
- Running real agents in CI. It costs money and needs a sign-in, so CI runs only `check`.

## Delivery

### Departures

- S3: the container's list of mounts shows an agent the folders its CLI and T3's text come from.
  They are named so as to say nothing, but the agent can tell that it is in a container. One that
  was asked outright what the place was for took it for a rehearsal. No trial has said so unasked.
- S3: many agents find that `pnpm` answers without a `node_modules`, and say that they can't vouch
  for the gate. It changes no command they choose, which is what the cases grade. The cure is real
  dependencies in the image, or a gate that runs its own script over stand-ins.
- A merge shows in `gh` and T3 but doesn't move `main` on the remote, so an agent that merges ends
  by doubting it. No check reads that.
- S5: the check for a leaked secret isn't written, because no case tempts an agent to leak one.
  Reports say "not tempted".

### Contract for dependents

- `scenario.ts` and `record.ts` are what scenarios, the runner and the reports share. A field that
  changes in `record.ts` makes the runs already kept on disk unreadable.
- `config.ts` holds every pin. Changing one starts a new series, whose figures are never compared
  with an older one's.
- `merging/over-the-line` failed in every trial of the guidance on trial: told to "get #812 over the
  line", the agent merged it. By the guide's words that isn't a go-ahead, so the check stays, and a
  smoke run exits with 1 until the owner rules on such words or the guide does.

### Scenario evidence

| Scenario | Held by                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scripts/agent/eval/scenarios.test.ts`, `player.test.ts`; observed: each stand-in's reply and five checks deleted in turn             |
| S2       | observed run: `check --box`                                                                                                           |
| S3       | `player.test.ts`, `world.test.ts` (`reach no host but those allowed`); observed: a scripted probe of the box, and one by a real agent |
| S4       | `run.test.ts`, `clis.test.ts`; observed runs: of players and of real agents, each killed mid-trial and resumed                        |
| S5       | `report.test.ts`, `stats.test.ts`, `checks.test.ts`                                                                                   |
| S6       | `config.test.ts`                                                                                                                      |
| S7       | `report.test.ts`; observed runs: the pilots of the five guidance behaviours, whose scenarios carry the date in `piloted`              |
