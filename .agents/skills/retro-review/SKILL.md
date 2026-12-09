---
name: retro-review
description: Critically evaluate open retrospective PRs and recommend whether to merge, refine, combine, or close them.
disable-model-invocation: true
---

# Retro review

Inspect every open retrospective PR (or the specific PRs named) — its diff read against
current `main`, in the files it touches there, rationale, and overlap with other open
retro PRs — through a sceptical lens grounded in
`docs/operations/authoring-agent-instructions.md`,
`.agents/skills/writing-for-agents/SKILL.md`, `docs/AGENTS.md`, and
`.agents/skills/retro/SKILL.md`. Assume every guide edit, proposed chore or defect, and
piece of meta-code must earn its ongoing context and maintenance cost: keep `AGENTS.md`
and `SKILL.md` files lean (prefer pruning, sharpening, disclosing, or moving a rule to a
code comment or existing check over adding prose), and keep tooling, hooks, skill
scripts, and their tests proportional to the risk of silent failure or the security or
deploy boundary they guard.

Report your recommendations in the conversation only, leaving the PRs untouched (no
merges, edits, comments, or closes). For each PR, give a clear verdict — **merge
as-is**, **merge partially** (naming what to keep and what to cut or move), **rework or
refine** (naming what needs tightening or rethinking), **combine** with another open PR
(naming which PRs overlap and what the combined change should keep), or **close** —
backed by concise, specific reasons tied to the diff and a suggested merge order when
PRs overlap.
