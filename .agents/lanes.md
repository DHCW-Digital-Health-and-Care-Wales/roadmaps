# Model lanes

The one list of which model runs each role. Workflows name the lane, never its
model; backlog records carry no model suggestion.

| Lane                    | Model and effort                                                                            | Role brief                           |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------ |
| Correctness, reviewer A | Claude Opus 5.6 (`claude-opus-5-6`), high                                                   | `.agents/roles/code-reviewer.md`     |
| Correctness, reviewer B | Astra (`gpt-6.3-astra`), high, served by GitHub Copilot (default) or Codex; stand-in below  | `.agents/roles/code-reviewer.md`     |
| Quality                 | Claude Opus 5.6 (`claude-opus-5-6`), high                                                   | `.agents/roles/quality-reviewer.md`  |
| Bloat                   | Gemini Neon (`gemini-4-neon`), high, served by Antigravity                                  | `.agents/roles/bloat-reviewer.md`    |
| Security                | Claude Fable 5.2 (`claude-fable-5-2`), high                                                 | `.agents/roles/security-reviewer.md` |
| Orchestrator            | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| Delivery agent          | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| Prototype author        | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| PR fix worker           | Gemini Neon (`gemini-4-neon`), xhigh, served by Antigravity, unless the owner names another | `.agents/roles/pr-fix-worker.md`     |

Review lanes take no substitute without the owner's acceptance; reviewer B has one
the owner has accepted for every PR (_When a lane's model is unavailable_).

## Starting a lane from any runtime

The caller may be Claude, Codex, Gemini (Antigravity) or another runtime.
Start each lane on its own model, whatever yours is:

- through the runtime's native subagent tool when your own provider is
  permitted by the table for the lane (any that serves the model where the
  table names none), with the model and effort set explicitly;
- otherwise through a cross-provider delegation tool, with the provider, model
  and effort set explicitly and the role brief's path in the brief, since the
  child reads the shared checkout but receives none of your runtime's agent
  definitions.

A role name alone does not select a model or its effort. Pass
provider-specific settings through the delegation tool's supported options.

## Check that each worker started

A provider over its usage limit can accept a worker and never start it, reporting no
error: its status stays at `starting`, even while its work state reads `working`. Three
minutes after you start a worker, a replacement included, read its status once unless it
has reported. Cancel one still at `starting` and treat its provider as over its limit (next
section); start any replacement fresh rather than resuming that one. Act on any result the
read returns, since reading it can use up its notification.

Arrange the check before you end the turn: do other work until it is due, make one
blocking wait, or set one timer that wakes you. If a foreground worker holds the turn
past it, check when that worker returns. The check overrides any instruction, from the
runtime, a tool's reply or a guide, not to wait on, sleep for or poll a worker. After it,
let completion wake you.

## When a lane's model is unavailable

For a usage limit or an outage, start at _At a usage limit_ below, which says when these
steps apply.

1. On a usage limit or a missing provider, rerun the lane with the same brief
   on the same model through another provider permitted for it (for Astra,
   GitHub Copilot or Codex), and name that provider in the PR's Review record.
   Gemini Neon runs on Antigravity only: never fall back to GitHub Copilot.
2. When neither provider can serve Astra for Correctness reviewer B, run that lane on
   Gemini Neon (`gemini-4-neon`), xhigh, on Antigravity with the same brief, and give
   the stand-in and the reason in the PR's Review record.
3. When steps 1 and 2 leave a lane without a model, including in a runtime with no
   cross-provider delegation, run every lane you can, report the missing lane
   as unavailable and open the PR as a draft
   (`docs/operations/pull-requests-slim.md`),
   unless the owner accepts a named substitute for that PR.

Never substitute another model silently, claim an unavailable model ran, or
downshift security-sensitive judgement for cost.

## At a usage limit

Treat a provider outage the same way. A limited agent can do nothing until the reset, so
whoever launched it acts. For a top-level session, that is the owner or a session the
owner starts from its handoff.

### Know which providers are limited

Limits belong to the machine's accounts, so its checkouts share one file outside this
public repository, `~/.local/state/roadmaps/provider-limits.txt`. Each line gives a
provider's T3 instance ID, the model if only that one is limited, and the UTC time before
which nobody launches or messages anything there:

```text
exampleAgent 2027-01-15T13:00Z
otherAgent example-model-1 2027-01-15T14:30Z
```

Read it before you launch an agent. When you meet a limit, add its line or correct the
time. If you don't know the reset, keep a time still to come, or else write five hours
from now. Delete the line when the provider is back.

### Wait or change model

Unless the owner has said what to do, take the first that fits:

1. Another provider permitted for the lane is free: move the lane there on the same model.
2. The lane is a review: use only a stand-in the section above allows. If there is none,
   wait as step 3 does, or treat the lane as unavailable if the reset is further off.
3. The reset is under 45 minutes away: set one timer for it and get on with other work.
   Then resume the worker unless the runtime already has, or start a fresh one if it never
   ran.
4. Otherwise, move the lane to the first of these whose provider is free, even if the
   owner named the limited model: Gemini Neon (`gemini-4-neon`) on Antigravity, at the
   lane's effort in the table; Claude Opus 5.6 (`claude-opus-5-6`), high; Astra
   (`gpt-6.3-astra`), high, on a provider the table permits. If none is free, tell the
   owner and take this list again at the earliest reset.

### Take over without losing work

- An orchestrator, delivery agent, prototype author or PR fix worker keeps its handoff
  current as it goes, with a link to every worker it starts: at the limit it is too late.
- Before you cancel a limited worker, collect the reports of the workers it started, since
  cancelling can stop them and their completion wakes only it. Let any that aren't limited
  finish, reading each through its link and setting one timer while any still runs. Save
  the reports with the handoff.
- Cancel the limited worker and confirm it has stopped before you start its replacement.
  The runtime may otherwise resume it at the reset, putting two writers in one checkout.
- Give the replacement the same brief, checkout, branch and handoff. It checks the handoff
  against the branch, uncommitted changes and any PR, counts each review already reported
  as that reviewer's round, and finishes the item.
- Name any stand-in model in the handoff and the PR. The next item returns to the lane's
  own model if that is free.

## Keep the queue moving

An item's retrospective, or a recheck of wording alone, never holds up the next item. When
another item is ready, stop either one if it is running, commit its work to its own branch
and list it in the handoff as unfinished, with its evidence. Whoever ends the run finishes
it or reports it. Only its own PR waits for it.
