# STY-270: Platform operator Cloud Run Job Python wrapper and invocation runbook

- **Status**: Proposed — split from `STY-260` and grilled (2026-12-23, R1–R2 with Opus &
  Astra); all three hard prerequisites are Done
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md) (hard),
  [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md) (hard),
  [STY-259](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard)
- **Binding ADRs**: ADR-018 §STY-104 / STY-259 amendments, ADR-019 §Platform operators,
  §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Adds an executable standard-library Python wrapper that runs any of the seven hosted
ADR-019 platform operator Cloud Run Jobs through the operator's `gcloud` session without
comma-splitting arguments or leaking values to local CLI logs, verifies output payloads
against the exact execution started before printing or destroying the one-time Secret
Manager version, supports explicit resumption and safe lost-commit recovery without
opening unrelated secrets, and documents both the wrapper and raw `gcloud` equivalents.
Runs zero live GCP commands; live proof follows in `STY-261` once `STY-260` is applied.

## Scope

Executable stdlib-only Python script (`infra/scripts/run_platform_job.py`), direct-data
unit tests (`infra/tests/test_run_platform_job.py`) covering pure decision logic per
`infra/AGENTS.md`, and operator invocation, refusal, recovery and raw `gcloud` runbook
sections in `docs/operations/google-cloud-hosting.md`. Zero third-party dependencies and
zero live GCP changes.

## Acceptance criteria

### S1: Safe job launch, `--flags-file=-` argument passing and bounded execution polling (D1, D2)

**Given** an operator invoking `infra/scripts/run_platform_job.py` with `--project <ID>`,
optional `--region <REGION>` (defaulting to `europe-west2`), one of the seven allow-listed
job names (`roadmaps-create-tenant`, `roadmaps-invite-admin`, `roadmaps-revoke-invitation`,
`roadmaps-lookup-person`, `roadmaps-disable-person`, `roadmaps-enable-person`,
`roadmaps-remove-identity`), and job arguments
**When** the wrapper starts the Cloud Run Job
**Then** it validates project, region and job name strictly, sets
`CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1` (and never enables HTTP logging), optionally prompts
interactively for `--email` when requested so typed email addresses stay out of shell
history and process arguments, and runs
`gcloud run jobs execute <job> --async --format=value(metadata.name) --flags-file=-`
passing `{"--args": [...]}` as JSON on stdin so commas, spaces or quotes inside values
(such as `--name-en` or `--reason`) are never split and arguments stay out of `gcloud`'s
own argv
**And** it reports the returned execution name immediately on stderr, polls
`gcloud run jobs executions describe` against the `Completed` condition with a bounded
deadline longer than the job's 600 s timeout, never automatically resubmits an ambiguous
launch, and never replays raw `gcloud` error text that could echo submitted values.

### S2: Output-producing jobs verify the payload envelope before printing or destroying (D2, D3)

**Given** a completed successful execution of one of the three output-producing jobs
(`roadmaps-create-tenant` → `platform.tenant_created` / `create-tenant`,
`roadmaps-invite-admin` → `platform.invitation_issued` / `invite-admin`, or
`roadmaps-lookup-person` → `platform.person_looked_up` / `lookup-person`)
**When** the wrapper retrieves the out-of-band output from `platform-operator-output`
**Then** it polls Cloud Logging with a bounded retry using a strict filter on
`resource.type="cloud_run_job"`, project, location, `job_name`,
`labels."run.googleapis.com/execution_name"`, `log_id("run.googleapis.com/stdout")`,
expected `jsonPayload.message` and `jsonPayload.execution_id`, validates the logged
`secret_version` as a positive decimal integer (`^[1-9][0-9]*$`), and rejects conflicting
or ambiguous version hints rather than blindly probing multiple secrets
**And** it fetches that exact version after `--` into process memory alone (never a
temporary file), verifies that the parsed JSON envelope's `execution_id` equals the
execution it started and `command` equals the bare command name (`create-tenant`,
`invite-admin` or `lookup-person`), and refuses non-zero **without printing or destroying**
any mismatched version (naming only the version number on stderr)
**And** only after verification succeeds does it arm cleanup (handling `SIGTERM` and
`SIGHUP` alongside `finally`), print the verified payload once to stdout as
`ensure_ascii=True` JSON (neutralising terminal control characters in display names),
flush stdout, and destroy that exact version with a bounded retry — printing the exact
manual `gcloud secrets versions destroy` command and exiting with a distinct non-zero code
if destruction fails.

