# STY-270: Platform operator Cloud Run Job Python wrapper and invocation runbook

- **Status**: Done — delivered in code; first used on live jobs by `STY-261`
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md) (hard),
  [STY-263](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md) (hard),
  [STY-259](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard)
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
**Then** it validates project, region and job name strictly, forces a hardened child
environment (`CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1`, `CLOUDSDK_CORE_LOG_HTTP=false`,
`CLOUDSDK_CORE_DISABLE_PROMPTS=1`, and a fixed non-debug verbosity such as
`CLOUDSDK_CORE_VERBOSITY=error` so inherited operator `gcloud` settings cannot dump
request bodies or secret responses), optionally prompts interactively for `--email` when
requested so typed email addresses stay out of shell history and process arguments, and
runs `gcloud run jobs execute <job> --async --format=value(metadata.name) --flags-file=-`
passing `{"--args": [...]}` as UTF-8 JSON on stdin so commas, spaces, quotes or non-BMP
characters inside values (such as `--name-en` or `--reason`) are never split and arguments
stay out of `gcloud`'s own argv
**And** it reports the returned execution name immediately on stderr, polls
`gcloud run jobs executions describe` against the `Completed` condition with a bounded
deadline longer than the job's 600 s timeout, never automatically resubmits an ambiguous
launch, and captures every child `gcloud` stderr without ever passing raw `gcloud` error
text through to the terminal.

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
**And** for the **three output-producing commands alone**, on a missing log line or
uncertain failure it reports **outcome unknown** on stderr, lists bounded candidate
version **metadata only** (version numbers and creation timestamps within the execution
window), and prints the explicit `--resume <execution> --version <number>` recovery
command
**And** `--resume` strictly validates the supplied execution name before using it in any
Cloud Logging filter, observes and retrieves only (never re-executes a job), verifies the
execution's actual parent job, project and region from `gcloud run jobs executions describe`
(never inferring job ownership from a name prefix), refuses `--version` and makes **zero**
Secret Manager calls when the execution's parent job is an audit-only command, applies
S2's full envelope verification before printing or destroying for output-producing jobs,
warns when recovering a failed invitation run that delivery precedes commit (so an
uncommitted link opens nothing), and preserves a non-zero exit code whenever commitment is
uncertain.

### S4: Audit-only commands, allow-listed refusal reporting and scoped leftover warnings (D4, D5)

