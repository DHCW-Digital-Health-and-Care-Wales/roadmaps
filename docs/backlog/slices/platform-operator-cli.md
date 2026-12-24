# Platform operator CLI and live `pre-prod` validation

- **Goal**: Platform operators can run all seven audited single-command CLIs locally (and in
  the production container image) for tenant creation, Admin invitation/revocation (with
  existing-member promotion on redemption), cross-tenant person lookup, disable/re-enable
  and identity removal — and then deploy and validate the seven hosted Cloud Run Jobs live
  in `pre-prod` inside its zero-real-data boundary (including Secret Manager output
  delivery, `infra/scripts/run_platform_job.py`, Cloud Audit Log `execution_id` join, live
  `200` Cloud CDN proof on a disposable smoke tenant, and a verified `pre-prod`-only clean
  baseline reset), leaving the first real-person sign-in to `STY-269`, and promotion,
  `lookup-person`/`disable-person`/`enable-person` success and `remove-identity`
  last-identity refusal live proofs to `STY-122` (and multi-identity `remove-identity`
  success to `EPC-028`).
- **Status**: Active — grilled (2026-12-22, R1–R2 with Opus) and sized (2026-12-23);
  12-step path; Steps 1 to 6 (`STY-254` with `STY-255`, `STY-262`, `STY-104`, `STY-263`,
  `STY-259`, `STY-256`), Step 8 (`STY-257`), Step 9 (`STY-260`) and Step 10 (`STY-270`) are Done; external DNS is
  live and the `pre-prod`/`prod` organisation-policy preflight completed on 2026-12-23 (`DEF-077`, Done,
  aligned `infra/org-policies.json` ahead of Step 7 `STY-264`), Steps 7 and 11
  (`STY-264`, `STY-258`) are `Proposed`, and Step 12 (`STY-261`) is
  `Placeholder` awaiting story grilling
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

The five API stories landed first: `STY-254`, `STY-262`, `STY-104`, `STY-263` and `STY-259`.
The last two build on `STY-104`'s runner and `STY-254`'s shared Cloud SQL IAM DB auth hook,
hosted URL validator, scoped metadata-token helper and connect-only cold-VPC retry. All five
run locally and need no GCP credentials.

The infrastructure track is what remains. `STY-255` (Done) wrote the project bootstrap,
organisation policies per environment and image registry, `STY-256` (Done) `pre-prod`'s
foundation Terraform, `STY-257` (Done) its edge, `STY-260` (Done) its platform operator
jobs and `STY-270` (Done) the Python operator wrapper. Next comes its first live session
(`STY-264`, granting all five caller roles and taking the `europe-west2` clean-empty baseline
backup). `STY-258` joins both tracks, deploying and migrating the application and proving the
edge live, before the live zero-real-data CLI + CDN `200` + clean-reset proof (`STY-261`).

[`pre-prod` editor with DHCW Google sign-in](pre-prod-editor-with-google-sign-in.md) runs in
parallel and shares every record below. Any real sign-in, in any tenant, waits for
`STY-261`'s reset and every real-data gate in `STY-265`–`STY-268`.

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
  `STY-261` D1, `STY-121` D11)**: `STY-261` uses a disposable smoke tenant (never `dhcw`),
  proves live `create-tenant`/`invite-admin`/`revoke-invitation`, `/invitations/lookup`,
  live `200` Cloud CDN cache hit + `?x=1`/`?x=2` normalisation, person-command IAM DB
  auth/refusals, `ROADMAPS_*` override refusal and Cloud Audit Log `execution_id` join,
  then restores `STY-264`'s `europe-west2` clean-empty baseline backup + `api:migrate` +
  `terraform plan` drift check (under a `pre-prod`-only time-bound custom IAM role and
  runbook commands, no wipe script) and confirms `404` after CDN TTL expiry. The baseline
  backup and reset custom role stay until testing on `STY-269`'s temporary tenant ends, then
  retire before `STY-122` creates `dhcw` (`STY-121` D14, owner, 2026-12-23).
- **Backstop & real-person proofs come later**: this slice stops at synthetic data. For
  `pre-prod`, the ~24-hour unread Secret Manager version backstop (hard gate before real
  invitations or lookup hits), scheduled retention purges and 2-year audit log export are in
  `STY-267`, alerting (including `cloudsql.instances.restoreBackup`) in `STY-268` and the
  first real Google Workspace sign-in in `STY-269` (owner, 2026-12-23). Live
  `lookup-person`/`disable-person`/`enable-person` success, `remove-identity` last-identity
  refusal and `prod` platform jobs remain in `STY-122` (with live multi-identity
  `remove-identity` success moving to `EPC-028` once Phase 2 Entra linking is live).

