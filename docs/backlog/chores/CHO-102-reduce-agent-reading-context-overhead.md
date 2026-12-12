# CHO-102: Agents load binding rules and settled designs without reading full ADR and analysis histories

- **Status**: Proposed — cap upfront agent reading across long ADRs, settled UX analyses,
  guides, skills and orchestration briefs
- **Type**: Chore + Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Opus — distilling binding invariants accurately across long ADRs
  and editing agent guides and skills under `docs/operations/authoring-agent-instructions.md`
- **Delivered**: _(PR link in merge history)_

## Summary

Full-vertical UI stories currently name over `500 KB` of ADRs, settled UX analyses,
personas, reference guides, skills and shared orchestration briefs in their upfront reading
list. On `STY-180`, the delivery agent loaded `223 KB` (`29.2%` of its pre-compaction
context) in docs and guides alone before its first compaction, and every independent
reviewer paid a similar upfront read. Rather than creating a separate ADR digest that
would drift from in-place amendments, add single-source-of-truth top summaries to long
ADRs (`## Binding rules`) and settled UX analyses (`## Settled design`), and update the
repository's agent rules, skills, role briefs and orchestration brief format so delivery
and review agents load binding rules first and consult full histories, personas, glossary
and pattern catalogues on demand.

## Measurement

At commit `0e660f86` (`origin/main` after `STY-180`):

| Area                                           | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                        | Verdict                                                                                                                                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/` (all ADRs)                         | `5,604` lines / `367 KB` total; 9 Accepted ADRs exceed `200` lines (`ADR-015` `1,044` lines / `73 KB`, `ADR-018` `723` / `50 KB`, `ADR-017` `625` / `41 KB`, `ADR-012` `623` / `41 KB`, `ADR-019` `369` / `24 KB`, `ADR-016` `291` / `17 KB`, `ADR-020` `277` / `19 KB`, `ADR-011` `245` / `14 KB`, `ADR-021` `218` / `15 KB`)                                                                                                                     | Add a capped `## Binding rules` block (`~15–30` lines) at the top of every Accepted ADR over `150` lines, kept in step with amendments inside the same file                                          |
| `docs/analysis/`                               | `5,024` lines / `763 KB` total; settled UX analyses carry rejected prototypes and grilling transcripts (`members-and-assignments-ux-analysis.md` `80 KB`, `roadmap-compact-view-ux-analysis.md` `58 KB`, `api-sign-in-and-account-ux-analysis.md` `56 KB`, `invitation-acceptance-ux-analysis.md` `45 KB`, `roadmap-page-shell-ux-analysis.md` `40 KB`) beside `identity-threat-model.md` (`199 KB`) and `identity-and-authorisation.md` (`35 KB`) | Add a concise `## Settled design` block at the top of settled UX analyses referenced by live stories, and stop listing settled analyses as full required reading once distilled into story Decisions |
| Reference docs & personas named in UI briefs   | `docs/GLOSSARY.md` (`23 KB`), `.agents/skills/copywriter/references/patterns.md` (`20 KB`), 3 editor personas (`27 KB`) loaded whole even when only 1–2 sections apply                                                                                                                                                                                                                                                                             | Split reading lists into **Read first** vs **Consult on demand** by section                                                                                                                          |
| Orchestration shared brief (`brief-common.md`) | Grew to `31 KB` across 15 completed stories because `For STY-xxx` hand-offs for already-merged stories remained in the file                                                                                                                                                                                                                                                                                                                        | Require pruning completed-target learnings from `brief-common.md` at each item boundary                                                                                                              |
| Observed `STY-180` delivery session            | `6,507` lines / `511 KB` named in reading list; `223 KB` (`29.2%` of `763 KB` pre-compaction tool output) loaded for `docs_guides` across `34` reads before first compaction, repeated across `7` reviewer passes                                                                                                                                                                                                                                  | Target a `60–75%` reduction in routine upfront `docs_guides` load                                                                                                                                    |

## Scope

Cover both the standing documentation and the agent governance files that tell agents what
and how to read:

1. **Standing docs (`docs/adr/`, `docs/analysis/`)**:
   - Add a capped `## Binding rules` section (`~15–30` lines of checkable invariants,
     reflecting all current in-place amendments) at the top of every Accepted ADR over
     `150` lines (starting with `ADR-015`, `ADR-018`, `ADR-017`, `ADR-012`, `ADR-019`,
     `ADR-016`, `ADR-020`, `ADR-011` and `ADR-021`), keeping full context, rejected
     options and amendment history intact below it. Do **not** create a separate ADR
     summary file.
   - Add a concise `## Settled design` section at the top of settled UX analyses still
     referenced by live stories (starting with `members-and-assignments-ux-analysis.md`,
     `api-sign-in-and-account-ux-analysis.md` and `roadmap-page-shell-ux-analysis.md`)
     listing chosen options, key states and where decisions now live (`Outcome`), leaving
     rejected options and grilling rounds below the fold.
   - Update `docs/adr/README.md` and `docs/analysis/README.md` to direct readers to those
     top sections first.

