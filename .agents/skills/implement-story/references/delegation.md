# Delegation and context

Skills define procedures; agents provide execution boundaries. A persona file
alone creates neither independence nor expertise. Use a worker when its bounded
output saves the main agent context, improves verification or costs less than
having the main agent inspect every site. Do small edits directly.

| Work                                                      | Lane (`.agents/lanes.md`)            | Context and handoff                                                         |
| --------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------- |
| File inventory, search, bounded exploration               | Economy tier                         | Read-only; paths, evidence, uncertainties and short conclusion              |
| Mechanical edits requiring per-site reading               | Mechanical worker, constrained brief | Disjoint files, explicit pattern/exceptions, changed paths and verification |
| Architecture, auth/token handling, ambiguous requirements | Main agent or a stronger worker      | Relevant domain context and trade-offs; main retains decision               |
| Correctness review                                        | Correctness, reviewers A and B       | Fresh pinned scope; `code-review` skill; two independent reviews            |
| Maintainability and conventions review                    | Quality                              | Fresh pinned scope; `quality-review` skill                                  |
| Security review, on a security-relevant PR                | Security                             | Fresh pinned scope; `threat-review` skill                                   |
| Test-value review, when the diff adds or changes tests    | Test review                          | Fresh pinned scope; `test-review` skill                                     |

`.agents/lanes.md` sets each lane's model, how to start it from any runtime
and what to do when its model is unavailable. For ordinary work choose the
cheapest capable model, then escalate after a concrete failure or when
reasoning risk warrants it.

## Worker contract

Supply the objective, exact file/search boundary, applicable guides, allowed
edits, shared-checkout constraint, output location, verification and stop
condition. Workers read their own scoped rules. A child receives only its
brief, so name its role brief from `.agents/roles/` as the first thing it
reads; a read-only worker's or reviewer's role brief carries the
shared-checkout constraint (`.agents/roles/shared-checkout.md`). Assign one
owner per file; concurrent readers are safe, concurrent writers to the same
file are not.

Have workers store verbose logs and reports under a task-specific temporary
path and return findings, file locations, commands/results and open decisions.
Ask read-only workers and reviewers for their report as their final message;
reviewers write no report files. Do not relay raw search dumps or whole
transcripts into the main context.

Use a fresh reviewer with only the brief for each review. Rebase the branch
onto the current base (`pull-requests.md`, _Update a branch_), finish the
checks `validation.md` sets for that head before round 1, and
only then pin the SHAs, or the base-to-head diff shows work that merged
meanwhile as a revert. Include the user requirements and record, base/head
SHAs, the diff command, relevant verification results, PR metadata the reviewer cannot fetch itself, and the
authoritative skill path. Omit the implementation conversation and claimed
verdict. A reviewer must inspect requirements and surrounding code before
judging. Two labels on one review are not two independent reviewers.
Cross-review handoffs contain evidence, not instructions to accept another
verdict. Ask for findings ranked by severity, each with a _realistic trigger_:
the input or workflow in this repository that produces it. A finding without
one is a decline candidate. Ask too for each part of the pinned diff the
reviewer left unread, by path and lines, which Dispatch step 5 gives to a
fresh reviewer: a reviewer not asked may report a diff it read in part as
read. Tell a delivery PR's reviewers to report each incidental guide change
in its diff as a blocker (P1 or 🔴), judged by each line's change from the
PR's base, so an edit between heads to a line the PR itself added takes that
line's standing, not a standing of its own, and to check that each correction
to a guide file changes no rule, as
`docs/operations/authoring-agent-instructions.md` defines them (_Where it
goes_). When a PR changes a guide file, add
`.agents/skills/writing-for-agents/SKILL.md` and
`docs/operations/authoring-agent-instructions.md` to every reviewer's brief so
reviewers check each added line against their recur bar, co-location, single
source of truth and sharpen, prune or disclose rules.

Role briefs live in `.agents/roles/`, one per lane or worker that
`.agents/lanes.md` names; runtime-specific agent definitions only wrap them.
Exploration and any other read-only worker without a role of its own gets a
fresh brief per the Worker contract that names
`.agents/roles/shared-checkout.md` as the first thing it reads.

### Generated files

A **generated file** (`apps/api/openapi.json`, `apps/api/openapi-public.json`,
`packages/api-types/src/generated/**`,
`packages/api-types/src/public/generated/**`, `pnpm-lock.yaml`,
`apps/api/uv.lock`, `apps/editor/src/routeTree.gen.ts`) is read structurally,
not line by line, when its sources were reviewed in full and its generator's
check passed on the head (`pnpm api:openapi:check`, `pnpm api-types:check`, a
frozen or locked install, a clean regeneration); the brief states those
results, and a generated file so read is not an unread part. A frozen or locked
install proves only that a lockfile matches its manifests, so the structural
read of `pnpm-lock.yaml` or `apps/api/uv.lock` also confirms that every added
or changed package traces to a manifest change and that no added line resolves
outside the registry (a `tarball:`, git or other URL, or a changed `source`).

