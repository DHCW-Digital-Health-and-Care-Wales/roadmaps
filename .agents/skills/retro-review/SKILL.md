---
name: retro-review
description: Critically evaluate open retrospective PRs and recommend whether to merge, refine, combine, or close them. Full version; use only when requested.
disable-model-invocation: true
---

# Retro review

Inspect every open retrospective PR (or those named), scoping each read-only from git
as `.agents/skills/code-review/references/pr-target.md` (_Scope a PR from git_) sets:
its diff against the freshly fetched remote default branch (`origin/main`) in the files
it touches there, its rationale, and its overlap with other open retro PRs. Judge each
sceptically against root `AGENTS.md` (_Working conventions_),
`docs/operations/authoring-agent-instructions.md` (_When to update_, _Where it goes_),
`.agents/skills/writing-for-agents/SKILL.md`, `docs/AGENTS.md`, and
`.agents/skills/retro/SKILL.md`. Assume every guide edit, proposed chore or defect, and
piece of meta-code must earn its ongoing context and maintenance cost — keeping
`AGENTS.md` and `SKILL.md` lean under the authoring guide's sharpen, prune or disclose
rule and _Where it goes_ ladder, and holding tooling, hooks, skill scripts, and their
tests to the bar in `docs/operations/testing-standards.md` and _Where it goes_.

Report your recommendations in the conversation only, leaving the PRs untouched (no
merges, edits, comments, or closes). For each PR, give a clear verdict — **merge
as-is**, **merge partially** (naming what to keep and what to cut or move), **rework or
refine** (naming what needs tightening or rethinking), **combine** with another open PR
(naming which PRs overlap and what the combined change should keep), or **close** —
backed by concise, specific reasons tied to the diff. When PRs overlap, add a suggested
merge order.
