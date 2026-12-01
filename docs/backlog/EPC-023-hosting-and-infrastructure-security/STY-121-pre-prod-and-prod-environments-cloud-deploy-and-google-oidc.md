# STY-121: Pre-prod and prod environments with Cloud Deploy promotion and Google Workspace OIDC

- **Status**: Placeholder — waits on `STY-119`, `STY-120`, provisioning of the `pre-prod`
  and `prod` GCP projects, and owner-recorded Phase 1 cyber security sign-off in
  `docs/analysis/identity-threat-model.md` §7
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-119](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md) (hard),
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §The API runs the sign-in & §EPC-024
  amendments, ADR-019 §Platform operators, ADR-020
- **Suggested model**: Opus — multi-project promotion within cross-project SA org policy,
  SLSA provenance verification, Secret Manager lifecycle and backup/restore assurance

## Summary

Extends `STY-119`'s reusable Terraform modules to separate **`pre-prod`** and **`prod`**
Google Cloud projects, introduces controlled promotion of immutable, provenance-verified
container image digests across `dev` → `pre-prod` → `prod` with mandatory GCP-side IAM
approval gates independent of GitHub, wires the DHCW Internal Google Workspace OAuth client
via Secret Manager, enables UK backups and point-in-time recovery with a recorded restore
drill, and enforces the remaining project-hardening org policies. Strictly gated on Phase 1
cyber security sign-off before any real data or Google Workspace OAuth credentials are
provisioned.

## Why this is a placeholder

Promotes to `Needs grilling` once `dev` (`STY-119`) is proven, `STY-120`'s edge module is
designed, and two owner decisions are ready:

1. **Promotion topology under `constraints/iam.disableCrossProjectServiceAccountUsage` and
   trust-hierarchy isolation** (a `prod`-capable Cloud Deploy pipeline must **never** live
   in the lower-trust `dev` project):
   - Per-project Cloud Build/Deploy triggers (each project runs with its own separated
     app-deployer SA and read-only `roles/artifactregistry.reader` on the immutable,
     provenance-verified image repository), versus
   - One Cloud Deploy delivery pipeline hosted in a dedicated higher-trust release project
     whose execution SA lives in that release project and holds scoped deploy IAM roles on
     `pre-prod`/`prod` while each target Cloud Run service attaches its own project's
     runtime SA (hosting the `pre-prod`/`prod` image builder and Artifact Registry in that
     dedicated release project removes `dev` from the `prod` build trust chain altogether).
2. **Release trigger convention**: GitHub Releases / semantic tags (which **must** pair
   with a mandatory GCP-side manual approval gate, e.g. Cloud Build
   `approval_config.approval_required = true`, because an actor holding GitHub's ruleset
   bypass credential per `STY-087` D9 can push tags or create releases) versus manual Cloud
   Deploy promotion (`gcloud deploy releases promote` with `requireApproval: true`).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- `infra/envs/pre-prod/` and `infra/envs/prod/` instantiating the shared Terraform modules
  (including `STY-120`'s custom domain, Load Balancer, Cloud Armor and CDN) with separate
  remote state buckets, operator-run `terraform apply` (no auto-`apply` in `pre-prod` or
  `prod`) and project-local user-managed service accounts whose `roles/iam.serviceAccountUser`
  and Cloud Run deploy roles stay scoped per target resource/SA (excluding ADR-019 platform
  operator jobs and `roadmaps_platform`/`roadmaps_purge`).
- Enforced SLSA provenance verification (Binary Authorization or `slsa-verifier` pinned to
  `DHCW-Digital-Health-and-Care-Wales/roadmaps`, `refs/heads/main`, the repo-tracked
  `cloudbuild.yaml` `entryPoint` — rejecting inline build configs — and the trusted Cloud
  Build trigger/project) before promoting any immutable image digest into `pre-prod` or
  `prod`, running `api:migrate` per target environment before traffic shifts, and requiring
  an independent GCP IAM approval gate before `prod` (and on any tag/release trigger).
- Internal DHCW Google Workspace OAuth client (separate from ADR-003's Sheets client,
  redirect URIs for real environments only, never `localhost` in production), with the
  client secret stored in Secret Manager using per-secret IAM bindings (read only by the
  API runtime SA; `gcp-sa-cloudbuild` never holds `roles/secretmanager.admin`), Data Access
  audit logs on and rotation runbook documented.
- Cloud SQL PostgreSQL 18 UK backups and point-in-time recovery verified in `europe-west2`
  (ADR-015), customer-managed encryption key decision aligned with the data protection
  assessment, and a documented restore drill (since restore bypasses history immutability
  triggers).
- Enforce `constraints/iam.disableServiceAccountKeyCreation` and UK-only
  `constraints/gcp.resourceLocations` on `dev`, `pre-prod` and `prod`, plus budget alerts
  and image vulnerability scanning / SBOM attestation checks.