## Dispatch and completion

Start the reviewers of a round together so they run concurrently, each on its
lane's model as `.agents/lanes.md` sets (_Starting a lane from any runtime_).
Start any background delegation first, then the foreground ones, so nothing
waits on another.

Where the runtime offers asynchronous delegation with completion
notifications, use this lifecycle at every nesting level:

1. Start each worker with a complete Worker contract, sharing the current
   checkout for read-only reviews; request a separate checkout only when one is
   authorized. Until every reviewer sharing the checkout has reported, a
   re-check or final fresh pass included, leave the checkout's files as found:
   a reviewer reads them beside the pinned diff, so a fix, or a break made to
   red-check a test, is what it reviews. A child receives its brief, not your history.
2. Save each worker's task identifier, link, assigned lane, model and pinned
   head in the task handoff. Follow any instructions the tool returns.
3. After independent work is exhausted, save pending tasks and end the turn;
   completion wakes the direct parent, including a delivery agent that is
   itself a subagent. Ending the turn yields; it does not finish the delivery.
   Tell the user what is pending and its pinned head; give an expected
   duration only from observed runs.
4. On notification, consume the result, match it to the saved task and
   reviewed head, and update the handoff. Act on findings. If another required
   review is pending, yield again; continue once every required review has
   passed the required head.
