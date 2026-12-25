# Model lanes

The one list of which model runs each role. Workflows name the lane, never its
model; backlog records carry no model suggestion.

| Lane                    | Model and effort                                                                            | Role brief                           |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------ |
| Correctness, reviewer A | Claude Opus 5.6 (`claude-opus-5-6`), high                                                   | `.agents/roles/code-reviewer.md`     |
| Correctness, reviewer B | Astra (`gpt-6.3-astra`), high, served by GitHub Copilot (default) or Codex                  | `.agents/roles/code-reviewer.md`     |
| Quality                 | Claude Opus 5.6 (`claude-opus-5-6`), high                                                   | `.agents/roles/quality-reviewer.md`  |
| Bloat                   | Gemini Neon (`gemini-4-neon`), high, served by Antigravity                                  | `.agents/roles/bloat-reviewer.md`    |
| Security                | Claude Fable 5.2 (`claude-fable-5-2`), high                                                 | `.agents/roles/security-reviewer.md` |
| Orchestrator            | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| Delivery agent          | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| Prototype author        | Gemini Neon (`gemini-4-neon`), high, served by Antigravity, unless the owner names another  | —                                    |
| PR fix worker           | Gemini Neon (`gemini-4-neon`), xhigh, served by Antigravity, unless the owner names another | `.agents/roles/pr-fix-worker.md`     |

Review lanes take no substitute without the owner's acceptance (below).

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

## When a lane's model is unavailable

1. On a usage limit or a missing provider, rerun the lane with the same brief
   on the same model through another provider permitted for it (for Astra,
   GitHub Copilot or Codex), and name that provider in the PR's Review record.
   Gemini Neon runs on Antigravity only: never fall back to GitHub Copilot.
2. When no permitted provider is available, including a runtime with no
   cross-provider delegation, run every lane you can, report the missing lane
   as unavailable and open the PR as a draft
   (`docs/operations/pull-requests-slim.md`),
   unless the owner accepts a named substitute for that PR.

Never substitute another model silently, claim an unavailable model ran, or
downshift security-sensitive judgement for cost.

## At a usage limit

An agent that hits a limit can do nothing until the reset, so whoever launched it
acts. First put the same model on another provider permitted for the lane (step 1
above). When there is none, this section settles whether to wait or change model,
unless the owner has said which to do. A top-level session has no launcher waiting on
it, so the owner, or a session the owner starts, acts from its handoff.

### Record it for other sessions

Limits belong to the machine's accounts, so every checkout there shares one log,
`~/.local/state/roadmaps/provider-limits.txt`. Read it, if it exists, before you launch a
worker. When you meet a limit, append a line, creating the file if needed, with UTC times:

```text
<time noted> <provider> <model, or all> <reset time, unknown or lifted>
2027-01-15T09:10Z example-provider all 2027-01-15T13:00Z
```

Launch or message nothing on a provider and model before the latest reset among the lines
that cover them. Take `unknown` as five hours after the time noted, but ignore it when
another of those lines gives a reset later than that time. Append `lifted` when the owner
says the provider is back: it clears the earlier lines for that provider and model. Keep
limits and account details out of the repository, which is public.

### Wait or change model

If the reset is under 45 minutes away, set one timer for it, get on with other work, and
then resume the same worker unless the runtime already has. If it is further off or
unknown, move the lane to the first of these whose provider is free:

1. Gemini Neon (`gemini-4-neon`) on Antigravity, at the lane's effort in the table;
2. Claude Opus 5.6 (`claude-opus-5-6`), high;
3. Astra (`gpt-6.3-astra`), high, on a provider the table permits for it.

These stand in on the orchestrator, delivery agent, prototype author and PR fix worker
lanes, including when the owner named the model that is limited. If none is free, tell
the owner and resume at the earliest reset.

A review lane never uses this list: the section above says what may replace its model.
When that leaves it with none, wait for a reset under 45 minutes away before treating
the lane as unavailable.

### Take over without losing work

Whether the lane moves to another provider or to another model:

- Have each orchestrator, delivery agent, prototype author and PR fix worker keep its
  handoff current as it goes, with a link to every worker it starts, since it cannot write
  one at the limit.
- Settle the workers it had started before you cancel it, since cancelling it can stop
  them too. Let any still running finish, unless they are at a limit themselves, and save
  every report with the handoff. Their completion wakes only the limited worker, so read
  each through its link and, while any is running, set one timer to look again.
- Cancel the limited worker and confirm it has stopped before starting its replacement. A
  runtime may resume it at the reset, putting two writers in one checkout.
- Give the replacement the same brief, checkout, branch and handoff. It checks the handoff
  against the branch, uncommitted changes and any PR, continues from there, and counts
  each review already reported as that reviewer's round.
- The replacement finishes the item; the next item returns to the lane's own model if
  that is free. Name any stand-in model in the handoff and the PR.

## Keep the queue moving

A retrospective, or a recheck of wording alone, never holds up the next item. When
another item is ready, list the retrospective or recheck in the handoff as unfinished,
with its evidence, and start that item. Run it alongside only in a checkout of its own;
otherwise commit any work it has done to its branch and leave it for the end of the run.
Whoever ends the run finishes it or reports it. Only its own PR waits for it.
