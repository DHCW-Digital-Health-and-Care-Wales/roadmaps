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

Track limits and outages in `~/.local/state/roadmaps/provider-limits.txt`,
one `T3-instance-ID [model] UTC-reset` per limit (default five hours). Skip
launches and messages there until reset. Remove recovered entries.

1. Try the same brief and model through another permitted provider (for Astra,
   GitHub Copilot or Codex), and name that provider in the PR's Review record.
   Gemini Neon runs on Antigravity only: never fall back to GitHub Copilot.
2. When neither provider can serve Astra for Correctness reviewer B, run that lane on
   Gemini Neon (`gemini-4-neon`), xhigh, on Antigravity with the same brief, and give
   the stand-in and the reason in the PR's Review record.
3. If a limit or outage ends in under 45 minutes, set one timer for reset
   and resume only if the runtime hasn't. For longer waits, non-reviewers
   switch for this item to the first available of Gemini Neon (lane effort),
   Opus 5.6 or Astra (both high). If none is free, tell the owner and retry
   at the earliest reset.
4. Otherwise run every lane you can, report the missing lane
   as unavailable and open the PR as a draft
   (`docs/operations/pull-requests-slim.md`),
   unless the owner accepts a named substitute for that PR.

Never substitute another model silently, claim an unavailable model ran, or
downshift security-sensitive judgement for cost.

Keep worker links in the handoff. Before switching, let unaffected children
finish, collect their reports, then cancel the worker and confirm it stopped.
Continue the same brief, checkout, branch and review counts from the handoff.
Record switches there and in the PR. The owner restarts a limited top-level session.

## Orchestrator handoff

When another item is ready, stop any retrospective or wording-only recheck.
Commit on its own branch and list it in the handoff for the end of the run.
Only its own PR waits for it.
