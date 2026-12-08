# Delivery run: Publications on the API slice (STY-140 to STY-142)

- Run key: 2026-12-06-publications-on-api
- Captured at (UTC): 2026-12-06T09:18Z
- Started / stopped (UTC): 2026-12-06T05:37:54Z / 2026-12-06T09:16:14Z (STY-142's retro hand-back); this report-only record followed.
- Workflow revision: `main` at `4a1e623f` at run start, moving through `5bbf3c64` (concurrent `STY-152` PR #460), `c8d5f63c` (STY-140 PR #464), `1cd4a0d2` (STY-141 PR #465), and `1af5178b` (STY-142 PR #466); none changed an agent guide or skill.
- Scope and policy: the [publications-on-api slice](../../backlog/_archive/slices/publications-on-api.md) across EPC-026 and EPC-027, in dependency order STY-140, STY-141, STY-142. Each item ran in its own top-level orchestrator session on `gemini-4-neon` at high thought level ("Neon High"), as the owner asked, with Opus 5.5 at high effort as delivery and per-item retro agent. Reviews ran in `delegation.md`'s lanes with GitHub Copilot `gpt-6.1-sol` at high reasoning effort in place of Codex Sol per the owner's instruction: correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high, quality Sonnet 5.5 high, and security Fable 5.2 high on all three primary PRs (each security-relevant). Merging was authorised for all three primary PRs, each babysat to green and squash-merged before its dependant; retro PRs and this run summary stay open for owner review.
- Outcome: completed. All three primary PRs merged on their first CI run; the slice and all three story records are archived as Done. One non-blocking defect ([DEF-053](../../backlog/_archive/defects/DEF-053-a-publication-can-start-before-the-one-it-supersedes.md)) was recorded as `Needs triage`. All three per-item retros and all three orchestration retros were documented no-ops; this record is published as a report-only PR left open for the owner.
- Coverage: the progress log, run handoff, delivery, retro and outgoing-orchestrator reports, `session-timeline.mjs` on each Claude delivery session, and GitHub data at capture. Claude session logs exposed token totals in provider units for the three delivery children and their native Claude reviewers (STY-140: 77.55M main delivery + ~649k reviewers from delivery report; STY-141: 47.25M across delivery + 6 native reviewers; STY-142: 43.94M across delivery + 4 native reviewers), but did not record USD cost. Not covered: USD cost, the 6 GitHub Copilot `gpt-6.1-sol` reviewer tasks across the three primary PRs, the three Claude per-item retro sessions, and the three Neon High orchestrator sessions, so usage coverage is partial.

## Items

Times are elapsed minutes from the progress log and session logs; parallel stages inside a delivery may overlap.

### STY-140 Publications schema, publish and unpublish routines, seeder and read switch

- Type / risk: story, API; security-relevant (forced RLS on `publications`, column-scoped `roadmaps_app` and `roadmaps_history_definer` privileges, `SECURITY DEFINER` guard/summary/sign-off routines, rolling-deploy freeze of `roadmaps.published`, threat model updates).
- PR / assessed head / outcome: [#464](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/464), head `128c5bef` (round 1 `74723a84`, round 2 `6e19637b`, post-cap cosmetic nit `1669a8a7`, then a record-only commit), merged `c8d5f63c` at 06:38Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 54.7 (reading 3.9, implementation 25.2 including 2.0 compaction, full gate 5.0, pre-review gap 1.4, round 1 and fixes 15.0, round 2 1.4, PR and hand-back 2.5); CI wait 4.1; merge 0.1; retro 1.6; item 61.2.
- Reviews: 5 tasks across 2 rounds (4 in round 1 at `74723a84`; Sonnet re-check at `6e19637b`; no final fresh pass because production fixes did not change runtime behaviour; zero unread diff parts). Accepted: 3 P3 (2 from Opus, 1 from Fable plus 1 doc hand-off), 2 🟡, 5 💭 (4 in round 1 plus 1 post-cap cosmetic nit from Sonnet); 2 declined (1 fully, 1 partially, with reasons in the PR Review record).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: no-op; first-push CI green and all findings (P3/🟡) caught on round 1.
- Evidence limits: Claude main delivery session 77,550,116 tokens (778 in / 344,277 out / 1,064,441 cache create / 76,140,620 cache read) plus ~649k tokens reported across 4 native Claude reviewers (Opus ~218k, Sonnet R1 ~158k, Fable ~233k, Sonnet R2 ~40k); no USD cost recorded; 1 GitHub Copilot `gpt-6.1-sol` review, 1 Claude retro and 1 Neon High orchestrator unmeasured; one auto-compaction in delivery (06:02Z, 368.4k to 20.2k tokens, 121.8 s, zero rework), 0 in retro.

### STY-141 Publish and unpublish roadmap API

- Type / risk: story, API and infrastructure; security-relevant (`POST /publish` and `POST /unpublish`, `Permission.ROADMAPS_PUBLISH`, `can_edit_roadmap`, uniform `404` for retired or missing roadmaps before and under lock, `Idempotency-Key` replay and conflict handling, tenant isolation, regenerated OpenAPI and `@roadmaps/api-types` contract).
- PR / assessed head / outcome: [#465](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/465), head `f37c5638` (round 1 `7d057281`, round 2 and final passes `0c2e594d`, round-2 nits `2eeb80e6`, then a record-only `Delivered` commit), merged `1cd4a0d2` at 07:50Z.
- Models: as STY-140.
- Timing: delivery 58.4 (reading 3.4, implementation 12.2, full gate 12.9, round 1 6.7, fixes 7.2, round 2 and final passes ~7.6 including 1.3 compaction, round-2 fixes 2.9, PR 2.4); CI wait 7.4; merge 0.2; retro 3.1; item 70.1.
- Reviews: 8 tasks across 2 rounds (4 in round 1 at `7d057281`, plus 1 fresh Sonnet high closure pass over generated `packages/api-types` files [21 s, 0 findings]; at `0c2e594d` a Sonnet re-check plus GitHub Copilot `gpt-6.1-sol` and Fable final fresh passes; zero unread diff parts remaining). Accepted: 2 P3 (Opus test gaps, plus Opus/Fable stale-row hand-off fixed via explicit `is_active`), 8 🟡 and 5 💭 round-1 quality items (10 fixed, 5 declined with reasons) plus 3 round-2 💭 nits fixed in `2eeb80e6`; 1 Fable round-2 read-after-rollback hand-off declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (unread generated `packages/api-types` files closed inside round 1 before hand-back; 2 pre-compaction gate calls auto-backgrounded at 120 s without Bash timeout and were waited cleanly with zero cost).
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op; all slips (`test:docs` links, ruff `FBT001`) caught first try by existing checks, first-push CI green, zero escapes.
- Evidence limits: Claude total 47,249,845 tokens (626 in / 262,396 out / 1,113,012 cache create / 45,873,811 cache read) across delivery child (36.01M) and 6 native Claude reviewers (Opus R1 2.28M, Sonnet R1 1.47M, Sonnet closure 85.5k, Fable R1 3.59M, Sonnet R2 371k, Fable R2 3.44M); no USD cost recorded; 2 GitHub Copilot `gpt-6.1-sol` reviews, 1 Claude retro and 1 Neon High orchestrator unmeasured; one auto-compaction in delivery (07:30Z, 373.6k to 22.2k tokens, 77 s, zero rework), 0 in retro.

### STY-142 Editor API-mode publish and unpublish state toggle, tenant-scoped hold and E2E

- Type / risk: story, editor infrastructure, features/UI and E2E; no visible UI changes (`screenshots.md`: N/A); security-relevant (trust-boundary `zRoadmapResponse` Zod parsing, `Idempotency-Key` generation and single-re-read lost-answer settlement, tenant-scoped mutation keys and start-bound write hold preventing cross-tenant state carryover on tenant switch or sign-out, `FakeApi` authz and edit-right parity).
- PR / assessed head / outcome: [#466](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/466), head `21788422` (round 1 `ce8bc118`, round 2 and final pass `ce944d84`, post-cap wording nits `cce3ab2a`, then two record-only commits), merged `1af5178b` at 09:13Z.
- Models: as STY-140.
- Timing: delivery 67.5 (reading 4.1, implementation 8.9, full gate #1 12.9, round 1 8.3, fixes 9.7, round 2 and final pass 4.2 overlapping, wording nits 2.1, full gate #2 11.6, PR 1.5 including 1.1 compaction, hand-back 0.6); CI wait 6.9; merge 0.1; retro 2.6; item 78.2.
- Reviews: 7 tasks across 2 rounds and a final fresh pass (4 in round 1 at `ce8bc118`; at `ce944d84` a GitHub Copilot `gpt-6.1-sol` re-check, a GitHub Copilot `gpt-6.1-sol` final fresh pass, and a Sonnet re-check; zero unread diff parts). Accepted: 1 P2 (GitHub Copilot `gpt-6.1-sol`: `RoadmapView` keyed by roadmap id alone instead of tenant plus id, allowing publish notices and dialog state to follow a tab across tenants on same-slug roadmaps — independently handed off by Fable and fixed test-first in `ce944d84`), 2 🟡, 5 💭 (3 round-1 plus 2 post-cap round-2 wording nits fixed in `cce3ab2a`), plus Opus/Fable hand-offs (unused type exports, stale spec comment, `FakeApi` non-UUID `422` parity); 0 declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, all findings caught in review rounds, and both `STY-141` brief learnings (explicit Bash timeouts and pre-launch round-2 logging) followed cleanly.
- Evidence limits: Claude total 43,935,890 tokens (532 in / 217,551 out / 849,617 cache create / 42,868,190 cache read) across delivery child (34.42M) and 4 native Claude reviewers (Opus R1 3.12M, Sonnet R1 1.77M, Fable R1 4.26M, Sonnet R2 363k); no USD cost recorded; 3 GitHub Copilot `gpt-6.1-sol` reviews, 1 Claude retro and 1 Neon High orchestrator unmeasured; one auto-compaction in delivery (09:02Z, 367.3k to 16.2k tokens, 67 s, zero rework), 0 in retro.

## Learnings and next evaluation

- What helped:
  - **Clean 3/3 delivery**: every item merged on its first CI run across 20 total reviewer tasks, with **0 escapes, 0 fix workers, 0 fix pushes, 0 stalls, 0 unread diff parts remaining, and 0 human interventions**.
  - **GitHub Copilot `gpt-6.1-sol` (high) in place of Codex Sol**: ran reliably across all 6 passes with zero errors or usage limits. While it returned 0 findings on the two API-only stories (`STY-140` and `STY-141`, where Opus and Fable caught P3s), it caught the slice's only **P2** defect on `STY-142` (`RoadmapView` tenant keying across same-slug roadmaps, which Opus missed and Fable only handed off) and ran 167 focused tests during its final fresh pass. Three items are still too small a sample to grade depth against Codex Sol, but the evidence supports keeping the lane as configured.
  - **Carrying verified ACP tool schemas and short learnings across session handoffs**: documenting verified ACP parameter shapes in `run-handoff.md` during `STY-140` (~30 s probing) and `STY-141` (~15 s probing) eliminated all tool-schema retries on `STY-142`, and adding `STY-141`'s Bash timeout and round-2 logging reminders to `brief-common.md` eliminated both slips on `STY-142`.
  - **Predictable automatic compaction**: all three Opus deliveries triggered one automatic compaction at ~367k–374k tokens (67–122 s) and resumed cleanly with zero rework.
- What caused avoidable cost:
  - **Dual full gates on editor stories**: `STY-142` spent 24.5 minutes (36% of delivery) across two mandated full verification gates (`ce8bc118` before round 1 and `cce3ab2a` after round-1 runtime/E2E fixes), matching the pattern already observed on `STY-133` (28.2 m) and `STY-134` (24.0 m) in the [2026-12-05 run](2026-12-05-families-and-organisations-on-api.md). Fable's security review also remained the slowest concurrent lane in round 1 across all three items (9.8 m, 5.5 m, 7.4 m). Neither warrants weakening verification or shared-checkout review isolation.
  - **Partial usage visibility**: Claude session JSONLs exposed provider token counts rather than USD cost on this run, and neither GitHub Copilot `gpt-6.1-sol` nor Neon High orchestrator sessions expose usage metrics.
- Orchestration retro: no-op across all three orchestrator sessions (zero repeatable repo-side orchestration friction or guide gaps; all three per-item retros were also no-ops). This record is published in a report-only PR left open for the owner.
- Follow-up work:
  - [DEF-053](../../backlog/_archive/defects/DEF-053-a-publication-can-start-before-the-one-it-supersedes.md) (_A publication can start before the one it supersedes_, `Needs triage`, Low) — raised during `STY-141` for owner triage.
- Next comparison: on the next multi-story slice (`EPC-026` / `EPC-027` editing and conflict review, `STY-148`–`STY-150`), continue comparing GitHub Copilot `gpt-6.1-sol` vs Codex `gpt-6.1-sol` finding depth across API and editor diffs (6+ items combined), and compare item elapsed time against this three-item slice (61.2 m, 70.1 m, 78.2 m; median 70.1 m).
