# Delivery run: Families and organisations on the API slice (STY-130 to STY-134, CHO-076)

- Run key: 2026-12-05-families-and-organisations-on-api
- Captured at (UTC): 2026-12-05T20:50Z
- Started / stopped (UTC): 2026-12-05T14:32Z / 2026-12-05T20:48Z (CHO-076's retro hand-back); this report-only record followed.
- Workflow revision: `main` at `92dfe0f7` at the start, moving through `009a961e` (STY-130), `146198db` (STY-131), `37bbd72e` (STY-132), `424c623f` (concurrent docs PRs #446–#448), `70ef558c` (STY-133), `9dc3cac0` (concurrent docs PR #450), `eac2f4b9` (STY-134), and `4af9d719` (CHO-076); none changed an agent guide or skill.
- Scope and policy: the [families-and-organisations-on-api slice](../../backlog/_archive/slices/families-and-organisations-on-api.md) across EPC-026 and EPC-027, in dependency order STY-130, STY-131, STY-132, STY-133, STY-134, CHO-076. Each item ran in its own top-level orchestrator session on `gemini-4-neon` at high thought level ("Neon High"), as the owner asked, with Opus 5.5 at high effort as delivery and per-item retro agent. Reviews ran in `delegation.md`'s lanes: correctness Opus 5.5 high and `gpt-6.1-sol` high (Codex), quality Sonnet 5.5 high, and security Fable 5.2 high on all six primary PRs, each security-relevant. Merging was authorised for all six primary PRs, each babysat to green and squash-merged before its dependant; retro PRs were left open.
- Outcome: completed. All six primary PRs merged on their first CI run; the slice and all six records are archived as Done, and Slice 2 ([roadmap-items-on-api](../../backlog/_archive/slices/roadmap-items-on-api.md)) is ready across EPC-026 and EPC-027. All six per-item retros and all six orchestration retros were documented no-ops; this record is published as a report-only PR left open for the owner.
- Coverage: the progress log, run handoff, delivery, retro and outgoing-orchestrator reports, `session-timeline.mjs` on each Claude delivery session, and GitHub data at capture. Each Claude delivery, unread-part closure and retro session exposed its `cost-state` in USD, covering the Opus parent and its native Opus, Sonnet, Fable and Haiku subagents: $121.10 over the six items ($114.92 deliveries, $0.31 orchestrator quality unread-part closure on STY-132, $5.86 retros). Not covered: the 11 Codex `gpt-6.1-sol` reviewer tasks across the six primary PRs and the six Neon High orchestrator sessions, which reported no usage, so the run's total cost is partial.

## Items

Times are elapsed minutes from the progress log and session logs; stages inside a delivery may overlap.

### STY-130 Tenant organisations and tags schema, lists snapshot v2 and deterministic seeder

- Type / risk: story, API; security-relevant (forced RLS on `organisations` and `tags`, column-scoped `roadmaps_app` and `roadmaps_history_definer` grants, `SECURITY DEFINER` list snapshot/summary routines, standing unbounded-`text` PostgreSQL catalog guard).
- PR / assessed head / outcome: [#443](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/443), head `d5b6cb91` (reviewed code `481ba6db`, post-cap nits `c7749237`, then a record-only commit), merged `009a961e` at 15:31Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 and `gpt-6.1-sol`; quality Sonnet 5.5; security Fable 5.2; all reviewers at high.
- Timing: delivery 50.7 (reading and implementation 13.2, full gate 2.7, round 1 8.5, fixes 6.7 including compaction, round 2 12.5, post-cap nits 3.4, PR 1.5); CI wait 4.1; retro 2.1; item 58.3.
- Reviews: 6 tasks across 2 rounds (4 in round 1 at `96ce748b`; at `481ba6db` a Sonnet re-check and a Fable final fresh pass; zero unread diff parts). Accepted: 4 P3 (status text from Opus; fail-closed recogniser lexing, `varchar`/`text[]` guard coverage and TM-55 proofs from Fable), 3 🟡, 8 💭 (including 3 post-cap nits); 2 declined.
- Escapes: none; CI green on the first push, no bot or human findings.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0 (two non-blocking ADR amendment questions relayed during delivery; both resolved on `main` in PR #447 and paired with CHO-076).
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: no-op; every slip was caught on the first review round and CI passed on first push.
- Evidence limits: $27.01 delivery (Opus $14.79, Fable $11.03, Sonnet $1.17, Haiku $0.03) and $1.15 retro; 1 Codex `gpt-6.1-sol` review and 1 Neon orchestrator unmeasured; one auto-compaction in delivery (15:03Z, 367.3k to 21.8k tokens, 85 s, zero rework), none in the retro.

### STY-131 Tenant organisations read API

- Type / risk: story, API; security-relevant (new tenant-scoped authenticated route `GET /api/v1/tenants/{tenantSlug}/organisations`, `tenant_member()` on `PolicyAPIRoute`, cross-tenant isolation, `Cache-Control: no-store`, `ADR-020` headers, authorisation matrix `CALL_SPECS`).
- PR / assessed head / outcome: [#444](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/444), head `2d719be4` (round 1 `9d94a8a3`, round 2 `8bae02a4`, post-cap docstring nit `e13496aa`, then a record-only commit), merged `146198db` at 16:19Z.
- Models: as STY-130.
- Timing: delivery 31.8 (reading 2, implementation 3, full gate 12.5, round 1 3.5, fixes 5, round 2 0.5, final gate and PR 3.5); CI wait 9.5; retro 1.1; item 43.9.
- Reviews: 5 tasks across 2 rounds (4 in round 1 at `9d94a8a3`, a Sonnet re-check at `8bae02a4`; no final fresh pass as no fix changed runtime behaviour; zero unread diff parts). Accepted: 1 🟡 (duplicate EPC-026 delivery note), 4 💭 (including 1 post-cap nit); 2 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, all findings caught on first round.
- Evidence limits: $8.40 delivery (Opus $5.63, Fable $2.40, Sonnet $0.37) and $0.60 retro; 1 Codex `gpt-6.1-sol` review and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-132 Tenant family create and update API

- Type / risk: story, API and infrastructure; security-relevant (Admin-only write routes `POST /families` and `PATCH /families/{familyId}`, `Permission.LISTS_EDIT`, same-origin / person / idempotency guards, cross-tenant `id` non-disclosure, `409 family.conflict` never echoing submitted values, signed-off `'lists'` change sets and v2 snapshots).
- PR / assessed head / outcome: [#445](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/445), head `3c42b34c` (round 1 `bcfc4aec`, round 2 `97b745c3`, post-cap wording nits `c3ba5b7b`, then a record-only commit), merged `37bbd72e` at 17:09Z.
- Models: as STY-130.
- Timing: delivery 36.2 (reading 2.4, implementation 10.6, full gate 9.8, round 1 7, fixes 4.1, round 2 and nits 3.3, PR 1); orchestrator unread-part closure 0.8 (overlapped with CI); CI wait 8.3; retro 1.9; item 48.3.
- Reviews: 6 tasks across 2 rounds plus orchestrator unread-part closure (4 in round 1 at `bcfc4aec`, Sonnet re-check at `97b745c3`, and a fresh Sonnet High pass over the 538 lines of generated OpenAPI and `@roadmaps/api-types` files left unread in round 1; zero unread parts remaining). Accepted: 2 🟡 (replay-before-conflict test gap; extracted `answering_conflicts` helper), 9 💭 (including 2 post-cap nits); 5 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: 1 minor hand-back reconciliation. Round-1 Quality Sonnet left generated contract files unread and the delivery child handed back without closing them; the orchestrator caught the gap on hand-back and ran a fresh Sonnet High pass in parallel with CI (49 s, $0.31, 0 🔴 / 0 🟡, zero merge delay). Adding a reminder to the shared brief prevented any recurrence across STY-133, STY-134 and CHO-076.
- Human interventions: 0 (two non-blocking D3 ADR amendment questions relayed during delivery; resolved on `main` in PR #447).
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, unread-part safeguard already worked as designed.
- Evidence limits: $16.60 delivery (Opus $12.14, Fable $3.84, Sonnet $0.61, Haiku $0.003), $0.31 unread-part closure (Sonnet) and $1.12 retro; 1 Codex `gpt-6.1-sol` review and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-133 Editor API-mode organisations read, Admin-only Families page gating and read-only E2E

- Type / risk: story, editor infrastructure, UI, bilingual copy and E2E; visible UI; security-relevant (`zOrganisationsResponse` trust-boundary parsing, `lists:edit` button gating, tenant-scoped `FamiliesSection` keying so open forms never survive tenant switch, `FakeApi` parity).
- PR / assessed head / outcome: [#449](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/449), head `ed13f581` (round 1 `68d9bb71`, round 2 and final passes `e5e3a2c7`, post-cap re-wrap `98da9c0f`, `Delivered` commit `65570953`, then orchestrator docs-only rebase onto `424c623f`), merged `70ef558c` at 18:30Z. 12 before/after screenshots hosted in the PR body.
- Models: as STY-130.
- Timing: delivery 59.7 (reading and before screenshots 1.9, implementation 6.9, full gate #1 16.2, round 1 7, fixes and rebase 7.8, round 2 4, after screenshots and full gate #2 12.0, PR 2.3); orchestrator docs-only rebase 4.4; CI wait 9.9; retro 1.3; item 76.0.
- Reviews: 7 tasks across 2 rounds (4 in round 1 at `68d9bb71`; at `e5e3a2c7` a Sonnet re-check plus `gpt-6.1-sol` and Fable final fresh passes; zero unread diff parts). Accepted: 2 P3 (EPC-027 summary from `gpt-6.1-sol`; tenant-scoped `FamiliesSection` key from Fable, fixed test-first), 3 🟡, 4 💭 (including 1 post-cap wrap); 2 declined.
- Escapes: none; CI green on the first CI run.
- Rework: no fix workers, 0 fix pushes (1 orchestrator docs-only rebase onto PR #448 `424c623f` before CI ran).
- Recovery: 1 minor base-drift docs rebase. Concurrent PR #448 (Slice 2 grilling) landed on `main` while PR #449 opened, causing 3 shared backlog markdown conflicts; the orchestrator caught `CONFLICTING` on hand-back, rebased cleanly with zero code/test changes, verified formatting and 159 docs tests, updated the PR Review record, and pushed.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; first-run CI green, zero escapes, zero unread diff parts.
- Evidence limits: $17.43 delivery (Opus $10.59, Fable $6.02, Sonnet $0.82, Haiku $0.002) and $0.84 retro; 2 Codex `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; 0 compactions.

### STY-134 Editor API-mode family add and change wiring, tenant-scoped holds and Admin E2E

- Type / risk: story, editor domain, infrastructure, UI and E2E; visible UI; security-relevant (`ApiHttpClient.patch` with person/idempotency headers, Zod parsing of API responses and `family.conflict` params, tenant-scoped write holds bound in `onMutate` with `useWriteStamp()()`, `403 authz.forbidden` on mid-session role drop, strict `FakeApi` parity).
- PR / assessed head / outcome: [#451](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/451), head `12197ac3` (round 1 `0e31882a`, round 2 and Sol final pass `e4e24413` on `9dc3cac0`, post-cap `FakeApi` convergent-PATCH fix and nits `a49266dc`, then a record-only commit), merged `eac2f4b9` at 19:52Z. 16 before/after screenshots hosted in the PR body.
- Models: as STY-130.
- Timing: delivery 71.5 (reading and before screenshots 1.2, implementation 18.2, full gate #1 12.5, round 1 6.2, fixes and rebase 9.0, round 2 and after screenshots 3.8, round-2 fixes 3.6, full gate #2 11.5, PR 2.5); CI wait 5.1; retro 2.2; item 80.2.
- Reviews: 7 tasks across 2 rounds (4 in round 1 at `0e31882a`; at `e4e24413` re-checks by `gpt-6.1-sol` and Sonnet plus a `gpt-6.1-sol` final fresh pass; zero unread diff parts). Accepted: 3 P2 (all from `gpt-6.1-sol` on `FakeApi` parity: undeclared fields, idempotency-key tracking, and convergent no-op PATCH key retention caught in round-2 re-check and fixed post-cap), 2 P3 (Opus record count; Fable storage comment), 3 🟡, 5 💭 (plus Opus/Fable hand-offs); 3 declined.
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none (child rebased onto concurrent PR #450 `9dc3cac0` cleanly during round-1 fixes).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op; first-run CI green, zero escapes, zero unread diff parts.
- Evidence limits: $21.86 delivery (Opus $17.25, Fable $3.77, Sonnet $0.84) and $1.44 retro; 3 Codex `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; one auto-compaction in delivery (19:17Z, 367.2k to 21.7k tokens, 94 s, zero rework), none in the retro.

### CHO-076 Every pre-existing non-list `text` column in PostgreSQL carries an explicit length bound

- Type / risk: chore and refactor, API; security-relevant (OIDC ID token claim length and storability validation at the sign-in boundary in `apps/api/src/roadmaps_api/identity/client.py`, `char_length` `CHECK` constraints across 35 pre-existing non-list `text` columns, legacy allow-list removed from standing catalog guard, storability check added to `validate_return_path`).
- PR / assessed head / outcome: [#452](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/452), head `e564b1a0` (round 1 `f201aa33`, round 2 and final passes `c52af182`, post-cap `returnPath` storability fix and nits `9c6928ec`, then a record-only commit), merged `4af9d719` at 20:46Z.
- Models: as STY-130.
- Timing: delivery 44.9 (reading 2.3, implementation 9.7, verification 3.5, round 1 and fixes 14.9, round 2 and final passes 9.8, post-cap fixes 1.6, PR 1.2); CI wait 2.4; retro 1.2; item 49.7.
- Reviews: 8 tasks across 2 rounds (4 in round 1 at `f201aa33`; at `c52af182` re-checks by `gpt-6.1-sol` and Sonnet plus `gpt-6.1-sol` and Fable final fresh passes; zero unread diff parts). Accepted: 2 P3 (Opus forbidden slice link in archived record; Fable unstorable NUL/surrogate claims at sign-in), 3 🟡, 6 💭 (plus Fable final-pass `returnPath` storability hand-off fixed post-cap); 5 declined (including a round-1 `gpt-6.1-sol` P1 to split deployment across two releases, declined because no persistent hosted database exists yet and accepted in round-2 re-check).
- Escapes: none; CI green on the first push.
- Rework: no fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: no-op; first-push CI green, zero escapes, every in-session slip caught by `test:docs` or review rounds.
- Evidence limits: $23.62 delivery (Opus $14.58, Fable $8.10, Sonnet $0.93, Haiku $0.02) and $0.70 retro; 3 Codex `gpt-6.1-sol` reviews and 1 Neon orchestrator unmeasured; one auto-compaction in delivery (20:37Z, 366.4k to 15.7k tokens, 77 s, zero rework), none in the retro.

## Learnings and next evaluation

- What helped:
  - The foreground-gates fix from the [2026-12-04 run](2026-12-04-add-a-roadmap-on-api.md) held completely: **zero stalls across all six items** (down from 17 lost minutes on STY-129), zero fix workers, zero fix pushes, zero escapes, and **6/6 first-run green CI merges** across 39 reviewer tasks.
  - Recording verified ACP tool-call shapes once in `run-handoff.md` during STY-130 eliminated tool-schema retries for all five successor Neon High orchestrators.
  - Multi-lane reviews paid off across complementary failure modes: `gpt-6.1-sol` caught all three `FakeApi` parity P2s on STY-134; Fable caught the tenant-switch form key on STY-133, fail-closed schema guard lexing on STY-130, and unstorable OIDC claims + `returnPath` storability on CHO-076.
  - Auto-compaction occurred in three of the six Opus deliveries (`STY-130`, `STY-134`, `CHO-076`, each around 366–367k tokens for 77–94 s) and carried cleanly through handoff records with zero rework.
- What caused avoidable cost:
  - One round-1 Quality reviewer on STY-132 left generated contract files unread; the orchestrator's hand-back check caught it and closed it in parallel with CI (49 s, $0.31), and adding an explicit generated-files reminder to the shared run brief yielded zero unread diff parts across the remaining 22 reviewer tasks.
  - Editor full gates (running twice on UI stories after round-1/round-2 runtime fixes: 28.2 m total on STY-133 and 24.0 m total on STY-134) remain the largest wall-clock block on editor stories, as already accepted under CHO-028.
- Orchestration retro: no-op across all six orchestrator sessions (zero repeatable repo-guide gaps; all six per-item retros were also no-ops). This record is published in a report-only PR left open for the owner.
- Follow-up work: none newly raised by this run; Slice 2 ([roadmap-items-on-api](../../backlog/_archive/slices/roadmap-items-on-api.md)) is grilled and ready to queue.
- Next comparison: on Slice 2, compare delivery wall-clock and exposed Claude cost per item against this six-item baseline (median item elapsed 54.0 m, median exposed Claude cost $20.79, 0 stalls, 0 escapes); track whether Codex and Antigravity usage reporting becomes available so future run totals are complete.