API records follow
[EPC-024's delivery notes](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md);
hosting records follow `infra/AGENTS.md` and
[Google Cloud hosting](../../operations/google-cloud-hosting.md).

| Step | Epic                                                                           | Story                                                                                                                                                       | Scope to cover                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)     | Direct private-IP Cloud SQL IAM DB auth (`(url, mode)` validator, scoped metadata token helper, connect-only cold-VPC retry; ✅ Done). [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md), in parallel: project bootstrap, organisation policies and image registry (✅ Done).                                                                                                                                                   |
| 2    | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-262](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md)          | `redeem_invitation` promotes an existing active member on a platform Admin invitation, with its narrow grants and policies (✅ Done; no dependency on Step 1).                                                                                                                                                                                                                                                                                                                                                                |
| 3    | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)  | Shared fail-closed runner, mounted `/run/roadmaps/platform.json`, `urllib.request` Secret Manager delivery, `CLOUD_RUN_TASK_COUNT != 1` refusal and `create-tenant` (✅ Done).                                                                                                                                                                                                                                                                                                                                                |
| 4    | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)                     | `invite-admin` (valid-pending refusal) and `revoke-invitation` on Step 3's runner (✅ Done).                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5    | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-259](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) | `lookup-person`, `disable-person`, `enable-person`, `remove-identity` (`sessions.identity_id` nullable `ON DELETE SET NULL`), caller-only disabled-person race fix and local tests (✅ Done).                                                                                                                                                                                                                                                                                                                                 |
| 6    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)       | `pre-prod` foundation Terraform (after `STY-255`), including dormant `platform` & `purge` Cloud SQL IAM logins and `backup_configuration.location = "europe-west2"` (✅ Done).                                                                                                                                                                                                                                                                                                                                                |
| 7    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-264](../EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md)                             | First live `pre-prod` session (after Step 6, [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) and [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md); external `NS` publication is live and the org-policy preflight completed on 2026-12-23): org policies, public DNS, foundation apply, passwordless `bootstrap.sql`, all five caller-role grants and the `europe-west2` clean-empty baseline backup (`Proposed`). |
| 8    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)   | Reusable edge Terraform module in `pre-prod`: HTTPS LB, DNS-01 TLS, Cloud Armor, CDN and restricted request logs (✅ Done).                                                                                                                                                                                                                                                                                                                                                                                                   |
| 9    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md)               | Reusable `infra/modules/platform-operator/` Terraform module for all 7 `pre-prod` platform Cloud Run Jobs (nullable `platform_image`, dedicated subnet + `/30` route + `secretmanager.googleapis.com` private DNS, VPC default-route removal, Terraform-managed `platform-config`, write-only `platform-operator-output`) and dedicated `audit-logs` bucket (`run.googleapis.com` `DATA_WRITE`) (✅ Done).                                                                                                                    |
| 10   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md)                                | Executable stdlib-only Python operator wrapper (`infra/scripts/run_platform_job.py`, `--async`, `--flags-file=-`, authoritative envelope check, metadata-only lost-commit recovery, `--resume`, output-only leftover warnings), direct-data tests and invocation runbook (Done).                                                                                                                                                                                                                                              |
| 11   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-258](../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)                          | Live `pre-prod` application: digest copy including `STY-104`, `STY-262`, `STY-263` and `STY-259`, OAuth client, `api:migrate` and edge proof (`Proposed`).                                                                                                                                                                                                                                                                                                                                                                    |
| 12   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-261](../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)                                   | Live zero-real-data `pre-prod` platform CLI proof on a disposable smoke tenant, live `200` CDN cache-hit/`?x=1` proof, Cloud Audit Log join & `--email` DPIA check, and verified `pre-prod`-only baseline restore (`Placeholder`).                                                                                                                                                                                                                                                                                            |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-22, slice grilling R1 #5a)**:
  - `EPC-023`: [STY-121](../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) (`prod` provisioning, Cloud Deploy promotion pipeline and HA/PITR restore drill) — `pre-prod` already holds a live migrated database and deployed image after `STY-258`, so `prod` provisioning is not a technical prerequisite for zero-real-data `pre-prod` CLI validation (`STY-122`'s `prod` rollout and real-data controls still wait on `STY-121`).
  - `EPC-025`–`EPC-028`, `EPC-030`, `EPC-031`: remaining editor, roadmap-drafting, Entra and design-system stories are independent of platform operator CLI delivery and live `pre-prod` validation.