**Given** an invocation of one of the four audit-only jobs (`roadmaps-revoke-invitation`,
`roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity`) or any
job that exits non-zero
**When** the execution completes or is interrupted
**Then** the four audit-only commands make **zero** Secret Manager calls across every
outcome (success, refusal, `settings.invalid`, `platform.failed` or interruption), so
operators running them need zero Secret Manager IAM
**And** the three output-producing commands warn on stderr before and after every
completed run (including certain refusals and uncertain outcomes alongside S3's
execution-window candidate listing, omitting the after-run check only when interrupted
before completion) with metadata only (version numbers) of any leftover `ENABLED` versions
of `platform-operator-output`, without accessing their payloads
**And** on a non-zero execution, the wrapper queries Cloud Logging with a strict filter on
`resource.type="cloud_run_job"`, project, location, `job_name`,
`labels."run.googleapis.com/execution_name"` and `log_id("run.googleapis.com/stdout")`
with conflicting-hint refusal — requiring `jsonPayload.execution_id` to equal the
execution whenever present (rejecting any mismatched ID) and permitting it to be absent
**only** for early `settings.invalid` and `platform.invalid_arguments` lines (`launch.py`
and `settings.py` emit those before `runner.run`, while S2 keeps `jsonPayload.execution_id`
mandatory on success events and `secret_version`) — classifies certain refusals
(`platform.refused`, `platform.invalid_arguments`, `settings.invalid`) separately from
uncertain failures (`platform.failed` or missing log per D5's matrix), and prints only
strictly value-validated, ASCII-escaped fields to stderr: `message` from the closed set of
known `platform.*` / `settings.invalid` events, `code` matching a strict identifier
pattern, `instead` strictly from the seven allow-listed job names, `exception_type`
matching a strict dotted-identifier pattern, and `invalid_settings` entries matching
either a known CLI `--*` option name, the fixed literals `python -I` or
`/run/roadmaps/platform.json`, or an identifier-shaped setting/variable name (never
printing raw unvalidated strings).

### S5: Operator invocation runbook, raw `gcloud` equivalents and direct-data tests (D1–D5)

**Given** `infra/tests/test_run_platform_job.py` and `docs/operations/google-cloud-hosting.md`
**When** `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` run
**Then** direct-data unit tests cover hardened child environment construction
(`CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1`, `CLOUDSDK_CORE_LOG_HTTP=false`, prompts off,
fixed verbosity), argument encoding (`--flags-file=-` UTF-8 JSON payload, including commas
and non-BMP characters, and validation), execution status classification across D5's
matrix (including real early-refusal `launch.py` / `settings.py` lines without
`execution_id` as certain refusals, and audit-only failure / interruption making zero
Secret Manager calls), strict log filtering and ambiguous-hint refusal, envelope
verification (match, mismatched `execution_id`, mismatched `command`, malformed JSON),
lost-commit metadata candidate selection (including an unrelated leftover version outside
the execution window), `--resume` execution-name validation and parent-job verification
(including refusing `--version` on audit-only jobs), strict allow-listed refusal
extraction (accepting `--email`, `python -I` and `/run/roadmaps/platform.json` while
rejecting control characters and off-list `instead` values), leftover-version warning
formatting and cleanup failure exit codes without subprocess mock-patch suites (per
`infra/AGENTS.md`)
**And** `docs/operations/google-cloud-hosting.md` documents wrapper usage (including
interactive `--email` prompting, `--resume` recovery, manual destroy, and interpreting
refusal codes) beside the raw `gcloud` commands for all seven jobs, with zero internal
identifiers.

## Tests

- Direct-data unit tests in `infra/tests/test_run_platform_job.py` (automatically
  discovered by `infra/ci/verify.sh`), following `infra/AGENTS.md`'s rule to test pure
  decision logic on direct data rather than `subprocess` mock-patch suites.
- Live end-to-end proof against Google Cloud Run, Cloud Logging and Secret Manager runs in
  [STY-261](../../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (including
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
- **D5** (agent, 2026-12-23, review alignment of S2–S4): terminal outcome matrix governing
  Secret Manager calls, output and exit status:

  | Command type     | Terminal event                                                                | Secret Manager calls                                                              | Output & exit status                                                    |
  | ---------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
  | Output-producing | `success` + logged `secret_version`                                           | Before/after leftover list; exact access + destroy                                | Escaped JSON on stdout; `0` (distinct non-zero if destroy fails)        |
  | Output-producing | Certain refusal (`platform.refused`, `invalid_arguments`, `settings.invalid`) | Before/after leftover list only (no output access)                                | Allow-listed refusal fields on stderr; non-zero                         |
  | Output-producing | Uncertain (`platform.failed`, missing log, or `success` with no version)      | Before/after leftover list + execution-window candidate metadata (no auto-access) | "Outcome unknown" + `--resume <exec> --version <n>` on stderr; non-zero |
  | Output-producing | Interrupted before match                                                      | Before list only (after-list omitted on interrupt; no destroy before match)       | Execution name + `--resume <exec>` on stderr; non-zero                  |
  | Audit-only       | Any (`success`, refusal, `settings.invalid`, `platform.failed`, interrupted)  | **None** (including `--resume`)                                                   | Allow-listed event/status on stderr (`0` on success, non-zero else)     |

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
  ([STY-261](../../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)).
- ~24-hour unread `platform-operator-output` version cleanup and alerting
  ([STY-267](../../EPC-023-hosting-and-infrastructure-security/STY-267-pre-prod-retention-purges-and-locked-audit-export.md)) and standing
  PAM / two-person start-right governance
  ([STY-268](../../EPC-023-hosting-and-infrastructure-security/STY-268-pre-prod-security-alerts-and-operator-start-rights.md)).

## Delivery

### Departures

- **`gcloud` can start a job twice** (agent). The wrapper asks once and never again, but
  `gcloud`'s own HTTP layer sends a request up to five times when Google's answer is lost, and
  has no setting to stop it. It then names only the last run. The jobs' own rules make a second
  run refuse, find nothing left to do or repeat an audited lookup, so S1 holds for the wrapper
  alone. The runbook says how to tell, and D2's mechanism is unchanged.
- **The project is checked by where the execution was asked for** (agent). Cloud Run answers
  with the project's number, which an operator holding only the planned role cannot turn into
  its ID. The job and region are checked against the answer itself, and the log lines by all
  three.
- **`execution.already_applied` is treated as uncertain** (agent), where D5 lists every
  `platform.refused` as certain: it means an earlier attempt of the same run was applied, which
  may have left an output to recover.
- **An argument that does not print is refused before anything starts** (agent), as is
  `--help`. `gcloud` reads the arguments as YAML, which changes some control characters, and a
  job asked for help succeeds having done nothing.
- **An output job does not start if the secret's versions cannot be listed** (agent), since its
  output could not be read either.
- **A job's arguments follow `--`** (agent), and `--prompt-email` asks for `--email`.
- **A few tests run the wrapper's steps against a stand-in session** (agent), given directly
  and patching nothing, since what S2 and S4 forbid is a call that is made or not made.
- **`dev` was read, and one grant made there and removed** (owner, asked during delivery).
  The story promised no live change. The owner allowed `gcloud` for research and a permission
  if one was needed to learn, removed after. The reads were lists, descriptions and the
  project's IAM policy. The one change gave the operator account a time-bound
  `roles/logging.viewer`, since removed, with the IAM bindings confirmed as they were before
  (the runbook's _Changes made by hand_). It showed that a container's JSON line keeps its
  `message` and other fields in `jsonPayload`, where the wrapper looks. No job was run.
- **A run is not checked to be the operator's own** (agent). `--resume` hands over and destroys
  the output of any run its operator can read, so the runbook says to resume only a run you
  started. `STY-261` can show whether an execution names who started it.

### Contract for dependents

- `STY-261`: `infra/scripts/run_platform_job.py`'s exit codes are in its own docstring. An
  operator needs `run.jobs.get`, `run.jobs.run`, `run.jobs.runWithOverrides`,
  `run.executions.get` and to read the project's logs, plus `run.executions.list` to find a run
  whose start was never confirmed. Only a live job can show that its log lines carry the
  `run.googleapis.com/execution_name` label and its execution the
  `cloud.googleapis.com/location` and `run.googleapis.com/job` ones, on which every check
  here rests.
- `STY-260`: the wrapper takes the seven job names, their success events and the secret's name
  as fixed. A new job or event is added to its `JOBS`, and a new option to `NAMED_SETTINGS`, or
  a refusal shows it as `(withheld)`.
- `STY-267`: only a run's own operator should destroy its version, so the clean-up is what
  removes one that nobody accounts for.

### Scenario evidence

The rehearsal ran the real `gcloud` 595.0.0 against a local stand-in for Google's three APIs, in
a container with no network. It is not kept in the repository. No platform job has run on
Cloud Run.

| Scenario | Held by                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/tests/test_run_platform_job.py` (`ParseTest`, `GivenToGcloudTest`); the rehearsal, with a prompted email, commas and an emoji sent whole, and a hostile `gcloud` configuration                                                                         |
| S2 ✅    | The same file (`LoggedEventTest`, `DecideTest`, `ShownTest`, `DriveTest.test_an_output_is_shown_once_then_destroyed`, `DriveTest.test_an_output_nobody_could_read_is_never_a_success`); the rehearsal, with `SIGTERM`, `SIGHUP`, Ctrl-C and a closed `stdout` |
| S3 ✅    | The same file (`DescribedRunTest`, `VersionsTest`, `DriveTest.test_nothing_else_is_shown_or_destroyed`); the rehearsal of a lost log line and `--resume` with `--version`                                                                                     |
| S4 ✅    | The same file (`DriveTest.test_a_job_without_output_never_uses_the_secret`, `ShownTest`); the rehearsal, which counted no Secret Manager call for `roadmaps-disable-person` in any outcome                                                                    |
| S5 ✅    | The runbook's _Run a platform operator job_, whose raw commands ran in the rehearsal as written; `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs`                                                                                                   |
