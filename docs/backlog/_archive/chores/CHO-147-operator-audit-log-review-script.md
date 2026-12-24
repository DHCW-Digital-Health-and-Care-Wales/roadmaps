# CHO-147: Read-only operator audit-log review script

- **Status**: Done — the script, its tests and the runbook section are delivered; its first
  read of live logs is an operator's, on a clean host (D6)
- **Type**: Chore
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none (optional operator tooling usable ahead of `STY-265`, `STY-269` and
  `STY-121` D15's independent audit-log review, and reusable for `STY-258`, `STY-261`,
  `prod` bootstrap and break-glass sessions; capture `STY-264`'s window by `2027-01-22`
  before 30-day retention begins expiring on `2027-01-23`, D1)
- **Binding ADRs**: ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Independent operator audit-log reviews (`STY-121` D15, `STY-265` D4, `STY-269` gate 1, and
future manual or break-glass sessions) are currently assembled by hand from `gcloud logging
read` commands, risking missed nested folders or custom buckets, missed impersonation or
follow-on Admin Activity/Policy Denied actions under another identity, silent truncation or
expired 30-day retention, or logs saved inside the repository. Done adds a strictly
read-only Python 3.11+ stdlib script under `infra/scripts/`, with unit tests and a runbook
subsection, that discovers ancestor scopes and every log bucket, reads each `_AllLogs` view
directly, and writes raw JSON, a neutral summary and a manifest into a new `0700` directory
outside Git.

## Measurement

At commit `ff81dad08` (`origin/main`), with a read-only `dev` check on 2026-12-24 (zero IAM
grants):

