# STY-260: `pre-prod` platform operator Cloud Run Jobs Terraform and `gcloud` wrapper

- **Status**: Needs grilling — all six hard prerequisites (`STY-254`, `STY-256`, `STY-257`,
  `STY-104`, `STY-263`, `STY-259`) are Done; open design questions below ready to settle
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md) (hard),
  [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md) (hard),
  [STY-259](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §STY-104 / STY-259 amendments, ADR-019
  §Platform operators & §STY-104 / STY-259 amendments, ADR-020, ADR-021

## Summary

Adds the `pre-prod` Terraform definitions and operator shell wrapper for all seven
single-command ADR-019 platform operator Cloud Run Jobs (`roadmaps-create-tenant`,
`roadmaps-invite-admin`, `roadmaps-revoke-invitation`, `roadmaps-lookup-person`,
`roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity`), wiring
their dedicated subnet and `secretmanager.googleapis.com` private DNS, mounted
`/run/roadmaps/platform.json` config, `platform-operator-output` Secret Manager secret,
`run.googleapis.com` `DATA_WRITE` audit logging routed to `STY-257`'s restricted bucket,
and `infra/scripts/run-platform-job.sh`. Runs zero live GCP changes; live `pre-prod`
proof follows in `STY-261`.

## Open questions

- **Q1**: Dedicated third subnet, private DNS and Google API VIP — how should the seven
  platform Cloud Run Jobs reach Secret Manager without opening general internet egress?
  - (a) Dedicated third subnet using `restricted.googleapis.com` (`199.36.153.4/30`) with a
    private Cloud DNS zone scoped solely to `secretmanager.googleapis.com` (never
    `*.googleapis.com`, so the editor's Google sign-in traffic is untouched) and VPC egress
    firewall allowing only `tcp:5432` to Cloud SQL and `tcp:443` to the VIP, accepting the
    residual risk that `tcp:443` to the VIP can reach other Google projects' APIs
    (recommended) — keeps zero general internet egress and avoids Cloud NAT.
  - (b) Route platform jobs through Cloud NAT with destination-pinned Cloud NGFW rules —
    adds NAT/NGFW cost and complexity ahead of `STY-265`'s editor egress review.
- **Q2**: `run.googleapis.com` `DATA_WRITE` audit log routing — where should Cloud Run Job
  execution audit logs land in `pre-prod` ahead of `STY-267`'s 2-year retention-locked export?
  - (a) Route to `STY-257`'s existing restricted `europe-west2` log bucket (excluded from
    `_Default`) until `STY-267` adds the 2-year locked export (recommended) — keeps
    `RunJob` arguments (including `--email`) out of `_Default` with no extra bucket.
  - (b) Create a separate restricted bucket for platform job audit logs now — splits
    pre-`STY-267` log management across two restricted buckets.
- **Q3**: Sizing split (per D2) — should `infra/scripts/run-platform-job.sh` and its shell
  tests stay in `STY-260` alongside the Terraform, or split into a separate story?
  - (a) Keep both in `STY-260` (recommended) — one review covers the job definitions,
    audit-log contract and operator wrapper together before `STY-261`'s live proof.
  - (b) Split the shell wrapper into its own story — smaller PRs, at the cost of
    coordinating two reviews before `STY-261` (the wrapper consumes the CLIs' post-commit
    log and payload contract rather than Terraform's audit-log routing).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill:_

- **Platform Cloud Run Jobs (`infra/envs/pre-prod/`)**: seven single-command Cloud Run
  Jobs (`max_retries = 0`, single task) guarded by a nullable `platform_image` variable
  (requiring a provenance-verified digest from `pre-prod`'s own Artifact Registry, zero
  `ROADMAPS_*` env vars), each placing its entire fixed isolated-mode argv in Cloud Run's
  immutable `command` field with `args` unset
  (`["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-<cmd>"]`) so
  `RunJob` `ContainerOverride.args` can only supply CLI flags and never inject `-c`, running under
  `STY-256`'s `platform` service account (isolated from the app-deployer SA) with
  per-secret `roles/secretmanager.secretAccessor` on the Cloud SQL CA secret (mounted at
  `/run/cloud-sql/server-ca.pem`, the one path the API admits, `STY-254`) and on the shared
  `/run/roadmaps/platform.json` config secret mounted at a **pinned numeric secret
  version** (never `latest`), with zero standing `roles/secretmanager.secretVersionAdder`
  on that config secret (writes and IAM changes alerted in `STY-268`).
- **Out-of-band delivery secret**: one standard `europe-west2` `user_managed` Secret
  Manager secret (`platform-operator-output`, with no `version_destroy_ttl`) granting
  write-only `roles/secretmanager.secretVersionAdder` to the `platform` SA (never read)
  and zero standing operator grants (read+destroy granted time-bound during live runs and
  settled with PAM/two-person IAM in `STY-268`; must split if lookup rights ever widen
  beyond full platform operators).
- **Network & audit logging**: dedicated third subnet (Private Google Access ON, Direct
  VPC Egress `ALL_TRAFFIC`, no Cloud NAT, firewall allowing only `tcp:5432` to Cloud SQL
  and `tcp:443` to the Private Google Access VIP) plus private DNS for
  `secretmanager.googleapis.com`; enable `run.googleapis.com` `DATA_WRITE` audit logging
  and route to `STY-257`'s restricted `europe-west2` bucket.
- **Operator wrapper (`infra/scripts/run-platform-job.sh`)**: shellchecked bash script
  using the operator's `gcloud` session to execute a named job with `--wait`. For the
  three output-producing commands (`roadmaps-create-tenant`, `roadmaps-invite-admin`, and
  successful `roadmaps-lookup-person`), it polls Cloud Logging with a bounded retry using
  a strict filter on `resource.type="cloud_run_job"` plus the exact job and execution
  labels for that execution's post-commit `secret_version` (never `latest`), validates
  `^[0-9]+$` and passes the version after `--`, verifies that the fetched JSON payload's
  `execution_id` and `command` match the execution it started (so a forged project log
  entry cannot steer the wrapper to print or destroy another secret version), prints the
  payload once to stdout (never a temp file), and `trap`-destroys that exact version; for
  the four audit-only commands (`roadmaps-revoke-invitation`, `roadmaps-disable-person`,
  `roadmaps-enable-person`, `roadmaps-remove-identity`), it exits directly without
  polling for a secret version. Before and after each run it warns on any leftover
  enabled versions (documented beside raw `gcloud` commands in
  `docs/operations/google-cloud-hosting.md`).
- **Tests**: mocked `terraform test` suites covering ADR-018/ADR-019 guards, immutable
  absolute-path `python -I` `command` with `args` unset, nullable `platform_image`,
  mount-path separation, pinned numeric config secret version, write-only
  `platform-operator-output` IAM, subnet/DNS isolation and `run.googleapis.com`
  `DATA_WRITE` log routing, plus wrapper shell tests covering output-producing,
  mismatched-payload refusal and audit-only success paths, `pnpm repo:shellcheck`,
  `pnpm infra:verify` and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-22, with Opus): split `pre-prod` platform jobs Terraform and the
  shellchecked `infra/scripts/run-platform-job.sh` wrapper out of `STY-122` so they can
  build ahead of `STY-121`'s `prod` rollout; keep the ~24-hour unread Secret Manager
  version cleanup/alert backstop in `STY-122` (hard gate before real invitations or lookup
  hits) while the wrapper warns on leftover enabled versions before and after each run.
- **D2** (owner, 2026-12-23, refine-sizing 3a): keep this story whole for now. Its grilling
  decides whether `infra/scripts/run-platform-job.sh` and its shell tests split from the
  Terraform, since the wrapper needs only the CLIs' post-commit log and payload contract.
- **D3** (owner, 2026-12-23): D1's unread-version backstop moves from `STY-122` to `STY-267`
  for `pre-prod`. It is still a hard gate before real invitations or lookup hits.
