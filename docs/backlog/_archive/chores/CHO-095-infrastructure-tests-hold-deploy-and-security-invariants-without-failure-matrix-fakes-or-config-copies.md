# CHO-095: Infrastructure tests hold deploy and security invariants without failure-matrix fakes or config copies

- **Status**: Done — 2026-12-08; `test_deploy_dev.py` drops its fault matrix, stdlib
  mock suites and `containers.json` copy, `test_policy_check.py` and
  `test_fetch_config.py` test gathering and retry branches rather than URL tables and
  status codes, and the two stacks' Terraform tests drop literal `.tf` copies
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

## Delivery

### Departures

- **Measurement's line targets** (agent): the five files go from 3,891 to 2,936 lines
  (−955, against ~1,700–2,000): `test_deploy_dev.py` 1,607 → 1,067,
  `test_policy_check.py` 1,146 → 1,015, `test_fetch_config.py` 214 → 168,
  `bootstrap.tftest.hcl` 515 → 362 and `dev.tftest.hcl` 409 → 324. Review restored
  some of the first cut (below). What stays is what S1
  to S3 keep: `ChooseTest`, `GateTest`, `EvaluateTest` and `InfraApplyTest` are almost
  whole, since each row is a distinct trigger-identity, deploy-gate or policy rule, and
  the Terraform runs left each hold a least-privilege, IAP, policy-check, credential,
  database or validation invariant.
- **`FakeCloud`'s failure matrix** (agent): its 17 cases become one table of eleven, one per
  place `deploy()` sets or clears what a failure reports `dev` runs (none, updated and
  unchecked by the read after the update, the rollout or the check, the commit `dev` already runs, a checked earlier
  round, a refused or unknown later update, and the clearing on supersession, conflict
  and an out-of-band change). Its `faults` and `on_update` hooks merge into one `events`
  map, which also stands in for the monkey-patched updates and reads.
- **Stdlib suites** (agent): `LocalConfigTest`, `MainTest`'s import reload, missing-trigger
  and temporary-directory tests, and the `urllib`/`subprocess` matrices for transport
  errors, `verify_images`' gcloud output and `read_builds`/`sign_jwt` shapes go. Kept,
  each once: a failed command's stderr tail on one line without its stdout, from a real
  subprocess; a malformed token failing on one line without logging it; a post-deploy
  request's failure naming no query; Google's own error message kept and any other body
  dropped, and neither an error body nor a signing answer without a JWT logged, both
  through the calls that make them (`_google_call`, `sign_jwt`); and `git merge-base`
  exit 128 read as not an ancestor, now against a real repository, with the caller's
  `GIT_*` variables cleared, rather than a mocked `subprocess.run`. `support.py` keeps only
  the response and HTTP-error fakes these use (56 → 37 lines).
- **`GatherTest`** (agent): the 16-endpoint URL table goes; a fake answers the accounts,
  locations, services and `global`'s triggers over two pages, triggers in `dev`'s region and
  another, and an empty object to anything else, and the test reads `gather()`'s own output: every page, location and
  `global` read from inside the project, each policy and setting read from its own
  resource (one test, each URL answering a marker; review), each
  partial list failing closed (a later page unreadable, a list that never ends, an
  account bootstrap made missing, `dev`'s region missing, one location's triggers
  unreadable, an unreachable region), a waived constraint never read and the waiver
  list sorted, and a role defined above the project never read.
- **`EvaluateTest` trims** (agent): two extra-grant rows that repeated the project
  branch with a permission `test_each_watched_permission_fails_through_any_role` already
  covers, and the waiver loop's second boolean constraint.
- **`dev.tftest.hcl`'s organisation-policy runs** (agent): the five fail-closed runs stay,
  as each breaks a different branch of `org_policy_enforced` or
  `resource_locations_uk_only` (an unenforced rule, a condition, no rule, a location
  outside the UK, every location), which `test_policy_check.py`'s Python does not
  exercise. The three waiver runs become one.
