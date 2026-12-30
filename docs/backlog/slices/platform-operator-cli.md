# Platform operator CLI and live `pre-prod` validation

- **Goal**: Platform operators can run all seven audited single-command CLIs locally (and in
  the production container image) for tenant creation, Admin invitation/revocation (with
  existing-member promotion on redemption), cross-tenant person lookup, disable/re-enable
  and identity removal — and then deploy and validate the seven hosted Cloud Run Jobs live
  in `pre-prod` inside its zero-real-data boundary (including Secret Manager output
  delivery, `infra/scripts/run_platform_job.py`, scoped `_Default` `platform-job-stdout`
  log view, Cloud Audit Log `execution_id` join, and a verified `pre-prod`-only clean
  baseline reset — with deferred live Cloud CDN `200`, anonymous `404` and raw-path proofs
  split to `STY-310` ahead of `prod` while `STY-291` temporary IAP remains active), leaving
  the first real-person sign-in to `STY-269`, and promotion,
  `lookup-person`/`disable-person`/`enable-person` success and `remove-identity`
  last-identity refusal live proofs to `STY-122` (and multi-identity `remove-identity`
  success to `EPC-028`).
- **Status**: Active — grilled (2026-12-22, R1–R2 with Opus) and sized (2026-12-23)
- **Spans**:
  [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)
- **Binding ADRs**:
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)

## Already in place

- `roadmaps_platform` and `roadmaps_platform_definer` database roles, `platform_audit_log`,
  `invitations`, `sessions` and `redeem_invitation` with forced RLS and privilege tests
  ([STY-103](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-103-tenancy-people-roles-memberships-and-access-history-schema.md),
  [STY-106](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-106-oidc-sign-in-server-side-sessions-local-mock-provider-and-me.md),
  [STY-172](../_archive/EPC-025-tenant-members-and-invitations/STY-172-public-invitation-lookup.md),
  [STY-173](../_archive/EPC-025-tenant-members-and-invitations/STY-173-atomic-oidc-invitation-redemption.md))
- Production container image with console-script packaging and `verify-image.sh` checks
  ([STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md))
- Reusable Terraform foundation, keyless Cloud Build pipeline, SLSA provenance pinning and
  delegated `pre-prod` Cloud DNS zone with external parent `NS` delegation live
  ([STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md))
- `pre-prod` and `prod` organisation-policy preflight completed on 2026-12-23 (answers held
  in DHCW's private governance record;
  [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md)
  aligned `infra/org-policies.json` ahead of `STY-264`)

## Path

The API stories come first: `STY-254`, `STY-262`, `STY-104`, `STY-263` and `STY-259`. The
last two build on `STY-104`'s runner and `STY-254`'s shared Cloud SQL IAM DB auth hook,
hosted URL validator, scoped metadata-token helper and connect-only cold-VPC retry. All five
run locally and need no GCP credentials.

The infrastructure track is the project bootstrap, organisation policies per environment and
image registry (`STY-255`), `pre-prod`'s foundation Terraform (`STY-256`), its edge
(`STY-257`), its platform operator jobs (`STY-260`), the Python operator wrapper
(`STY-270`), the bootstrap custom roles / scoped log view / reset runbook (`STY-309`), and
the first live `pre-prod` session (`STY-264`: all five caller roles and
the `europe-west2` clean-empty baseline backup). `STY-258` joins both tracks, deploying and
migrating the application and proving the edge live, before the live zero-real-data CLI +
clean-reset proof (`STY-261`; deferred live Cloud CDN `200` and IAP retirement sit in
`STY-310` ahead of `prod`).

[`pre-prod` editor with DHCW Google sign-in](pre-prod-editor-with-google-sign-in.md) runs in
parallel and shares every record below. Any real sign-in, in any tenant, waits for
`STY-261`'s reset and every real-data gate in `STY-312`, `STY-266`, `STY-265`, `STY-267`,
`STY-268`, `STY-314` and `STY-313`.

