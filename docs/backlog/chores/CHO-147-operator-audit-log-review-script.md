# CHO-147: Read-only operator audit-log review script

- **Status**: Needs grilling — requested after `STY-264` so operators can run independent
  cross-scope audit-log reviews repeatably from a clean host
- **Type**: Chore
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none (optional operator tooling usable ahead of `STY-265`, `STY-269` and
  `STY-121` D15's independent audit-log review, and reusable for `STY-258`, `STY-261`,
  `prod` bootstrap and break-glass sessions)
- **Binding ADRs**: ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Independent operator audit-log reviews — required by `STY-121` D15 across `pre-prod`,
`dev`, `prod` and inherited folder/organisation scopes before real data enters `pre-prod`
(`STY-265` D4, `STY-269` gate 1), and useful after any manual or break-glass operator
session (`STY-258`, `STY-261`, `STY-121`) — currently have to be assembled by hand from
ad-hoc `gcloud logging read` commands. Hand-typed filters make it easy to forget a
project's custom `audit-logs` (`_AllLogs`) bucket beside `_Default`, miss a silently
truncated `--limit` page, mistake a permission refusal for zero entries, or save raw logs
into a world-readable or repository-tracked directory. Done adds a strictly read-only
operator script under `infra/scripts/`, covered by unit tests and linked from the hosting
runbook, that collects raw JSON and a readable per-scope summary into a private `0700`
output directory outside the repository.

## Measurement

At commit `ff81dad08` (`origin/main`):

| Area                                                        | Measurement                                                                                                                                                                                                                         | Verdict                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `infra/scripts/`                                            | 4 files (`effective-org-policy.sh`, `google.sh`, `run_platform_job.py`, `sql_answer.py`); `0` scripts query Cloud Logging across scopes (`run_platform_job.py:556` only prints a single-job `gcloud logging read` hint)             | Add a dedicated read-only audit-log review script                          |
| `docs/operations/google-cloud-hosting.md`                   | Single-project `gcloud logging read` snippets exist (e.g. Data API step 5, lines 1054–1063), but no repeatable cross-scope review command covering `_Default`, custom `audit-logs` buckets and folder/organisation scopes           | Add a short runbook pointer and invocation example using placeholders only |
| `docs/backlog/EPC-023-hosting-and-infrastructure-security/` | `STY-121` D15, `STY-265` D4 and `STY-269` gate 1 mandate an independent cross-scope review for `STY-264`'s session window before real data enters `pre-prod`, and the same check recurs after future manual or break-glass sessions | Reusable tooling avoids repeated hand-assembled `gcloud` filters           |

## Acceptance criteria

_Candidate scenarios to confirm when grilling:_

### S1: Strictly read-only cross-scope audit-log collection

**Given** an operator authenticated on a clean host (`STY-121` D2) with read-only log
viewer access across the target scopes
**When** the operator runs the script with a principal email, a UTC start/end window, one
or more projects (including projects that route Data Access logs to a custom `audit-logs`
bucket in `europe-west2`), and optional folder or organisation IDs
**Then** the script invokes only read-only Cloud Logging queries (`gcloud logging read`),
never mutates IAM, GCP state or `gcloud` configuration
**And** queries `_Default` for every named project, `--bucket=audit-logs --location=<region> --view=_AllLogs` for each named custom-bucket project, and each supplied folder or
organisation scope using the exact principal and UTC window filter.

### S2: Permission failures and truncated pages fail loudly

**Given** any queried scope returns a non-zero exit code (such as `PERMISSION_DENIED`),
invalid JSON, or hits the per-query entry limit without exhausting results
**When** the script completes its run
**Then** that scope is marked clearly as failed or truncated in both stdout/stderr and the
summary report — never reported as zero entries
**And** the script exits non-zero unless an explicit override flag is passed.

### S3: Private out-of-repo evidence bundle and public-repository hygiene