- **Terraform copies dropped** (agent): `infra-apply.yaml`'s filename, policy-check's
  filter, tags, step arguments and schedule wiring, the relay's Eventarc and workflow
  attributes and source, the guard alerts' filters, the version adder's opt-in, the
  schedule's `paused`, the token's replica and the buckets' location, the APIs'
  `disable_on_destroy`, `pipeline.json`'s account map, and in `dev` the scaling, Gen2,
  order, resources, images, probes, origin, filter and filenames. The guard alerts'
  filters, the placeholder's logging and the account map stay unheld, as copies the
  infrastructure guide rules out. Kept beside them: the relay's trigger and workflow running as `dev-build-relay`, the
  placeholder's digest (which `deploy-dev` reads as never deployed) and its listening on
  `0.0.0.0` at each probed port, `deploy-dev`'s topic and main's config, and the audit
  logs the guard alerts read. Review restored the version adder being off unless asked, and added
  that `dev`'s app containers are the ones `containers.json` deploys, by name.
- **Review restorations** (agent): the four lanes' round one found the first cut had
  dropped `gather()`'s mapping of each read to its field, the verification before an
  update, the unchecked state after the read that follows one, and the redaction through
  `_google_call` and `sign_jwt`; each is back as one case. The test files' headers no
  longer restate what their runs hold.
- **Pre-existing gaps** (agent): four guards no test held before this chore either, among
  them `verify_images`' refusal, and a suite that commits into an inherited `GIT_DIR`, are
  recorded as DEF-062, not fixed here.
- **`infra/envs/dev/README.md`** (agent): its placeholder contract said
  `tests/dev.tftest.hcl` holds all of it; it now names the image and listening address
  and port, since the test no longer copies `placeholder_server`'s source.

### Scenario evidence

Each kept invariant was shown red by a temporary break of the production code it guards,
restored from a saved copy after.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `test_deploy_dev.py` red when `deploy()` stops clearing what it reports on supersession, conflict, an unknown update outcome or an out-of-band change; when `updated_service` keeps the read command; when `_run` logs stdout or keeps the head of stderr; when exit 128 or any exit reads as an ancestor; when a post-deploy failure logs the query; when a 5xx `PATCH` reads as a refusal; when a non-Google error body or a signing answer is logged; when an image is deployed before its provenance verifies; when the unchecked state is set after the post-update read; and when a token with whitespace is accepted                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| S2       | `test_policy_check.py` red when `_list` ignores `unreachable`, returns a list that never ends, or reads one page; when a missing bootstrap account, `dev`'s missing region, an unreadable location or `global` goes unnoticed; when a waived constraint is read or the waiver list left unsorted; when a role above the project is read; when a policy or IAP level is read from the wrong resource, the service is not read, IAP members come from the wrong key, accounts are read from the first page alone or `dev`'s region's triggers are skipped or triggers are read on one page; when every or no HTTP status is retried, a transport error is not, bad JSON is; when a log keeps the query or spans lines; and when the last attempt waits. `test_fetch_config.py` red when the dot-segment, leading-slash, traversal, leading-dash or bucket character-set branch goes, an empty body is kept, `/` is not percent-encoded, the metadata request drops `Metadata-Flavor`, a token is logged on a refusal or a failed download, or the download writes the destination directly |
| S3       | `bootstrap.tftest.hcl` red when policy-check wakes on `cloud-builds`, the waiver list is unsorted, a substitution reaches the step's arguments, the self-signing role signs blobs, `dev-infra-apply` may set IAP policy on `iap_web`, a bucket's public access prevention is inherited, the config readers read every object, an operator binding takes a capital or a service account writes the config, the relay runs as another account or the version adder is on by default; `dev.tftest.hcl` red when a placeholder listens on loopback or another port, PostgreSQL trusts every login, waivers are ignored, a conditional enforcement passes, `deploy-dev` runs another branch's config, IAP admits a group or an app container is renamed away from `containers.json`                                                                                                                                                                                                                                                                                                           |
| S4       | `infra/ci/verify.sh` and `pnpm repo:python:lint` pass on the head (PR body); `test_provenance.py`, `test_commit_guard.py`, `test_effective_org_policy.py` and `infra/modules/*/*.tftest.hcl` are unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