Sizing settled on 2026-12-23 (owner, refine-sizing 1a, 2a, 3a; `STY-260` grilling R2 #2a):
`STY-104` splits into `STY-262`, `STY-104` and `STY-263`; `STY-258` splits into `STY-264`
and `STY-258`; `STY-260` splits out the Python wrapper into `STY-270`; the other six
stories stay whole.

Slice rules settled on 2026-12-22 (owner R1–R2, with Opus):

- **Phase 1 cyber sign-off stands (`STY-258` D3)**: owner confirmed the platform CLI
  additions of `STY-104` and `STY-259` (`STY-262` and `STY-263` now hold part of them) are
  not material to the 2026-12-15 Phase 1 sign-off and do not reopen
  `identity-threat-model.md` §7 (owner-only table untouched).
- **Zero-real-data live proof & `pre-prod`-only clean reset (`STY-256` D3, `STY-264` S3,
  `STY-261` D1, D4, `STY-121` D11)**: `STY-261` uses a disposable smoke tenant (never
  `dhcw`), proves live `create-tenant`/`invite-admin`/`revoke-invitation`, browser-verified
  `/invitations/lookup` and origin `200` past IAP, person-command IAM DB auth/refusals,
  REST negative overrides and Cloud Audit Log `execution_id` join, then restores
  `STY-264`'s `europe-west2` clean-empty baseline backup + `api:migrate` + `terraform
plan` drift check (under `STY-309`'s `pre-prod`-only time-bound custom IAM role and
  manual runbook commands, no wipe script) and confirms post-reset `404` past IAP
  (deferred live Cloud CDN `200` cache hit, `?x=1`/`?x=2` normalisation, >5-minute TTL
  wipe and raw-path probes moved to `STY-310` ahead of `prod`). The baseline
  backup and reset custom role stay until testing on `STY-269`'s temporary tenant ends, then
  retire before `STY-122` creates `dhcw` (`STY-121` D14, owner, 2026-12-23).
- **Backstop & real-person proofs come later**: this slice stops at synthetic data. For
  `pre-prod`, the 12-hourly unread Secret Manager version backstop (>12h threshold, ≤24h
  max age; hard gate before real invitations or lookup hits), scheduled retention purges
  and 2-year audit log export are in `STY-267`, alerting (including
  `cloudsql.instances.restoreBackup`) in `STY-268` and the
  first real Google Workspace sign-in in `STY-269` (owner, 2026-12-23). Live
  `lookup-person`/`disable-person`/`enable-person` success, `remove-identity` last-identity
  refusal and `prod` platform jobs remain in `STY-122` (with live multi-identity
  `remove-identity` success moving to `EPC-028` once Phase 2 Entra linking is live).

API records follow
[EPC-024's delivery notes](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md);
hosting records follow `infra/AGENTS.md` and
[Google Cloud hosting](../../operations/google-cloud-hosting.md).

<!-- prettier-ignore -->
| Step | Epic | Story | Scope to cover |
| --- | --- | --- | --- |
| 1 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-254` | Direct private-IP Cloud SQL IAM DB auth (`(url, mode)` validator, scoped metadata token helper, connect-only cold-VPC retry). [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md), in parallel: project bootstrap, organisation policies and image registry. |
| 2 | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | `STY-262` | `redeem_invitation` promotes an existing active member on a platform Admin invitation, with its narrow grants and policies (no dependency on Step 1). |
| 3 | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | `STY-104` | Shared fail-closed runner, mounted `/run/roadmaps/platform.json`, `urllib.request` Secret Manager delivery, `CLOUD_RUN_TASK_COUNT != 1` refusal and `create-tenant`. |
| 4 | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | `STY-263` | `invite-admin` (valid-pending refusal) and `revoke-invitation` on Step 3's runner. |
| 5 | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | `STY-259` | `lookup-person`, `disable-person`, `enable-person`, `remove-identity` (`sessions.identity_id` nullable `ON DELETE SET NULL`), caller-only disabled-person race fix and local tests. |
| 6 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-256` | `pre-prod` foundation Terraform (after `STY-255`), including dormant `platform` & `purge` Cloud SQL IAM logins and `backup_configuration.location = "europe-west2"`. |
| 7 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-264` | First live `pre-prod` session (after Step 6, [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) and [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md)): org policies, public DNS, foundation apply, passwordless `bootstrap.sql`, all five caller-role grants and the `europe-west2` clean-empty baseline backup. |
| 8 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-257`, `STY-291` | Reusable edge Terraform module in `pre-prod` (`STY-257`: HTTPS LB, DNS-01 TLS, Cloud Armor, CDN and restricted request logs) and `pre-prod`'s temporary opt-in Load Balancer IAP toggle (`STY-291`, pausing `public-read` CDN while administrators settle the long-term invocation policy). |
| 9 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-260` | Reusable `infra/modules/platform-operator/` Terraform module for all 7 `pre-prod` platform Cloud Run Jobs (nullable `platform_image`, dedicated subnet + `/30` route + `secretmanager.googleapis.com` private DNS, VPC default-route removal, Terraform-managed `platform-config`, write-only `platform-operator-output`) and dedicated `audit-logs` bucket (`run.googleapis.com` `DATA_WRITE`). |
| 10 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-270` | Executable stdlib-only Python operator wrapper (`infra/scripts/run_platform_job.py`, `--async`, `--flags-file=-`, authoritative envelope check, metadata-only lost-commit recovery, `--resume`, output-only leftover warnings), direct-data tests and invocation runbook. |
| 11 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-258` | Live `pre-prod` application: digest copy including `STY-104`, `STY-262`, `STY-263` and `STY-259`, OAuth client, `api:migrate` and edge proof. |
| 12 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-309` | Code-only prep: split operator runner/reader custom roles, `pre-prod`-only SQL reset role and scoped `_Default` `platform-job-stdout` log view in `infra/bootstrap-env/`, `run_platform_job.py` view query, REST policy-v3 job IAM and manual reset runbook. |
| 13 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-261` | Live zero-real-data `pre-prod` platform CLI proof on a disposable smoke tenant behind temporary IAP, Cloud Audit Log join & `--email` DPIA check, browser origin `200` / lookup proof, and verified `pre-prod`-only baseline restore (deferred CDN `200` & IAP retirement in `STY-310` ahead of `prod`). |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-22, slice grilling R1 #5a)**:
  - `EPC-023`: `STY-121` (`prod` provisioning, Cloud Deploy promotion pipeline and HA/PITR restore drill) — `pre-prod` already holds a live migrated database and deployed image after `STY-258`, so `prod` provisioning is not a technical prerequisite for zero-real-data `pre-prod` CLI validation (`STY-122`'s `prod` rollout and real-data controls still wait on `STY-121`).
  - `EPC-025`–`EPC-028`, `EPC-030`, `EPC-031`: remaining editor, roadmap-drafting, Entra and design-system stories are independent of platform operator CLI delivery and live `pre-prod` validation.
