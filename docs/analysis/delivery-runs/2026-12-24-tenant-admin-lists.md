# Delivery run: Tenant Admin category and organisation management

- Run key: `2026-12-24-tenant-admin-lists`
- Captured at (UTC): `2026-12-24T22:48Z`
- Started / stopped (UTC): `2026-12-24T00:47:29Z` / `2026-12-24T22:15:55Z`, from the first item's launch to the last merge: 1,288.4 min (21.5 h). The items' own times sum to 1,248.8 min; the 21 handoffs between them took 39.6 min.
- Workflow revision: `2d81c612a` ([#807](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/807)) at launch, `45bfe5672` at the end. One workflow change landed mid-run: [#824](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/824) (`b764e5ec9`, `14:42Z`, during item 16) gave `orchestrate-slim` explicit worktree launch settings and `writing-for-agents-slim` a rule on when to stop. Smaller guide changes: [#808](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/808) (CI path filters, `infra/AGENTS.md`, and the CI notes in `protecting-main.md` and `github-pages-deployment.md`) and [#809](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/809) (`docs/AGENTS.md`, unpadded backlog tables), both during item 1; [#826](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/826) and [#827](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/827) updated the `shadcn` and `copywriter` references to match what they shipped. `delegation-slim.md`, `validation-slim.md` and `lanes.md` did not change. Other edits under `docs/operations/` were product runbooks.
- Scope and policy: all 22 steps of [Tenant Admin categories and organisations](../../backlog/_archive/slices/tenant-admin-categories-and-organisations.md), one after another, in the slim workflow. Each item had a fresh orchestrator on Gemini Neon high (Antigravity) and a fresh delivery agent on Claude Opus 5.6 high, which also made any fix after a PR opened. The owner's rules: run focused tests locally and leave full E2E suites to CI; if Astra's usage on GitHub Copilot ran out, use Gemini Neon Extra High for that lane; merge this queue's delivery PRs once CI passed. This summary stays open for the owner.
- Outcome: **completed, 22 of 22 merged**, with no item blocked, split or reordered. In total `+39,425 / -10,574` across 1,249 file changes and 68 PR commits. 18 of 22 PRs passed CI on the first run; 3 needed fixes for 4 CI escapes, and 1 needed a rerun for a known flake. Nothing is pending in the queue.
- Coverage: the run's shared handoff, its 22 item reports, the PRs' review records, git history and GitHub's PR and Actions data. Token counts, cost and compactions are `unknown` for every provider, as the runtime did not expose them. The reports time delivery, verification and review as one span, so that split is `unknown` too.

## Items

In queue order; every time is on 2026-12-24. Durations are elapsed minutes from the item reports. The total also covers the orchestrator's start-up and merge, so it exceeds the parts shown. Reviewer tasks count each fresh reviewer session, final passes included. "Final pass" is the extra whole-diff read `delegation-slim.md` asks for when a fix changes behaviour. An item report's P1 to P3 are the reviewers' own ratings.

### 1. CHO-101 Guard list writes against concurrent access changes

- Type / risk: chore, API; security-relevant (access-control race) ([record](../../backlog/_archive/chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md)).
- PR / assessed head / outcome: [#810](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/810) (`+210 / -38`, 19 files); reviewed `f4c4a0e11` (round 1), `ee4479630` (Bloat round 2); final `e26427aa2` adds a docs-only rebase; merged as `1586646e7` at `01:19:06Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 23.1 (split unknown); CI wait 6.4; retro 0; total 31.6.
- Reviews: 6 reviewer tasks; rounds: Bloat 2, others 1. Accepted: 1 P2, 5 P3. Declined: 1 P2.
- Escapes: 0.
- Rework: 1 review-fix commit; 0 fix tasks or pushes after the PR opened.
- Recovery: two docs-only rebases over concurrent PRs; one local format check failed beside a running test suite and passed alone.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 2. CHO-080 Refuse invisible characters in list names

- Type / risk: chore, API and editor; security-relevant (input validation) ([record](../../backlog/_archive/chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)).
- PR / assessed head / outcome: [#811](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/811) (`+946 / -166`, 58 files); reviewed `568ada7a0`, `9731fd044`; final `60720af44` holds round 2's P3 fixes; merged as `177fd95fd` at `02:27:19Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 53.7 (split unknown); CI wait 10.4; retro 0; total 66.7.
- Reviews: 7 reviewer tasks; rounds: Quality and Bloat 2, others 1. Accepted: 2 P2, 10 P3. Declined: 2 P3.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: none needed.
- Human interventions: 0 (one scheduling question about `DEF-065`, no steering).
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 3. DEF-065 Identify organisations by an immutable key

- Type / risk: defect, API, migration `0026` and public site; security-relevant (database grants, `SECURITY DEFINER` routines, public contract) ([record](../../backlog/_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)).
- PR / assessed head / outcome: [#813](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/813) (`+1,115 / -307`, 70 files); reviewed `e1937177b`, `0ad1ace8a`; final `d3da32170` adds one docs line; merged as `bc62b0b4c` at `03:03:41Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 24.5 (split unknown); CI wait 7.5; retro 0; total 34.7.
- Reviews: 7 reviewer tasks; rounds: Correctness B and Quality 2, others 1. Accepted: 2 P2, 9 P3 (2 of them Security notes needing no change). Declined: 1 P2, 1 P3, both agreed on recheck.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: [#812](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/812) merged during CI; no overlap, so no rebase.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 4. STY-272 Bilingual organisation short names and abbreviations

- Type / risk: story, API, migration `0027`, editor and public site; security-relevant (database grants, `SECURITY DEFINER` routines, public contract) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)).
- PR / assessed head / outcome: [#815](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/815) (`+2,213 / -1,169`, 139 files); reviewed `5783a1064`, `ba629b879`; final `1eafb5141` holds four nits; merged as `4b678f072` at `04:16:03Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 58.0 (split unknown); CI wait 10.0; retro 0; total 70.8.
- Reviews: 8 reviewer tasks; rounds: Correctness A, Quality and Bloat 2, others 1. Accepted: 3 P2 (1 in part), 7 P3 (1 in part), 9 nits, 1 optional. Declined: 1 P3.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: rebased over [#814](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/814); one stray empty task from the orchestrator, cancelled without edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 5. CHO-134 Keep tag history in change summaries

- Type / risk: chore, API and migration `0028`; security-relevant (`SECURITY DEFINER` routine, grants, row-level policy) ([record](../../backlog/_archive/chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md)).
- PR / assessed head / outcome: [#816](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/816) (`+547 / -127`, 28 files); reviewed `1bfe4f4ee`; final `1e5187b75` changes docs, docstrings and one test's shape; merged as `5c36a400d` at `04:42:12Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 15.0 (split unknown); CI wait 6.7; retro 0; total 24.5.
- Reviews: 5 reviewer tasks; rounds: 1 each. Accepted: 5 P3, 6 nits. Declined: none.
- Escapes: 0.
- Rework: 1 review-fix commit; 0 fix tasks or pushes after the PR opened.
- Recovery: none needed.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 6. CHO-082 Limit how many entries a list holds

- Type / risk: chore, API and editor; security-relevant (per-tenant resource limits) ([record](../../backlog/_archive/chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md)).
- PR / assessed head / outcome: [#817](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/817) (`+913 / -180`, 64 files); reviewed `e47ffe15c`, `327b0c69f` (whole diff again); final `b3f5d4aea` changes a comment and docs; merged as `3c2fca0fd` at `05:42:17Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 36.9 (split unknown); CI wait 19.1 (both attempts); retro 0; total 58.5.
- Reviews: 7 reviewer tasks; rounds: Correctness B and Quality 2, others 1. Accepted: 3 P2, 19 P3 (2 recorded rather than changed). Declined: 1 P3.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: CI's first attempt failed on [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md), a known flake the change did not touch; one rerun of the job passed. One stray task from the orchestrator, no edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 7. STY-273 Paired Welsh family names and family usage API

- Type / risk: story, API and editor adapter; security-relevant (new gated route) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-273-family-usage-read-and-paired-welsh-family-names-api.md)).
- PR / assessed head / outcome: [#818](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/818) (`+1,297 / -367`, 33 files); reviewed `70ea67e9a`, `e83c27499`, `41dc6e015` (final pass, merged head); merged as `f120be358` at `06:24:26Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 27.7 (split unknown); CI wait 10.3; retro 0; total 40.5.
- Reviews: 8 reviewer tasks; rounds: Correctness B 2 and the final pass, Quality 2, others 1. Accepted: 2 P2, 5 P3, 5 nits (1 left as a testing note). Declined: none.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: none needed.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 8. STY-242 Category create and update API

- Type / risk: story, API; security-relevant (new gated write routes) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-242-tenant-category-create-and-update-api.md)).
- PR / assessed head / outcome: [#819](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/819) (`+1,901 / -169`, 49 files); reviewed `e58441415`, `6e3ba34d0` (Bloat round 2 and final passes); final `1cc10765a` adds one test case; merged as `bd451ee5a` at `07:08:49Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 29.9 (split unknown); CI wait 9.5; retro 0; total 42.5.
- Reviews: 8 reviewer tasks; rounds: Bloat 2; Correctness B and Security 1 and a final pass; others 1. Accepted: 1 P2, 9 P3 (1 in part, 1 raised with the owner), 3 nits. Declined: half of 1 P3; 1 nit left.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: one stray task from the orchestrator, no edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 9. STY-243 Organisation create and update API

- Type / risk: story, API; security-relevant (new gated write routes) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-243-tenant-organisation-create-and-update-api.md)).
- PR / assessed head / outcome: [#820](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/820) (`+3,173 / -314`, 48 files); reviewed `c5d7ce3d1`; final `990d6f069` changes no behaviour and was not read; merged as `ba39e9f84` at `07:52:54Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 29.9 (split unknown); CI wait 9.5; retro 0; total 42.0.
- Reviews: 5 reviewer tasks; rounds: 1 each. Accepted: 7 P3, 8 nits. Declined: none.
- Escapes: 0.
- Rework: 1 review-fix commit; 0 fix tasks or pushes after the PR opened.
- Recovery: one shell command waited 4 min for input and was stopped; one stray task from the orchestrator, no edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 10. STY-244 Retire and reinstate API

- Type / risk: story, API; security-relevant (new gated write routes, concurrency) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-244-tenant-category-and-organisation-retire-reinstate-api.md)).
- PR / assessed head / outcome: [#821](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/821) (`+1,886 / -209`, 45 files); reviewed `1d74057ad`, `6596d6b72`; final `9f36e351f` changes one test and one paragraph; merged as `ff81dad08` at `08:41:01Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 33.6 (split unknown); CI wait 9.8; retro 0; total 46.5.
- Reviews: 8 reviewer tasks; rounds: Correctness B, Quality and Bloat 2, others 1. Accepted: 4 P2 (3 distinct), 10 P3. Declined: 1 P2, agreed on recheck.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: the worktree started from a stale local `origin/main` (`bd451ee5a`, one merge behind); fast-forwarded before delegation. One stray task from the orchestrator, no edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 11. STY-252 Tags read API

- Type / risk: story, API; security-relevant (cross-roadmap tag visibility, tenant isolation) ([record](../../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md)).
- PR / assessed head / outcome: [#822](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/822) (`+467 / -51`, 19 files); reviewed `79bfd3a64`, `db7852211` (merged head); merged as `6b3503c0e` at `09:23:07Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 29.4 (split unknown); CI wait 8.5; retro 0; total 40.5.
- Reviews: 6 reviewer tasks; rounds: Correctness B 2, others 1. Accepted: 1 P2, 7 P3 (6 distinct), 4 nits. Declined: a suggested chore inside one P3.
- Escapes: 0.
- Rework: 1 review-fix commit; 0 fix tasks or pushes after the PR opened.
- Recovery: the same stale local `origin/main`, now two merges behind; fast-forwarded before delegation. One measurement query overran its limit and was ended. [#823](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/823) merged during CI; no overlap in meaning.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 12. CHO-143 One rule for settling API writes

- Type / risk: chore, editor refactor; security-relevant (session expiry and revoked access) ([record](../../backlog/_archive/chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md)).
- PR / assessed head / outcome: [#825](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/825) (`+1,054 / -859`, 57 files); reviewed `b2cc83d90`, `966e6e3a8`, `59d367a96` (final passes); final `ad1fedc43` rewords one comment; merged as `f220326a7` at `10:23:13Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 46.5 (split unknown); CI wait 8.4; retro 0; total 57.9.
- Reviews: 10 reviewer tasks; rounds: Correctness B, Quality and Bloat 2; Correctness A and Security 1 and a final pass. Accepted: 6 P2, 14 P3. Declined: 1 P3, optional hardening not shown to be reachable, handed to the owner.
- Escapes: 0.
- Rework: 3 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: none needed.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 13. STY-078 Side panel for every form

- Type / risk: story, editor UI; no security flag (only a display preference goes) ([record](../../backlog/_archive/EPC-019-edit-panels-that-keep-their-buttons-in-view/STY-078-settle-on-one-way-to-edit-after-the-trial.md)).
- PR / assessed head / outcome: [#826](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/826) (`+937 / -1,411`, 60 files); reviewed `19b93c6a8`, `4c12bfc14`; final `830f06fb5` holds two nits; merged as `07891e17e` at `11:11:42Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security not run; no fix worker.
- Timing: delivery, verification and review 34.9 (split unknown); CI wait 9.0; retro 0; total 46.6.
- Reviews: 7 reviewer tasks; rounds: Correctness A, Quality and Bloat 2, Correctness B 1. Accepted: 4 P2 (3 distinct), 11 P3, 2 nits. Declined: none.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: two accessibility specs timed out locally under load and passed alone and in the full spec; one stray task from the orchestrator, no edits.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 14. STY-248 Families in the side panel, with section tabs

- Type / risk: story, editor UI; no security flag (no session, permission or API change) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md)).
- PR / assessed head / outcome: [#827](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/827) (`+1,525 / -840`, 39 files); reviewed `b98396e49`, `318d58a39` (round 2 and final pass); `e7a57a621` and final `0c3e1e4e2` not read; merged as `428565279` at `12:35:39Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security not run; fix worker Opus 5.6 high.
- Timing: delivery, verification and review 55.2 (split unknown); CI wait 10.5, then 5.7 fix and 8.8 second run with merge; retro 0; total 81.9.
- Reviews: 7 reviewer tasks; rounds: Correctness B and Bloat 2, Correctness A 1 and the final pass, Quality 1. Accepted: 4 P2, 8 P3. Declined: 1 P3.
- Escapes: 1 in CI: `Editor: verify` failed on `src/app/api-mode.test.tsx`, which still expected lists that had moved onto tabs.
- Rework: 2 review-fix commits; 1 fix task and push after the PR opened (test only).
- Recovery: the CI failure was fixed by a fresh task; a timed-out probe's servers were stopped by port. [#828](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/828) merged during CI; no overlap in meaning.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped; the next item ran `src/app/` locally.
- Evidence limits: token, cost and compaction counts unknown.

### 15. STY-274 Welsh family names, usage confirmation and shared controls

- Type / risk: story, editor; security-relevant (session and permission handling in usage reads) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-274-editor-api-welsh-family-names-and-shared-list-controls.md)).
- PR / assessed head / outcome: [#832](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/832) (`+3,507 / -683`, 72 files); reviewed `11f27b832`, `24a69b10e` (round 2 and final passes); `0da2db8a3` and final `89125ec78` not read; merged as `6f6f226b1` at `14:04:21Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; fix worker Opus 5.6 high.
- Timing: delivery, verification and review 66.7 (split unknown); CI wait 3.6 to the failure, then 2.9 fix and 11.3 second run with merge; retro 0; total 87.2.
- Reviews: 10 reviewer tasks; rounds: Correctness B, Quality and Bloat 2; Correctness A and Security 1 and a final pass. Accepted: 6 P2, 22 P3. Declined: none.
- Escapes: 1 in CI: `Repository` failed as new theme colours were missing from `packages/design-tokens/approved.json`.
- Rework: 2 review-fix commits; 1 fix task and push after the PR opened (baseline JSON only).
- Recovery: `0da2db8a3` includes a small runtime fix made after the round cap, held by a new test and checked line by line by the orchestrator. Rebased over [#829](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/829) after round 1. [#830](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/830) and [#831](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/831) merged during CI; no overlap.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped; the lesson went into the next item's brief.
- Evidence limits: token, cost and compaction counts unknown.

### 16. STY-245 Add and change categories

- Type / risk: story, editor; security-relevant (Admin-only writes) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)).
- PR / assessed head / outcome: [#833](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/833) (`+4,119 / -1,143`, 90 files); reviewed `6ce8dbb1a`, `79df78cfa` (round 2 and final pass); `e93e446a7`, `f992eee1e` and final `c61b12d18` not read, no behaviour change; merged as `2147f4125` at `15:27:13Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; fix worker Opus 5.6 high.
- Timing: delivery, verification and review 46.6 (split unknown); CI wait 3.6 to the first failure, 14.3 for fix 1 and run 2, 14.2 for fix 2, run 3 and merge; retro 0; total 81.1.
- Reviews: 9 reviewer tasks; rounds: Correctness B, Quality and Bloat 2, Correctness A 1 and the final pass, Security 1. Accepted: 5 P2 (1 in part), 12 P3; 1 more P2 recorded as a departure (settled design). Declined: 1 P2, 4 P3.
- Escapes: 2 in CI, one after the other: `pnpm repo:duplication` found a new 25-line clone, then `build/react-compiler-coverage.test.ts` failed on parameter defaults.
- Rework: 2 review-fix commits; 2 fix tasks and pushes after the PR opened (no behaviour change).
- Recovery: both CI failures fixed by fresh tasks; rebased over [#824](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/824).
- Human interventions: 0 (one question about the diff's size, no steering).
- Bot status at readiness: absent.
- Retro: skipped; the lesson went into the next item's brief.
- Evidence limits: token, cost and compaction counts unknown; the item report's P3 totals (11 and 5) differ from its own lane entries and the PR, which give the 12 and 4 used here.

### 17. STY-246 Organisation details and add

- Type / risk: story, editor; security-relevant (Admin-only writes) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).
- PR / assessed head / outcome: [#835](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/835) (`+3,048 / -487`, 69 files); reviewed `f22d67aa8`, `f62323a6f`, `d5bcbaab8` (final pass, merged head); merged as `d87d30369` at `16:38:50Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 58.7 (split unknown); CI wait 8.1 with merge; retro 0; total 69.4.
- Reviews: 9 reviewer tasks; rounds: Correctness A 2 and the final pass, Correctness B and Bloat 2, others 1. Accepted: 4 Correctness P2 (3 distinct), 5 groups of Bloat P2 (in part), 10 P3 (1 in part). Declined: parts of the Bloat cuts, where the record requires the tests.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: none needed.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 18. STY-275 Change an organisation

- Type / risk: story, editor; security-relevant (Admin-only writes) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-275-editor-api-organisation-change-with-usage-confirmation.md)).
- PR / assessed head / outcome: [#836](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/836) (`+2,435 / -289`, 47 files); reviewed `a56471a14`, `ab12d836e`, `7eda316bc` (final pass, merged head); merged as `1beced857` at `17:35:16Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 40.7 (split unknown); CI wait 11.1 with merge; retro 0; total 54.2.
- Reviews: 9 reviewer tasks; rounds: Correctness B, Quality and Bloat 2, Correctness A 1 and the final pass, Security 1. Accepted: 3 P2 (1 in part), 10 P3 (1 deferred to `STY-247`). Declined: 1 P2, 4 P3.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: screenshot uploads were added to the PR body rather than replacing their paths, so the body was rewritten.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 19. STY-271 Show and edit retired references

- Type / risk: story, editor; security-relevant (tenant-scoped reads) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-271-editor-api-retired-category-and-organisation-references.md)).
- PR / assessed head / outcome: [#837](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/837) (`+2,335 / -498`, 88 files); reviewed `8bf166c77`, `af30dc1ef`, `f54d93210` (final pass, merged head); merged as `088ca5bb2` at `19:05:23Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 75.9 (split unknown); CI wait 10.5 with merge; retro 0; total 88.6.
- Reviews: 8 reviewer tasks; rounds: Correctness B and Bloat 2, Correctness A 1 and the final pass, others 1. Accepted: 1 P1, 6 P2 (1 in part), 10 P3. Declined: 1 P2, 2 P3.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: a local Google Sheets spec caught a regression from the round 1 fixes, fixed before the PR; three unit tests timed out under load and passed alone.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 20. STY-247 Retire and reinstate categories and organisations

- Type / risk: story, editor; security-relevant (Admin-only writes) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- PR / assessed head / outcome: [#838](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/838) (`+2,990 / -623`, 72 files); reviewed `43ec5e901`, `8d1d861ff`, `905036a7b` (final pass); final `6ebb59639` changes two comments; merged as `311c61f07` at `20:15:38Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Astra high (GitHub Copilot); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 55.2 (split unknown); CI wait 10.4 with merge; retro 0; total 67.2.
- Reviews: 10 reviewer tasks; rounds: Correctness A 2 and the final pass, Correctness B, Quality and Bloat 2, Security 1. Accepted: 1 P1, 9 P2, 12 P3 (1 in part). Declined: 1 P1, 1 P2, 1 P3.
- Escapes: 0.
- Rework: 3 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: a scripted edit in round 1's fixes deleted four accessibility journeys from earlier stories; Quality's round 2 caught it and all four were restored.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 21. STY-276 Guide Admins to a retired match

- Type / risk: story, editor UI and copy; no security flag (no permission, endpoint or control change) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-276-editor-api-guide-admins-to-reinstate-a-retired-match.md)).
- PR / assessed head / outcome: [#839](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/839) (`+858 / -162`, 34 files); reviewed `25f7ff6c4`, `d7fb8d7dd` (round 2 and final pass); final `497d7f6b6` rewraps one comment; merged as `225d7cb75` at `21:15:48Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Gemini Neon xhigh (Antigravity, the owner's substitute); quality Opus 5.6 high; bloat Gemini Neon high; security not run; no fix worker.
- Timing: delivery, verification and review 45.9 (split unknown); CI wait 9.9 with merge; retro 0; total 58.1.
- Reviews: 7 reviewer tasks; rounds: Correctness B and Bloat 2, Correctness A 1 and the final pass, Quality 1. Accepted: 2 P2, 8 P3. Declined: none.
- Escapes: 0.
- Rework: 2 review-fix commits; 0 fix tasks or pushes after the PR opened.
- Recovery: GitHub Copilot refused Astra before the review began (monthly quota used up); the owner's substitute ran both rounds.
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

### 22. STY-253 Suggest organisation-wide tags

- Type / risk: story, editor and Sheets importer; security-relevant (tenant-wide tag reads) ([record](../../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
- PR / assessed head / outcome: [#840](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/840) (`+1,949 / -482`, 49 files); reviewed `615749275`, `a1c9cf664` (Bloat round 2 and final pass, merged head); merged as `45bfe5672` at `22:15:55Z`.
- Models: delivery Opus 5.6 high; correctness Opus 5.6 high and Gemini Neon xhigh (Antigravity, the owner's substitute); quality Opus 5.6 high; bloat Gemini Neon high; security Fable 5.2 high; no fix worker.
- Timing: delivery, verification and review 44.6 (split unknown); CI wait 11.3 with merge; retro 0; total 58.0.
- Reviews: 7 reviewer tasks; rounds: Bloat 2, Correctness A 1 and the final pass, others 1. Accepted: 1 P2, 9 P3 (1 recorded as a known limit). Declined: none.
- Escapes: 0.
- Rework: 1 review-fix commit; 0 fix tasks or pushes after the PR opened.
- Recovery: Astra's quota was still used up, so the substitute ran again; rebased over [#834](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/834).
- Human interventions: 0.
- Bot status at readiness: absent.
- Retro: skipped, no triggers.
- Evidence limits: token, cost and compaction counts unknown.

## Learnings and next evaluation

### How the run went

| Measure                             | This run (22 items) | [Platform CLI, 2026-12-23](2026-12-23-platform-operator-cli.md) (8) | [Drafting and publishing, 2026-12-17](2026-12-17-roadmap-drafting-and-publishing.md) (22) | [User management, 2026-12-12](2026-12-12-tenant-user-management.md) (20) |
| ----------------------------------- | ------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Median item time (min)              | 57.9                | 67.9                                                                | 80.8                                                                                      | 59.9 (from its item totals)                                              |
| Reviewer tasks per item (mean)      | 7.6                 | 14.1                                                                | 8.2                                                                                       | 7.0                                                                      |
| PRs green on the first CI run       | 18 of 22            | 6 of 8                                                              | 18 of 22                                                                                  | 20 of 20                                                                 |
| Items with a CI escape              | 3                   | 1                                                                   | 3                                                                                         | 0                                                                        |
| Interventions to unblock a delivery | 0                   | 0, plus one planned pause for the owner's clearance                 | 0                                                                                         | 0                                                                        |

The runs used different models, review lanes and kinds of work, so these figures describe each run; they do not show what caused a difference.

- What helped or caused avoidable cost:
  - **The slim workflow held up over a long queue (strong evidence that it can, weak on why).** 22 items in 21.5 hours needed no steering; the owner asked two questions along the way (`CHO-080`, `STY-245`) and neither changed the work. Handoffs averaged 1.9 min. The API-led items 1 to 11 had a median of 42.0 min and the editor-led items 12 to 22 a median of 67.2 min.
  - **The two-round review cap came with fewer reviewer tasks (moderate evidence).** The last run recommended a cap; `delegation-slim.md` now has one. The 19 security-relevant items averaged 7.7 reviewer tasks and a median of 57.9 min, against 14.1 and 67.9 last time. No runtime defect was found after a PR opened, though nothing here measures defects found after a merge. The cost is that 16 of 22 PRs merged with at least one commit no reviewer had read. By the reports, only one unread commit changed runtime behaviour: `0da2db8a3` on `STY-274`, which had a test and the orchestrator's line-by-line check. One more, `e7a57a621` on `STY-248`, restored a notice's width limit.
  - **Sizing: both choices worked (moderate evidence).** The five stories split off in [#807](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/807) (`STY-272` to `STY-276`) had a median of 58.1 min. The five items kept whole with an agreed split point (`STY-243`, `STY-244`, `STY-245`, `STY-271`, `CHO-143`) had a median of 57.9 min, and none used it. Size alone did not predict time: `STY-243` added 3,173 lines in 42.0 min, while `STY-271` added 2,335 in 88.6. There is no unsplit version of the split stories to compare with.
  - **Avoidable cost: four CI escapes, none from the E2E suites (strong evidence).** They were one stale unit test (`STY-248`), a missing design-token baseline (`STY-274`), and a duplicate block and a React Compiler failure (`STY-245`). The failed CI runs and the fixes added about 45 min across the three items, beyond the one clean run and merge each needed anyway. Each fix changed a test, a baseline or code structure, not behaviour. Leaving full E2E suites to CI let nothing through. The escapes came from also leaving `pnpm editor:test`, `pnpm repo:test` or `pnpm repo:duplication` to CI. The run's rules asked for the parts of the `pnpm verify:gate` plan that are not full suites. That can be read as leaving out the first two, which are whole test suites. It does not excuse the third, a static check in the same stage as `pnpm knip`, which was run: the delivery picked its checks by hand and missed it.
  - **Adding the missed checks to the briefs was followed by six clean items (moderate evidence).** Items 17 to 22 ran `pnpm repo:duplication` and `build/react-compiler-coverage.test.ts` locally, and all six passed CI first time. That fits the checks helping but does not prove it: no report says either check caught a fault locally.
  - **The same lesson was learnt twice (strong evidence).** The 2026-12-17 run also had escapes from the React Compiler test and the design-token check, and added both to that run's briefs. Its published summary named them too. `docs/operations/validation-slim.md` covers both through `pnpm verify:gate`, but no slim guide names them for a run that leaves full suites to CI, and both came back here. **Recommendation:** give these checks a lasting home, for example a sentence in `docs/operations/validation-slim.md` naming the quick whole-repository checks to run when full suites are left to CI. That is for the owner to decide; this PR changes no guide.
  - **One flake cost one rerun.** [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md) failed CI's first attempt on `CHO-082`. It also failed CI in both earlier runs with a flake. On `STY-276`, a reviewer caught the same kind of fault in new code: judging whether data was fresh by the clock. Counting reads instead fixed it there, and may fix the defect.
  - **A stale local branch named `origin/main` hid the real one (strong evidence).** `STY-244` and `STY-252` both started from old code, as `STY-257` had in the last run. Each orchestrator caught it by checking `refs/remotes/origin/main` and fast-forwarded before delegating, so no work was lost. [#824](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/824) traced the cause to launches that passed `origin/main` as the new branch's name, and corrected the launch settings. No later item reported it. Items 12 to 16 were already clear before it merged. The likely reason is a Git hook that #824 also records, which refuses new local branches named `origin/*`. It was in place before item 12 began, but only on the machine this run used, so another machine would rely on the launch settings alone. This run cannot separate the two.
  - **Small orchestrator slips.** Six items (`STY-272`, `CHO-082`, `STY-242`, `STY-243`, `STY-244`, `STY-078`) started a stray task while the orchestrator worked out the delegation tool's inputs. None made an edit.
- Review lanes, by findings above P3 (an accepted finding is not always a runtime defect):

  | Lane                         | Tasks | Items | P1 / P2 raised | What it added                                                                                                                                          |
  | ---------------------------- | ----- | ----- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Correctness A, Opus 5.6 high | 36    | 22    | 0 / 5          | Few findings; read the final pass on 10 of the 13 items that had one; caught, as Astra did, the empty brackets in `STY-246`                            |
  | Correctness B, Astra high    | 35    | 20    | 1 / 29         | Most of the behaviour defects: lost answers, session expiry, keyboard scrolling, phone overflow                                                        |
  | Correctness B, Neon xhigh    | 3     | 2     | 0 / 1          | The clock comparison in `STY-276`                                                                                                                      |
  | Quality, Opus 5.6 high       | 34    | 22    | 1 / 16         | The four accessibility journeys deleted by mistake in `STY-247`                                                                                        |
  | Bloat, Neon high             | 38    | 22    | 1 / 31         | Repeated tests cut (5 of the P2s are groups of findings on `STY-246`); its one P1 was declined, and some cuts were refused where a record needs a test |
  | Security, Fable 5.2 high     | 22    | 19    | 0 / 0          | 16 P3s; the access and session questions it checked found no serious fault                                                                             |
  - **Astra earned its place (moderate evidence).** It had findings above P3 accepted on 12 of its 20 items, more than any other lane on behaviour. Correctness A shares its model with the delivery agent, which may explain its lower count, but the run cannot test that.
  - **Astra's monthly quota ran out before item 21.** The owner had named a substitute in advance, so `STY-276` and `STY-253` lost no review and needed no question. The cost was independence: Correctness B and Bloat then ran on the same model family, which is also the orchestrator's. Two items are too few to compare the substitute with Astra.
  - **Limits.** Lanes ran on different heads, rated their own findings and sometimes raised the same one, so the counts do not rank them. No cost per lane is known.

- Follow-up work:
  - Before a public launch, a fluent Welsh speaker must review the new machine-assisted Welsh, as [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md) requires. That includes `STY-272`'s four abbreviations: `AaGIC`, `IGDC`, `ICC` and `BIAP`, the last two from weaker sources. [#815](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/815) also flags two existing full names for that review: Performance and Improvement's and the ambulance trust's.
  - When the public site moves to API mode, migrate and deploy the API before building or syncing the site, as [#813](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/813) and [#815](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/815) set out. There is no rollback past migration `0027`, under the owner's waiver before launch. The live site still reads Google Sheets, so nothing is needed now.
  - Existing records this run touches: [DEF-074](../../backlog/_archive/defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md) (the flake), [CHO-141](../../backlog/chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md) (Welsh names that match), [IDA-004](../../ideas/IDA-004-retire-and-reinstate-product-families.md) (retiring families), [IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md) (managing tags, which gained a question from `STY-253`) and [IDA-006](../../ideas/IDA-006-custom-organisation-groups-on-the-public-site.md) (custom organisation groups).
  - [#816](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/816) asks the owner to check one sentence it added to `ADR-015`, which goes slightly beyond what `CHO-134` had settled.
  - `ADR-015`'s binding rules are at their 650-word limit, so the next change to them must trim first.
  - [#819](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/819) asks the owner whether the add form should warn that a category's public key keeps its first English name.
- Next comparison: on the next slim run with full E2E left to CI, check whether naming `pnpm editor:test`, `pnpm repo:test` and `pnpm repo:duplication` in every brief from item 1 lifts first-run CI passes above this run's 18 of 22, and what those checks cost in local time. If Astra is available again, compare its accepted findings above P3 with this run's 12 of 20 items. No policy change is implied.
