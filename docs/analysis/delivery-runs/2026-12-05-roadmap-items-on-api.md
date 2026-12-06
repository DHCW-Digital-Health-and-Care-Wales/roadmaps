# Delivery run: Roadmap items on the API slice (STY-135 to STY-139, STY-151)

- Run key: 2026-12-05-roadmap-items-on-api
- Captured at (UTC): 2026-12-06T04:20Z
- Started / stopped (UTC): 2026-12-05T21:43Z / 2026-12-06T04:19Z (STY-139's retro hand-back); this report-only record followed.
- Workflow revision: `main` at `6cacc719` at the start, moving through `717eff37` (STY-135), `7bb4595a` (concurrent docs PR #455 grilling the publications slice), `e54faa4a` (STY-136), `0189a960` (STY-137), `70e01769` (STY-151), `8beff756` (STY-138), and `04de4a55` (STY-139); none changed an agent guide or skill.
- Scope and policy: the [roadmap-items-on-api slice](../../backlog/_archive/slices/roadmap-items-on-api.md) across EPC-026 and EPC-027, in dependency order STY-135, STY-136, STY-137, STY-151, STY-138, STY-139. Each item ran in its own top-level orchestrator session on `gemini-4-neon` at high thought level ("Neon High"), as the owner asked, with Opus 5.5 at high effort as delivery and per-item retro agent. Reviews ran in `delegation.md`'s lanes: correctness Opus 5.5 high and **GitHub Copilot `gpt-6.1-sol` high** (owner-directed override instead of Codex directly for this run), quality Sonnet 5.5 high, and security Fable 5.2 high on the four security-relevant primary PRs (STY-135, STY-137, STY-138, STY-139; skipped and documented on local seed tooling STY-136 and editor-only refactor STY-151). Merging was authorised for all six primary PRs, each babysat to green and squash-merged before its dependant; per-item retro PRs and this run summary were left open.
- Outcome: completed. All six primary PRs merged on their first CI run; the slice and all six records are archived as Done, and Slice 3 ([publications-on-api](../../backlog/_archive/slices/publications-on-api.md)) is grilled and ready across EPC-026 and EPC-027. All six per-item retros and all six orchestration retros were documented no-ops; this record is published as a report-only PR left open for the owner.
- Coverage: the progress log, run handoff, delivery, retro and outgoing-orchestrator reports, `session-timeline.mjs` on each Claude delivery session, and GitHub data at capture. Each Claude delivery and retro session exposed its `cost-state` in USD, covering the Opus parent and its native Opus, Sonnet, Fable and Haiku subagents: $115.70 over the six items ($110.94 deliveries, $4.76 retros). Not covered: the 12 GitHub Copilot `gpt-6.1-sol` reviewer tasks across the six primary PRs and the six Neon High orchestrator sessions, which reported no usage, so the run's total cost is partial.

## Items

Times are elapsed minutes from the progress log and session logs; stages inside a delivery may overlap.

### STY-135 Roadmap items, item tags and item organisations schema, triggers and roadmap snapshot v2

- Type / risk: story, API; security-relevant (three new tenant-owned tables under forced RLS, minimal column-scoped `roadmaps_app` and `roadmaps_history_definer` grants, dedicated `SECURITY DEFINER` item guard/summary triggers and v2 snapshot builder, `docs/analysis/identity-threat-model.md` updates).
- PR / assessed head / outcome: [#454](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/454), head `54691f13` (round 1 `f2bda385`, round-1 fixes `9327b020`, post-cap nit `e98f967f`, then a record-only commit), merged `717eff37` at 22:35Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 and GitHub Copilot `gpt-6.1-sol`; quality Sonnet 5.5; security Fable 5.2; all reviewers at high.
- Timing: delivery 46.5 (reading 2.9, implementation 16.1, full gate 4.0, round 1 10.6, fixes and gates 5.6, round-2 Sonnet re-check and nit 2.4, PR 1.9); CI wait 3.4; retro 1.6; item 52.7.
- Reviews: 5 tasks across 2 rounds (4 in round 1 at `f2bda385`; 1 Sonnet re-check at `9327b020`; no final fresh pass as fixes changed zero runtime behaviour; zero unread diff parts). Accepted: 2 P3 (Opus stale STY-136/STY-140 notes; Fable ASCII-only control-character wording), 2 🟡 (Sonnet model CHECK test; Sonnet guard link-UPDATE `diag.context` discrimination), 4 💭 (including 1 post-cap nit); 3 declined (including Opus P3 ADR-015 v1 text routed as an owner-approved follow-up).
- Escapes: none; CI green on the first push, no bot or human findings.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0 (owner asked an informational question about STY-140 during handoff prep).
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: no-op; every slip was caught on the first review round and CI passed on first push.
- Evidence limits: $24.08 delivery (Opus $17.50, Fable $5.47, Sonnet $1.09, Haiku $0.02) and $0.82 retro; 1 GitHub Copilot `gpt-6.1-sol` review and 1 Neon orchestrator unmeasured; one auto-compaction in delivery (22:09Z, 366.9k to 14.9k tokens, 75.8 s, zero rework), none in the retro.

### STY-136 Deterministic roadmap item seed factories and seeded items

- Type / risk: story, API; not security-relevant (local seed factories, bilingual fixture data, and determinism/RLS tests over STY-135's schema; security lane skipped and documented in PR #456).
- PR / assessed head / outcome: [#456](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/456), head `af7bafc4` (round 1 `9f75dd5b`, fixes and rebase onto `7bb4595a` at `fc242ca9`, post-cap nits `7c7b6aa9`, then a record-only commit), merged `e54faa4a` at 23:17Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 and GitHub Copilot `gpt-6.1-sol`; quality Sonnet 5.5; all reviewers at high (security lane not required).
- Timing: delivery 31.5 (reading 2.2, implementation 8.4, full gate 3.1, round 1 3.6, fixes, rebase and re-gate 7.0, round 2 and Sol final pass 2.9, PR 1.7); CI wait 3.8; retro 1.0; item 37.6.
- Reviews: 5 tasks across 2 rounds plus final fresh pass (3 in round 1 at `9f75dd5b`; at `fc242ca9` a Sonnet re-check via range-diff and a GitHub Copilot `gpt-6.1-sol` final fresh pass; zero unread diff parts). Accepted: 1 P3 (Opus Welsh title missing "cymunedol"), 2 🟡 (Sonnet `roadmap_item` text-field kwargs; split 100-line test), 7 💭 (5 from round 1 and 2 post-cap nits); 1 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none (delivery child rebased onto concurrent docs PR #455 `7bb4595a` cleanly during round-1 fixes).
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, all findings caught on first round.
- Evidence limits: $12.12 delivery (Opus $11.51, Sonnet $0.61) and $0.59 retro; 2 GitHub Copilot `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-137 Roadmap items read API, shared edit-right check and caller capability hints

- Type / risk: story, API and infrastructure; security-relevant (authenticated `GET /roadmaps/{roadmapId}/items`, retired-roadmap visibility, shared `can_edit_roadmap()` authorisation helper, `canEdit`/`canPublish` capability hints, cross-tenant 404 isolation).
- PR / assessed head / outcome: [#457](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/457), head `e02089bd` (round 1 `f444a066`, fixes `51edc69b`, post-cap nits `de71e061`, then a record-only commit), merged `0189a960` at 00:19Z.
- Models: as STY-135.
- Timing: delivery 48.6 log / 50.0 session (reading 1.9, implementation 12.9, full gate 13.4, round 1 6.2, fixes 8.2, round-2 quality re-check and post-cap nits 3.1, PR 1.8); CI wait 7.2; retro 1.3; item 59.7.
- Reviews: 5 tasks across 2 rounds (4 in round 1 at `f444a066`; 1 Sonnet re-check at `51edc69b`; no final fresh pass needed because review fixes were behaviour-neutral; zero unread diff parts). Accepted: 2 P3 (Opus STY-143 status mismatch; Fable tenant-scope precondition docstring), 1 🟡 (Sonnet deduplicate edit-right ladder and move rule cases to service seam), 7 💭 (4 round 1 and 3 post-cap nits), plus 2 Fable hand-offs and 1 Opus pool-reset test; 3 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, all slips caught by existing checks or round-1 review.
- Evidence limits: $17.67 delivery (Opus $13.88, Fable $2.90, Sonnet $0.89, Haiku $0.01) and $0.99 retro; 1 GitHub Copilot `gpt-6.1-sol` review and 1 Neon orchestrator unmeasured; one auto-compaction in delivery (61.7 s, zero rework), none in the retro.

### STY-151 Independent per-language roadmap item details outlines

- Type / risk: refactor, editor domain, infrastructure, UI and E2E; not security-relevant (editor-only domain/UI/Sheets-adapter refactor; security lane skipped and documented in PR #458; screenshots verified N/A because no live Sheets view changed).
- PR / assessed head / outcome: [#458](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/458), head `948f3ce6` (round 1 `bbfc2363`, fixes `a110d596`, then a record-only commit), merged `70e01769` at 01:23Z.
- Models: as STY-136.
- Timing: delivery 50.7 log / 51.0 session (reading 1.6, test-first implementation 11.0, full gate #1 11.0, docs 2.9, round 1 3.1, fixes 6.1, round 2 overlapping fix-head full gate 11.5, PR 1.6); CI wait 8.1; retro 0.8 log / 1.1 session; item 61.0.
- Reviews: 5 tasks across 2 rounds plus final fresh pass (3 in round 1 at `bbfc2363`; at `a110d596` a GitHub Copilot `gpt-6.1-sol` re-check and a GitHub Copilot `gpt-6.1-sol` final fresh pass; zero unread diff parts). Accepted: 1 P2 (Sol round 1: `welshOf` passed Welsh details through `detailsValue`, stripping literal leading hyphens, fixed test-first via `welshOutline`), 2 💭 nits; 0 declined (1 pre-existing behaviour hand-off noted in the record).
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; P2 caught first time by round-1 Sol review, CI green on first push.
- Evidence limits: $12.15 delivery (Opus $11.55, Sonnet $0.61) and $0.64 retro; 3 GitHub Copilot `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-138 Editor API-mode roadmap items read, matchRoadmapToLists and item-viewing E2E

- Type / risk: story, editor infrastructure and E2E; visible UI; security-relevant (authenticated tenant-scoped `GET /api/v1/tenants/{slug}/roadmaps/{id}/items` reads, per-tenant slug-to-UUID resolution, `zRoadmapItemsResponse` trust-boundary parsing, no `X-Roadmaps-Person-Id` header).
- PR / assessed head / outcome: [#459](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/459), head `41fa2f52` (round 1 `c78a301b`, fixes `7e608c99`, post-cap nits `a3b030c4`, then a record-only commit), merged `8beff756` at 02:42Z. 16 screenshots (5 before/after pairs and 6 new states) hosted in the PR body.
- Models: as STY-135.
- Timing: delivery 63.2 log / 63.8 session (reading and before screenshots 2.5, test-first implementation 8.5, pre-review full gate 12.0, round 1 4.9, review fixes and targeted Sheets E2E 14.5, round 2 2.9, after screenshots and final full gate 12.0, PR 2.4); CI wait 8.9; retro 1.6 log / 2.0 session; item 75.7.
- Reviews: 7 tasks across 2 rounds plus final fresh pass (4 in round 1 at `c78a301b`; at `7e608c99` GitHub Copilot `gpt-6.1-sol` re-check, GitHub Copilot `gpt-6.1-sol` final fresh pass, and Sonnet re-check; zero unread diff parts). Accepted: 1 P2 (Sol round 1: slug-to-UUID map retained roadmaps omitted by a later `listRoadmaps()`, fixed test-first by replacing the map on refresh), 1 Sol test note, 4 P3 (Opus 3 and Fable 1), 3 🟡, 6 💭 (4 round 1 and 2 post-cap nits); 1 💭 declined (plus Fable `STY-149` base-revision hand-off recorded in _Contract for dependents_).
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none (one non-reproducible host-load flake on `moved-travel.spec.ts` during mid-fix targeted E2E passed 45/45 alone, in the final 455-test gate, and in CI).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, zero unread diff parts.
- Evidence limits: $19.65 delivery (Opus $16.16, Fable $2.70, Sonnet $0.79) and $0.90 retro; 3 GitHub Copilot `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-139 Role- and assignment-aware read-only gating on the roadmap detail page

- Type / risk: story and copy, editor domain, infrastructure, UI, bilingual copy (en and cy) and E2E; visible UI; security-relevant (role- and assignment-aware UI gating driven by required `canEdit`/`canPublish` capability hints from `RoadmapResponse`, ADR-019).
- PR / assessed head / outcome: [#461](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/461), head `c8752e7d` (round 1 `0357f846`, fixes `dea37529`, post-cap narrow-header `Jump to` fix, nits and `STY-149` D4 `da6d1f3c`, then a record-only commit), merged `04de4a55` at 04:16Z. 34 screenshots (16 before/after pairs and 2 unchanged full-rights views) hosted in the PR body.
- Models: as STY-135.
- Timing: delivery 77.3 log / 78.4 session (reading and 18 before screenshots 4.9, test-first implementation and docs 16.7, pre-review full gate 12.0, round 1 6.6, round-1 fixes 11.8, round 2 3.4, after screenshots and post-cap header fix 7.2, final full gate 9.0, PR and attachments 3.7); CI wait 8.8; retro 1.6 log / 1.9 session; item 90.3.
- Reviews: 7 tasks across 2 rounds plus final fresh passes (4 in round 1 at `0357f846`; at `dea37529` Sonnet re-check plus GitHub Copilot `gpt-6.1-sol` and Fable final fresh passes; zero unread diff parts). Accepted: 2 P3 (Opus and Fable: pending-changes/Undo order gating alignment with record claims), 4 🟡 (Sonnet: `Undo order` ungated, implementation-detail test asserts, full-stack journey repeating page tests, nested ternary), 6 💭 (4 round 1 and 2 round 2), plus Fable's `STY-149` D4 hand-off and Opus's narrow-header `Jump to` gap confirmed by after-screenshots and fixed post-cap; 5 declined (including one pre-existing non-blocking hand-off relayed to the owner off public surfaces).
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0 (one non-blocking pre-existing question relayed to the owner on hand-back; did not affect PR #461).
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; read-only note follows the existing `copywriter` read-only rule and STY-133 precedent; all findings caught first time; CI green on first push.
- Evidence limits: $25.27 delivery (Opus $18.10, Fable $6.17, Sonnet $1.00) and $0.82 retro; 2 GitHub Copilot `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; 0 compactions.

## Learnings and next evaluation

- What helped:
  - **GitHub Copilot `gpt-6.1-sol` (`reasoning_effort: "high"`, `allow_all: "on"`)** completed cleanly 12/12 times across all six items (typically 2–6 min per pass, zero approval stalls, zero unread diff parts) and caught both runtime P2 defects in the slice (`welshOf` stripping literal leading hyphens on STY-151; slug-to-UUID cache retention across list refreshes on STY-138).
  - The Slice 1 reliability gains held across all six items: **zero stalls**, **zero unread diff parts** across all 34 reviewer tasks, **zero fix workers**, **zero fix pushes**, **zero escapes**, and **6/6 first-push green CI merges** (12/12 combined across Slice 1 and Slice 2).
  - Pre-edit before-screenshots paired with post-fix after-screenshots caught and verified Opus's narrow-header `Jump to` gap on STY-139 before PR creation, while STY-151's upfront fixture audit cleanly established screenshots N/A in under a minute.
  - Recording verified ACP tool-call shapes once in `run-handoff.md` during STY-135 kept all five successor Neon High orchestrators free of schema retries.
- What caused avoidable cost:
  - Running the full editor gate twice on UI stories after runtime review fixes (24.0 m on STY-138; 21.0 m on STY-139) remains the largest wall-clock block on editor stories, consistent with Slice 1 and accepted under CHO-028.
  - Compared against the [Slice 1 six-item baseline](2026-12-05-families-and-organisations-on-api.md) (median item elapsed 54.0 m, median exposed Claude cost $20.79, total exposed Claude cost $121.10, 3 compactions), Slice 2 ran slightly cheaper in exposed Claude cost ($115.70 total, median $19.60, 2 compactions — partly because two items skipped the security lane) and slightly longer in wall-clock (median 60.4 m) due to three heavy editor stories (STY-151, STY-138, STY-139).
- Orchestration retro: no-op across all six orchestrator sessions (zero repeatable repo-guide gaps; all six per-item retros were also no-ops). This record is published in a report-only PR left open for the owner.
- Follow-up work: no new defects or chores raised; owner follow-ups from this run are approving the ADR-015 snapshot-v2/control-character amendment (from STY-135), promoting STY-143 to `Needs grilling` when ready (STY-140 was already grilled and promoted to `Proposed` in PR #455 during the run), and deciding whether to triage one pre-existing non-blocking hand-off surfaced during STY-139. Slice 3 ([publications-on-api](../../backlog/_archive/slices/publications-on-api.md)) is grilled and ready to queue.
- Next comparison: on Slice 3 (STY-140 to STY-142), track whether the 0-stall, 0-escape, 0-unread-part streak holds across publish/unpublish backend and editor changes, and whether Copilot/Codex and Antigravity usage reporting becomes exposed so run totals stop being partial.