### S3: Safe lost-commit recovery and `--resume` mode without auto-opening unrelated secrets (D3)

**Given** an interrupted run, a missing post-commit log line, or a failed execution whose
commitment is uncertain (such as `platform.failed` after delivery on `create-tenant` or
`invite-admin`, per `STY-104`)
**When** the wrapper finishes observing the execution or is invoked with
`--resume <execution>` (or `--resume <execution> --version <number>`)
**Then** it **never** automatically calls `versions.access` across `ENABLED` versions of
`platform-operator-output`
**And** on a missing log line or uncertain failure, it reports **outcome unknown** on
stderr, lists bounded candidate version **metadata only** (version numbers and creation
timestamps within the execution window), and prints the explicit
`--resume <execution> --version <number>` recovery command
**And** `--resume` observes and retrieves only (never re-executes a job), verifies the
execution's actual parent job, project and region from `gcloud run jobs executions describe`
(never inferring job ownership from a name prefix), applies S2's full envelope
verification before printing or destroying, warns when recovering a failed invitation run
that delivery precedes commit (so an uncommitted link opens nothing), and preserves a
non-zero exit code whenever commitment is uncertain.

### S4: Audit-only commands, allow-listed refusal reporting and scoped leftover warnings (D4)

**Given** an invocation of one of the four audit-only jobs (`roadmaps-revoke-invitation`,
`roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity`) or any
job that exits non-zero with a domain refusal (such as `lookup-person` zero-match
`person.not_found` or `remove-identity` `identity.sole_remaining`)
**When** the execution completes
**Then** the four audit-only commands exit directly on success without polling Secret
Manager or running leftover-version checks, so operators running them need zero Secret
Manager IAM
**And** the three output-producing commands warn on stderr before and after each run with
metadata only (version numbers) of any leftover `ENABLED` versions of
`platform-operator-output`, without accessing their payloads
**And** on a non-zero execution that ended with a domain refusal or invalid-argument log
event, the wrapper prints only strictly allow-listed fields (`message`, allow-listed
refusal `code`, `instead`, `invalid_settings`, `exception_type`) to stderr without polling
Secret Manager (while reminding the operator on `platform.failed` to check candidate
version metadata per S3).

### S5: Operator invocation runbook, raw `gcloud` equivalents and direct-data tests (D1–D4)

**Given** `infra/tests/test_run_platform_job.py` and `docs/operations/google-cloud-hosting.md`
**When** `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` run
**Then** direct-data unit tests cover argument encoding (`--flags-file=-` payload and
validation), execution status classification, strict log filtering and ambiguous-hint
refusal, envelope verification (match, mismatched `execution_id`, mismatched `command`,
malformed JSON), lost-commit metadata candidate selection, `--resume` parent-job
verification, allow-listed refusal extraction, leftover-version warning formatting and
cleanup failure exit codes without subprocess mock-patch suites (per `infra/AGENTS.md`)
**And** `docs/operations/google-cloud-hosting.md` documents wrapper usage (including
interactive `--email` prompting, `--resume` recovery, manual destroy, and interpreting
refusal codes) beside the raw `gcloud` commands for all seven jobs, with zero internal
identifiers.

## Tests

- Direct-data unit tests in `infra/tests/test_run_platform_job.py` (automatically
  discovered by `infra/ci/verify.sh`), following `infra/AGENTS.md`'s rule to test pure
  decision logic on direct data rather than `subprocess` mock-patch suites.
