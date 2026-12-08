# CHO-082: Infrastructure tests hold deploy and security invariants without failure-matrix fakes or config copies

- **Status**: Proposed — owner selected from the 2026-12-08 workspace test audit
- **Type**: Chore + Refactor
- **Area**: Infrastructure + CI/CD (tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-021
- **Suggested model**: Sonnet — slims Python infra fakes/mock-patch matrices and Terraform literal config copies while preserving every deploy-safety and IAM/IAP invariant
- **Delivered**: _(PR link in merge history)_

## Summary

The infrastructure test suite (`infra/tests/` and `infra/**/*.tftest.hcl`, 4,656 lines) holds genuine deploy-safety and IAM security boundaries, but ~1,700–2,000 lines of it violate `.agents/skills/quality-review/SKILL.md` (_Meta code_): a 199-line failure-matrix fake and 562 lines of stdlib `urllib`/`subprocess`/`TemporaryDirectory` mock-patch boilerplate in `test_deploy_dev.py`, a 16-endpoint GCP REST URL table and per-HTTP-status retry matrix in `test_policy_check.py`, and ~570 lines of `mock_provider` Terraform assertions that copy static `.tf` resource declarations verbatim. Done looks like: `infra/tests/` and the Terraform tests keep every deploy-gating, rollback, IAM/IAP, secret-redaction and `validation {}` invariant while dropping failure-matrix fakes, stdlib mock boilerplate, and literal `.tf` copies.

## Measurement

At commit `89fa8d21`:

| Area                                         | Measurement                                                                                                                                                                                                                                                                                                                                          | Verdict                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `infra/tests/test_deploy_dev.py`             | 1,607 lines (1.57× source): `FakeCloud.faults` 16-subtest banner-formatting matrix (`L642–840`, 199L); `GoogleCallTest`/`CommandTest`/`HttpRequestTest`/`LocalConfigTest`/`MainTest` stdlib-error & 4-mock `TemporaryDirectory` / `importlib` tests (`L1043–1604`, 562L); hardcoded `containers.json` args in `UpdatedServiceTest` (`L376–420`, 45L) | Slim to ~650–750L (~800–900L saved): keep `ChooseTest`, `GateTest`, core `DeployTest` etag/post-check (2–3 state transitions), `UpdateServiceTest` (409/412, failed rollout, unknown outcome), `SmokeTest` (IAP/CSP/blocked paths), 1 secret-redaction test, 1 `git merge-base` exit-128 test, and compare `UpdatedServiceTest` against `CONTAINERS` |
| `infra/tests/test_policy_check.py`           | 1,146 lines (2.44× source): `GatherTest` (`L690–932`, 243L) builds a 75L 16-endpoint GCP REST URL fake re-testing `EvaluateTest` rules; `HttpFetchTest` (`L1001–1143`, 143L) tests every status `429/500/502/503/504` and `400/401/403/404` individually; minor branch repeats in `EvaluateTest` (`L255–333`, `L609–633`)                            | Slim to ~650–750L (~350–450L saved): keep `EvaluateTest` & `InfraApplyTest` security checks; slim `GatherTest` to pagination/cycle fail-closed + waived/org-role-not-read; collapse `HttpFetchTest` to retryable, exhausted, and non-retryable                                                                                                       |
| `infra/bootstrap/tests/bootstrap.tftest.hcl` | 515 lines (22 runs / 55 asserts): copies `relay.tf`, `alerts.tf` regexes, `infra-apply.yaml` filename/tags, `scheduler_job.paused`, `secret_version_adder` count, and `pipeline.json` SA map verbatim under `mock_provider`                                                                                                                          | Slim to ~200L (~315L saved): keep variable `validation {}` negative probes and cross-resource least-privilege / `policy-check` / IAM invariants                                                                                                                                                                                                      |
| `infra/envs/dev/tests/dev.tftest.hcl`        | 409 lines (20 runs / 33 asserts): copies `service.tf` container args/ports/probes, `placeholder_server` Python source, and `triggers.tf` filenames/filters verbatim; duplicates `test_policy_check.py` org-policy JSON shapes (`L274–327`) and copy-pastes 3× identical `waived_org_policies` `run` blocks (`L343–388`)                              | Slim to ~150L (~260L saved): keep variable `validation {}` probes, IAP / no-public / no-Google-or-Entra-env / loopback-DB invariants, and 1 positive + 1 negative probe each for `org_policies_enforced`, `waived_org_policies`, and `commit_order`                                                                                                  |
| `infra/tests/test_fetch_config.py`           | 214 lines (3.3× source): 14-row invalid bucket/object arg regex table (`L145–169`) and 50L symlinked POSIX `bin_dir` shim (`L94–143`)                                                                                                                                                                                                                | Slim to ~120L (~80–90L saved): keep `DEF-054` GCS JSON URL, percent-encoding, metadata fallback, fail-closed no-write, and token-not-in-stderr; trim arg table to distinct branches                                                                                                                                                                  |

## Acceptance criteria

### S1: `test_deploy_dev.py` drops its failure-matrix fake and stdlib mock-patch matrices

**Given** `infra/tests/test_deploy_dev.py`
**When** the chore is delivered
**Then** `FakeCloud.faults`'s 16-subtest banner matrix, `LocalConfigTest`, `MainTest`'s `importlib` reload and 4-mock `TemporaryDirectory` tests, and redundant stdlib exception cases are removed or collapsed, and `UpdatedServiceTest` reads expected commands/args from `CONTAINERS` rather than hardcoded copies
**And** `ChooseTest`, `GateTest`, core `UpdateServiceTest` conflict/rollout/unknown-outcome checks, `SmokeTest` IAP/CSP/blocked-paths checks, secret-redaction checks, and `git merge-base` exit-128 handling remain tested.

### S2: `test_policy_check.py` and `test_fetch_config.py` drop duplicated rules and status-code enumeration

**Given** `infra/tests/test_policy_check.py` and `infra/tests/test_fetch_config.py`
**When** the chore is delivered
**Then** `GatherTest` tests only gathering invariants (pagination, cycle fail-closed, waived and org-role skip) without repeating `EvaluateTest` cases; `HttpFetchTest` holds retryable, exhausted and non-retryable branches rather than each HTTP code individually; and `test_fetch_config.py` trims its arg table to distinct branches while keeping all `DEF-054` security and fallback proofs.

### S3: Terraform `mock_provider` tests assert invariants and validations, not `.tf` copies

**Given** `infra/bootstrap/tests/bootstrap.tftest.hcl` and `infra/envs/dev/tests/dev.tftest.hcl`
**When** the chore is delivered
**Then** verbatim resource-attribute, filename, filter-substring, and source-text copies and the 3× duplicated `waived_org_policies` blocks are removed
**And** every variable `validation {}` probe and every least-privilege, IAP, no-public-access, no-production-credential, and loopback-DB invariant still runs and passes.

### S4: All infrastructure checks pass and high-value suites stay intact

**Given** `infra/ci/verify.sh` and `pnpm repo:python:lint`
**When** the chore is delivered
**Then** every check passes and `infra/tests/{test_provenance,test_commit_guard,test_effective_org_policy}.py` and `infra/modules/*/*.tftest.hcl` remain intact.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore B as recommended — slim `infra/` failure-matrix fakes, stdlib mocks, and Terraform config copies.

## Out of scope

- Changing Terraform resources, Cloud Build configs, or Python deploy/policy-check production code under `infra/`.
- Modifying `infra/tests/{test_provenance,test_commit_guard,test_effective_org_policy}.py` or `infra/modules/*/*.tftest.hcl`.
