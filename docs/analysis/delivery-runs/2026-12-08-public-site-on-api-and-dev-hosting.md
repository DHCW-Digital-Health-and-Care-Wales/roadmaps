# Delivery run: Public site on the API and `dev` public hosting

- Run key: `2026-12-08-public-site-on-api-and-dev-hosting`
- Captured at (UTC): `2026-12-09T09:24:00Z`
- Started / stopped (UTC): `2026-12-08T14:25:00Z` / `2026-12-09T09:21:30Z` (~18h56m total elapsed including overnight owner pause before `STY-159` live `dev` rollout; ~9h35m active delivery, review, CI, live apply and per-item retro time)
- Workflow revision: `637a6024e2e397aa5d6fb6ea396a4f4a1beecbb9` (no workflow-instruction edits merged mid-run; per-item retro PRs #531, #542 and #544 left open per owner policy)
- Scope and policy: 8 queued items — the 7 stories of the `public-site-on-api-and-dev-hosting` slice (`STY-157`, `STY-160`, `STY-162`, `STY-161`, `STY-158`, `STY-163`, `STY-159`) plus owner-added standalone defect `DEF-062` inserted before `STY-162` (`DEF-058` excluded as already delivered separately). Merging authorized for all delivery PRs (babysit to green and squash-merge before dependants start); all retro PRs and this run-summary PR left open for the owner. Owner model overrides: orchestrator sessions on Gemini 4 Neon High; all 8 delivery agents on Claude Opus 5.5 High; Correctness reviewer B swapped from Codex Sol 6.1 to GitHub Copilot GPT-6.1 Sol High (Correctness A Claude Opus 5.5 High, Quality Claude Sonnet 5.5 High, Security Claude Fable 5.2 High). Per owner Docker/E2E policy, full E2E and `pnpm image:verify` were left to CI (host runs Rootless Docker without host networking), while fast area gates and `verify-image.sh` / `verify-dev-stack.sh` ran locally.
- Outcome: **completed** — all 8 queued items delivered, verified and squash-merged to `main` (ending at `a60ded56`), including live `dev` operator bootstrap applies, multi-service `policy-check` and `deploy-dev` IAP verification, `roadmaps-public` calibration, and archiving of `STY-159` and the completed `public-site-on-api-and-dev-hosting` slice. Three per-item retro PRs (#531, #542, #544) remain open for the owner; orchestration retro is a no-op (published via this report-only PR).
- Coverage: Consolidated from the run's progress log, per-item delivery/retro reports, per-item orchestrator reports, and live GitHub PR/CI state at capture time. Token usage and cost are `unknown` across all orchestrator, delivery, retro and reviewer sessions (not exposed by the runtime's delegation or session tools). `STY-159` intermediate stage splits after round 1 start are approximate from commit timestamps because the delivery child omitted times on later log lines.

## Items

### STY-157: Public-read database role, restrictive RLS and `categories` key/position

- Type / risk: Story (`Feature + Docs`, `API + Docs`, `EPC-028`); security-relevant (new DB caller role `roadmaps_site_reader`, restrictive RLS, exact-slug tenant isolation, `identity-threat-model.md`).
- PR / assessed head / outcome:
  - Primary: [PR #529](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/529), head `9bfb4782`, **merged** (`7e32b465`, `2026-12-08T15:37:56Z`).
  - Retro: [PR #531](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/531), head `0d502b45`, **left open** per owner policy.
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; delivery reviews Correctness A Claude Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Claude Sonnet 5.5 High, Security Claude Fable 5.2 High; retro agent Claude Sonnet 5.5 High; retro reviews Opus 5.5 High, GPT-6.1 Sol High, Fable 5.2 High.
- Timing: Delivery ~64.4m (reading 1.4m, implementation 15.8m, verification 10.8m, R1 reviews 4.5m, R1 fixes + rebase + gate 21.5m, R2 reviews 2.7m, post-cap fixes 1.7m, PR open <1m); CI wait ~6.4m (green on first push); retro ~22.6m; total ~95.3m.
- Reviews:
  - Primary PR #529: 6 distinct reviewer tasks across 2 rounds (R1: 4 lanes on `6da49534`; R2: Quality re-check + Correctness B final fresh pass on `7dc87363`). Accepted/fixed: 1 Quality 🔴, 6 Quality 🟡, 4 Quality 💭, 1 Security P3 + 2 hand-offs. Declined: 2 (`apps/api/AGENTS.md` deferred to retro; hard-coded role name required for ruff S608). Unread: none.
  - Retro PR #531: 6 distinct reviewer tasks across 2 rounds (3 lanes × 2). Accepted/fixed: R1 3 P2 + 6 P3 + hand-offs; R2 after-cap 1 P2 + 2 P3 + wording. Declined: 2. Unread: none.
- Escapes: 0 (CI/CD and CodeQL green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations. Two clean rebases onto advancing `main` during delivery; 1 delivery-session context compaction observed.
- Human interventions: 0 unblocking interventions (owner answered Rootless Docker question, set CI E2E policy + `CHO-097`, and added `DEF-062` to the queue).
- Bot status at readiness: `absent`.
- Retro: [PR #531](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/531) (left open; updates `apps/api/AGENTS.md` serving roles, files `CHO-097` `Proposed` and `DEF-063` `Needs triage`, updates `CHO-071` D4; note: needs rebase on `docs/backlog/README.md` after subsequent merges).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-160: Canonical public-site data model, independent bilingual details outlines and OGL v3.0 attribution

- Type / risk: Story (`Refactor + Feature + Copy`, `Infrastructure + Features/UI + i18n (en + cy) + E2E`, `EPC-028`); security-relevant (build-time untrusted snapshot/sheet parsing at the trust boundary, pinned National Archives OGL v3.0 URLs).
- PR / assessed head / outcome:
  - Primary: [PR #536](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/536), head `67bf5d88`, **merged** (`3f1ba6df`, `2026-12-08T17:14:10Z`).
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; reviews Correctness A Claude Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Claude Sonnet 5.5 High, Security Claude Fable 5.2 High.
- Timing: Delivery ~62.0m (reading 1.7m, before screenshots 0.9m, implementation 19.2m, verification 10.7m, R1 reviews 9.0m, R1 fixes + rebase 5.8m, R2 reviews 4.9m, after screenshots + PR open 3.3m); CI wait ~5.0m (15 pass, 2 skipped on first push); total ~71m.
- Reviews: 7 distinct reviewer tasks across 2 rounds (R1: 4 lanes on `82ba2733`; R2: Correctness B re-check + Quality re-check + Correctness B final fresh pass on `f51136f6`; post-cap docs commit `67bf5d88`). Accepted/fixed: 1 Quality 🔴, 2 Correctness B P2, 1 Quality P2, 4 Quality 🟡, 2 Correctness A P3 + 1 nit, Security hand-offs. Deferred after cap: 1 reopened Correctness B P2 (no current Sheets trigger; recorded in `STY-158` D5). Declined: 2. Unread: none.
- Escapes: 0 (CI/CD and CodeQL green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations. Two clean rebases onto advancing `main` during delivery; 1 delivery-session context compaction observed.
- Human interventions: 0 unblocking interventions (1 non-blocking owner question surfaced on Welsh `shortName` in the API, recorded in `EPC-028` and `STY-158` D5).
- Bot status at readiness: `absent`.
- Retro: skipped (`Retro: skipped (clean first-push delivery, no triggers observed)`).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### DEF-062: The infra tests stay green without deploy-dev's provenance refusal and three other guards

- Type / risk: Defect (`Infrastructure`, Medium severity, standalone); security-relevant (guards `deploy_dev.py` provenance refusal & entry-point wiring, `policy_check.py` watched IAM permissions & query-stripping logs, `test_commit_guard.py` Git env isolation).
- PR / assessed head / outcome:
  - Primary: [PR #537](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/537), head `0060db5e`, **merged** (`dca67a3d`, `2026-12-08T17:43:20Z`).
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High (per owner extension); reviews Correctness A Claude Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Claude Sonnet 5.5 High, Security Claude Fable 5.2 High.
- Timing: Delivery ~23.5m (reading 1.2m, implementation 2.3m, verification 2.0m, R1 reviews 6.6m, R1 fixes 3.6m, R2 reviews 3.5m, post-cap record fix + PR open 2.2m); CI wait ~0.7m (9 pass, 8 skipped on first push); total ~27m.
- Reviews: 6 distinct reviewer tasks across 2 rounds (R1: 4 lanes on `7e3a6221`; R2: Quality re-check + Security re-check on `b7903af5`; post-cap Markdown commit `0060db5e`). Accepted/fixed: 1 Security P2, 1 Quality 🟡, 4 Quality 💭, plus R2 `DEF-064` accuracy fixes (Quality 🔴/🟡, Security P3). Declined: 2. Unread: none.
- Escapes: 0 (CI/CD and CodeQL green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations, 0 rebases.
- Human interventions: 0 unblocking interventions.
- Bot status at readiness: `absent`.
- Retro: skipped (`Retro: skipped (clean first-push delivery, no triggers observed)`).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-162: Bootstrap GCS-pinned `policy-check`, multi-level IAP guard and audit alert

- Type / risk: Story (`Feature + Docs`, `Infrastructure + CI/CD + Docs`, `EPC-023`); security-relevant (bootstrap GCS integrity boundary with inline `filesha256`, exact-object IAM conditions, multi-service `policy_check.py`, `dev-runtime` zero-extra-grants assertion, 4-level IAP `allow_http_options` guard + `getSettings` permissions, `iap.googleapis.com` `DATA_WRITE` audit config, 7th `UpdateIapSettings` guard alert, live `dev` bootstrap apply).
- PR / assessed head / outcome:
  - Primary (code, Terraform, tests, runbook): [PR #538](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/538), head `bdc3a3d4`, **merged** (`64a879f3`, `2026-12-08T19:44Z`).
  - Completion & archive (post live `dev` apply & verification): [PR #539](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/539), head `146abd66`, **merged** (`1bffef50`, `2026-12-08T20:28Z`).
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; consultation (`consult-opus` on `getSettings` `TESTING` support) Claude Opus 5.5 High; PR #538 reviews Correctness A Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Sonnet 5.5 High, Security Fable 5.2 High; PR #539 reviews Opus 5.5 High, GPT-6.1 Sol High, Fable 5.2 High.
- Timing: PR #538 delivery ~43.6m + CI wait ~1.1m (9 pass, 8 skipped on first push); planned owner governance pause ~72m (D5 & live apply); live `dev` pre-apply checks, consultation & apply ~17m; PR #539 completion/archive ~26m (including owner D6 confirmation & CI wait ~2.5m, 9 pass, 8 skipped on first push); total ~163m wall time (~75m active).
- Reviews:
  - PR #538: 10 distinct reviewer tasks across 2 rounds (R1: 4 lanes on `56e631d8`; R2: 4 re-checks + Correctness B & Security final fresh passes on `4becf8fc`; post-cap docs commit `bdc3a3d4`). Accepted/fixed: 1 P1 caught independently by A, B and Security (Google provider 8.12.0 drops `allow_http_options = false` → D5 `terraform_data` + `gcloud iap settings set`), 1 Correctness B P2, 4 Quality 🔴 / 4 Quality 🟡 / 7 Quality 💭 + 2 hand-offs, 2 Security P3, plus post-cap docs fixes. Declined: 0. Unread: none.
  - PR #539: 4 distinct reviewer tasks across 2 rounds (R1: 3 lanes on `bdf82cff`; R2: Security re-check on `c72cd829`; post-cap docs tidy `146abd66`). Accepted/fixed: 1 Security P2 (`roles/iap.viewer` comparison), 1 Security P3, 2 Correctness A P3 + hand-offs. Declined: 0. Unread: none.
- Escapes: 0 on both PR #538 and PR #539.
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations, 0 rebases.
- Human interventions: 0 unplanned unblocking interventions (planned owner governance decisions on D5, live apply authorization, D6 `TESTING` support on `dev`, and `roles/iap.viewer` confirmation).
- Bot status at readiness: `absent` on both PRs.
- Retro: skipped (`Retro: skipped (clean first-push delivery on PR #538 and PR #539, no triggers observed)`).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-161: Bulk public read endpoint, public headers, split OpenAPI and local public startup

- Type / risk: Story (`Feature + Docs`, `API + Docs`, `EPC-028`); security-relevant (unauthenticated bulk public endpoint `GET /api/v1/public/{tenantSlug}/roadmaps`, `PUBLIC_READ_ROUTES` allow-list in `verify_app_routes`, `ACAO: *` & public caching/headers boundary, `REPEATABLE READ READ ONLY` over `roadmaps_site_reader`, zero internal UUIDv7s).
- PR / assessed head / outcome:
  - Primary: [PR #541](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/541), head `07f1fdd7`, **merged** (`60940b9f`, `2026-12-08T21:44:29Z`).
  - Retro: [PR #542](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/542), head `82c586c4`, **left open** per owner policy.
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; delivery reviews Correctness A Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Sonnet 5.5 High, Security Fable 5.2 High; retro agent Claude Sonnet 5.5 High; retro reviews Opus 5.5 High, GPT-6.1 Sol High, Fable 5.2 High, Sonnet 5.5 High.
- Timing: Delivery ~66.8m (reading 3.7m, implementation 27.4m, verification 6.4m, record/commit/rebase 5.1m, R1 reviews 6.0m, R1 fixes 7.5m, R2 & final fresh passes 6.4m, post-cap doc fixes & PR open 2.9m); CI wait ~4.6m (16 pass, 1 skipped on first push); retro ~16.0m; total ~90m.
- Reviews:
  - Primary PR #541: 7 distinct reviewer tasks across 2 rounds (R1: 4 lanes on `720e7a44`; R2/final: Quality re-check + Correctness B & Security final fresh passes on `cf93c8ef`; post-cap docs commit `07f1fdd7`). Accepted/fixed: R1 1 Correctness A P3 (`redirect_slashes=False` in public mode), 2 Quality 🔴, 4 Quality 🟡, 2 Quality 💭; R2/final 1 Security P2 (docstring wording), 1 Quality 🔴, 1 Quality 🟡, 1 Security P3. Declined: 6 (stale `apps/api/AGENTS.md` deferred to `CHO-098` and resolved in retro PR #542; 2 nits + 3 notes). Unread: none.
  - Retro PR #542: 5 distinct reviewer tasks across 2 rounds (R1: 3 lanes on `b8452f96` + Quality on `82f89587`; R2: Quality re-check on `82c586c4`). Accepted/fixed: 2 handed-off stale statements, 1 Quality 🟡, 1 Quality 💭. Declined: 1. Unread: none.
- Escapes: 0 (16 CI/CD & CodeQL checks green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations. One clean rebase onto `d325170d` before Round 1.
- Human interventions: 0.
- Bot status at readiness: `absent`.
- Retro: [PR #542](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/542) (left open; updates `apps/api/AGENTS.md`, `delegation.md`, `policies.py` docstring, TM-39, and archives `CHO-098`).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-158: Optional build-time API data source for the public site alongside Google Sheets

- Type / risk: Story (`Feature + CI/CD + Docs`, `Infrastructure + CI/CD + E2E + Docs`, `EPC-028`); security-relevant (untrusted network fetch with strict bare HTTPS / IP-literal loopback origin guard, slug guard, `redirect: "error"`, `credentials: "omit"`, 15 s timeout, streamed 10 MiB cap, `zod/mini` parsing, `lang="en"` DOM output, CI workflow & classifier edits).
- PR / assessed head / outcome:
  - Primary: [PR #543](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/543), head `52cba198`, **merged** (`cdfa5b6d`, `2026-12-08T23:29:06Z`).
  - Retro: [PR #544](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/544), head `27fe23e9`, **left open** per owner policy.
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; delivery reviews Correctness A Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Sonnet 5.5 High, Security Fable 5.2 High; retro agent Claude Opus 5.5 High; retro reviews Opus 5.5 High, GPT-6.1 Sol High, Sonnet 5.5 High.
- Timing: Delivery ~75.0m (reading 1.3m, before screenshots 0.6m, implementation & verification 26.7m, R1 reviews 5.6m, R1 fixes 13.7m, R2 reviews 5.9m, R2 fixes 4.1m, final fresh passes 9.7m, final docs fix & PR open 3.1m); CI wait ~7.6m (17 pass, 1 skipped on first push); retro ~14.9m; total ~99m.
- Reviews:
  - Primary PR #543: 10 distinct reviewer tasks across 3 stages (R1: 4 lanes on `23eebbc1`; R2: 4 re-checks on `4c45b179`; final fresh passes: Correctness B + Security on `384199a5`; post-cap docs commit `52cba198`). Accepted/fixed: 2 Correctness A P1 (filtered deploy install broken by static `@roadmaps/api-types` import, then by `tsc -b` `tsconfig.node.json` → dynamic import, `tsc -b tsconfig.app.json` & `scripts/ci/deploy-install-check.sh`), 1 Correctness A P3, 2 Correctness B P2, 1 Security P2, 4 Security P3, 3 Quality 🔴, 7 Quality 🟡, 2 Quality 💭. Declined/filed: 2 Security hand-offs filed as `DEF-065` & `DEF-066`; 2 R2 notes left as is. Unread: none.
  - Retro PR #544: 4 distinct reviewer tasks across 2 rounds (R1: 3 lanes on `393205a2`; R2: Quality re-check on `ba9e7ef5`, rebased cleanly to `27fe23e9`). Accepted/fixed: 2 Correctness A P3 + 1 nit, 3 Quality 🟡, 4 Quality 💭. Declined: 1. Unread: none.
- Escapes: 0 (17 CI/CD & CodeQL checks green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations. Clean rebase of retro PR #544 onto `17f45a85`.
- Human interventions: 0.
- Bot status at readiness: `absent`.
- Retro: [PR #544](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/544) (left open; updates `validation.md`, `apps/public-site/AGENTS.md`, `copywriter/SKILL.md`, `README.md`, and files `CHO-099` `Proposed`; note: one-line conflict with PR #542 in `docs/backlog/README.md`'s chores table whichever merges second).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-163: Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof

- Type / risk: Story (`Feature`, `API + CI/CD`, `EPC-023`); security-relevant (`dev_ingress` trust boundary stripping IAP identity headers and all `Cookie` headers via `NO_COOKIES`, returning `404` on `/__dev-oidc/*`, `/_test/*`, and literal/percent-encoded dot segments in both modes; `dev-seed` stripping `ROADMAPS_ADMIN_DATABASE_URL`, never importing `tools.mock_oidc`, serving minimal stdlib `/health`).
- PR / assessed head / outcome:
  - Primary: [PR #545](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/545), head `52253369`, **merged** (`b84334e7`, `2026-12-09T00:43Z`).
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; reviews Correctness A Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Sonnet 5.5 High, Security Fable 5.2 High.
- Timing: Delivery ~47m (reading 2m, implementation 5m, verification 11m, R1 reviews 6m, R1 fixes 8m, R2 re-checks + final fresh passes 7m, post-cap fixes 6m, PR open 1m); CI wait ~5m (17 pass, 1 skipped on first push); total ~54m.
- Reviews: 8 distinct reviewer tasks across 2 rounds + final fresh passes (R1: 4 lanes on `30cb4152`; R2: Correctness B + Quality re-checks and Correctness B + Security final fresh passes on `b0123c3f`; post-cap commit `52253369`). Accepted/fixed: 1 Correctness B P2 (literal dot-segment bypass `/x/../_test/reset` in both modes), 1 Correctness A P3 / Quality 🟡, 3 Security P3 (incl. percent-encoded dot segments), 1 Quality 🔴, 2 Quality 🟡, 8 Quality 💭, 2 minor doc hand-offs. Declined: 2 (documented in PR #545). Unread: none.
- Escapes: 0 (17 CI/CD & CodeQL checks green on first push; 0 bot/human comments).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations, 0 rebases.
- Human interventions: 0.
- Bot status at readiness: `absent`.
- Retro: skipped (`Retro: skipped (clean first-push delivery, no triggers observed)`).
- Evidence limits: Token usage and cost `unknown` across all sessions.

### STY-159: Scale-to-zero `dev` public-read service (`roadmaps-public`)

- Type / risk: Story (`Feature + Docs`, `Infrastructure + CI/CD + Docs`, `EPC-023`); security-relevant (second IAP-gated `0..1` Cloud Run service sharing `dev-runtime` SA, authoritative IAM/IAP bindings, per-service `containers/<service>.json`, live two-service `policy-check` declaration `["roadmaps", "roadmaps-public"]`, multi-service SLSA-verified `deploy-dev` & IAP smoke checks, live `dev` operator rollout & calibration, `identity-threat-model.md` TM-05).
- PR / assessed head / outcome:
  - Primary (code, Terraform, tests, runbook): [PR #546](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/546), head `ddc5c6f6`, **merged** (`7b96d944`, `2026-12-09T01:53:13Z`).
  - Pre-existing CI flake defect filing (`DEF-067` `Needs triage`, also supplying clean post-bootstrap `main` push): [PR #547](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/547), head `e6acd3f1`, **merged** (`1391ebe2`, `2026-12-09T09:01:23Z`).
  - Completion & archive (live rollout, calibration, `STY-159` + slice archive): [PR #548](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/548), head `dae56860`, **merged** (`a60ded56`, `2026-12-09T09:21:15Z`).
- Models: Orchestrator Gemini 4 Neon High; delivery Claude Opus 5.5 High; PR #546 reviews Correctness A Opus 5.5 High, Correctness B GitHub Copilot GPT-6.1 Sol High, Quality Sonnet 5.5 High, Security Fable 5.2 High; PR #547 reviews Opus 5.5 High, GPT-6.1 Sol High; PR #548 reviews Opus 5.5 High, GPT-6.1 Sol High, Fable 5.2 High.
- Timing: PR #546 delivery ~53.8m (reading 2.9m, implementation 10.6m, verification 4.6m, R1 reviews ~6m, R1 fixes ~12m, R2 re-checks + final fresh passes ~5m, R2 fixes ~6m, final-pass re-checks ~3m, post-cap docs + PR ~2m); PR #546 CI wait ~11.2m (1 diagnosed rerun of pre-existing `API: verify` flake, then 17 pass + 1 skipped); overnight owner pause before live rollout (~6h52m); live `dev` bootstrap apply + `DEF-067` PR #547 + `deploy-dev` verification + calibration + PR #548 completion/archive ~34m (PR #547 CI wait ~3m; PR #548 CI wait ~3.5m); total active time ~102m.
- Reviews:
  - PR #546: 11 distinct reviewer tasks across 3 stages (R1: 4 lanes on `f9a8ebb2`; R2: 3 re-checks + Correctness B & Security final fresh passes on `2d88abb9`; final-pass re-checks: Correctness B & Security on `f500ae13`; post-cap docs commit `ddc5c6f6`). Accepted/fixed: R1 3 Correctness A P3, 2 Correctness B P2, 2 Quality 🔴 / 5 Quality 🟡 / 3 Quality 💭, 1 Security P2 + 1 P3 + 3 hand-offs; R2 4 Correctness B P2 (re-check + final fresh pass: exit paths skipping pending checks, refusal ordering, supersession scoping), 1 Security P2 + 2 Security P3 + hand-off, 3 Quality 🟡 / 3 Quality 💭 + hand-off; final-pass re-checks clean (0 findings). Declined: 5 (4 post-cap fail-closed notes + 1 R1 helper). Unread: none.
  - PR #547 (`DEF-067`): 2 distinct reviewer tasks (Correctness A 3 P3 fixed on `e6acd3f1`, Correctness B 0 findings). Unread: none.
  - PR #548 (completion/archive): 3 distinct reviewer tasks (Correctness A, Correctness B, Security: 0 P0–P3 findings; handed-off wording/citation tidies applied on `dae56860`). Unread: none.
- Escapes: 0 across PR #546, PR #547 and PR #548 (PR #546 attempt-1 `API: verify` failure was a pre-existing GC flake in `apps/api/tests/test_tracing.py` with zero `apps/api/` files touched; passed on rerun and filed as `DEF-067`).
- Rework: 0 fix workers, 0 fix pushes.
- Recovery: 0 stalls, 0 usage limits, 0 cancellations, 0 rebases. One diagnosed CI rerun (`ci_rerun`) on PR #546 for the pre-existing `API: verify` flake.
- Human interventions: 0 unplanned unblocking interventions (owner authorized live `dev` rollout and re-authenticated the revoked operator `gcloud` session for `infra/bootstrap/` apply).
- Bot status at readiness: `absent` across PR #546, PR #547 and PR #548.
- Retro: no-op (attempt-1 pre-existing CI flake already filed as `DEF-067` in PR #547; `deploy_dev.py` exit paths caught inside delivery's own review rounds with 0 escapes; one-off log-timestamp omission warrants no guide edit).
- Evidence limits: Token usage and cost `unknown` across all sessions; PR #546 intermediate stage splits after R1 start approximate from commit timestamps.

## Learnings and next evaluation

- What helped or caused avoidable cost:
  - **Zero escapes and zero fix pushes across all 8 primary items (11 merged PRs total)**: the 4-lane security-relevant review design (Correctness A Opus 5.5 High + Correctness B GitHub Copilot GPT-6.1 Sol High + Quality Sonnet 5.5 High + Security Fable 5.2 High) caught real high-impact issues before PR open — notably the Terraform Google provider 8.12.0 `google_iap_settings` `IsEmptyValue` bug in `STY-162` (independently caught by A, B and Security), the filtered deploy-install breaks in `STY-158` (2 P1s caught by Correctness A), the `dev_ingress` dot-segment normalisation bypass in `STY-163` (P2 caught by Correctness B, encoded variant by Security), and the multi-service `deploy_dev.py` unchecked-exit paths in `STY-159` (caught across R1/R2 by Correctness B and Security).
  - **GitHub Copilot GPT-6.1 Sol High swap for Correctness B**: ran cleanly across every single PR in this run (0 provider failures, 0 usage limits, multiple unique P2 catches including `STY-160` `settleLevels`, `STY-163` dot-segment bypass, and `STY-159` multi-service exit paths).
  - **Fresh top-level orchestrator thread per item on Gemini 4 Neon High**: clean handoffs across all 8 items, zero orchestrator context exhaustion, zero orphaned watches or fallback wakes; the 15-minute fallback wakes caught active progress cleanly without polling.
  - **Two-PR pattern for live GCP stories (`STY-162` #538/#539, `STY-159` #546/#548)**: separating code/Terraform/runbook delivery from post-merge operator apply, live Cloud Build verification, calibration and story archiving kept live GCP untouched during delivery reviews and produced verified live evidence before marking stories `Done`.
  - **Rootless Docker host limitation**: leaving `pnpm image:verify` and full E2E suites to CI while running fast area gates + `verify-image.sh` / `verify-dev-stack.sh` locally eliminated local Docker failures without causing a single CI escape.
  - **Avoidable cost**: three open per-item retro PRs (#531, #542, #544) all edit `docs/backlog/README.md`, creating minor rebase conflicts when left open across sequential items; and one pre-existing `API: verify` `BaseConnection.__del__` GC flake cost ~6 minutes for a rerun on PR #546.
- Follow-up work:
  - Open per-item retro PRs awaiting owner review: [PR #531](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/531) (`STY-157` retro, `CHO-097`, `DEF-063`), [PR #542](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/542) (`STY-161` retro, closes `CHO-098`), [PR #544](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/544) (`STY-158` retro, `CHO-099`).
  - New `Needs triage` defects on `main`: [DEF-064](../../backlog/_archive/defects/DEF-064-policy-check-would-log-a-malformed-access-token-in-its-crash.md), [DEF-065](../../backlog/_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md), [DEF-066](../../backlog/defects/DEF-066-a-roadmap-slugged-privacy-or-accessibility-collides-with-an-info-page.md), [DEF-067](../../backlog/defects/DEF-067-unclosed-psycopg-connection-can-fail-an-unrelated-api-test-at-gc.md) (plus `DEF-063` in open PR #531).
  - Non-blocking owner questions open from this run: Welsh organisation `shortName` in the public read API (`EPC-028` _Owner decisions waiting_, `STY-160`/`STY-158` D5); `CHO-097` D3/D6 and `DEF-063` triage (PR #531).
- Next comparison: Compare Correctness B catch rate and review latency between GitHub Copilot GPT-6.1 Sol High and Codex Sol 6.1 on the next comparable multi-story slice once token/cost telemetry becomes available, and track whether `DEF-067` (`BaseConnection.__del__` GC flake) recurs before triage.
