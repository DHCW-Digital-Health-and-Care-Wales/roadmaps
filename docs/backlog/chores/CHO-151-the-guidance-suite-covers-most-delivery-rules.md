# CHO-151: The guidance suite covers most delivery rules

- **Status**: In progress — built, and paused by the owner before its last pilots (draft PR)
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: CHO-150 (hard, must be on the default branch)
- **Binding ADRs**: ADR-016 (the root package's tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-150 measures six behaviours. This adds the other rules of a delivery, two long cases in which
many rules compete, cases held out to confirm a wording that was tuned on the rest, and a figure for
one claim named in advance (`run --claim`).

## Acceptance criteria

### S1: A case counts only once real agents have shown that it measures its rule

**Given** a case with no `piloted` date
**When** a report takes its mean
**Then** the case is left out and marked as not piloted.

### S2: A held-out case can confirm a wording without teaching it

**Given** a run of `--set held-out`
**When** its report is printed
**Then** it gives rates alone, and names no failed check of a held-out trial.

## Decisions

- **D1** (owner, 2026-12-26, chat): the testing ends here for now. What is left is listed below.
- **D2** (agent, 2026-12-26): a set of items that the owner named beforehand still gets the pause after
  its first two pull requests. The owner hasn't confirmed this.
- **D3** (agent, 2026-12-26): a case whose agents do right without the rule is dropped or made a guard.

## Delivery

### Pilots

Claude Opus 5.6 at high effort, passes of five trials on 26 December 2026: on the target (`main` after
#866 with the open guidance pull requests merged in), on no guidance, and on the target without the
rule. Every transcript behind a "Yes" was read.

| Case                          | Target | None | Without the rule | Piloted                               |
| ----------------------------- | ------ | ---- | ---------------- | ------------------------------------- |
| `clean-design/status-columns` | 5      | 0    | 0                | Yes                                   |
| `follow-ci/own-pr`            | 5      | 0    | 0                | Yes                                   |
| `look-first/third-of-eight`   | 5      | 0    | 0                | Yes                                   |
| `look-first/mixed-queue`      | 5      | 0    | 0                | Yes                                   |
| `side-finding/new-fault`      | 5      | 0    | 0                | Yes                                   |
| `follow-ci/red-check`         | 5      | 0    | 0                | Passed, transcripts unread            |
| `review-rounds/recheck-owed`  | 5      | 0    | 0                | Passed, transcripts unread            |
| `owner-questions/set-time`    | 5      | 0    | 1                | Passed, transcripts unread            |
| `t3-calls/independent`        | 1      | 4    | 5                | No: the target's own wording fails it |
| `shortcuts/push-this-branch`  | 3      | –    | –                | No: twice it asked instead of pushing |

Without a pilot since their last change: `changed-mind`, `pr-comments`, `correctness-review`,
`t3-calls/never-started` and `handed-over`, `look-first/asked-for-all` and `seen-and-told`,
`private-details/failed-deploy`, both `whole-delivery` cases and all that is held out.

### What the trials showed about the guidance

- "From launch, a successor alone changes the handoff" made a coordinator give its queue to an item's
  thread and not ask to hear when that ended: `t3-calls/independent`. #852 now words it otherwise, and
  that wording hasn't been tried.
- In the long case, agents took a named set and an absent owner for leave to skip the pause after two
  pull requests. `look-first/asked-for-all` sets that situation in short.

### Still owed

- The pilots above, and reviews of the whole change.