- Live end-to-end proof against Google Cloud Run, Cloud Logging and Secret Manager runs in
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (including
  verifying `--flags-file=-` stdin behaviour against live `gcloud` if not already checked).
- `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-23, `STY-260` grilling R2 #2a, with Copilot Astra 6.3 & Opus):
  split the operator wrapper out of `STY-260` into its own story and implement it in
  stdlib-only Python (`infra/scripts/run_platform_job.py`, replacing planned
  `infra/scripts/run-platform-job.sh`) so Terraform infrastructure and the wrapper's
  security-sensitive state machine each get a focused review ahead of `STY-261`.
- **D2** (owner, 2026-12-23, `STY-260` grilling R1–R2, with Opus & Astra): launch with
  `gcloud run jobs execute --async --format=value(metadata.name) --flags-file=-` (stdin
  JSON `{"--args": [...]}`) and `CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1`, poll
  `gcloud run jobs executions describe`, and offer optional interactive `--email` input so
  arguments with commas never split, execution names are captured on failure, and emails
  stay out of `gcloud`'s argv, local `gcloud` logs and shell history.
- **D3** (owner, 2026-12-23, `STY-260` grilling R2 #2a, with Copilot Astra 6.3): never
  automatically open unrelated `ENABLED` versions of `platform-operator-output` when logs
  are missing or a run fails with uncertain commitment; instead report outcome unknown,
  list candidate version metadata only, and require deliberate
  `--resume <execution> --version <number>` recovery with full parent-job and payload
  envelope verification and a preserved non-zero exit code when commitment is uncertain.
- **D4** (owner, 2026-12-23, `STY-260` grilling R2 #3a, with Opus; refines `STY-260` D1):
  narrow before/after metadata-only leftover enabled-version warnings to the three
  output-producing commands (`roadmaps-create-tenant`, `roadmaps-invite-admin`,
  `roadmaps-lookup-person`) so operators running the four audit-only commands need zero
  Secret Manager IAM (`STY-267`'s ~24-hour unread-version cleanup remains the hard gate
  before real invitations or lookup hits).

## Starting point

Audited at `ce42f6f51`:

- Each platform CLI's `launch.command` (and therefore the Secret Manager payload's
  `command` field) is the **bare** name without the `roadmaps-` prefix (`create-tenant`,
  `invite-admin`, `lookup-person`), whereas the Cloud Run Job name carries the `roadmaps-`
  prefix (`roadmaps-create-tenant`, `roadmaps-invite-admin`, `roadmaps-lookup-person`).
- Installed `gcloud` SDK (`595.0.0`) implements `--flags-file=-` reading YAML/JSON from
  stdin (`calliope/cli.py`), accepts JSON list values for `--args`, and has no
  `gcloud run jobs executions wait` subcommand (waiting uses `--wait`, which errors
  without reliably printing the execution object on failure, or `--async` + polling
  `gcloud run jobs executions describe`).
- `create-tenant` and `invite-admin` call `job.deliver(...)` **before** `COMMIT` (so a
  `platform.failed` run after delivery may or may not have committed), whereas
  `lookup-person` commits its `platform_audit_log` row **before** delivery and exits 1
  with `person.not_found` (delivering nothing) on a zero-match miss (`STY-104`, `STY-259`).
- `infra/scripts/sql_answer.py` + `infra/tests/test_sql_answer.py` is the repository's
  existing pattern for stdlib-only Python operator scripts tested via `infra/ci/verify.sh`.

## Out of scope

- `pre-prod` Terraform module, network, secrets and `audit-logs` bucket
  ([STY-260](STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md)).
- Live `pre-prod` execution proof and custom time-bound operator IAM role
  ([STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)).
- ~24-hour unread `platform-operator-output` version cleanup and alerting
  ([STY-267](STY-267-pre-prod-retention-purges-and-locked-audit-export.md)) and standing
  PAM / two-person start-right governance
  ([STY-268](STY-268-pre-prod-security-alerts-and-operator-start-rights.md)).
