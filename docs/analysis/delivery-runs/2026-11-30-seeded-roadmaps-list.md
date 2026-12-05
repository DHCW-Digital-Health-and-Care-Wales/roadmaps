# Delivery run: Seeded roadmaps list slice (STY-115 to STY-117), CHO-063 and CHO-064

- Run key: 2026-11-30-seeded-roadmaps-list
- Captured at (UTC): 2026-12-01T10:51Z
- Started / stopped (UTC): 2026-11-30T23:54Z / 2026-12-01T10:50Z (final retro hand-back; paused 04:25Z–09:42Z awaiting owner Q1/D2 decision for CHO-064, including an Opus consultation at 09:32Z–09:35Z).
- Workflow revision: `main` at `a8eff352` at run start (progressing through `6b1a8f22`, `5eb8b0d8`, `395a79ec`, `1a59b62c` and `20542ccb` as items 1–4 merged; none of those merges modified agent guides or skills). None of the per-item retro PRs ([#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371), [#373](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/373), [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375)) was merged during the run, so no workflow change took effect mid-run.
- Scope and policy: Five items in sequence (`STY-115`, `STY-116`, `STY-117`, `CHO-063`, `CHO-064` — `CHO-064` added by the owner mid-run after `STY-115` started), each in its own fresh top-level orchestrator session (`gemini-4-neon`, high thought level) with `claude-opus-5-5` (high effort) as delivery and per-item retro agent. Independent reviews ran in the delegation guide's fixed lanes (Opus + `gpt-6.1-sol` correctness, Sonnet 5.5 high quality, Fable 5.2 high security on every security-relevant PR). Merge policy (updated by the owner on 2026-12-01): merging authorised for items 1–4 primary PRs (babysat to green and squash-merged before starting the next item); item 5 (`CHO-064`) primary PR raised and left open for the owner (not watched or merged); all per-item and orchestration retro PRs raised and left open (never watched or merged, never blocking the next item). Stop after all five items and the final run summary.
- Outcome: completed. Items 1–4 (`STY-115`, `STY-116`, `STY-117`, `CHO-063`) merged to `main`; item 5 (`CHO-064`) PR [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) and three per-item retro PRs ([#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371), [#373](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/373), [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375)) open for owner review; two per-item retros (`CHO-063`, `CHO-064`) and the orchestration retro were documented no-ops.
- Coverage: progress log timestamps, per-item delivery/retro/orchestrator reports, session-timeline timings and GitHub PR/check metadata at capture. Token and cost coverage is partial: only native Claude Opus round-1 subagent runs exposed token counts; cross-provider and `delegate_task` runs reported `unknown`, so total run tokens and cost are unknown. No context compaction was observed.

## Items

Durations are elapsed minutes from progress-log and GitHub timestamps; parallel stages (such as full-gate verification and concurrent review rounds) overlap and do not sum to total wall time.

### STY-115 Tenant families and categories schema, lists change sets and deterministic seeder

- Type / risk: story (API/DB); security-relevant (forced RLS, `SECURITY DEFINER` routines, column-scoped grants, ADR-015 snapshot write-route bound).
- PR / assessed head / outcome: [#370](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/370), head `a9e2fba0` (reviewed code `3a6544ef`, then record-only `Delivered` commit), merged `5eb8b0d8` at 2026-12-01T00:34Z.
- Models: delivery `claude-opus-5-5` (high); correctness `claude-opus-5-5` + `gpt-6.1-sol` (high); quality `claude-sonnet-5-5` (high); security `claude-fable-5-2` (high); retro `claude-opus-5-5` (high).
- Timing: delivery 34.4 (reading 2, implementation 11, verification 2, R1 reviews 4, fixes 8, R2 reviews 4, PR 2); CI wait 3.5; retro 13.7; total ~53.
- Reviews: 6 distinct reviewer tasks (4 R1 + 2 R2 re-checks; Opus P3-only and Sol clean skipped R2; no final fresh pass as fixes changed no runtime behaviour). Accepted: 1 P2, 5 P3, 5 🔴, 2 🟡, 2 💭 (R1 + R2 stale threat-model citation fixed post-cap in `3a6544ef`). Declined: 0.
- Escapes: 0 (0 CI failures, 0 bot/human comments).
- Rework: 0 fix workers, 0 post-PR fix pushes.
- Recovery: 0 failures, cancellations, usage limits, head drift or stalls; 2 fallback wakes fired during delivery and confirmed active work.
- Human interventions: 0 delivery corrections (owner gave a mid-run retro-PR policy update and added `CHO-064` to the end of the queue).
- Bot status at readiness: completed-current (`CodeQL` passed on `a9e2fba0`; all 10 CI checks green, 6 path-skipped; no review-bot comments).
- Retro: [#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371), open at `ad1e4e55` (15 checks passing, 0 failing at capture); adds `build/backlog-status.test.ts` and a threat-model pointer comment in `test_schema_and_privileges.py`; 4 reviewer tasks (Sol R1, Opus R1, Sonnet R1 + R2).
- Evidence limits: partial token coverage (native Opus R1: 154k tokens; retro native Opus R1: 56k tokens; all other tasks `unknown`); no compaction observed.

### STY-116 Roadmaps schema, roadmap change sets, seeded roadmaps and roadmaps list API

- Type / risk: story (API + `@roadmaps/api-types`); security-relevant (forced RLS on `roadmaps`, 6 `SECURITY DEFINER` routines, column-scoped grants, first tenant-scoped HTTP route `GET /api/v1/tenants/{tenantSlug}/roadmaps` with `tenant_member()`).
- PR / assessed head / outcome: [#372](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/372), head `0e2ebd6a` (reviewed code `c76431f8` + post-cap polish `9daa19e3` + record-only `Delivered` commit), merged `395a79ec` at 2026-12-01T02:04Z.
- Models: delivery `claude-opus-5-5` (high); correctness `claude-opus-5-5` + `gpt-6.1-sol` (high); quality `claude-sonnet-5-5` (high); security `claude-fable-5-2` (high); retro `claude-opus-5-5` (high).
- Timing: delivery 61.9 (reading 8, implementation 11, verification 12 across 2 full gates, R1 reviews 7, fixes 8, R2 + final passes 6, post-cap fixes/gate/PR 9); CI wait 7.5; retro 8.1; total ~79.
- Reviews: 9 distinct reviewer tasks (4 R1 + 3 R2 re-checks + 2 final fresh passes by Sol and Fable after runtime security/correctness fixes; Opus P3-only skipped R2). Accepted: 3 P2, 6 P3, 1 🔴, 9 🟡, 5 💭 (including post-cap polish in `9daa19e3`). Declined: 1 (Opus retired-family hand-off, per ADR-015).
- Escapes: 0 (0 CI failures, 0 bot/human comments).
- Rework: 0 fix workers, 0 post-PR fix pushes.
- Recovery: 0 failures, cancellations, usage limits, head drift or stalls; 4 fallback wakes fired during delivery and confirmed active work.
- Human interventions: 0.
- Bot status at readiness: completed-current (`CodeQL` passed on `0e2ebd6a`; all 12 CI checks green, 4 path-skipped; no review-bot comments).
- Retro: [#373](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/373), open at `72f96c5e` (8 checks passing, 0 failing at capture); updates `apps/api/README.md` route table to point at `openapi.json` and records `STY-116` timing in `CHO-028`; 4 reviewer tasks (Sol R1, Opus R1, Sonnet R1 + R2), 1 post-cap 💭 declined.
- Evidence limits: partial token coverage (native Opus R1: 175k tokens; retro native Opus R1: 57k tokens; all other tasks `unknown`); no compaction observed.

### STY-117 Editor API-mode roadmaps list wiring and full-stack seeded journey

- Type / risk: story (Editor Infrastructure + Features/UI + E2E); visible UI change (8 before/after screenshot pairs published on PR); security-relevant (tenant isolation via lock-stepped `roadmapRepositoryFor(tenantSlug)` + `RoadmapScopeContext`, `encodeURIComponent(tenantSlug)`, Zod parsing of untrusted API responses via `zRoadmapsResponse`, disabled reads when `tenantSlug === null`).
- PR / assessed head / outcome: [#374](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/374), head `8e50014e` (reviewed code `cca130ed` + record-only `Delivered` commit `63a555f2` + 1 post-cap CI fix commit `8e50014e`), merged `1a59b62c` at 2026-12-01T03:22Z.
- Models: delivery `claude-opus-5-5` (high); correctness `claude-opus-5-5` + `gpt-6.1-sol` (high); quality `claude-sonnet-5-5` (high); security `claude-fable-5-2` (high); retro `claude-opus-5-5` (high).
- Timing: delivery 51.8 (reading 2.8, before screenshots 0.7, implementation 14.7, R1 + gate 6, fixes 5.8, R2 + final passes 4, post-cap fixes 2, full gate 10.3, PR + screenshots 2); CI wait & fix push 12.9; retro 12.5; total ~78.
- Reviews: 7 distinct reviewer tasks (4 R1 + 1 Quality R2 re-check + 2 final fresh passes by Sol and Fable after the `isHexColour` refactor; Opus P3-only and Sol R1 clean skipped R2). Accepted: 1 P3, 4 🔴 (including 1 reopened + 1 new post-cap), 5 🟡, 4 💭, plus 3 hand-off notes applied. Declined: 3 (with reasons in Review record).
- Escapes: 1 (CI) — `CI/CD / Repository` failed on `63a555f2` because archiving the last file in `docs/backlog/slices/` left an empty untracked directory locally (`existsSync` returned `true` locally but `false` on CI's fresh checkout). Fixed directly by the orchestrator in 1 post-cap push (`8e50014e`, adding `docs/backlog/slices/.gitkeep`) and closed at rung 1 in retro PR [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375). 0 bot/human escapes.
- Rework: 0 fix workers, 1 post-PR fix push (`8e50014e`).
- Recovery: 0 failures, cancellations, usage limits, head drift or stalls; 3 fallback wakes fired during delivery and confirmed active work.
- Human interventions: 0.
- Bot status at readiness: completed-current (`CodeQL` passed on `8e50014e`; all 11 CI checks green, 5 path-skipped; no review-bot comments).
- Retro: [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375), open at `ee78c1b4` (15 checks passing, 0 failing at capture); adds `inCheckout` in `build/markdown-helpers.ts` so guide/link tests inspect tracked git paths rather than local `existsSync`; 5 reviewer tasks (Sol R1 + R2, Opus R1, Sonnet R1 + R2); `CHO-028` timing row deferred (PR #373 owns `CHO-028`).
- Evidence limits: partial token coverage (native Opus R1: 169k tokens; retro native Opus R1: 29k tokens; all other tasks `unknown`); no compaction observed.

### CHO-063 Align `/api/v1/me` membership name to the `{ en, cy }` wire shape

- Type / risk: chore/refactor (API + Domain + Infrastructure + Features/UI + E2E); no visible UI change; security-relevant (trust-boundary wire contract on `/api/v1/me`, generated `@roadmaps/api-types` Zod schema, editor auth session parsing).
- PR / assessed head / outcome: [#376](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/376), head `80aa7515` (reviewed code `ce93086b` + 2 wording nits `b903dde9` + record-only `Delivered` commit), merged `20542ccb` at 2026-12-01T04:18Z.
- Models: delivery `claude-opus-5-5` (high); correctness `claude-opus-5-5` + `gpt-6.1-sol` (high); quality `claude-sonnet-5-5` (high); security `claude-fable-5-2` (high); retro `claude-opus-5-5` (high).
- Timing: delivery 28.8 (reading 0.8, implementation 3.0, full gate 11.0 in background alongside R1 reviews 2.4, nit fixes + delta gate 9.7 + PR 1.9); CI wait 9.3; retro 2.1; total ~41.3.
- Reviews: 4 distinct reviewer tasks (4 R1; 0 findings above a nit, so no R2 or final fresh pass triggered). Accepted: 2 💭 (wording only, `b903dde9`). Declined: 1 💭 (flat service shape per brief).
- Escapes: 0 (0 CI failures, 0 bot/human comments).
- Rework: 0 fix workers, 0 post-PR fix pushes.
- Recovery: 0 failures, cancellations, usage limits, head drift or stalls; 1 fallback wake fired during delivery and confirmed active work.
- Human interventions: 0.
- Bot status at readiness: completed-current (`CodeQL` passed on `80aa7515`; all 12 CI checks green, 4 path-skipped; no review-bot comments).
- Retro: no-op (`RETRO NO-OP`, no PR opened); nothing cleared the recur bar; one `CHO-028` timing observation deferred (PR #373 owns `CHO-028`).
- Evidence limits: partial token coverage (native Opus R1: 65.9k tokens; all other tasks `unknown`); no compaction observed.

### CHO-064 Migration routines live in paired `.sql` files that plpgsql_check checks

- Type / risk: chore/refactor (API + Infrastructure + CI/CD); no visible UI change; security-relevant (rewrites `SECURITY DEFINER` migrations `0002`–`0005`, introduces `apps/api/db/Dockerfile` + PGDG archive + `apt-mark hold` + `plpgsql_check`, updates `build/api-compose.test.ts` and `.github/dependabot.yml`).
- PR / assessed head / outcome: [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380), head `809794aa` (reviewed code `f331455a` + record-only `Delivered` commit), left open for owner review (not babysat or merged per policy; PR notes merge after `2026-12-01T16:05Z` so the pinned `postgresql-18-plpgsql-check` build clears the 7-day release-age rule).
- Models: pre-delivery consultation `claude-opus-5-5` (high); delivery `claude-opus-5-5` (high); correctness `claude-opus-5-5` + `gpt-6.1-sol` (high); quality `claude-sonnet-5-5` (high); security `claude-fable-5-2` (high); retro `claude-opus-5-5` (high).
- Timing: delivery 61.5 (reading 1.2, implementation 9.5, full gate 1 on `20ad1956` 13.7 alongside R1 reviews 8.4, R1 fixes 7.7, full gate 2 on `fc261f10` 14.5 alongside R2 + final fresh pass 8.1, post-cap fixes + full gate 3 on `f331455a` 13.2, PR 1.5); CI wait none (not babysat); retro 3.0; active item wall time ~66 (excludes pre-dispatch wait for owner Q1/D2 decision and 2.4 min Opus consultation).
- Reviews: 7 distinct reviewer tasks (R1: Opus native, Sol, Sonnet, fresh Sonnet unread-`.sql` pass, Fable; R2: Sonnet re-check, Fable final fresh pass after moving package-pin assertions into the Dockerfile build). Accepted: 4 P3, 1 🔴 (post-cap merge-state wording in archived Delivery), 3 🟡, 4 💭, plus wording hand-offs. Declined: 5 (with reasons in Review record).
- Escapes: unknown until owner review (0 CI failures and 0 bot/human comments at capture).
- Rework: 0 fix workers; PR not babysat (0 post-PR fix pushes).
- Recovery: 0 failures, cancellations, usage limits, head drift or stalls; 4 fallback wakes fired during delivery and confirmed active work.
- Human interventions: 0 corrections (owner answered Q1/D2 = Yes before dispatch after requesting an Opus consultation).
- Bot status at readiness: not babysat; at capture 13 checks passed on `809794aa` (including `API: verify`, `Editor: full-stack E2E`, `Repository`, `Dependency review` and all `CodeQL` checks), 0 failed, 1 still running (`Editor: E2E`), 0 review-bot comments.
- Retro: no-op (`RETRO NO-OP`, no PR opened); three justified improvements deferred because they collide with open PRs [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) or [#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371) (root `build/` path classification in `scripts/ci/classify-changes.sh`, sharpening `apps/api/AGENTS.md`'s tenant-policy bullet to name `ddl.create_tenant_policy`, and considering widening `build/backlog-status.test.ts` to newly archived `Delivery` sections).
- Evidence limits: partial token coverage (native Opus R1: 116k tokens; all other tasks `unknown`); no compaction observed.

## Learnings and next evaluation

- What helped or caused avoidable cost:
  - Running independent round-1 reviews concurrently with background full gates saved roughly 8–10 minutes per item (`STY-116`, `CHO-063`, `CHO-064`) while all four merged primary PRs passed CI on the first push except one local-vs-CI empty-directory escape (`STY-117`, closed at rung 1 in PR [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375)).
  - Running `consult-opus` on `CHO-064`'s derived-image decision surfaced five operational refinements (`trixie-pgdg-archive`, `apt-mark hold postgresql-18`, `pull_policy: build`, small `apps/api/db/` context, per-worker superuser DB) before implementation, and PR [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) passed both `API: verify` and `Editor: full-stack E2E` in CI on its first push.
  - Full-gate reruns dominated `CHO-064`'s wall time (39 min across three ~13-min gates, 63% of delivery). The third gate was triggered solely because `scripts/ci/classify-changes.sh` treats root `build/` edits (`build/api-compose.test.ts`) as touching every app; similarly, editing a JSDoc comment in `apps/editor/src/domain/auth/api-session.ts` triggered a 9.7-min delta gate on `CHO-063`.
  - Documenting exact runtime CLI parameter shapes in the shared handoff eliminated schema-discovery retries on the final session (`CHO-064` had 0 retries vs 1–5 on earlier sessions).
- Orchestration retro: no-op. Across all five orchestrator sessions there were 0 stalls, 0 failed/cancelled workers, 0 checkout conflicts and 0 guide-edit leaks in any delivery PR; the only repeated orchestration friction was runtime-harness CLI schema omission (outside repository skills). Per-item retros own all code/check/guide improvements. This run summary is published in a standalone report-only PR left open for the owner.
- Follow-up work:
  - Open PRs awaiting owner review: [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) (`CHO-064`, merge after `2026-12-01T16:05Z`), [#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371) (`STY-115` retro), [#373](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/373) (`STY-116` retro), [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375) (`STY-117` retro).
  - Deferred post-merge items (recorded in retro reports, not yet tracked in backlog due to open-PR overlap): (1) exclude root `build/` from app CI jobs in `scripts/ci/classify-changes.sh` (after [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) merges); (2) sharpen `apps/api/AGENTS.md`'s tenant-policy bullet to name `ddl.create_tenant_policy` (after [#380](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/380) merges); (3) add `STY-117` and `CHO-063` concurrent-gate timings to [CHO-028](../../backlog/_archive/chores/CHO-028-round-one-starts-alongside-the-full-gate.md) (after [#373](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/373) merges); (4) consider widening `build/backlog-status.test.ts` to newly archived `Delivery` sections (after [#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371) merges).
- Next comparison: once [#371](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/371), [#375](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/375) and the root-`build/` classifier chore merge, check over the next ~10 items whether local-vs-CI path escapes drop to zero, merge-state wording findings disappear, and root-`build/` retro/chore gate times fall from ~10–13 min to ~1–2 min.