| Area                                                        | Measurement                                                                                                                                                                                                                                                      | Verdict                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `infra/scripts/`                                            | 4 files (`effective-org-policy.sh`, `google.sh`, `run_platform_job.py`, `sql_answer.py`); `0` scripts query Cloud Audit Logs across scopes (`run_platform_job.py:556` runs a single Cloud Run job stdout `gcloud logging read` query)                            | Add a dedicated read-only audit-log review script                      |
| `docs/operations/google-cloud-hosting.md`                   | Single-project `gcloud logging read` snippets exist (e.g. Data API step 5, lines 1054–1063), but no repeatable cross-scope review command covering discovered buckets and folder/organisation scopes                                                             | Add a short runbook subsection and placeholder-only invocation example |
| `docs/backlog/EPC-023-hosting-and-infrastructure-security/` | `STY-121` D15, `STY-265` D4 and `STY-269` gate 1 mandate an independent cross-scope review for `STY-264`'s session window before real data enters `pre-prod`, and the same check recurs after future manual or break-glass sessions                              | Reusable tooling avoids repeated hand-assembled `gcloud` filters       |
| Live `dev` check (2026-12-24, zero IAM grants)              | `gcloud projects get-ancestors` discovered nested folders and the organisation; `_Required/views/_Default` returned `NOT_FOUND` (despite `gcloud`'s `--help` example); `_Required/views/_AllLogs` and `_Default/views/_AllLogs` existed and failed closed on IAM | Query `_AllLogs` directly on every bucket and fail closed on denials   |

## Acceptance criteria

### S1: Strictly read-only scope/bucket discovery and `_AllLogs` audit-log collection

**Given** an operator authenticated on a clean host (`STY-121` D2) with read-only log
viewer access (`roles/logging.privateLogViewer` and `resourcemanager.projects.get`) across
the target scopes
**When** the operator runs `infra/scripts/review_operator_audit_logs.py` with `--principal`,
explicit UTC `--start`/`--end`, at least one scope across repeatable `--project`,
`--folder` and `--organization` flags, and `--out-dir`
**Then** the script invokes only read-only GCP operations (`gcloud projects get-ancestors`,
exhaustive paginated `GET https://logging.googleapis.com/v2/{parent}/locations/-/buckets`
following every `nextPageToken` with an in-memory `gcloud auth print-access-token` bearer
header never placed in argv or disk logs, `gcloud logging read`, plus read-only local
metadata for the active account and `gcloud` version), never mutates IAM, GCP state or
`gcloud` configuration, and disables `gcloud` file logging
(`CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1`)
**And** automatically discovers every ancestor folder and organisation for each named
project and every log bucket across all pages and locations in each scope, also asserting
`_Required` and `_Default` are present in each scope's bucket list
**And** queries each discovered bucket's `_AllLogs` view directly with indexed `log_id(...)`
filters returning (1) all Cloud Audit Logs (`activity`, `data_access`, `system_event`,
`policy`) attributed to `--principal` via `principalEmail`, `principalSubject` (matching
`user:<email>`, `serviceAccount:<email>` and bare `<email>`),
`serviceAccountDelegationInfo[].firstPartyPrincipal.principalEmail` or
`serviceAccountDelegationInfo[].principalSubject` (prefixed and bare), plus (2) all
principals' Admin Activity (`activity`), Policy Denied (`policy`) and `PERMISSION_DENIED`
(`status.code=7`) Data Access entries.

### S2: Preflight refusals and fail-closed runtime status checks

**Given** a review invocation
**When** preflight validation fails — invalid CLI arguments, no `--project`/`--folder`/
`--organization` supplied, non-UTC `--start`/`--end`, `--start >= --end`, `--end` not in
the past, or an existing or in-repo `--out-dir`
**Then** the script refuses and exits non-zero before running any `gcloud`/API call or
creating `--out-dir`
**And** during collection across discovered scopes and buckets, if any scope or bucket hits
a runtime condition — discovery or read error (`PERMISSION_DENIED`, `IAM_PERMISSION_DENIED`,
missing `_Required`/`_Default`, invalid JSON, timeout → `FAILED`); bucket `retentionDays`
placing `--start` before `now - retentionDays` (`EXPIRED`, still queried so surviving
entries within the retention window are captured); or more than `--limit` entries returned
(default `10000`, requested as `limit + 1` to avoid off-by-one → `TRUNCATED`, saving the
partial raw JSON with narrower UTC slice hints) — reachable scopes still complete and save
their raw JSON, every affected scope or bucket is marked `FAILED`, `EXPIRED` or `TRUNCATED`
in stdout/stderr, `summary.txt` and `manifest.json` (never reported as clean zero), any
`--end` under one hour old prints an ingestion-lag warning, and `manifest.json` /
`summary.txt` record one run-level status with strict precedence: `INCOMPLETE` whenever any
scope or bucket is `FAILED`, `EXPIRED` or `TRUNCATED`; otherwise `NO_PRINCIPAL_ENTRIES`
when every scope and bucket is `OK` and `--principal` has zero entries across all queried
buckets; otherwise `COMPLETE`
**And** `INCOMPLETE` always exits non-zero (with no `--allow-truncated` override and
unaffected by `--allow-zero-principal-entries`), while `NO_PRINCIPAL_ENTRIES` exits
non-zero unless `--allow-zero-principal-entries` is passed (for standalone ancestor-only
or unused break-glass checks).

### S3: Private out-of-repo evidence bundle, neutral summary and public-repository hygiene

**Given** a valid `--out-dir` path that does not yet exist and resolves (past symlinks)
outside any Git working tree (no ancestor containing a `.git` file or directory, with no
`--allow-inside-repo` override)
**When** the script writes the captured review bundle
**Then** it creates `--out-dir` (`0700`) and all files (`0600`) atomically: one raw JSON
file per bucket, `summary.txt` (per-bucket entry counts, zeros included, grouped by
`(log_type, serviceName, methodName, outcome, acting_principal)`, a separate "Other
principals" table, neutral highlights for IAM changes, service-account key creation,
logging sink/exclusion/bucket/audit-config changes, failures/denials and delegated calls,
no green "PASS" banner, explicit blind-spots footer — including successful Data Access
under other principals without operator delegation info, logs excluded before storage or
routed to an unsearched bucket by a pre-existing sink/exclusion, unconfigured Data Access
services such as `iamcredentials`, Workspace/group changes, billing accounts, ancestors of
a directly named `--folder` without a child `--project`, and unnamed projects — and
non-printing characters stripped before terminal output), and `manifest.json` written
last (recording run-level status, reviewing account, `gcloud` version, exact filters,
per-bucket retention and status, principal entry count, and per-file SHA-256 digests),
printing `manifest.json`'s SHA-256 to stdout for DHCW's private governance record
**And** neither the script, its tests nor the runbook contains any DHCW project ID, email,
folder/organisation ID or other private identifier (`build/public-identifiers.test.ts` and
`infra/AGENTS.md` hygiene checks pass).

### S4: Unit tests, infrastructure verification and runbook entry

**Given** the script's pure decision logic and runbook documentation
**When** `infra/ci/verify.sh`, `pnpm repo:python:lint`, `pnpm repo:test` and
`pnpm test:docs` run
**Then** Python 3.11+ stdlib unit tests under `infra/tests/` cover CLI/UTC validation
(including folder-only, organisation-only and no-scope inputs), filter building and
escaping (including prefixed `principalSubject` and delegation arrays), exhaustive
multi-page bucket discovery (including `_Required`/`_Default` on page 1 with a custom
bucket on page 2) and `_Required`/`_Default` guard, retention expiry (`EXPIRED` still
queried), `limit + 1` truncation detection, run-level status precedence (including zero
principal entries combined with `FAILED`, `EXPIRED` and `TRUNCATED` buckets while
`--allow-zero-principal-entries` is set, still yielding `INCOMPLETE` and non-zero exit),
`NO_PRINCIPAL_ENTRIES` with and without `--allow-zero-principal-entries`,
delegation/other-principals/high-risk summary grouping,
terminal control-character stripping, manifest generation and existing/in-repo `--out-dir`
rejection with direct data (without mocking `gcloud` network traffic)
**And** `docs/operations/google-cloud-hosting.md` adds a _Review an operator session's
audit logs_ subsection under _Read the audit logs_ with placeholder-only invocation
examples, leaving existing narrower single-project read-back snippets untouched.

## Decisions

_D1–D5 settle the original `Needs grilling` candidate scenarios S1–S4 into the `Proposed`
Acceptance criteria above; D6 records technical refinements added during PR review._

- **D1** (owner, 2026-12-24, grilling Q1 with Opus): record the `2027-01-22` safe-capture
  deadline for `STY-264` (2026-12-24; 30-day Data Access and Policy Denied retention in
  `pre-prod`'s `audit-logs` and `_Default` across `dev`, `prod` and ancestor scopes begins
  expiring on `2027-01-23`) in `STY-265` D4 and `STY-121` D15; an operator on a clean host
  captures the window by `2027-01-22` using this script if ready, or by hand if not.
- **D2** (owner, 2026-12-24, grilling Q2 with Opus): pass repeatable `--project` flags
  (plus optional explicit `--folder`/`--organization` for standalone platform-team
  ancestor runs), auto-discover ancestor folders/organisation (`gcloud projects
get-ancestors`) and every log bucket, and query each bucket's `_AllLogs` view directly.
  Drop `--audit-bucket-project` and `--config`. Run the read-only `dev` check before
  raising this PR (completed 2026-12-24 with zero IAM grants; see Measurement).
- **D3** (owner, 2026-12-24, grilling Q3 with Opus): collect both (1) all Cloud Audit Logs
  (`activity`, `data_access`, `system_event`, `policy`) attributed to `--principal` via
  `principalEmail`, `principalSubject` (prefixed `user:`/`serviceAccount:` and bare) or
  `serviceAccountDelegationInfo[]` (`firstPartyPrincipal.principalEmail` and
  `principalSubject`), and (2) all principals' Admin Activity, Policy Denied and
  `PERMISSION_DENIED` (`status.code=7`) Data Access entries, shown in a separate "Other
  principals" table. Accepted trade-offs: colleagues' and service accounts' addresses from
  the window appear in the private `0700`/`0600` governance bundle, and successful Data
  Access under other principals without operator delegation info is not collected (stated
  in the summary's blind-spots footer).
- **D4** (owner, 2026-12-24, grilling Q4 with Opus): implement in Python 3.11+ stdlib
  (`infra/scripts/review_operator_audit_logs.py`) matching `run_platform_job.py`; use a
  bounded `--limit` (default `10000`, querying `limit + 1`, no `--allow-truncated`);
  require `--out-dir` not to exist and to resolve outside any Git working tree (no
  `--allow-inside-repo`), created `0700`/`0600` atomically; enforce retention (`EXPIRED`),
  UTC window (end in past; warn `< 1h`), and zero-operator-entries positive-control
  checks; drop `--expect-empty`, `--active`, `--billing-project`, `--prompt-principal` and
  any green "PASS" banner; print per-bucket entry counts grouped by `(log_type,
serviceName, methodName, outcome, acting_principal)` with neutral high-risk highlights
  and a blind-spots footer; write `manifest.json` last and print its SHA-256.
- **D5** (owner, 2026-12-24, grilling Q4 with Opus): add a _Review an operator session's
  audit logs_ subsection under _Read the audit logs_ in
  `docs/operations/google-cloud-hosting.md` and leave existing single-project read-back
  snippets untouched because they answer narrower in-session checks.
- **D6** (agent, 2026-12-24, PR review of `CHO-147`): technical refinements resolving
  review findings on D2 and D4 — (1) replace single-page `gcloud logging buckets list`
  with exhaustive paginated Cloud Logging v2 REST (`locations/-/buckets` following every
  `nextPageToken` with an in-memory bearer token from `gcloud auth print-access-token`,
  keeping `_Required`/`_Default` presence as an invariant); (2) allow at least one scope
  across `--project`/`--folder`/`--organization` so standalone ancestor runs need no
  `--project`; (3) separate preflight refusals (before any GCP/API call or `--out-dir`
  creation) from runtime statuses (`EXPIRED` buckets still queried for surviving entries)
  and record run-level status with `INCOMPLETE` strictly taking precedence over
  `NO_PRINCIPAL_ENTRIES` (`--allow-zero-principal-entries` permits exit `0` only on
  `NO_PRINCIPAL_ENTRIES` when every scope and bucket is `OK`); and (4) leave the positive
  live `_AllLogs` read under temporary `roles/logging.privateLogViewer` (and optional
  `roles/logging.viewer` refusal check on `_Default/_AllLogs`, recording `_Required/_AllLogs`)
  for first clean-host use rather than gating unit-tested delivery (mirroring
  `STY-270`/`STY-261`).
- **D7** (agent, 2026-12-24, security review of the delivery): the operator reviewed could
  delete a log or bucket, or shorten its retention, after `--end` and before anybody
  collects, and the rest would still read as `COMPLETE`. So the one filter also collects every
  Admin Activity entry of `logging.googleapis.com` from `--end` until the collection. They
  have a highlight and a count of their own, are in no other, and are a warning. A bucket
  created or changed after `--start`, or not `ACTIVE`, is a warning and not `INCOMPLETE`:
  `STY-264`'s own session made `pre-prod`'s `audit-logs` bucket. A bucket with restricted
  fields is `FAILED`, since Google leaves them out without saying so.

## Out of scope

- Automating IAM grant/removal for temporary `roles/logging.privateLogViewer` access
  (operators remain responsible for their own read-only viewer access on a clean host).
- Replacing Cloud Monitoring alert policies (`STY-268`) or locked two-year audit exports
  (`STY-267`).
- Covering successful Data Access under other principals without operator delegation info,
  logs excluded before storage or routed to an unsearched bucket by a pre-existing
  sink/exclusion, Workspace login/group-membership events, billing-account logs,
  unconfigured Data Access services (such as `iamcredentials`), ancestors of a directly
  named `--folder` without a child `--project`, or unnamed projects (called out in the
  summary's blind-spots footer).
- Running from an agent host or inside GitHub Actions (`STY-121` D2 host isolation
  applies).

## Delivery

### Departures

- **S1**: one read of `gcloud config list` gives the active account and any impersonation, which
  `manifest.json` records. A credential given to `gcloud` that names nobody is refused, and the
  principal's own account is a warning (agent). The filter also asks for later Logging changes
  (D7).
- **S2**: a project whose chain of ancestors does not end in an organisation is `FAILED`, since
  a short chain looks the same as a missing answer (agent). A failure to read the account or
  version stops the run before `--out-dir` is made. A time more precise than a microsecond is
  refused, since Python would shorten it.
- **S3**: a bucket or scope can hold more than one of `FAILED`, `EXPIRED` and `TRUNCATED`, and
  shows them all (agent). The footer also names entries destroyed since, principals Google
  redacts, calls a Google service made for the principal and a project that was moved.
- `run_platform_job.py`'s `gcloud` call, environment and error text moved to
  `infra/scripts/gcloud_session.py`, which both scripts use. It now also turns off `gcloud`'s
  offer to enable an API (agent).

### Contract for dependents

- `STY-265` D4 and `STY-121` D15: the runbook's _Review an operator session's audit logs_ is the
  procedure. Nothing here has read live logs: the bucket list over REST and a permitted
  `_AllLogs` read are first exercised by the operator who captures `STY-264`'s window.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/tests/test_review_operator_audit_logs.py` (`FilterTest`, `DiscoveryTest`, `DescribedTest`, `CredentialsTest`); `test_gcloud_session.py`; observed run with a stand-in `gcloud`: its calls, and the token in none |
| S2       | `ParseTest`, `StatusTest`, `WrittenTest` (`test_a_bucket_is_whole_only_if_all_of_it_was_read`); observed run: a denied folder left the other scopes collected, exit `1`                                                 |
| S3       | `ParseTest`, `WrittenTest`; observed run: modes `0700` and `0600`, and the printed digest matched; `build/public-identifiers.test.ts`                                                                                   |
| S4       | `infra/ci/verify.sh`, `pnpm repo:python:lint`, `pnpm repo:test`, `pnpm test:docs`                                                                                                                                       |
