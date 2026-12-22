# STY-261: Live `pre-prod` platform CLI proof, CDN `200` proof and clean baseline reset

- **Status**: Placeholder — split from `STY-122` (2026-12-22); promotes to `Needs grilling`
  once `STY-258` and `STY-260` are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  [STY-260](STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §STY-104 / STY-259 amendments, ADR-019
  §Platform operators & §STY-104 / STY-259 amendments, ADR-020, ADR-021

## Summary

Applies `STY-260`'s seven platform operator Cloud Run Jobs to `pre-prod` under `STY-121`
D2 host isolation, validates them live inside `STY-258`'s zero-real-data boundary using a
disposable smoke tenant, proves the live `200` Cloud CDN cache hit and `?x=1`/`?x=2`
query-string normalisation (pulled forward from `STY-122`), checks Cloud Run `RunJob`
`--email` audit-log capture for the DPIA, and then executes and verifies the first
`pre-prod`-only Cloud SQL clean-empty baseline restore — leaving `pre-prod` empty with
zero real data, zero invitations and zero standing operator grants.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-258` and `STY-260` are delivered, to confirm the
exact live proof checklist, the `pre-prod`-only custom IAM reset role's minimal permission
set, and the operator runbook commands in `docs/operations/google-cloud-hosting.md`.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Apply & time-bound operator proof (`STY-121` D2 host isolation)**: apply `STY-260` on
  `pre-prod` with `platform_image` set to the `STY-258` provenance-verified digest
  containing `STY-104` and `STY-259` (repeating provenance verification, Trivy scan,
  digest copy and `api:migrate` only if `STY-258` shipped an earlier digest), populate
  `/run/roadmaps/platform.json` out of band, and grant a time-bound operator role (removed
  at clean-up, leaving zero standing start rights and not pre-empting `STY-122`'s PAM
  decision).
- **Live zero-real-data CLI & CDN `200` proof (disposable smoke tenant, never `dhcw`)**:
  - Run `roadmaps-create-tenant` via `infra/scripts/run-platform-job.sh` with a clearly
    disposable slug and synthetic unassigned email (never redeemed or emailed): prove
    Secret Manager write, exact-version read, `trap`-destroy, zero token in Cloud Logging,
    and live `POST /api/v1/invitations/lookup` returning `200`.
  - Prove live `200` `GET /api/v1/public/<smoke-slug>/roadmaps` (`Cache-Control: public,
max-age=300`), Cloud CDN cache hit, and `?x=1`/`?x=2` query-string normalisation.
  - Run `roadmaps-revoke-invitation` (proving `/invitations/lookup` flips to `404`),
    `roadmaps-invite-admin` and a second revoke (leaving zero open invitations).
  - Run `roadmaps-lookup-person` (valid-UUID & known-tenant zero-match misses) and
    `roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity` on an
    unknown UUID (proving IAM DB auth, `EXECUTE` and fail-closed no-match refusals —
    real-person success paths stay in `STY-122` with the first real Google sign-in).
  - Prove one `ROADMAPS_*` `RunJob` override refusal live on Cloud Run, confirm the
    `platform` SA cannot read `platform-operator-output` and an ungranted principal cannot
    start a job, and join the post-commit JSON log `execution_id` to Cloud Run's `RunJob`
    Data Access audit log (recording whether `--email` appears in audit logs or execution
    details for the DPIA).
- **`pre-prod`-only clean reset & verification**:
  - Define the `pre-prod`-only custom IAM reset role (time-bound, bound only in `pre-prod`,
    zero `prod` Cloud SQL grant held during a reset: `cloudsql.instances.restoreBackup`,
    backup/instance read, `api-migrate` execute) and document the manual `pre-prod`-only
    runbook commands (no `--quiet`, no reusable wipe script taking `--project`, plus the
    refresh procedure if `bootstrap.sql`/logins ever change).
  - After recording audit-join evidence and destroying any leftover
    `platform-operator-output` versions, restore `STY-258`'s `europe-west2` clean-empty
    baseline backup, run `api-migrate` with the deployed `migration_image`, verify a clean
    `terraform plan` (catching any Cloud SQL `backup_configuration` reset) and confirm
    `DISALLOW_DATA_API`, `sslMode`, SQL user list, private IP and server CA match.
  - Wait >5 minutes for CDN TTL expiry and confirm
    `GET /api/v1/public/<smoke-slug>/roadmaps` answers `404`, proving the wipe end to end.
  - Remove temporary operator grants, record before/after full IAM/SQL/Secret Manager
    inventory diffs privately, and promote verified threat-model rows without touching §7.

## Decisions

- **D1** (owner, 2026-12-22, with Opus): keep `STY-261` strictly inside `STY-258`'s
  zero-real-data boundary using a disposable smoke tenant (never `dhcw`), pull `STY-258`'s
  deferred live `200` Cloud CDN cache-hit and `?x=1`/`?x=2` proof forward here, and reset
  `pre-prod` back to empty afterwards via `STY-258`'s on-demand `europe-west2` Cloud SQL
  clean-empty baseline backup (`gcloud sql backups restore` + `api:migrate` + `terraform
plan` drift check, guarded by a `pre-prod`-only time-bound custom IAM role and runbook
  commands with no wipe script). Retire the baseline backup and reset custom role
  immediately before the first real staff sign-in enters `pre-prod` (`STY-121` D11,
  `STY-122`).
