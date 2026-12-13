# CHO-102: Agents load binding rules and settled designs without reading full ADR and analysis histories

- **Status**: Done — top summaries added to all 11 long Accepted ADRs and 10 settled UX
  analyses, two-tier reading rules tightened across guides, skills and role briefs, and
  `pnpm test:docs` enforces presence, word budgets and amendment watermarks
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
- **D2** (owner, 2026-12-12, delivery Q1–Q2): Squash-merge PR #598 (`a3b2a80b`) before
  delivery and adopt the full 3-layer drift guard rather than routine retros: (1) a
  `pnpm test:docs` check enforcing presence, top placement, `<=30`-line cap and a
  latest-amendment watermark on every Accepted ADR over `150` lines (replacing existing
  `## Current summary` on `ADR-012`, `ADR-015`, `ADR-017` and `ADR-018` so each file keeps
  one summary) plus presence and cap on every settled UX analysis still referenced by live
  backlog records; (2) same-PR authoring rules in `ADR-FORMAT.md` and `docs/AGENTS.md`;
  (3) one sharpened review clause in `code-review/SKILL.md`. Keep agent/skill guide size
  flat or smaller rather than duplicating rules across files.
- **D3** (owner, 2026-12-13, PR #601 follow-up): Replace the `<=30`-line cap with flat
  word budgets matching `build/agent-guides.test.ts` (`<=650` words for ADR
  `## Binding rules`, `<=350` words for UX analysis `## Settled design`) rather than a
  line cap or file-length ratio, because 9 of 11 ADRs sat at 27–30 lines and squeezing
  evicted invariants while Prettier's `proseWrap: preserve` leaves line count
  author-controlled; rewrite all 11 ADR `## Binding rules` blocks cleanly from full-file
  reads (`395–549` words, leaving `101–255` words of amendment headroom); adopt Opus 5.5's
  lean refactor of `build/doc-summaries.test.ts` (cutting retired-heading, separate-empty,
  misplaced-amendment and comma-grammar branches, folding duplicate into placement,
  simplifying the dual watermark to order-free `includes`, strengthening the `ADR-015`
  `Accepted` sanity check, and using `it.each` tables); defer any ADR-splitting or
  living-spec restructure unless summaries approach the 650-word ceiling or at the
  March 2027 review date.

## Out of scope

- Rewriting, deleting or shortening historical ADR context, rejected alternatives or
  amendment records below `## Binding rules`.
- Retroactively editing archived backlog records under `docs/backlog/_archive/`.

## Delivery

### Departures

- **S1 — 11 Accepted ADRs over 150 lines (not 9), word-budget cap (`D3`), replacement of
  `## Current summary`, and `ADR-019` amendment relocation:** `ADR-007` (169 lines) and
  `ADR-009` (153 lines) also exceed the 150-line threshold alongside the 9 ADRs over 200
  lines cited in Measurement, so all 11 carry `## Binding rules`. Per owner decision `D3`,
  the cap switched from `<=30` lines to a flat `<=650`-word ceiling (whitespace-delimited,
  matching `build/agent-guides.test.ts`) so long multi-amendment ADRs keep every active
  invariant and owner-accepted risk cleanly with `101–255` words of amendment headroom;
  all 11 blocks (`395–549` words) were freshly written from full-file reads. On `ADR-012`,
  `ADR-015`, `ADR-017` and `ADR-018`, the existing `## Current summary` blocks (added in
  `#480`, with `ADR-017` missing `STY-166` and `ADR-018` missing `STY-112`) were replaced
  in place so each file holds one summary (owner, D2). In `ADR-019`,
  `### STY-111 / STY-167 amendments (2026-12-10)` was moved verbatim from after
  `## Options` to the end of `## Decision` (no text rewritten or shortened).
- **S2 — 10 settled UX analyses covered:** all 9 settled UX analyses referenced by live
  backlog records (`add-a-roadmap`, `add-items`, `api-sign-in-and-account`,
  `invitation-acceptance`, `members-and-assignments`, `moved-item-indicator`,
  `page-headers`, `remove-a-published-item`, `reorder-items`) plus
  `roadmap-page-shell-ux-analysis.md` (named in Scope) now open with `## Settled design`
  (`<=350` words per `D3`, currently `93–261` words).
- **S3 — Single source of truth and net guide reduction:** the canonical **Read first** /
  **Consult on demand** rule lives once in `AGENTS.md` (772 → 793 words, 1,200-word
  budget) and all downstream guides, skills and role briefs point to it rather than
  restating it. Pruning verbatim cross-file duplication in `domain-modeling/SKILL.md`
  yields a net reduction of `-9` words across all 15 touched guide/skill/role files
  (`20,061 → 20,052`), satisfying D2 without dropping any live rule.
  `.agents/skills/writing-for-agents/SKILL.md` and
  `docs/operations/authoring-agent-instructions.md` needed no edits.

### Contract for dependents

- Every Accepted ADR exceeding 150 lines must open with one `## Binding rules` block as
  its first `## ` heading (`<=650` words) starting with
  `_Synced through: <latest ### … amendment(s) heading | initial decision>[, <last Date amendment ID>]; sections below are authoritative on conflict._`.
  Every in-place amendment appends a `### {record ID} amendments` subsection at the end of
  `## Decision`, notes it in `- Date:`, and updates `## Binding rules` and its watermark
  in the same PR. `build/doc-summaries.test.ts` (wired into `pnpm test:docs`) fails on
  missing, misplaced/duplicate, over-budget, missing-watermark or stale-watermark blocks
  (checking order-free inclusion of both the last `### … amendment(s)` heading in the
  document and the first record ID of the last `;`-separated `- Date:` clause carrying
  one). Accepted residuals (stale prose under a bumped watermark, inline edits inside an
  existing amendment section, ID-less Date clauses with no heading) remain covered by
  `code-review` step 4.
- Every settled UX analysis (`docs/analysis/*-ux-analysis.md` with `## Outcome`) still
  referenced by a live `docs/backlog/` record must open with one `## Settled design` block
  as its first `## ` heading (`<=350` words).

### Upfront reading measurement (`STY-168` vs `STY-180` baseline)

Measured on full-vertical UI story `STY-168` (`EPC-027` sibling of `STY-180` sharing the
exact same 6 binding ADRs and `members-and-assignments-ux-analysis.md`; decimal `KB` =
`bytes / 1,000`, `origin/main` `a1c1d3a1` full files before vs head Read-first after):

| Category                                                                                        | Before (full files) | After (Read first) |    Reduction |
| ----------------------------------------------------------------------------------------------- | ------------------: | -----------------: | -----------: |
| Guides, `implement-story` + `copywriter` skills, `EPC-027/delivery-notes.md` & `STY-168` record |           `87.0 KB` |          `87.4 KB` |      `+0.4%` |
| 6 Binding ADRs (`ADR-002/006/008/010` full; `ADR-015/019` top through `## Binding rules`)       |          `126.0 KB` |          `43.7 KB` |     `-65.3%` |
| Settled UX analysis (`members-and-assignments-ux-analysis.md` top through `## Settled design`)  |           `79.9 KB` |           `8.0 KB` |     `-90.0%` |
| On-demand reference docs (`GLOSSARY.md`, `copywriter` `patterns.md`, 3 editor personas)         |           `70.8 KB` |           `0.0 KB` |    `-100.0%` |
| **Total `STY-168` upfront reading (core Read-first)**                                           |      **`363.7 KB`** |     **`139.0 KB`** | **`-61.8%`** |
| **Non-guide docs only (ADRs + UX analysis + on-demand refs/personas)**                          |      **`276.7 KB`** |      **`51.6 KB`** | **`-81.3%`** |

Compared against `STY-180`'s `511 KB` named / `223 KB` pre-compaction loaded baseline,
`STY-168`'s core upfront Read-first load is `139.0 KB` (`-72.8%` vs `511 KB` named;
`-37.7%` vs `223 KB` loaded; `167.8 KB` if disclosed references `delegation.md` and
`validation.md` are counted upfront, and `131.0 KB` when the settled analysis is
consulted on demand). Individual long files drop by `75–90%` (`ADR-015` `72.8 → 8.8 KB`,
`ADR-018` `50.1 → 8.0 KB`, `ADR-017` `41.1 → 7.6 KB`, `ADR-012` `41.0 → 4.9 KB`,
`ADR-019` `24.4 → 6.1 KB`, `members-and-assignments-ux-analysis.md` `79.9 → 8.0 KB`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `build/doc-summaries.test.ts` (`ADR binding rules summaries`: 11/11 Accepted ADRs >150 lines verified `<=650` words per `D3`, top placement, dual heading+Date watermark, `ADR-015` `Accepted` sanity check; red-checked by breaking watermark, Date-ID and budget paths) |
| S2       | `build/doc-summaries.test.ts` (`settled UX analysis summaries`: all live-referenced settled UX analyses + `roadmap-page-shell-ux-analysis.md` verified `<=350` words per `D3`, top placement; red-checked on sentence-ending `.md.` and broken budget)                    |
| S3       | `build/agent-guides.test.ts` (`AGENTS.md` 793 <= 1,200 words, zero record IDs, all paths valid) and diff inspection across 15 touched guide/skill/role files (`20,061 → 20,052` words, `-9` net)                                                                          |
| S4       | `pnpm format:check`, `pnpm test:docs` (5 files, 396 tests including `build/agent-guides.test.ts` and `build/doc-summaries.test.ts`), `pnpm verify:gate` and measurement table above                                                                                       |
