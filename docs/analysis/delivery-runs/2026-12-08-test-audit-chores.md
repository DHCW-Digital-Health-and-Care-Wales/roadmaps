# Delivery run: Workspace test-audit chores (13 items)

- Run key: 2026-12-08-test-audit-chores
- Captured at (UTC): 2026-12-08T14:02Z
- Started / stopped (UTC): 2026-12-08T01:46:26Z / 2026-12-08T13:58Z (CHO-093's retro evaluation); this report-only record followed.
- Workflow revision: `main` at `955e5c0b` at run start, moving through 13 primary merges (`53f69e75`, `5ddb5f98`, `ac3f6e37`, `6609ee2e`, `70c455d4`, `23baad3b`, `289df4b4`, `ebf49ad3`, `8ce40df7`, `df136fb9`, `cd7bef2f`, `23becf21`, `7d6b79c9`) and two owner-merged per-item retro PRs during `CHO-085` (`63d4f797` for PR [#513](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/513), updating `ux-prototypes` skill docs and `implement-story/references/validation.md`; `c1741321` for PR [#520](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/520), updating `apps/public-site/AGENTS.md:60`). A third per-item retro PR ([#523](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/523) for `CHO-090`) remains open for owner review at capture.
- Scope and policy: 13 workspace test-audit chores executed sequentially in dependency and slice order: 7 standalone chores ([CHO-081](../../backlog/_archive/chores/CHO-081-non-product-skill-and-local-script-tests-earn-their-keep.md), [CHO-088](../../backlog/_archive/chores/CHO-088-build-and-editor-lint-tests-assert-invariants-without-config-copies-or-duplicate-eslint-boots.md), [CHO-095](../../backlog/_archive/chores/CHO-095-infrastructure-tests-hold-deploy-and-security-invariants-without-failure-matrix-fakes-or-config-copies.md), [CHO-083](../../backlog/_archive/chores/CHO-083-api-seeder-helper-self-tests-and-unit-suites-drop-bloat-and-cartesian-repeats.md), [CHO-084](../../backlog/_archive/chores/CHO-084-api-database-integration-suites-drop-raw-sql-checks-column-copies-and-grant-loops.md), [CHO-089](../../backlog/_archive/chores/CHO-089-api-http-integration-suites-hold-pydantic-edit-rights-and-authz-at-their-lowest-seams.md), [CHO-087](../../backlog/_archive/chores/CHO-087-public-site-tests-drop-duplicate-snapshots-jsdom-axe-and-render-overlaps.md)) followed by all 6 `CHO-014` D15/D16 editor follow-up sub-chores ([CHO-085](../../backlog/_archive/chores/CHO-085-editor-e2e-chrome-dialog-and-geometry-specs-drop-duplication.md), [CHO-090](../../backlog/_archive/chores/CHO-090-editor-e2e-editing-navigation-fake-api-and-full-stack-drop-duplicates-and-dead-code.md), [CHO-091](../../backlog/_archive/chores/CHO-091-editor-e2e-look-accessibility-focus-indicator-and-repeat-loops-run-only-where-needed.md), [CHO-086](../../backlog/_archive/chores/CHO-086-editor-api-adapter-component-and-app-vitest-suites-drop-duplication.md), [CHO-092](../../backlog/_archive/chores/CHO-092-editor-roadmap-detail-page-suites-move-unit-logic-down-and-share-helpers.md), [CHO-093](../../backlog/_archive/chores/CHO-093-editor-list-family-auth-hook-and-test-helper-suites-drop-duplicates-and-fake-self-tests.md)). Each item ran in its own fresh top-level orchestrator session on `gemini-4-neon` at high thought level ("Neon High") as requested, with Claude Opus 5.5 high as delivery, fix-worker and per-item retro agent. Reviews ran in `delegation.md`'s lanes with the owner override using GitHub Copilot `gpt-6.1-sol` high in place of Codex Sol: correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high, quality Sonnet 5.5 high, and security Fable 5.2 high on the 9 security-relevant chores. Merging was authorised for all 13 primary PRs (each babysat to green and squash-merged before starting the next item); per-item retro PRs and this run summary remain open for owner review. Owner-approved verification override: run targeted local tests for changed files/specs plus fast workspace checks (`lint`, `typecheck`, `knip`, `test:docs`, `format:check`) and rely on GitHub CI for the full Playwright E2E run, documented in each PR's Verification section.
- Outcome: completed. All 13 primary PRs merged on their first CI run (14/14 pushes green including `CHO-083`'s owner-requested D4 commit); all 13 chore records and the umbrella [CHO-014](../../backlog/_archive/chores/CHO-014-slim-the-e2e-suite.md) are archived as `Done`. Three per-item retro PRs were raised (PR [#513](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/513) and PR [#520](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/520) already merged by the owner; PR [#523](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/523) remains open for owner review), two per-item retros were evaluated as documented no-ops (`CHO-092`, `CHO-093`), and eight were skipped with no triggers observed. Three new backlog records were raised: [CHO-096](../../backlog/_archive/chores/CHO-096-skill-scripts-drop-interfaces-only-their-deleted-tests-used.md) (`Proposed`), [DEF-061](../../backlog/_archive/defects/DEF-061-the-trivy-scan-s-test-passes-a-scan-step-that-swallows-its-exit-status.md) (`Needs triage`), and [DEF-062](../../backlog/_archive/defects/DEF-062-the-infra-tests-stay-green-without-deploy-devs-provenance-refusal-and-three-other-guards.md) (`Needs triage`, Medium). All 13 orchestration retro checks were skipped (no triggers observed); this summary is published in a report-only PR left open for owner review.
- Coverage: the run progress log, run handoff, delivery/fix/retro and outgoing-orchestrator reports, `session-timeline.mjs` / Claude session JSONL logs, and GitHub PR metadata at capture. Measured Claude usage totalled 663,602,825 tokens across exposed logs (partial coverage: reviewer and retro Claude subagent tokens were not captured for `CHO-081` and `CHO-087`, where only main delivery logs were collected; all 23 GitHub Copilot `gpt-6.1-sol` reviewer passes, all 13 Neon High orchestrator sessions, and USD costs are not exposed by the runtime).

## Items

Times are elapsed minutes from the progress log and session logs; parallel stages inside a delivery may overlap. Active item wall time excludes `CHO-083`'s 47.0 m wait for the owner's D4 decision.

### CHO-081 Non-product skill and local-script tests earn their keep

- Type / risk: chore + refactor (CI/CD and local scripts, tests only); security-relevant (edited `.github/workflows/ci.yml` and slimmed tests covering `session-start.sh` untrusted-checkout boundary, `pr-state.sh` comment sanitisation, and read-only `gh` guard).
- PR / assessed head / outcome: [#512](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/512), head `b0117547` (round 1 `b21ada39`, round 2 `a8ef959c`, post-cap wording/record commit `b0117547`), merged `53f69e75` at 02:23Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 28.4 (reading 2.1, implementation 6.9, verification 4.2, round 1 6.7, fixes 3.5, round 2 2.1, post-cap fixes and PR 2.1); CI wait 6.2; merge 0.1; retro 11.7; item 48.8.
- Reviews: 7 primary tasks across 2 rounds (4 in round 1, 3 re-checks in round 2; Security had P3 only so skipped round 2; zero unread diff parts) plus 3 retro tasks (2 round 1, 1 Opus re-check). Primary accepted: 1 P1 (incidental `ux-prototypes` guide edits caught independently by both Opus and Sol), 1 P2 (verify-gate staged-uncommitted row, Opus), 4 distinct P3 (Opus and Fable), 2 post-cap 🟡, 4 💭; declined: 1 🟡 (out-of-scope dead script interfaces, recorded as [CHO-096](../../backlog/_archive/chores/CHO-096-skill-scripts-drop-interfaces-only-their-deleted-tests-used.md)).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (two schema validation retries on `schedule_task` at pre-flight resolved in seconds and saved to the run handoff; one minor slip in the retro child where a P2 fix sat uncommitted for ~1 m while Sol was running, reverted before Sol reported and disclosed in the retro PR Review record).
- Human interventions: 0.
- Bot status at readiness: completed-current (16 passed, 1 skipped, 0 failed); no review bot comments.
- Retro: PR [#513](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/513) (head `c84d7253`), merged by owner as `63d4f797` at 08:25Z — updated `ux-prototypes` skill guides and `implement-story/references/validation.md:46`.
- Evidence limits: Claude primary delivery log 24,233,735 tokens (246 in / 97,397 out / 277,066 cache write / 23,859,026 cache read), 0 compactions; reviewer subagents, retro child, 3 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-088 Build and editor lint tests assert invariants without config copies or duplicate ESLint boots

- Type / risk: chore + refactor (CI/CD and build lint tests, tests only); security-relevant (rewrote tests guarding Trivy scan gating, CI gate/deploy/ruleset invariants, and `api-types` boundary).
- PR / assessed head / outcome: [#514](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/514), head `c09683cf` (round 1 `b97d8426`, round 2 `bad3bdcc`, post-cap security P3/nits/`DEF-061` commit `c09683cf`), merged `5ddb5f98` at 03:23Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 35.7 (reading 3.5, implementation 2.9, verification 7.8, round 1 4.2, fixes 5.8, round 2 3.6, after-cap fixes and PR 7.6); CI wait 7.7; merge 0.1; retro skipped; item 45.7.
- Reviews: 8 tasks across 2 rounds (4 in round 1, 4 re-checks in round 2; zero unread diff parts). Accepted: 3 distinct P2 (Trivy `if:` narrowing terms caught by Opus, Fable and Sonnet; `changes` `image-deps` output wiring and build guards caught by Sol and Fable), 3 🔴 (fixture pattern spellings, XHR/routes probes, Trivy term set), 2 P3 (Fable: `image-deps` wiring and unconditional `docker build` steps) plus 1 Fable hand-off recorded as [DEF-061](../../backlog/_archive/defects/DEF-061-the-trivy-scan-s-test-passes-a-scan-step-that-swallows-its-exit-status.md), 4 💭; declined: 2 data-only extension/path list rows (Opus concurred).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes checked healthy running child; brief placeholder PR body replaced within 1 m).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed; all guide pointers verified intact).
- Evidence limits: Claude total 28,094,276 tokens (21.11M delivery + 6.98M across 6 Claude reviewers), 0 compactions; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-095 Infrastructure tests hold deploy and security invariants without failure-matrix fakes or config copies

- Type / risk: chore + refactor (Infrastructure and Terraform tests, tests only); security-relevant (rewrote tests guarding IAM/IAP, least privilege, secret redaction, deploy safety, and `DEF-054` infrastructure-held protections).
- PR / assessed head / outcome: [#515](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/515), head `e714d8d9` (round 1 `d1414be1`, round 2 `228b0598`, post-cap test/record fixes `e714d8d9`), merged `ac3f6e37` at 04:13Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 42.9 (reading 4.0, implementation 9.7, verification 2.2, round 1 9.8, fixes 6.4, round 2 5.0, post-cap fixes 2.4, PR 0.6); CI wait 1.5; merge 0.1; retro skipped; item 46.6.
- Reviews: 7 tasks across 2 rounds (4 in round 1, 3 re-checks in round 2; Opus had P3 only so skipped round 2; zero unread diff parts). Accepted: 3 P2 (Sol `gather()` wiring; Fable 2×P2 + hand-offs), 2 🔴 and 4 🟡 (Sonnet), 2 P3 (Opus), 1 💭, plus post-cap multi-page pagination fix and [DEF-062](../../backlog/_archive/defects/DEF-062-the-infra-tests-stay-green-without-deploy-devs-provenance-refusal-and-three-other-guards.md) template/accuracy fixes; declined: 3 literal config-copy checks (accepted by all round-2 lanes).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes; 1 auto-compaction in delivery child with zero rework).
- Human interventions: 0.
- Bot status at readiness: completed-current (9 passed, 8 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude total 46,455,720 tokens (29.85M delivery + 16.61M across 5 Claude reviewers), 1 compaction in delivery; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-083 API seeder, script fake, helper self-tests and unit suites drop bloat and Cartesian repeats

- Type / risk: chore + refactor (API unit, seeder and script tests, tests only); security-relevant (rewrote tests guarding JWT/OIDC token refusals, fail-closed settings, hosted-`dev` mock-OIDC controls, shipped-role permissions, server startup, and non-superuser/hash-only seeder invariants).
- PR / assessed head / outcome: [#516](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/516), initial head `4176de5c` (round 1 `934d6f34`, round 2 `fd0ccbe4`, post-cap fixes `4176de5c`; CI green) -> owner D4 head `5fd1b8cc` (CI green), merged `6609ee2e` at 06:09Z.
- Models: delivery and D4 fix worker Opus 5.5 high; correctness Opus 5.5 high (+ Opus 5.5 high unread closer) and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 49.3 (reading 5.2, implementation 12.7, verification 3.0, round 1 incl. unread closer 10.0, fixes 6.6, round 2 4.2, post-cap fixes 5.1, PR 1.2); initial CI wait 3.8; owner decision wait (D4) 47.0; D4 fix worker 5.6; post-D4 CI wait 4.2; merge 0.1; retro skipped; active item 67.1 (114.1 elapsed including owner wait).
- Reviews: 8 tasks across 2 rounds (5 in round 1 including 1 fresh Opus unread-part closure pass; 3 re-checks in round 2; Fable had P3 only so skipped round 2; zero unread diff parts remaining). Accepted: 3 distinct P2 (token-302 redirect probe, exact shipped-role check, image container-name pinning across Opus/Sol/Fable), 3 🔴 and 4 🟡 (Sonnet: `CHO-071` S2 claim, `require_image` restore, `dev`/`e2e` slot port wiring, record claims), 4 P3, 5 💭; escalated to owner: `wire_contract.py`/`text_bounds.py` vacuous-gate residual -> owner chose Option 1 (D4), adding one red-checked planted-breach probe per helper in `5fd1b8cc`; declined: 2 ruff/dev-fixture checks.
- Escapes: 0; both pushes green on their first CI run, no bot or human defect findings.
- Rework: 0 CI-failure/escape fix pushes; 1 owner-requested D4 fix worker and 1 push (`5fd1b8cc`, later scope decision, not an escape).
- Recovery: none (unread diff slice closed inside round 1; 3 normal fallback wakes; 1 auto-compaction in delivery child with zero rework).
- Human interventions: 0 unplanned (owner reply to the escalated D4 decision is a planned scope decision, not an intervention).
- Bot status at readiness: completed-current on both `4176de5c` and `5fd1b8cc` (10 passed, 7 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean delivery with owner D4 decision landed before merge, no triggers observed).
- Evidence limits: Claude total 126,910,068 tokens (70.47M delivery + 5.32M D4 fix worker + 51.12M across 6 Claude reviewers), 1 compaction in delivery; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-084 API database integration suites drop raw-SQL CHECKs, static column copies and redundant grant loops

- Type / risk: chore + refactor (API database integration suites, tests only); security-relevant (rewrote database security/isolation suites guarding forced RLS, exact role privilege maps, `SECURITY DEFINER` ownership, text-bound catalog checks, runtime `roadmaps_app` refusals, and history immutability).
- PR / assessed head / outcome: [#517](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/517), head `cd15c6f0` (round 1 `889c2ad0`, round 2 `7e2c6f69`, post-cap doc wording `cd15c6f0`), merged `70c455d4` at 06:45Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 27.6 (reading and implementation 9.1, verification 1.8, round 1 5.2, fixes 4.4, round 2 4.4, post-cap triage and PR 2.7); CI wait 2.8; merge 0.1; retro skipped; item 33.6.
- Reviews: 8 tasks across 2 rounds (4 in round 1, 4 re-checks in round 2; zero unread diff parts). Accepted: 1 P2 caught independently by Opus, Sol and Fable (deleting per-statement runtime grant loops left `PUBLIC`/unnamed-role grants unguarded -> added closed allowed-grantee catalog check, red-checked against 20 planted grants locally plus 12 by Fable in round 2), 2 P3 (Opus/Fable: `InsufficientPrivilege` narrowing and PostgreSQL regex timing residual in Delivery), 3 🟡 and 6 💭 (Sonnet, incl. 1 post-cap 🟡 + 2 💭 fixed in `cd15c6f0`); declined: 1 💭 (platform/purge empty-privilege loop).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (1 normal fallback wake; 1 auto-compaction in delivery child with zero rework).
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude total 46,069,563 tokens (32.31M delivery + 13.76M across 6 Claude reviewers), 1 compaction in delivery; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-089 API HTTP integration suites hold Pydantic, edit-rights and authorisation rules at their lowest seams

- Type / risk: chore + refactor (API HTTP integration and unit tests, tests only); security-relevant (rewrote HTTP authorisation, session/OIDC auth, and edit-rights suites guarding fail-closed `CALL_SPECS` registry, read-only `GET` invariant, tenant isolation, and session refusal SQLSTATE/PII-log rules).
- PR / assessed head / outcome: [#518](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/518), head `66c425db` (round 1 `1b243cc3`, round 2 `ecf4fcf6`, post-cap nits `66c425db`), merged `23baad3b` at 07:35Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 42.5 (reading 6.1, implementation 12.4, verification 5.0, round 1 6.1, fixes 4.5, round 2 1.6, post-cap nits and full gate 5.4, PR 0.8); CI wait 1.9; merge 0.2; retro skipped; item 47.8.
- Reviews: 6 tasks across 2 rounds (4 in round 1, 2 re-checks in round 2 for Sol and Sonnet; Opus had P3 only and Fable 0 findings; zero unread diff parts). Accepted: 1 P2 (Sol: same-origin real-cookie `GET /me` check restored), 1 🔴 (Sonnet/Opus/Fable: `StrictBool` `"true"` check restored), 1 🟡, 3 💭 (incl. 2 post-cap nits fixed in `66c425db`), plus Opus hand-off recording the `test_auth.py` non-duplicate departure in Delivery; declined: 2 (per-module `V4` constant; library Pydantic built-in rows).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes; 1 auto-compaction in delivery child with zero rework; minor self-caught slip where an intermediate commit bypassed pre-commit hooks, followed by full `lefthook run pre-commit --all-files` passing on `66c425db`).
- Human interventions: 0.
- Bot status at readiness: completed-current (10 passed, 7 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed; `ADR-017` path update confirmed non-rule-changing by all four lanes).
- Evidence limits: Claude total 102,821,321 tokens (78.82M delivery + 24.00M across 4 Claude reviewers), 1 compaction in delivery; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-087 Public-site tests drop duplicate snapshots, jsdom axe subsets and minor render overlaps

- Type / risk: chore + refactor (Public-site unit and E2E tests, plus `axe-core` devDependency removal and `pnpm-lock.yaml` update); not security-relevant (no production code, new runtime dependency, auth, trust boundary, or governance changes; all three reviewers concurred).
- PR / assessed head / outcome: [#519](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/519), head `234d6cee` (round 1 `c2de2fd9`, round 2 `f4f5d648`, post-cap record wording/counts `234d6cee`), merged `289df4b4` at 08:06Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security not run (not security-relevant).
- Timing: delivery 18.1 (reading 1.8, implementation and verification 8.3, round 1 2.8, fixes 1.7, round 2 1.8, post-cap fix and PR 1.0); CI wait 8.2; merge 0.2; retro 4.7; item 35.0.
- Reviews: 4 primary tasks across 2 rounds (3 in round 1, 1 Sonnet re-check in round 2; Opus and Sol had 0 findings; zero unread diff parts) plus 2 retro tasks (Opus and Sol, both 0 findings). Primary accepted: 1 🔴, 2 🟡, 3 💭 (all Sonnet: Delivery counts, comment accuracy, test renames, incl. 1 post-cap 🟡 + 1 💭 in `234d6cee`); handed off: Opus flagged `apps/public-site/AGENTS.md:60` stale wording -> deferred to retro PR #520; declined: 1 pre-existing ARIA child leniency nit.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (1 normal fallback wake).
- Human interventions: 0.
- Bot status at readiness: completed-current (16 passed, 1 skipped, 0 failed); no review bot comments.
- Retro: PR [#520](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/520) (head `9e8e9d5a`), merged by owner as `c1741321` at 08:54Z — updated `apps/public-site/AGENTS.md:60` wording.
- Evidence limits: Claude primary delivery log 13,186,529 tokens (174 in / 58,455 out / 197,539 cache write / 12,930,361 cache read), 0 compactions; reviewer subagents, retro child, 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-085 Editor E2E chrome, dialog/panel and geometry specs hold only browser-only behaviour

- Type / risk: chore + refactor (Editor Playwright E2E specs and backlog docs, `CHO-014` D15); not security-relevant (no production code, auth, trust boundary, CI/infra, or governance changes).
- PR / assessed head / outcome: [#521](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/521), head `5ecef940` (round 1 `395983cc`, round 2 `44015b24`, post-cap wording/name fix `64eeb537`, cleanly rebased onto `c1741321` with unchanged range-diff), merged `ebf49ad3` at 09:08Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security not run (not security-relevant).
- Timing: delivery 43.5 (reading 3.0, implementation and verification 19.4, round 1 6.0, fixes 7.3, round 2 and post-cap fix 4.9, PR 1.0); CI wait 8.7; merge 0.1; retro skipped; item 57.0.
- Reviews: 6 tasks across 2 rounds (3 in round 1, 3 re-checks in round 2; zero unread diff parts). Accepted: 1 P2 caught independently by all three lanes (opened compact-row 375 px horizontal reflow guard lost), 2 further 🔴 and 4 🟡 (Sonnet: close-in-view, icon names, record claims, Welsh 375 row wrap, duplicate scroll helpers, post-cap D3 claim), 3 P3 (Opus/Sol), 4 💭 (incl. 1 post-cap 🟡 + 2 💭 in `64eeb537`); 0 declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes; clean automatic rebase onto owner-merged retro PRs #513 and #520 with zero conflicts).
- Human interventions: 0 (1 routine user status inquiry about remaining queue size).
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude total 40,364,026 tokens (30.07M delivery + 10.29M across 4 Claude reviewers), 0 compactions; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-090 Editor E2E editing, navigation, list, FakeApi and full-stack specs drop Vitest duplicates and dead code

- Type / risk: chore + refactor (Editor Playwright specs/fixtures and 1 Vitest page test, `CHO-014` D15); security-relevant (trimmed `full-stack/` authorisation and OIDC session persona E2E coverage; Fable confirmed every rule remains held by API integration tests, editor client tests, or kept full-stack runs).
- PR / assessed head / outcome: [#522](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/522), head `0cf19c0e` (round 1 `aa8a10be`, round 2 `2ac1be8a`, post-cap 2-line count docs fix `0cf19c0e`), merged `8ce40df7` at 10:00Z.
- Models: delivery and retro Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high on primary (not run on retro — non-security ESLint rule and doc wording).
- Timing: delivery 38.7 (reading 5.7, implementation 4.9, verification 14.4, round 1 4.8, fixes 5.6, round 2 0.9, PR 1.6); CI wait 7.9; merge 0.2; retro 17.1; item 70.0.
- Reviews: 5 primary tasks across 2 rounds (4 in round 1, 1 Sonnet re-check in round 2; Opus/Sol had P3 only and Fable 0 findings; zero unread diff parts) plus 4 retro tasks (3 round 1, 1 Sonnet re-check). Primary accepted: 3 P3 (Opus modal out-of-reach Vitest assertion added and red-checked, `STY-039` S20 citation; Sol nav pending-mark citation), 2 🟡 and 5 💭 (Sonnet, incl. 1 post-cap count nit in `0cf19c0e`), plus `apps/editor/tests/e2e/AGENTS.md:46` stale `refreshRoadmap` reference deferred to retro PR #523; 0 declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes in primary, 1 in retro).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: PR [#523](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/523) (head `54535791`), **OPEN** for owner review at capture — adds mechanical `sheetsExpect` ESLint block + probes in `apps/editor/build/layering-lint.ts` (blocking `expect` from `./test` across `tests/e2e/fixtures/**`) and drops deleted `refreshRoadmap` from `apps/editor/tests/e2e/AGENTS.md:46`.
- Evidence limits: Claude total 64,594,060 tokens (primary 53.55M: 41.81M delivery + 11.74M across 4 reviewers; retro 11.04M: 8.78M retro child + 2.26M across 3 reviewers), 0 compactions; 2 GitHub Copilot `gpt-6.1-sol` passes, Neon High orchestrator, and USD costs unmeasured.

### CHO-091 Editor E2E look, accessibility, focus-indicator and repeat loops run each state only where it can fail alone

- Type / risk: chore + refactor (9 Editor Playwright specs and 1 red-checked compact-view Vitest test, `CHO-014` D15/D16); not security-relevant (tests and backlog docs only).
- PR / assessed head / outcome: [#524](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/524), head `f70eb3d3` (round 1 `5cbf00c3`, round 2 `f70eb3d3`), merged `df136fb9` at 10:58Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security not run (not security-relevant).
- Timing: delivery 29.1 (reading 8.4, implementation and verification 9.7, round 1 4.4, fixes 4.2, round 2 0.7, PR 0.6); CI wait 5.6; merge 0.2; retro skipped; item 38.0.
- Reviews: 4 tasks across 2 rounds (3 in round 1, 1 Sonnet re-check in round 2; Opus and Sol had 0 findings; zero unread diff parts). Accepted: 5 🟡 and 1 💭 (Sonnet: comment/control-flow/naming cleanups) plus 1 Opus handed-off wording nit — all confirmed fixed in round 2 with 0 new findings; 0 declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (1 normal fallback wake).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed; `apps/editor/tests/e2e/AGENTS.md` already sets one-theme tours).
- Evidence limits: Claude total 28,064,858 tokens (22.10M delivery + 5.97M across 3 Claude reviewers), 0 compactions; 1 GitHub Copilot `gpt-6.1-sol` pass, Neon High orchestrator, and USD costs unmeasured.

### CHO-086 Editor API-adapter, component, domain and app Vitest suites drop duplication and class-string tests

- Type / risk: chore + refactor (16 Editor Vitest suites and `STY-015` D6, `CHO-014` D15); security-relevant (trimmed tests covering sign-in redirect checks, session/comeback/sign-out flows, and tenant path-traversal guards; Fable ran in round 1 and confirmed zero coverage loss).
- PR / assessed head / outcome: [#525](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/525), head `e646d310` (round 1 `6c7fb8f9`, round 2 `a19d5647`, post-cap tests/docs fix `e646d310`), merged `cd7bef2f` at 11:52Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 42.9 (reading 6.7, implementation and verification 11.5, round 1 5.0, fixes 10.7, round 2 1.5, post-cap fixes 6.0, PR 0.6); CI wait 6.4; merge 0.1; retro skipped; item 52.0.
- Reviews: 5 tasks across 2 rounds (4 in round 1, 1 Sonnet re-check in round 2; Opus/Sol had 0 findings and Fable 1 P3 only; zero unread diff parts). Accepted: 1 P3 (Fable: expired-session comeback rows added and red-checked), 1 🔴 reopened once in round 2 (`STY-015` D6 full untested styling clauses per `CHO-014` S5, closed in `e646d310`), 4 🟡 and 5 💭 (Sonnet), 2 Opus wording nits; 0 declined (2 pre-existing out-of-scope Fable observations noted in the PR Review record).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: skipped (clean first-push delivery, no triggers observed).
- Evidence limits: Claude total 40,531,260 tokens (29.58M delivery + 10.95M across 4 Claude reviewers), 0 compactions; 1 GitHub Copilot `gpt-6.1-sol` pass, Neon High orchestrator, and USD costs unmeasured.

### CHO-092 Editor roadmap-detail page suites move hook/component logic down, remove cross-seam duplicates and share setup helpers

- Type / risk: chore + refactor (27 detail-page Vitest suites, 2 new red-checked lowest-seam suites `moved-mark.test.ts` and `field-name.test.tsx`, shared `testing/roadmap-page.ts` helpers, `CHO-014` D15); not security-relevant (UI/hook/component tests, one test helper, and backlog docs only).
- PR / assessed head / outcome: [#526](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/526), head `9873632b` (round 1 `a0676d59`, round 2 `4f7fe7a6`, post-cap tests-only fix `9873632b`), merged `23becf21` at 13:04Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security not run (not security-relevant).
- Timing: delivery 60.3 (reading ~2.0, implementation ~27.0, verification 5.1, round 1 9.4, fixes 7.3, round 2 2.3, post-cap fix, full gate and PR 4.7); CI wait 7.5; merge 0.1; retro evaluation 1.5; item 72.0.
- Reviews: 4 tasks across 2 rounds (3 in round 1, 1 Sonnet re-check in round 2; Opus had 1 P3 only and Sol 0 findings; zero unread diff parts). Accepted: 1 P3 (Opus: record overstated helper sweep), 3 🟡 (Sonnet: `itemOf` pass-through, Welsh short-names holder citation, post-cap `publishing-roadmap` `renderPage` returning `main`), 4 💭; declined: 3 nits (with reasons in PR Review record).
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (4 normal fallback wakes; 1 auto-compaction in delivery child at 12:27Z, 368.2k to 19.1k tokens, 81.2 s, zero rework).
- Human interventions: 0.
- Bot status at readiness: completed-current (11 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: documented no-op — evaluated handoff candidate rule for `testing/roadmap-page.ts` helpers against `docs/operations/authoring-agent-instructions.md` (JSDoc + 26 sibling imports already make the helpers discoverable; helper documentation is excluded from guides; R1/R2 catches are no-op per retro skill).
- Evidence limits: Claude total 52,119,098 tokens (40.21M delivery + 11.91M across 3 Claude reviewers), 1 compaction in delivery; 1 GitHub Copilot `gpt-6.1-sol` pass, Neon High orchestrator, and USD costs unmeasured.

### CHO-093 Editor list, family, auth, hook and test-helper suites drop cross-seam duplicates and fake self-tests

- Type / risk: chore + refactor (16 Editor Vitest suites, deletion of `opening-focus.test.ts` and `fake-auth-client.test.ts`, closure and archiving of umbrella `CHO-014`); security-relevant (edited `apps/editor/src/features/auth/` test suites covering sign-in, account, session warning, and auth client).
- PR / assessed head / outcome: [#527](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/527), head `c6f74529` (round 1 `d298ddfb`, round 2 `7a99ed55`, post-cap docs-only accuracy fixes `c6f74529`), merged `7d6b79c9` at 13:56Z.
- Models: delivery Opus 5.5 high; correctness Opus 5.5 high and GitHub Copilot `gpt-6.1-sol` high; quality Sonnet 5.5 high; security Fable 5.2 high.
- Timing: delivery 39.1 (reading 0.9, implementation 8.8, verification 10.7, round 1 6.5, fixes 3.4, gate rerun 4.5, round 2 2.1, post-cap docs fix and PR 2.4); CI wait 7.2; merge 0.1; retro evaluation 1.0; item 50.0.
- Reviews: 5 tasks across 2 rounds (4 in round 1, 1 Sonnet re-check in round 2; Opus had 1 P3 only, Sol 0 findings, Fable 0 findings + 1 non-security hand-off note; zero unread diff parts). Accepted: 1 P3 (Opus: archived records `CHO-030`, `STY-030`, `DEF-046` citing cut/renamed tests -> added Decisions entries), 2 🔴 (Sonnet: `CHO-014` closing evidence overstated S2/S4/S5/S9 vs `CHO-085` D3 and `CHO-042`, plus post-cap `CHO-085` cosmetic geometry recording note), 2 🟡 (missing `failure-messages` rate-limited row + post-cap `STY-079` D7 file citation), 4 💭 + 1 nit (incl. post-cap `STY-075` D7 citation), plus Fable's no-edits let-go residual recorded in `CHO-093` Delivery; 0 declined.
- Escapes: 0; CI green on the first push, no bot or human findings.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: none (2 normal fallback wakes; 0 compactions).
- Human interventions: 0.
- Bot status at readiness: completed-current (7 passed, 6 skipped, 0 failed); no review bot comments.
- Retro: documented no-op — evaluated handoff candidate rule on requiring `CHO-014` S2/S5 sub-chores to add Decisions entries to every archived story their cuts touch; `CHO-014` is now Done/archived (fails recur and single-epic-rule bars), general record-update rules already live in `docs/AGENTS.md`, and zero guide lines went stale.
- Evidence limits: Claude total 50,158,311 tokens (36.89M delivery + 13.27M across 4 Claude reviewers), 0 compactions; 1 GitHub Copilot `gpt-6.1-sol` pass, Neon High orchestrator, and USD costs unmeasured.

## Learnings and next evaluation

- What helped:
  - **13/13 first-push green CI delivery with zero escapes**: across 13 chores, 86 fresh independent reviewer tasks (77 primary + 9 retro), 14 primary pushes, and 12.2 hours of wall time (median delivery 39.1 m, median CI wait 7.2 m, median active item wall time 48.8 m), every primary PR passed GitHub CI on its first run with **0 escapes, 0 CI-failure fix pushes, 0 stalls, 0 usage-limit fallbacks, and 0 unplanned human interventions**.
  - **Independent multi-lane review caught genuine coverage regressions before push**: test-audit chores carry high risk of silently weakening guards. Reviewers caught real security and behavioural regressions across the run — Trivy `if:` narrowing (`CHO-088`), `gather()` wiring (`CHO-095`), token-302 redirect and shipped-role checks (`CHO-083`), unguarded `PUBLIC`/unnamed-role grants (`CHO-084`), same-origin real-cookie `GET /me` and `StrictBool` (`CHO-089`), opened compact-row 375 px horizontal reflow (`CHO-085`), expired-session comeback rows (`CHO-086`), and overstated `CHO-014` closure evidence (`CHO-093`).
  - **GitHub Copilot `gpt-6.1-sol` (high) across 23 passes**: ran reliably with zero errors, zero usage limits, and zero unread diff parts across 20 primary and 3 retro passes. It caught or independently corroborated high-value P2 findings on 6 items (`CHO-081` P1 guide edit, `CHO-088` `changes` wiring, `CHO-095` `gather()` wiring, `CHO-083` shipped-role and container-name pinning, `CHO-084` `PUBLIC`/unnamed-role grants, `CHO-089` same-origin `GET /me`, `CHO-085` opened compact-row 375 px reflow) while returning cleanly on the later Vitest-heavy chores (`CHO-086`, `CHO-091`–`CHO-093`) where Quality (Sonnet 5.5 high) caught most record/comment/helper issues.
  - **Owner targeted-local-tests override**: relying on GitHub CI for Playwright E2E kept editor chore deliveries to 29–60 m (median ~43 m) while CI still ran the full Playwright E2E suite on every editor PR with zero E2E failures.
  - **Fresh Neon High top-level thread per item + cumulative `brief-common.md` and `run-handoff.md`**: carrying verified ACP parameter shapes eliminated all tool-schema retries after item #1, and carrying per-item test-audit learnings prevented repeat mistakes (zero incidental guide edits after `CHO-081`, consistent red-checking of moved assertions, honest departures when audit Measurement claims proved non-duplicate).
- What caused avoidable cost:
  - **Record and Delivery claim drift in Round 1/2**: the single most common review finding across the second half of the queue (`CHO-083`–`CHO-093`) was Delivery tables, line counts, or "held by" citations overstating what the diff actually changed or citing a holder that missed a view/starting state. Verifying every count, citation, and `CHO-014` S5 clause list immediately before Round 1 avoided extra rounds where followed.
  - **Audit Measurement estimate vs case-by-case reality**: across nearly every chore, careful per-test verification kept non-duplicate or unique-wiring tests that the static audit estimated as removable, resulting in smaller line cuts than estimated — expected under `CHO-014` D12/S4, and essential for zero coverage loss.
  - **Partial usage telemetry**: Claude session logs exposed 663.60M tokens across the captured runs (with 5 clean auto-compactions across `CHO-095`, `CHO-083`, `CHO-084`, `CHO-089`, `CHO-092`), but USD costs, GitHub Copilot `gpt-6.1-sol` passes (23), Neon High orchestrator sessions (13), and `CHO-081`/`CHO-087` reviewer/retro subagent logs were not exposed uniformly.
- Orchestration retro: skipped across all 13 orchestrator sessions (0 orchestration triggers observed; per-item guide and lint improvements were already delivered through PRs [#513](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/513), [#520](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/520), and [#523](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/523)). This record is published in a report-only PR left open for owner review.
- Follow-up work and open owner items:
  - [PR #523](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/523) (`CHO-090` per-item retro: `sheetsExpect` ESLint rule + `apps/editor/tests/e2e/AGENTS.md:46`) — open for owner review.
  - [CHO-096](../../backlog/_archive/chores/CHO-096-skill-scripts-drop-interfaces-only-their-deleted-tests-used.md) (_Skill scripts drop the interfaces only their deleted tests used_, `Proposed`) — raised during `CHO-081`.
  - [DEF-061](../../backlog/_archive/defects/DEF-061-the-trivy-scan-s-test-passes-a-scan-step-that-swallows-its-exit-status.md) (_The Trivy scan's test passes a scan step that swallows its exit status_, `Needs triage`) — raised during `CHO-088` (owner triage: defect vs hardening chore).
  - [DEF-062](../../backlog/_archive/defects/DEF-062-the-infra-tests-stay-green-without-deploy-devs-provenance-refusal-and-three-other-guards.md) (_The infra tests stay green without deploy-dev's provenance refusal and three other guards_, `Needs triage`, Medium) — raised during `CHO-095`.
  - [CHO-022](../../backlog/chores/CHO-022-the-prototype-stylesheet-draws-todays-shell.md) S1 — non-blocking owner preference noted as agent D1 during `CHO-081` (for `CHO-022` grilling).
  - [CHO-089](../../backlog/_archive/chores/CHO-089-api-http-integration-suites-hold-pydantic-edit-rights-and-authz-at-their-lowest-seams.md) `test_auth.py` departure — non-blocking documented departure keeping two non-duplicate blocks (`L629–666`, `L1272–1326`) to preserve S4 coverage.
- Next comparison: on the next multi-item feature slice (production code + migrations/UI rather than test-only refactors), compare GitHub Copilot `gpt-6.1-sol` vs Claude Opus 5.5 finding rates on production logic defects (23 passes on this run + 6 on the [2026-12-06 run](2026-12-06-publications-on-api.md) now give 29 clean Copilot passes with 0 provider failures), and compare CI Editor E2E wall times on `main` post-`CHO-014` closure against the `9ee767b` baseline (10 m 20 s).