**Given** an output directory path for the captured review bundle
**When** the script writes its raw JSON files and human-readable per-scope summary table
(including counts grouped by scope, log type, service and method)
**Then** the output directory and files are created under `0700`/`0600` permissions (and
the script refuses to write inside a Git working tree by default)
**And** neither the script, its tests nor the runbook contains any DHCW project ID,
email, folder/organisation ID or other private identifier (`build/public-identifiers.test.ts`
and `infra/AGENTS.md` hygiene checks pass).

### S4: Unit tests, infrastructure verification and runbook entry

**Given** the pure filter-building, argument-validation, truncation-detection and summary
logic of the script
**When** `infra/ci/verify.sh`, `pnpm repo:test` and `pnpm test:docs` run
**Then** unit tests cover valid inputs, filter escaping, scope expansion, truncation and
error reporting, and out-of-repo path rejection without mocking `gcloud` network traffic
**And** `docs/operations/google-cloud-hosting.md` points operators to the script with
placeholder-only invocation examples.

## Open questions

- **Q1 (Implementation language)**: Python 3 stdlib script under `infra/scripts/` or a
  POSIX/Bash shell script?
  - (a) Python 3 stdlib script (`infra/scripts/review_operator_audit_logs.py`, executable
    shebang) (recommended) — matches `run_platform_job.py` and `sql_answer.py`, gives safe
    CEL filter escaping, reliable JSON parsing/pagination/truncation detection, and clean
    pure-logic unit tests under `infra/tests/` with `ruff` and `unittest`.
  - (b) POSIX `sh` / Bash shell script (`infra/scripts/review-operator-audit-logs.sh`) —
    zero Python dependency on minimal operator machines, at the cost of fragile JSON and
    truncation handling.
- **Q2 (Passing private scope IDs)**: How should operators supply project, custom-bucket,
  folder and organisation IDs without risking committing them?
  - (a) CLI flags (`--principal`, `--start`, `--end`, repeatable `--project`,
    `--audit-bucket-project`, `--folder`, `--organization`, `--out-dir`) plus an optional
    `--config <private-json-file>` outside the repo (recommended) — convenient for both
    one-off checks and repeated DHCW reviews.
  - (b) CLI flags only — smallest surface; operators paste IDs from DHCW's private
    governance notes each time.
- **Q3 (Handling large result sets)**: How should the script behave if a scope has more
  entries than a single bounded `--limit`?
  - (a) Support a configurable `--limit` (e.g. `1000` default) and fail loudly (`exit != 0`
    marking the scope `TRUNCATED`, unless `--allow-truncated` is set) when `len(entries) >= limit`, optionally printing narrower time-slice suggestions (recommended) — simple,
    bounded and fail-closed.
  - (b) Automatically split the UTC window / paginate until every entry is retrieved, with
    a hard safety cap.
- **Q4 (Log classes and summary shape)**: Which audit entries should be queried and how
  should the summary highlight unexpected activity?
  - (a) Query all Cloud Audit Logs matching `protoPayload.authenticationInfo.principalEmail`
    in the UTC window and print a per-scope table grouped by `(log_type, serviceName, methodName)` with counts, plus a top-level pass/attention banner flagging any non-zero
    hits on scopes marked `--expect-empty` (such as `dev`, `prod`, folder/org during a
    `pre-prod`-only session) (recommended).
  - (b) Query Admin Activity and Data Access separately with an optional `--mutating-only`
    switch.
- **Q5 (Preventing accidental repo commits)**: Should the script block writing `--out-dir`
  inside a Git working tree?
  - (a) Yes — resolve `--out-dir` and refuse if any ancestor contains `.git` (unless
    `--allow-inside-repo` is explicitly passed), and enforce `0700` directory / `0600`
    file modes (recommended).
  - (b) Enforce `0700`/`0600` permissions and print a warning only.

## Decisions

## Out of scope

- Automating IAM grant/removal for temporary `roles/logging.privateLogViewer` access
  (operators remain responsible for their own read-only viewer access on a clean host).
- Replacing Cloud Monitoring alert policies (`STY-268`) or locked two-year audit exports
  (`STY-267`).
- Running from an agent host or inside GitHub Actions (`STY-121` D2 host isolation
  applies).