5. Treat failed, cancelled or interrupted workers, pending questions and
   approvals, and any part of the pinned diff a reviewer reports unread, as
   unresolved work, never a passing review. Surface the exact blocker; route a
   child's question to the user. Give an unread part to a fresh reviewer on the
   same model, in the same round; a generated file read as _Generated files_
   sets is not unread. On a reported usage limit, follow `.agents/lanes.md`
   (_When a lane's model is unavailable_); for any other worker, or when no
   provider can take the lane, save its reset time (or unknown), pending tasks
   and next action. Once the worker is terminal, resume it by messaging it where
   the runtime can, since it keeps its context; a message the limit still
   refuses is sent again after the reset. Replace the worker from that handoff
   only when the runtime cannot message it. Completion grants no approval
   rights.

Without asynchronous delegation, run reviewers in the foreground and wait for
them. Never poll a running delegate, sleep, or set scheduled check-ins as a
workaround for a missing notification. The fallback wake `orchestrate` defines
is not a check-in: it guards one stalled wait and is removed once that wait
ends.

A worker is **terminal** only when the runtime's status for its task shows it
neither running, nor waiting on children of its own, nor holding a pending
run, whatever its last message or a `failed` notification says: a runtime
that resumes a worker itself when a usage limit resets reports it failed
until then. Read that status before replacing a worker. Cancel a superseded
worker; replace one only once it is terminal or cancelled, so one checkout
never has two writers.

Every review or re-check is a new reviewer, briefed as "Review rounds" sets;
never restart a reviewer that has reported by messaging it.

If delegation is unavailable, report that independent reviews are unavailable
and complete useful local checks; a main-agent reread is not an independent
pass.

## Review rounds

- **Lanes** (models in `.agents/lanes.md`): _correctness_, with two reviewers
  (A and B), each following `code-review`; _quality_, with one reviewer
  following `quality-review`; _test review_, whenever the diff adds or changes
  tests, with one reviewer following `test-review`, running concurrently beside
  the other lanes; and, on a security-relevant PR, _security_, with one
  reviewer following `threat-review`. Each reviewer is its own track for
  re-checks. A docs-only PR, one that changes only Markdown under `docs/`,
  `.agents/skills/`, `.agents/roles/` or `.agents/lanes.md` or an
  `AGENTS.md`/`CLAUDE.md` (an agent definition under `.claude/agents/` or a
  skill's script is config or code, not docs), takes the correctness lane
  alone, with the security lane when it is
  security-relevant; its briefs add the record sweep (`docs/AGENTS.md`), and
  its cap is round 1 and one re-check per reviewer, with no final fresh pass.
- **Security-relevant**: a PR that records a decision on, or implements or changes
  code or configuration that handles, authentication (sign-in included), sessions,
  tokens, OAuth scopes, authorisation, tenant isolation, secrets, untrusted input at a
  trust boundary, browser hardening (origin checks, CORS, CSP, redirects), personal
  data in logs, the identity and permissions CI or a deploy runs with, what CI runs
  from untrusted input (triggers, action pinning), a new runtime dependency,
  infrastructure-held protections, or agent governance, in code, configuration or a
  guide file: the hooks agents run under, a reviewer's independence or read-only
  constraint, and the rules for watching or merging a PR. A PR that only tunes CI (a
  timeout, a cache) is not, nor one that only rewords a governance rule, changing
  nothing it allows, forbids or requires: its correctness briefs and Review record list
  each such rewording, and those reviewers confirm each changes no rule, or the PR is
  security-relevant. The delivering agent judges; the PR body's Review record says
  whether the lane ran, and why not when it did not.
- **Round 1**: the PR's reviewers, fresh and concurrent, briefed as the
  Worker contract sets.
- **Round 2, the re-check**: only for a reviewer whose round 1 found anything
  above P3 (correctness or security) or a 🔴 or 🟡 (quality), plus _test review_
  whenever its prior round flagged any `DELETE`, `TRIM/MERGE` or `FIX` item **or**
  a review-round fix added more tests (re-invoked fresh on the new head's test
  diff each time a review round adds tests, concurrently beside the other
  re-checks); a CI finding that arrives
  first joins it. Start a fresh reviewer on the same model and effort. Supply
  its previous findings and how each was addressed, the base, the head last
  reviewed, the new head and the diff command between them. A rebase since the
  last round moves the base too: re-pin both SHAs and supply
  `git range-diff <old base>..<old head> <new base>..<new head>`, since a diff
  between the heads shows the base's new work as the fix. The re-checker
  confirms or reopens each finding and reviews the changed lines and the code
  they affect. A fix that answers only P3 or 💭 findings or wording, and a
  rebase whose range-diff shows the branch's own commits unchanged, get no
  re-check — except that any fix adding tests still triggers a fresh _test
  review_ pass: list them in the PR body's Review record.
- **Final fresh pass**: when a fix changes runtime behaviour (logic, data, auth
  or UI behaviour), not only wording, docs, tests or renames, start one fresh
  reviewer over the whole diff in the lane that owns that behaviour: correctness
  reviewer B for correctness, quality for quality. A fix to a security control
  on a PR whose security lane ran also gets a security pass. A fix for a CI
  finding counts.
  The pass is its own task beside its lane's re-checks, briefed as a first
  round at the new head with the requirements and pinned SHAs, and asked to
  judge from those and the pinned diff alone, not the PR's body or comments. Its
  own findings that would trigger a re-check get one, unless the pass ran after
  the cap. Record in the PR body's Review record whether the pass ran and why.
- **Cap**: two rounds per reviewer, round 1 and its re-check, plus the final
  fresh pass and its re-check when they run (and a fresh _test review_ pass
  whenever a review-round fix adds more tests). A reviewer reaches its cap once
  its re-check has run or been skipped because round 1 found nothing that
  triggers one. Any other review of a fix is a round, and none runs past the
  cap.
- **After the cap**: every later finding, from a reviewer, a human or CI, is
  triaged:
  - _must fix_: P0/P1, a realistic input or workflow gives a wrong result or
    skips a check that should have run, or an acceptance criterion fails;
  - _should fix_ when cheap and local;
  - otherwise _decline_ with a one-line reason, on its thread where one
    exists and else in the PR body's Review record: no realistic trigger in
    this repository, belongs to a later feature, or the cost exceeds the
    impact. A decline that `docs/AGENTS.md` sends to the backlog gets its
    chore record in the same PR.

  Fix a must-fix or should-fix that is in scope and easily reversed (a
  one-commit revert with no external effect), rerun the affected checks and
  list it in the PR body's Review record, with no further review beyond a
  final fresh pass its runtime change triggers when none has run (that pass's
  findings are triaged here, with no re-check) and a fresh _test review_ pass
  whenever the fix adds tests. Take any other must-fix to the
  owner and decline any other should-fix as above. The rule covers every PR
  the workflow raises, retro PRs included.

- **Human reviewers**: answer each comment on its thread, when babysitting was
  requested or the user asks.

## PR handoff from a delegated agent

Child completion and PR events have different owners. A reviewer's completion
wakes its delivery parent; anything that follows the PR belongs to the
top-level session. A delivery child finishes all actionable local work, links
each PR to the session immediately after creating or pushing it when the
runtime supports that, and returns the URL, head, checks/reviews snapshot and
remaining work in its handoff. Its last line is
`PR <full URL>, head <SHA>, checks and reviews <state>`. Delegated children
never watch a PR; when babysitting was requested, the top-level session follows
`pr-watch.md`.

## Handoff and compaction

Keep a compact task record outside tracked source, e.g.
`/tmp/roadmaps-<record-id>-handoff.md`: selected record and why, requirements,
branch/base/head, owned files, decisions, verification results and log paths,
the screenshot manifest, review dispositions per reviewer and round, PR URL,
the PR policy (left open, or babysit/merge requested), last inspected head,
retro state, blockers and the next concrete command. Never include
credentials. Update it at phase boundaries and before compaction or an
interruption.

On resume, re-read applicable rules and revalidate the git and PR head.
Retain this record and decisions; discard transient search output and resolved
debugging detail. A durable handoff does not itself complete any workflow step.
