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
- otherwise through a cross-provider delegation tool (T3 Code's calls:
  `docs/operations/t3-tools.md`), with the provider, model and effort set
  explicitly and the role brief's path in the brief, since the child reads the
  shared checkout but receives none of your runtime's agent definitions.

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
