# STY-313: `pre-prod` pre-real-data access review, secret rotation and audit-log reconciliation

- **Status**: Proposed — split from `STY-265` grilling (2026-12-30, R1–R2, with Opus);
  owner begins rolling `CHO-147` captures immediately ahead of `2027-01-22`/`2027-01-23`
  deadlines
- **Type**: Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-261` (hard — closes the final empty-project host exception before secret rotation
  and final capture),
  `STY-312` (hard),
  `STY-266` (hard),
  `STY-265` (hard),
  `STY-267` (hard),
  `STY-268` (hard),
  `STY-314` (hard — this story closes last, immediately ahead of `STY-269`)
- **Binding ADRs**: ADR-018, ADR-019 §Platform operators, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Executes the final pre-real-data assurance gate on `pre-prod`, `dev`, `prod` and inherited
ancestor scopes before real staff sign in (`STY-269`). Closes the empty-project host
exceptions (`STY-240`, `STY-264`, `STY-258`, `STY-261`), rotates `pre-prod`'s
`google-client-secret` once from an isolated host, reconciles continuous rolling `CHO-147`
and all-principal `audit-logs` captures across the full session history, and records DHCW
platform-team confirmation of ancestor IAM, IAP and aggregated log-sink boundaries. Rolling
captures begin immediately without waiting on code stories.

## Scope

Operator-run isolated-host verification, secret rotation, rolling cross-scope audit-log
captures (starting ahead of the `2027-01-22` and `2027-01-23` 30-day retention deadlines),
platform-team ancestor confirmation, private governance-record filing, and public-safe
completion notes in this record and `docs/operations/google-cloud-hosting.md`.

## Acceptance criteria

### S1: Rolling continuous cross-scope audit-log captures and all-principal `audit-logs` reconciliation leave zero retention gaps (D1, D2)

**Given** 30-day Data Access and Policy Denied retention in `audit-logs` and `_Default`
across `pre-prod`, `dev`, `prod` and inherited ancestor scopes (expiring from `2027-01-23`
for `STY-264`'s `2026-12-24` session)
**When** the owner (on an isolated `STY-121` D2 host, following
`docs/operations/google-cloud-hosting.md` _Review an operator session's audit logs_) runs
rolling non-overlapping `CHO-147` captures starting **immediately** (without waiting for
`STY-312`/`STY-265`–`STY-268`/`STY-314`):

- `STY-264` window captured by **`2027-01-22`**;
- `STY-258` initial window from `2026-12-25` captured by **`2027-01-23`**;
- each subsequent capture starting where the previous capture ended, no later than **29
  days** after the oldest uncaptured entry (e.g. next due by ~`2027-02-20` after a
  `2027-01-22` capture), continuing through verified post-`STY-261` revocation and all
  pre-real-data temporary-grant sessions;

**Then** zero retention gaps open (hard stop returning to the owner if any gap opens)
**And** alongside `review_operator_audit_logs.py` (which excludes successful Data Access
calls by unrelated principals, including service accounts), an explicit **all-principal**
`audit-logs` query across the continuous window reconciles:

- every `AccessSecretVersion` on `google-client-secret` and `platform-operator-output` by
  any principal;
- every Cloud Run job execution's service account and command (including `STY-261` S4's
  one-off diagnostic job);
- `STY-261`'s `infra/bootstrap-env/` custom-role, log-view and bootstrap-state bucket
  entries.

### S2: Host re-qualification, post-revocation inventory diff and `google-client-secret` rotation complete in strict order (D1)

**Given** `STY-261`'s final empty-project exception closed and `STY-312`, `STY-266`,
`STY-265`, `STY-267`, `STY-268` and `STY-314` delivered
**When** the operator runs the final pre-`STY-269` clean-up from an isolated `STY-121` D2
host
**Then** in strict order:

1. confirm operator/approver host re-qualification under `STY-121` D2 across every agent
   host (verified `gcloud` and ADC revocation on pause and at `STY-261` close, host browser
   sign-out, private temporary directories and saved plans deleted, staged `STY-240` /
   `STY-264` / `STY-258` / `STY-261` private evidence moved off the host into DHCW's
   private governance record and deleted, and host session-transcript disposition recorded);
2. take a fresh post-revocation full inventory diff on `pre-prod` and `prod` (standing IAM,
   inherited grants, service accounts, `0` user-managed keys, bucket/registry/secret/DNS/SQL
   state) confirming zero lingering temporary grants (`STY-121` D8, D9, D15, D17);
3. rotate `pre-prod`'s `google-client-secret` once from the isolated host following
   `docs/operations/google-cloud-hosting.md` (_Set or rotate the Google sign-in secret_;
   treating v1 as exposed because Stages 4 and 5 temporarily held
   `roles/secretmanager.admin`): add the new client secret in Google Cloud Console's OAuth
   client, upload it to Secret Manager, update `google_client_secret_version` via reviewed
   bounded apply under `pre-prod-infra-apply`, verify the new secret works via `STY-314`'s
   bogus-code diagnostic (`invalid_grant`, not `invalid_client`), then **delete the old
   secret in Google's OAuth client** as well as destroying Secret Manager v1.

### S3: DHCW platform team confirms ancestor IAM, IAP and aggregated log-sink boundaries (D1)

**Given** `pre-prod`, `dev`, `prod` and their ancestor folder/organisation scopes
**When** the operator completes the platform-team ancestor checklist (`STY-265` D7,
`STY-121` D9) before any real data enters `pre-prod`
**Then** DHCW's platform team confirms (recorded in DHCW's private governance record, zero
private identifiers committed here):

- **(a)** no unexpected inherited ancestor folder/organisation or group principals hold:
  - read or add rights on `google-client-secret`, `platform-config` or
    `platform-operator-output`;
  - IAP accessor or Cloud Run invoker rights;
  - `run.jobs.run`, `run.jobs.runWithOverrides` or `run.jobs.update`;
  - `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get` (cross-project backup
    restore source), `cloudsql.instances.clone` or `cloudsql.instances.export`;
  - `logging.views.access` or (where `STY-261` S4 confirms `--email` capture there)
    inherited `run.executions.get`/`list` or `_Required` log-read roles on `pre-prod`;
  - `cloudbuild.builds.approve`, trigger edit or `cloudbuild.builds.create`;
  - `actAs`, `getAccessToken`, `getOpenIdToken`, `signBlob`, `signJwt`,
    `implicitDelegation` or `iam.serviceAccountKeys.create` on the deployer, checker,
    `infra-apply` or workload service accounts;
  - `resourcemanager.projects.setIamPolicy` (project IAM admin / owner);
  - `pubsub.topics.publish` on `promote-check-start` or `promote-deploy-wake`;
- **(b)** no ancestor folder/organisation IAP setting enables `allowHttpOptions` or
  `gcipSettings`;
- **(c)** no ancestor folder/organisation aggregated log sink copies `pre-prod` request
  logs out of `europe-west2` or to a broader reader set.

## Tests

- Live isolated-host `CHO-147` (`infra/scripts/review_operator_audit_logs.py`) and
  all-principal `audit-logs` queries, full before/after inventory diffs, live secret
  rotation verification, and privately recorded platform-team confirmation.
- `pnpm repo:test` and `pnpm test:docs` (noting `build/public-identifiers.test.ts` scans
  `infra/`, the hosting runbook and eval files, so also run manual review and the
  identifier-pattern search across all other changed records per `infra/AGENTS.md`).

## Decisions

- **D1** (owner, 2026-12-30, `STY-265` grilling R1 #12, with Opus): split `STY-265` D4, D6
  and D7 (carrying `STY-121` D8, D9, D15 and D17) into this dedicated closing gate so the
  urgent January audit-log captures start immediately without waiting on code stories, and
  this story closes last immediately before `STY-269` (after every temporary-grant session
  finishes).
- **D2** (owner, 2026-12-30, `STY-265` grilling R1 #12): owner confirmed they will execute
  the `2027-01-22` (`STY-264`) and `2027-01-23` (`STY-258`) captures directly from an
  isolated host, followed by rolling captures at most every 29 days (next due ~`2027-02-20`)
  through `STY-261` revocation and final sign-off.
- **D3** (owner, 2026-12-31, `STY-261` D14, D15 & S4 live findings): (i) `STY-261` S4
  confirmed `--email` is captured across `audit-logs` v1 `data_access`, `_Required`
  `system_event` and v2 Cloud Run Execution resources (`template.containers[].args`), so
  S3(a)'s inherited `run.executions.get`/`list` and `_Required` log-read checks on
  `pre-prod` are mandatory; (ii) before `STY-269` admits real data, confirm
  distinct-principal `run.googleapis.com/creator` attribution (proving `system_event` /
  Execution `creator` names the invoker rather than the job applier when applier and
  operator differ, satisfied by `STY-268` S6 or verified directly here); and (iii) per
  `STY-261` D15, S2(1) verifies the owner's post-`STY-261` `gcloud`/ADC revocation on the
  agent host before real data enters `pre-prod`.

## Out of scope

- `pre-prod` guard rails and `prod` bootstrap (`STY-312`, which enforces `STY-121` D2 host
  isolation as its own live entry gate).
- Repeating `STY-121` D8/D9 access review before real data enters `prod` (`STY-121` /
  `STY-122`).
- Formal Phase 1 DPIA input pack gating `prod` go-live (`CHO-149`).