2. **Agent rules, skills, role briefs and orchestration templates**:
   - **ADR authoring** (`.agents/skills/domain-modeling/ADR-FORMAT.md` and
     `.agents/skills/domain-modeling/SKILL.md`): add `## Binding rules` to the template
     for ADRs over `150` lines, and require every in-place amendment to update
     `## Binding rules` in the same PR so it remains the single source of truth.
   - **Documentation & analysis rules** (`docs/AGENTS.md` and
     `docs/backlog/_templates/`): require settled analyses referenced by live work to carry
     a top `## Settled design` summary beside `## Outcome`, and stop listing settled
     analyses or personas as full required reading once distilled into story Decisions.
   - **Root guide & delivery workflow** (`AGENTS.md`,
     `.agents/skills/implement-story/SKILL.md`): instruct agents to read an ADR's
     `## Binding rules` and a settled analysis's `## Settled design` first, consulting full
     bodies only when changing that mechanism or resolving a conflict; distinguish
     **Read first** (story record, governing Decisions, epic `delivery-notes.md`, scoped
     `AGENTS.md`) from **Consult on demand** (`docs/GLOSSARY.md`,
     `copywriter/references/patterns.md`, personas, ADR rationale/options).
   - **Delegation & reviewer role briefs** (`.agents/skills/implement-story/references/delegation.md`,
     `.agents/roles/code-reviewer.md`, `.agents/roles/quality-reviewer.md`,
     `.agents/roles/security-reviewer.md`): apply the same two-tier reading rule to
     reviewer briefs so independent reviewers do not each reload full ADR and prototype
     histories on routine stories.
   - **Orchestration briefs** (`.agents/skills/orchestrate/SKILL.md` and
     `.agents/skills/orchestrate/references/brief.md`): structure generated briefs into
     **Read first** vs **Consult by section if needed** rather than a single flat
     `Required reading` list, and require pruning completed-target learnings from
     `brief-common.md` before the next item starts.
   - **Guide checks & budgets** (`.agents/skills/writing-for-agents/SKILL.md`,
     `docs/operations/authoring-agent-instructions.md`, `build/agent-guides.test.ts` and
     `build/backlog-status.test.ts` or a dedicated docs test): ensure every guide/skill
     edit satisfies _Sharpen, prune or disclose_ and existing guide budgets, and evaluate
     adding a `test:docs` check that every Accepted ADR over `150` lines includes a capped
     `## Binding rules` block (only if warranted by the recurrence bar in
     `docs/operations/testing-standards.md`).

## Acceptance criteria

### S1: Long Accepted ADRs lead with a single-source-of-truth `## Binding rules` block

**Given** every Accepted ADR in `docs/adr/` exceeding `150` lines
**When** an agent reads the top of the file
**Then** a concise `## Binding rules` section (`<=30` lines) states every active binding
invariant (including all in-place amendments) without creating any separate ADR digest file
**And** `.agents/skills/domain-modeling/ADR-FORMAT.md` requires new long ADRs and every
in-place amendment to keep `## Binding rules` current in the same change.

### S2: Settled UX analyses referenced by live work lead with `## Settled design`

**Given** each settled UX analysis in `docs/analysis/` still referenced by live backlog
items
**When** an agent opens the analysis
**Then** a top `## Settled design` block summarises the chosen design, active states and
outcome pointers so rejected prototypes and grilling transcripts stay below the fold.

### S3: Agent guides, skills, role briefs and orchestration briefs enforce two-tier reading and brief pruning

**Given** `AGENTS.md`, `docs/AGENTS.md`, `.agents/skills/implement-story/` (`SKILL.md`,
`references/delegation.md`), `.agents/roles/` and `.agents/skills/orchestrate/` (`SKILL.md`,
`references/brief.md`)
**When** an agent delivers, reviews or orchestrates a story
**Then** the rules instruct it to read ADR `## Binding rules` and analysis
`## Settled design` first (loading full bodies only when changing that mechanism or
resolving a conflict), separate **Read first** from **Consult on demand** in briefs, and
prune completed-target learnings from `brief-common.md` at each item boundary.

### S4: Docs checks pass and upfront reading reduction is measured

**Given** the completed changes across standing docs, guides and skills
**When** `pnpm format:check` and `pnpm test:docs` (including `build/agent-guides.test.ts`)
run
**Then** all checks pass within guide budgets
**And** the record's Delivery section reports the measured upfront reading size on a
representative UI story against `STY-180`'s `511 KB` named / `223 KB` loaded baseline.

## Decisions

- **D1** (owner, 2026-12-12, `STY-180` orchestration discussion): Keep binding rules inside
  each ADR (`## Binding rules`) and settled design summaries inside each analysis
  (`## Settled design`) rather than creating a separate "ADR need-to-know" file, so
  in-place amendments keep a single source of truth; cover standing docs and agent
  rules/skills/orchestration briefs together in this chore.

## Out of scope

- Rewriting, deleting or shortening historical ADR context, rejected alternatives or
  amendment records below `## Binding rules`.
- Retroactively editing archived backlog records under `docs/backlog/_archive/`.
