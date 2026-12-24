# Delivery run: Roadmap editing and conflict review on the API slice (STY-143 to CHO-077)

- Run key: 2026-12-06-roadmap-editing-on-api
- Captured at (UTC): 2026-12-07T19:22Z
- Started / stopped (UTC): 2026-12-06T16:56:09Z / 2026-12-07T19:17:08Z (26h 21m wall time, including ~4h 01m paused across two Claude 5-hour usage-limit resets; ~22.3h active delivery and orchestration across 14 items); this report-only record followed.
- Workflow revision: `main` started at `a8e2732e` (PR #473) and ended at `3495291d` (`CHO-077` PR #503). Seven mid-run merges changed guides, skills or gates: `81282a01` (PR #475, `STY-143` retro: raised Claude Code default Bash timeout to 4m), `b848e275` (PR #480: split archived backlog index and refreshed area guides), `16ad7d43` (PR #483: fixed `DEF-052`, narrowed change classifier, added `pnpm verify:gate`), `0aa8468a` (PR #484: harness-neutral `.agents/roles/` and `.agents/lanes.md`, trigger-only retros, dropped post-PR `Delivered` commits), `b5d5ad40` (PR #486: wire-contract and lint guards), `b3878506` (PR #491: guide-check scan of `.agents/roles` and `.agents/lanes.md`), and `ae53d418` (PR #496: widened security trigger to agent governance and graduated `EPC-024` notes).
- Scope and policy: all 14 steps of the [roadmap-editing-on-api slice](../../backlog/_archive/slices/roadmap-editing-on-api.md) across EPC-026 and EPC-027 (`STY-143`, `STY-153`, `STY-144`, `STY-145`, `STY-146`, `STY-147`, `STY-154`, `STY-148`, `STY-155`, `STY-149`, `STY-150`, `STY-156`, batched `DEF-046` + `DEF-044`, and `CHO-077`). Each step ran in a fresh top-level orchestrator session on `gemini-4-neon` at high thought level ("Neon High"), with Opus 5.5 at high effort as delivery and per-item retro agent. Reviews ran in `delegation.md`'s lanes with GitHub Copilot `gpt-6.1-sol` at high reasoning effort in place of Codex Sol per owner instruction: correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high, quality Sonnet 5.5 high (skipped on docs-only retro PRs), and security Fable 5.2 high on the 10 security-relevant primary PRs plus the security-relevant retro PR #482. Primary PRs were authorised for babysitting and squash-merge via `--admin` before starting dependants; per-item retro PRs and this run summary remain open for owner review. At `2026-12-07T17:09Z` (during `DEF-046 + DEF-044`), the owner issued a host-load verification override deferring local Playwright E2E suites to CI for the final two items while keeping all non-E2E checks local.
- Outcome: completed. All 14 primary PRs merged on their first CI run (0 CI failures, 0 CI fix pushes, 0 fix workers, 0 post-review escapes). All 14 records and the completed slice are archived as `Done` (`EPC-026` and `EPC-027` stay `Active` for post-parity stories and live follow-ups). Five new backlog records were added to `main` during the run ([DEF-056](../../backlog/defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md), [CHO-078](../../backlog/chores/CHO-078-retire-the-not-implemented-error-kind.md), [DEF-057](../../backlog/_archive/defects/DEF-057-the-over-long-new-item-test-times-out-under-load.md), [DEF-058](../../backlog/_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md), and [CHO-080](../../backlog/_archive/chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)). Five per-item retro PRs were opened (#475 merged by owner, #482 / #489 / #501 open for owner review, #495 closed by owner), five per-item retros were documented no-ops, and four were skipped with no triggers after PR #484. All 14 orchestration retros were no-ops (8) or skipped with no triggers (6); this record is published as a report-only PR left open for the owner.
- Coverage: progress log, run handoff, per-item delivery/retro/orchestrator reports, `session-timeline.mjs` on Claude sessions, and GitHub PR state at capture. Deduplicated Claude session logs exposed provider token totals across all 14 primary deliveries and all executed per-item retros (`885,967,546` total tokens: `840,445,956` primary + `45,521,590` retro), but did not record USD cost. Not covered: USD cost, 36 GitHub Copilot `gpt-6.1-sol` High review runs, and 14 Neon High orchestrator sessions; usage coverage is partial.

## Items

Times are elapsed minutes from the progress log and session timelines; parallel stages inside a delivery may overlap.

### STY-143 Roadmap scratches schema, bounds and owner-only forced RLS

- Type / risk: story, API; security-relevant (owner-only forced RLS on `roadmap_scratches` isolating scratches even from Tenant Admins, column-scoped `roadmaps_app` grants, zero `roadmaps_history_definer` grants, 2 MiB JSONB bound, `TM-56`).
- PR / assessed head / outcome: [#474](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/474), head `99c3549f` (round 1 `c31ee287`, round 2 `6c2aa360`, post-cap nits `2abdff8f`, `DEF-052` note `0ec52552`, record-only `Delivered` `99c3549f`), merged `d7cd07f7` at 2026-12-06T17:37Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 34.5 (reading 2.3, implementation 6.3, full gate 3.6, round 1 7.4, fixes 5.2, round 2 1.2, final gate + PR 6.4); CI wait 4.6; merge 0.4; retro 34.3 (incl. 19.7m Opus reviewer with 600s binary grep); item ~78.
- Reviews: 5 primary tasks across 2 rounds (4 in round 1, 1 Sonnet re-check; 0 unread; no final fresh pass as fixes changed no runtime behaviour). Accepted: 3 P3 (Opus 1, Fable 2), 1 🟡, 1 hand-off, 6 💭; 2 declined. Retro PR #475 took 4 tasks across 2 rounds (0 unread).
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 1 `<1m` stall during post-fix checks (delivery child omitted Bash timeout and yielded on auto-backgrounded bash; resumed via session message keeping full context, zero rework). Root cause addressed by retro PR #475.
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: [#475](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/475) raised Claude Code's default Bash timeout to 4 minutes and documented it in `validation.md` (merged by owner as `81282a01`).
- Evidence limits: Claude primary 29,404,116 tokens (main 23.22M + 4 native reviewers 6.19M; 0 compactions); retro 5,981,668 tokens (0 compactions); USD cost, 2 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-153 PUT roadmap scratch upsert API, bounded wire model and authz

- Type / risk: story, API and infrastructure; security-relevant (trust-boundary bounded scratch JSON wire model with `FailFast()`, `PUT /scratch` authz and retired-`404` before edit-right `403`, `app.person_id` owner-only RLS binding, cross-tenant zero-write sweeps, regenerated OpenAPI/`@roadmaps/api-types`).
- PR / assessed head / outcome: [#476](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/476), head `1a9211a8` (round 1 `7ab73da3`, round 2 `7d27958c`, round 3 `5332e310`, post-cap nits `d7d640db`, record-only `Delivered` `1a9211a8`), merged `8c3d7fe2` at 2026-12-06T20:01Z.
- Models: as STY-143.
- Timing: delivery 97.3 (reading 4.3, implementation 15.1, gate 1 13.1, round 1 + 5 unread sweeps 20.6, fixes 10.9, round 2 + final passes 9.0, fixes 5.6, round 3 + nits 2.4, gate 2 7.2, PR 2.0); CI wait 7.5; merge 0.2; retro 2.9; item ~114.
- Reviews: 15 primary tasks across 3 rounds (4 lanes in round 1 + 5 unread-part sweeps over ~2.1k generated OpenAPI/`api-types` lines; 2 re-checks + 3 final fresh passes + 1 unread sweep in round 2; 1 quality final-pass re-check in round 3; 0 unread remaining). Accepted: 1 P2 (Fable: `FailFast()` on all lists + bounded-error test), 4 P3, 13 🟡, 14 💭; 6 declined with reasons.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (explicit Bash timeouts eliminated auto-backgrounding).
- Human interventions: 0 (1 non-blocking owner question surfaced in chat).
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op (first-push CI green, 0 escapes, 0 stalls; unread sweeps over generated contract files caught 2 real 🟡 issues).
- Evidence limits: Claude primary 84,889,783 tokens (main 54.01M + 13 native reviewers 30.88M [5 unread sweeps 6.11M]; 1 auto-compaction at 19:05Z, 100s, zero context loss); retro 2,400,527 tokens (0 compactions); USD cost, 2 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-144 Tenant tags match-or-create API

- Type / risk: story, API and infrastructure; security-relevant (new write route `POST /api/v1/tenants/{tenantSlug}/tags`, `tags:edit`, untrusted input at trust boundary, `'lists'` change set + idempotency conflicts, regenerated OpenAPI/`@roadmaps/api-types` and editor error map).
- PR / assessed head / outcome: [#477](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/477), head `c6f230b1` (round 1 `2762bf28`, quality-only fixes `fda87795`, record-only `Delivered` `c6f230b1`), merged `1e2e6d3f` at 2026-12-06T20:59Z.
- Models: as STY-143.
- Timing: delivery 39.8 (reading 1.4, implementation 6.9, full gate 14.3 incl. 5.8m local E2E, round 1 8.3, fixes + checks 6.2, PR 2.0); CI wait 9.4; merge 0.3; retro 1.1; item ~57.
- Reviews: 4 primary tasks in 1 round (all 4 lanes, 0 unread; no round 2 or final fresh pass needed). Accepted: 3 💭 (Sonnet); 1 P3 (Fable: staff-driven tag history growth) declined in Review record and surfaced to owner as a non-blocking product choice.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none.
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: no-op (single-round pass, first-push CI green, 0 escapes, 0 compactions).
- Evidence limits: Claude primary 34,115,054 tokens (main 25.37M + 3 native reviewers 8.75M; 0 compactions); retro 682,506 tokens (0 compactions); USD cost, 1 GitHub Copilot `gpt-6.1-sol` run and Neon High orchestrator unmeasured.

### STY-145 Pure three-way merge engine for fields, sets, removals and missing items

- Type / risk: story, API; not security-relevant (pure framework-free domain merge logic over already-validated scratch payloads + 35 shared JSON vectors; security lane skipped per `delegation.md`).
- PR / assessed head / outcome: [#478](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/478), head `d31f999f` (round 1 `a1ebf9a2`, quality fixes `0499df63`, record-only `Delivered` `d31f999f`), merged `7676d7e4` at 2026-12-06T22:01Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high (security skipped).
- Timing: delivery 47.4 (reading 4.2, implementation 11.4, full gate 18.9 incl. `DEF-052` rerun, round 1 5.0, fixes 1.6, round 2 0.8, rechecks + PR 4.9); CI wait 8.5; merge 0.3; retro 1.7; item ~62.
- Reviews: 4 primary tasks across 2 rounds (3 lanes in round 1, 1 Sonnet re-check; 0 unread; no final fresh pass as fixes changed no runtime behaviour). Accepted: 1 🟡, 4 💭; 2 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (pre-existing `DEF-052` flake rerun cleanly and occurrence recorded).
- Human interventions: 0.
- Bot status at readiness: completed-current (16 passed, 1 skipped); no review bot comments.
- Retro: no-op (first-push CI green, 0 correctness findings, 0 compactions).
- Evidence limits: Claude primary 30,127,406 tokens (main 25.78M + 3 native reviewers 4.35M; 0 compactions); retro 1,594,911 tokens (0 compactions); USD cost, 1 GitHub Copilot `gpt-6.1-sol` run and Neon High orchestrator unmeasured.

### STY-146 Pure three-way merge engine for placement orders, moves and new-item positions

- Type / risk: story, API; not security-relevant (pure framework-free placement merge logic + 22 new shared JSON vectors; security lane skipped per `delegation.md`).
- PR / assessed head / outcome: [#479](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/479), head `9e8478a3` (round 1 `08159a3d`, round 2 + final pass `db87843c`, post-cap rename nit `0fcbda54`, record-only `Delivered` `9e8478a3`), merged `ceaf03e5` at 2026-12-06T23:32Z.
- Models: as STY-145.
- Timing: delivery 75.7 (reading 2.7, implementation 9.0, full gate 1 18.2 incl. `DEF-052` rerun, round 1 7.2, fixes + break-checks 13.8, round 2 + final pass 6.2, full gate 2 15.6, PR 2.0); CI wait 8.5; merge 0.1; retro 1.6; item ~90.
- Reviews: 6 primary tasks (5 completed + 1 blocked on mistyped head SHA in brief, self-caught in 52s and immediately restarted) across 2 rounds and a GitHub Copilot `gpt-6.1-sol` final fresh pass (0 unread remaining). Accepted: 2 🟡, 6 💭 (5 round 1 + 1 round 2); 2 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 1 brief SHA mistype self-caught by Copilot in 52s and immediately relaunched by delivery child; 0 stalls.
- Human interventions: 0.
- Bot status at readiness: completed-current (16 passed, 1 skipped); no review bot comments.
- Retro: no-op (first-push CI green, 0 correctness findings, 0 compactions).
- Evidence limits: Claude primary 40,795,066 tokens (main 32.95M + 3 native reviewers 7.85M; 0 compactions); retro 1,669,735 tokens (0 compactions); USD cost, 3 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-147 Transactional roadmap save service, TM-40 item-ID guard and PostgreSQL merge proofs

- Type / risk: story, API; security-relevant (`SECURITY DEFINER` routine `roadmap_item_ids_taken_elsewhere` crossing forced tenant RLS under `roadmaps_history_definer`, `ADR-015` and `identity-threat-model.md` closed definer-list updates, `is_active` + `can_edit_roadmap` before/under lock, trust-boundary scratch parsing).
- PR / assessed head / outcome: [#481](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/481), head `bac87ab5` (round 1 `b3339c3d`, round 2 + final passes `589c8022`/`0299c7d2`, final-pass re-checks `c5bedb80`, squashed reviewed head `272fedf7`, record-only `Delivered` `bac87ab5`), merged `ffd75a7b` at 2026-12-07T01:10Z.
- Models: as STY-143 (retro PR #482 also ran security lane Fable 5.2 high because it updated `ADR-015`, `ADR-018`, and `identity-threat-model.md`).
- Timing: delivery 87.3 (reading 2.8, implementation 19.3, gate 1 3.6, round 1 9.4 incl. 1.1 compaction, round-1 fixes 10.9, round 2 + 3 final passes 11.6, round-2 fixes 13.6, final-pass re-checks 5.6, post-cap fixes + squash 5.9, PR 2.2); CI wait 2.1; merge 0.1; retro 22.7 active (+ 205m Claude usage-limit pause); item ~121 active (~326 wall).
- Reviews: 12 primary tasks across round 1, round 2 re-checks, 3 final fresh passes, and 2 final-pass re-checks (all 4 lanes, 0 unread remaining). Accepted: 3 P2 (Copilot `gpt-6.1-sol`: PostgreSQL 65,535 bind-parameter ceiling fixed via `unnest`; Fable R1: closed definer list; Fable final pass: public-hygiene wording), 6 P3, 9 🟡, 11 💭; 4 declined. Retro PR #482 took 5 tasks (4 completed + 1 rate-limited attempt, 0 unread).
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 1 Claude 5-hour usage-limit pause (`01:26Z`–`04:52Z`, ~3h 25m) during retro PR #482's round-2 Fable re-check; verified terminal, scheduled one-shot resume wake after reset, resumed via session message preserving full context with zero lost work.
- Human interventions: 0 unblocking/corrective interventions (owner answered two product/security questions establishing `D7` / `TM-64` / `RR-11` for retro PR #482).
- Bot status at readiness: completed-current (10 passed, 7 skipped); no review bot comments.
- Retro: [#482](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/482) (open for owner review) records owner decision `D7` (`TM-64` / `RR-11`) across `ADR-015`, `ADR-018`, `identity-threat-model.md`, and archived `STY-147`; process-retro portion was a no-op.
- Evidence limits: Claude primary 75,512,486 tokens (main 54.59M + 9 native reviewers 20.92M; 1 auto-compaction at 00:06Z, 68s); retro 16,781,078 tokens (main 11.24M + 4 native reviewers 5.54M; 0 compactions); USD cost, 4 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-154 POST roadmap save HTTP route, conflict wire contract, OpenAPI and authz

- Type / risk: story, API and infrastructure; security-relevant (`POST /save` route with `tenant_member()`, `404`/`403` before/under lock, `Cache-Control: no-store`, `Idempotency-Key` + `scratchVersion`, server-values-only `409 roadmap.conflict`, `TM-40` `409 request.idempotency_conflict`, unified `409 roadmap.choice_not_listed`, authz matrix, regenerated OpenAPI/`@roadmaps/api-types`).
- PR / assessed head / outcome: [#485](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/485), head `3bb52120` (round 1 `22b98338`, quality/wording fixes `8660e95e`, post-cap comment `bcdee0d7`, clean rebase onto `0aa8468a` -> `c69b7be6`, record-only `Delivered` `3bb52120`), merged `77356b3c` at 2026-12-07T06:22Z.
- Models: as STY-143 (retro skipped).
- Timing: delivery 68.2 (reading 2.2, implementation 9.9, gate 1 16.2, round 1 9.1, fixes 4.2, round 2 1.1, clean rebase + `verify:gate` 18.6, PR + handback 4.7 incl. 1.0 compaction); CI wait 9.5; merge 0.2; retro 0 (skipped); item ~83.
- Reviews: 5 primary tasks across 2 rounds (4 lanes in round 1, 1 Sonnet re-check; 0 unread; no final fresh pass as fixes changed no runtime behaviour). Accepted: 0 P0–P2, 3 P3 (Opus 2, Fable 1), 1 🟡, 3 💭 (2 round 1 + 1 post-cap); 3 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (clean rebase onto PR #483/#484 with unchanged `range-diff`).
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed per PR #484).
- Evidence limits: Claude primary 49,643,563 tokens (main 36.41M + 4 native reviewers 13.23M; 1 late auto-compaction at 06:08Z, 58.6s); retro 0 tokens; USD cost, 1 GitHub Copilot `gpt-6.1-sol` run and Neon High orchestrator unmeasured.

### STY-148 Atomic save-and-publish and republish-if-published API

- Type / risk: story, API and infrastructure; security-relevant (`POST /save-and-publish` under `Permission.ROADMAPS_PUBLISH`, `republishIfPublished: StrictBool` on `POST /save`, `403` refusal with zero writes when lacking publish permission, replay authz enforcement, `SAVEPOINT` two-change-set atomicity, authz matrix, regenerated OpenAPI/`@roadmaps/api-types`).
- PR / assessed head / outcome: [#487](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/487), head `7eef458b` (round 1 `3719d62b` rebased onto `b5d5ad40`, round 2 + final pass `2decfdba`, docstring/wording nits `7eef458b`; first item without post-PR `Delivered` commit per PR #484), merged `89fb3082` at 2026-12-07T07:33Z.
- Models: as STY-143 (retro skipped).
- Timing: delivery 57.5 (reading 3.5, implementation + clean rebase 14.8, full `verify:gate` 13.3, round 1 8.9, fixes 7.4 incl. 1.5 compaction, round 2 + final pass 4.5, `--since` gate 3.3, PR 1.5); CI wait 7.6; merge 0.1; retro 0 (skipped); item ~70.
- Reviews: 6 primary tasks across 2 rounds and a GitHub Copilot `gpt-6.1-sol` final fresh pass (0 unread). Accepted: 0 P0–P2, 3 🟡, 4 💭 (2 round 1 + 2 round 2) plus 1 Opus and 1 Fable hand-off; 2 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (clean rebase onto PR #486).
- Human interventions: 0.
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude primary 39,009,031 tokens (main 29.65M + 4 native reviewers 9.36M; 1 auto-compaction at 07:10Z, 91.6s); retro 0 tokens; USD cost, 2 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-155 Editor tag IDs, UUIDv7 new-item IDs and shared form field length bounds

- Type / risk: story, editor domain, infrastructure, UI and i18n (en + cy); visible UI change (45 hosted before/after screenshots); not security-relevant (client-side length validation and IDs backed by server `422`; security lane skipped per `delegation.md`).
- PR / assessed head / outcome: [#488](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/488), head `5abe8f69` (round 1 `5ab78619`, round 2 + final pass `89a8219e`, post-cap factual `copywriter` correction `5abe8f69`), merged `36664cda` at 2026-12-07T10:09Z.
- Models: as STY-145; retro PR #489 docs-only correctness lanes (Opus 5.5 high + GitHub Copilot `gpt-6.1-sol` high).
- Timing: delivery 107.0 active (+ 36.4m Claude usage-limit pause: reading + 20 before screenshots 8.1, implementation 21.0, verification 40.4 incl. lost 590s foreground gate, round 1 5.1, fixes + delta gate 19.8, round 2 + final pass 9.1 active, post-cap fix + 25 after screenshots + PR 3.5); CI wait 8.2; merge 0.1; retro 8.0; item ~129 active (~166 wall).
- Reviews: 7 completed primary tasks (+ 2 rate-limited round-2 starts rerun fresh after reset) across 2 rounds and a GitHub Copilot `gpt-6.1-sol` final fresh pass (0 unread). Accepted: 2 distinct P2 (Opus 1 + Copilot 2 overlapping: prefilled quick-add title unchecked in add dialog; keyboard Add focus + screen-reader announce), 2 P3, 3 🟡 (2 round 1 + 1 post-cap `copywriter` factual line), 3 💭; 3 declined (including 1 P3 logged as `DEF-056`). Retro PR #489 took 2 tasks (0 unread).
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 1 foreground 590s timeout on `verify:gate` (~10m lost; addressed by retro PR #489); 1 Claude 5-hour usage-limit pause (`09:15Z`–`09:52Z`, ~36.4m) auto-resumed via scheduled wake + session message with zero lost work.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: [#489](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/489) (open for owner review) updates `validation.md` so an editor-including `verify:gate` starts in the background past Claude Code's 600s foreground ceiling.
- Evidence limits: Claude primary 67,716,189 tokens (main 59.90M + 6 native subagents 7.82M; 1 auto-compaction at 07:59Z, 77.1s); retro 4,181,821 tokens (0 compactions); USD cost, 4 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-149 Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E

- Type / risk: story, editor domain, infrastructure, UI, i18n (en + cy) and E2E; visible UI change (18 hosted before/after screenshots); security-relevant (`ApiHttpClient.put` with `X-Roadmaps-Person-Id`, strict 409 trust-boundary refusal parsing, tenant-scoped `useRoadmapWriteScope()` + `letGo()` session/tenant isolation, `Idempotency-Key` single replay).
- PR / assessed head / outcome: [#490](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/490), head `482d87a5` (round 1 `ea95a30b`, round 2 + final passes `178cfb2b`, round 3 fresh-pass re-check `4b34ea92`, post-cap must-fix `settleReadBack` `482d87a5`), merged `22f503f0` at 2026-12-07T12:31Z.
- Models: as STY-143 (retro skipped).
- Timing: delivery 125.2 (reading + 6 before screenshots + implementation 31.9, gate 1 13.4, round 1 11.0, fixes + gates 26.0, round 2 + final passes 10.1, round-2 fixes + gates 13.1, round 3 + 12 after screenshots 4.5, post-cap must-fix + PR + final E2E 15.7); CI wait 8.1 total PR CI (1.0 after handback); merge 0.5; retro 0 (skipped); item ~133.
- Reviews: 10 primary tasks across all 4 lanes (round 1, round 2 re-checks + security fresh pass + Copilot final fresh pass, round 3 Copilot fresh-pass re-check; 0 unread). Accepted: 4 P2 (Opus R1: render-time notice wording; Copilot R1: late outcome after sign-out/tenant discard; Copilot final pass: tag IDs lost on concurrent edit settle [reopened in round 3 and fixed post-cap via `settleReadBack`] and missing `letGo()` in mutation `onSuccess`/`onSettled`), 3 P3 (Fable 2, Opus 1), 5 🟡, 14 💭; 4 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (first background gate hit a foreground `until` poll ceiling 31s before completion notification; subsequent 3 gates yielded cleanly with zero lost work).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude primary 124,403,910 tokens (main 100.06M + 6 native reviewers 24.34M; 3 auto-compactions at 10:39Z [80.8s], 11:26Z [83.9s], 12:24Z [58.9s], zero context loss); retro 0 tokens; USD cost, 4 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-150 Editor API-mode save-and-publish with edits, idempotent lost-answer replay and conflict E2E

- Type / risk: story, editor infrastructure, UI and E2E; visible UI change (16 hosted before/after screenshots); security-relevant (`POST /save-and-publish` with pending edits, uniform `Idempotency-Key` single-replay settlement across publish/unpublish/save-and-publish, trust-boundary `409`/`403` parsing, `letGo()` tenant/session isolation).
- PR / assessed head / outcome: [#493](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/493), head `53d46bc6` (round 1 `1a9dd943`, round 2 + final pass `f74f9fb4`, post-cap comment/doc fixes `53d46bc6`), merged `e1d28f75` at 2026-12-07T13:59Z.
- Models: as STY-143.
- Timing: delivery 74.3 (reading + 8 before screenshots 3.3, implementation 14.8, full gate 1 12.9, round 1 9.6, fixes 12.4, round 2 + final pass overlapping lost gate 2 4.7, recovery + gate 2 rerun 11.2, 8 after screenshots + PR 2.3); CI wait 8.9 after handback (~10.3 total PR CI); merge 0.4; retro 2.1; item ~91.
- Reviews: 7 primary tasks across all 4 lanes (4 in round 1; Copilot re-check, Copilot final fresh pass, and Sonnet re-check in round 2; 0 unread). Accepted: 1 P2 (Copilot `gpt-6.1-sol`: replay answering opposite publication state treated as `set` instead of `unconfirmed`), 1 🔴 (duplicated pipeline tests), 4 🟡 (3 round 1 + 1 post-cap wording), 7 💭 (5 round 1 + 2 post-cap); 3 declined.
- Escapes: 0; CI green on first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 1 `<1m` stall recovery after background gate 2 omitted `t3_background_wait` and was terminated when concurrent async reviewers finished (~4.9m lost + 11.0m gate rerun); resumed immediately via session message and mitigated in the shared brief.
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: no-op (1 `validation.md` background-wait sharpening deferred because open PR #489 edits the same paragraph; mitigated immediately in the shared brief).
- Evidence limits: Claude primary 53,866,044 tokens (main 40.05M + 4 native reviewers 13.81M; 1 auto-compaction at 13:17Z, 84.7s); retro 1,407,611 tokens (0 compactions); USD cost, 3 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### STY-156 Editor FakeApi editing parity and shared repository contract suite

- Type / risk: story, editor infrastructure and E2E; security-relevant (`FakeRoadmapsApi` enforces media type, person assertion, tenant check, role/assignment `403`, tenant-wide `Idempotency-Key` space, and strict request validation, and the shared contract suite verifies `ApiRoadmapRepository` trust-boundary invariants).
- PR / assessed head / outcome: [#494](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/494), head `0ca4a511` (round 1 `a932ba7a`, round 2 `6ae2d9c7` rebased onto `abd79a73`, post-round-2 fixes `13dc59d5`, record-only owner `D2` commit `0ca4a511` keeping `EPC-027` `Active`), merged `39908f0a` at 2026-12-07T16:30Z.
- Models: as STY-143; retro PR #495 docs-only correctness lanes (Opus 5.5 high + GitHub Copilot `gpt-6.1-sol` high).
- Timing: delivery 124.8 (reading 6.0, implementation + 2 Opus workers 38.0, gate 1 12.7, round 1 + fixes 22.1, gate 2 + clean rebase 12.0, round 2 + fixes 19.8, gate 3 + PR 13.7); CI wait 17.3 (incl. owner `D2` answer + `0ca4a511` push, 9.1m final CI run); merge 0.1; retro 8.1; item ~157.
- Reviews: 8 primary tasks across all 4 lanes in 2 full rounds (0 unread remaining; round-1 Opus unread part covered by fresh round-2 whole-diff pass; no final fresh pass as post-round-2 fixes changed only test fakes, fixtures and docs). Accepted: 8 P2/🟡 round 1 + 3 P2/🟡 round 2, 13 P3/💭 round 1 + 18 P3/💭 round 2 (incl. 2 security hand-offs); 9 declined. Retro PR #495 took 2 tasks (0 unread).
- Escapes: 0; CI green on first completion (`0ca4a511`), no bot or human findings.
- Rework: 0 fix workers, 0 CI fix pushes (1 planned record-only `D2` commit pushed after owner replied to `EPC-027` status question).
- Recovery: none (all 3 ~11m background gates held cleanly via `t3_background_wait`).
- Human interventions: 0 unblocking/corrective interventions (owner answered planned `EPC-027` status question `D2` in-run).
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: [#495](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/495) (closed by owner at 2026-12-07T17:12Z; updated `validation.md`, `code-review/references/data.md`, and `apps/editor/AGENTS.md` for shared vs spreadsheet contract tiers).
- Evidence limits: Claude primary 138,947,818 tokens (main 65.53M + 2 Opus workers 16.64M + 6 native reviewers 56.78M; 4 auto-compactions: 2 in main [101.1s, 91.6s] and 2 in round-2 reviewers [Opus 50.8s, Fable 118.5s]); retro 4,567,598 tokens (0 compactions); USD cost, 3 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### DEF-046 + DEF-044 Single API-mode copy pass removing remaining Google and spreadsheet wording

- Type / risk: batched defect pair, editor i18n (en + cy) and UI; visible UI change (12 hosted before/after screenshots); not security-relevant (copy, single `useFailureMessages()` hook and `<meta name="description">`; security lane skipped per `delegation.md`).
- PR / assessed head / outcome: [#499](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/499), head `b63cbae1` (round 1 `c1ce14e3`, round 2 `e98482e3`, post-cap P3 fixes `b63cbae1`), merged `c43f3f5b` at 2026-12-07T18:06Z.
- Models: as STY-145; retro PR #501 docs-only correctness lanes (Opus 5.5 high + GitHub Copilot `gpt-6.1-sol` high).
- Timing: delivery 73.7 (reading + 6 before screenshots 3.0, implementation 22.4, verification 1 + 6 after screenshots 18.6, round 1 5.5, fixes 6.6, round 2 2.9, post-cap fixes + retake after screenshots 2.0, final non-E2E verification 11.2, PR 1.5); CI wait 6.5 (incl. full Playwright E2E); merge 0.3; retro 13.5; item ~101.
- Reviews: 6 primary tasks across 3 lanes in 2 full rounds (0 unread; round-1 reviews caught both stale Playwright E2E assertions despite local E2E being deferred under host load). Accepted: 2 P1 (stale E2E assertions, overlapped by Quality and Copilot), 2 🟡, 10 P3/💭 (8 round 1 + 2 post-cap); minor declines accepted in round 2. Retro PR #501 took 3 tasks across 2 rounds (0 unread).
- Escapes: 0; CI green on first push (including all Playwright E2E suites), no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (host load ~22 caused `roadmap-detail-page-field-lengths.test.tsx` to time out twice locally; logged as `DEF-057`).
- Human interventions: 0 unblocking/corrective interventions (1 planned operational override from owner at `17:09Z` deferring local Playwright E2E to CI under host load, steered cleanly into the running child).
- Bot status at readiness: completed-current (11 passed, 6 skipped); no review bot comments.
- Retro: [#501](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/501) (open for owner review) updates `copywriter/SKILL.md` and `copywriter/references/patterns.md` for data-source-worded failure copy.
- Evidence limits: Claude primary 42,820,152 tokens (main 35.24M + 4 native reviewers 7.58M; 1 late auto-compaction at 17:59Z); retro 6,254,135 tokens (0 compactions); USD cost, 3 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

### CHO-077 Tenant list names collapse internal whitespace as tags do

- Type / risk: chore, API and editor domain; security-relevant (`routes/families.py` and `wire.py` untrusted input validation at API trust boundary + `request_hash` idempotency normalisation, regenerated OpenAPI/`@roadmaps/api-types`).
- PR / assessed head / outcome: [#503](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/503), head `31287a35` (round 1 `f172066c`, round 2 + final pass `80b5e755`, post-cap nits `170bdbac`, clean rebase onto `120d5f03` -> `31287a35`), merged `3495291d` at 2026-12-07T19:16Z.
- Models: as STY-143 (retro skipped).
- Timing: delivery 41.9 (reading + implementation 5.8, non-E2E gate 1 9.8, round 1 4.5, fixes + gate 2 10.2, round 2 + final pass 4.3, post-cap nits + clean rebase + post-rebase gate + PR 7.0); CI wait 8.6 (incl. full Playwright E2E); merge 0.5; retro 0 (skipped); item ~53.
- Reviews: 7 primary tasks across all 4 lanes (4 in round 1; Copilot and Sonnet re-checks plus Copilot final fresh pass in round 2; 0 unread; Opus P3-only and Fable 0-findings skipped re-check per `delegation.md`). Accepted: 1 P2/P3 (Copilot P2 / Opus P3: untouched stored repeated-space family name read as a rename on colour-only/untouched save, fixed test-first via `changedFamilyFields`), 1 🟡 (stale `README.md` _What the editor writes_), 4 💭 (2 round 1 + 2 post-cap), 1 P3 doc wording fix on `CHO-080` from final fresh pass; Fable security hand-off filed as `CHO-080` and 1 test-only fake nit declined.
- Escapes: 0; CI green on first push (including all Playwright E2E suites), no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (clean rebase onto 3 unrelated commits with unchanged `range-diff`).
- Human interventions: 0 (owner host-load override carried forward cleanly).
- Bot status at readiness: completed-current (12 passed, 5 skipped); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude primary 29,195,338 tokens (main 24.71M + 4 native reviewers 4.48M; 0 compactions); retro 0 tokens; USD cost, 3 GitHub Copilot `gpt-6.1-sol` runs and Neon High orchestrator unmeasured.

## Learnings and next evaluation

- What helped:
  - **14/14 first-push CI green with zero escapes**: across 102 primary reviewer tasks (118 including retros) and 91 hosted before/after screenshots, every single PR merged on its first CI run with 0 CI fix pushes, 0 fix workers, 0 unread diff parts remaining, and 0 post-review escapes.
  - **GitHub Copilot `gpt-6.1-sol` (high) in place of Codex Sol**: completed all 36 runs with zero usage limits or provider outages and caught high-value correctness bugs independently or alongside Opus — PostgreSQL's 65,535 bind-parameter ceiling (`STY-147`), late cross-session outcome settlement + `onSuccess`/`onSettled` `letGo()` leak + open-page reconcile-before-settle tag-ID loss (`STY-149`), replay opposite-state misreporting (`STY-150`), FakeApi contract strictness (`STY-156`), and untouched repeated-space family rename (`CHO-077`). Combined with the 3-item `2026-12-06-publications-on-api` run (42 runs across 17 items), the evidence strongly supports keeping GitHub Copilot `gpt-6.1-sol` as the Sol correctness lane.
  - **Mid-run workflow improvements paid off immediately**: PR #475 (4m Bash default), PR #483 (`pnpm verify:gate --since` cutting `STY-148`'s post-review gate from 776s to 190s), PR #484 (trigger-only retros skipping 4 clean items and dropping post-PR `Delivered` commits), and carrying `t3_background_wait` into the shared brief after `STY-150` eliminated all subsequent background-gate kills across `STY-156`, `DEF-046 + DEF-044`, and `CHO-077`.
  - **Up-front sizing splits prevented runaway context bloat**: splitting `STY-143`/`STY-153`, `STY-147`/`STY-154`, `STY-149`/`STY-155`, and `STY-150`/`STY-156` kept median active delivery to `74.0m` (median active item wall `90.5m`, median CI wait `8.3m`). Even after splitting, heavy security-relevant stories (`STY-153`, `STY-147`, `STY-149`, `STY-156`) still triggered 1–4 automatic compactions (`14` total across 8 items), all resuming cleanly without lost work.
  - **Scheduled one-shot usage-limit auto-resume**: both Claude 5-hour usage-limit pauses (`STY-147` retro `3h 25m` and `STY-155` round 2 `36.4m`) resumed automatically after reset via scheduled wake + session message with zero lost work and zero human unblocking.
  - **Host-load E2E deferral to CI**: under heavy host load (`~22`), deferring local Playwright E2E to CI for `DEF-046 + DEF-044` and `CHO-077` kept delivery fast (`73.7m` and `41.9m`) while round-1 code/quality reviews still caught stale E2E assertions pre-push and CI Playwright passed first try on both PRs.
- What caused avoidable cost:
  - **Background `verify:gate` ceiling and hold discipline**: `STY-155` lost ~10m to a 590s foreground gate timeout (fixed in open retro PR #489), and `STY-150` lost ~16m (~4.9m + 11.0m rerun) when gate 2 omitted `t3_background_wait` while concurrent async reviewers hid the missing hold until they finished (mitigated in the shared brief; sharpening deferred on open PR #489).
  - **Unread-part sweeps on large generated diffs**: `STY-153` spent 5 extra reviewer sweeps (`6.11M` tokens) closing unread lines on ~2.1k generated OpenAPI/`@roadmaps/api-types` lines; adding an explicit round-1 reminder in the shared brief (and later `delegation.md`'s structural-read rule) eliminated unread sweeps on every subsequent API story (`STY-144`, `STY-154`, `STY-148`, `CHO-077`).
  - **Two Claude 5-hour usage-limit pauses**: accounted for `~4h 01m` of the `26h 21m` wall clock across the 14-item queue (`885.97M` measured Claude tokens).
  - **Partial usage visibility**: Claude JSONLs expose provider tokens without USD cost, and neither GitHub Copilot `gpt-6.1-sol` nor Neon High orchestrator sessions report token/cost usage.
- Orchestration retro: no-op on 8 sessions (`STY-143`, `STY-153`, `STY-144`, `STY-145`, `STY-146`, `STY-147`, `STY-155`, `STY-150`) and skipped with no triggers observed on 6 sessions (`STY-154`, `STY-148`, `STY-149`, `STY-156`, `DEF-046 + DEF-044`, `CHO-077`). Actionable per-item learnings were captured in per-item retro PRs (#475 merged; #482, #489, #501 open for owner review; #495 closed by owner); this record is published in a report-only PR left open for the owner.
- Follow-up work:
  - [DEF-056](../../backlog/defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md) (_The editing forms say a length bound only once it is passed_, `Needs triage`, raised in `STY-155`).
  - [CHO-078](../../backlog/chores/CHO-078-retire-the-not-implemented-error-kind.md) (_No error kind or notice is kept for an API method not served yet_, `Needs grilling`, raised in `STY-150`).
  - [DEF-057](../../backlog/_archive/defects/DEF-057-the-over-long-new-item-test-times-out-under-load.md) (_The over-long new item test times out under load_, `Needs triage`, raised in `DEF-046 + DEF-044`).
  - [DEF-058](../../backlog/_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md) (_API mode says the public site shows a publish after its next nightly update_, `Needs triage`, raised in `DEF-046 + DEF-044`).
  - [CHO-080](../../backlog/_archive/chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) (_A tenant list's name holds no character that cannot be seen_, `Needs grilling`, raised in `CHO-077`).
  - Open per-item retro PRs awaiting owner review: [#482](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/482) (`STY-147` `D7` / `TM-64` / `RR-11`), [#489](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/489) (`STY-155` `validation.md` background `verify:gate`, with `STY-150`'s `t3_background_wait` sharpening deferred onto it or a follow-up), and [#501](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/501) (`DEF-046 + DEF-044` `copywriter` data-source failure rules).
- Next comparison: on the next multi-story slice (`EPC-025` or post-parity `EPC-026`/`EPC-027` / `EPC-028`), compare item wall time and CI-escape rates when Playwright E2E runs in CI vs locally under load, and verify whether merging PR #489 + `t3_background_wait` keeps background-gate recoveries at zero across a full multi-item run.
