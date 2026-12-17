# STY-121: Pre-prod and prod environments with Cloud Deploy promotion and Google Workspace OIDC

- **Status**: Placeholder — waits on `STY-120` (which provisions `pre-prod`'s stack) and
  owner-recorded Phase 1 cyber security sign-off in `docs/analysis/identity-threat-model.md`
  §7
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md) (hard)
- **Binding ADRs**: ADR-021, ADR-015, ADR-017, ADR-018 §The API runs the sign-in, §EPC-024
  amendments & §EPC-023 amendments, ADR-019 §Platform operators, ADR-020
- **Suggested model**: Opus — multi-project promotion within cross-project SA org policy,
  SLSA provenance verification, Secret Manager lifecycle and backup/restore assurance

## Summary

Extends `STY-125`'s reusable Terraform modules to the **`pre-prod`** environment stack
`STY-120` provisions and the separate **`prod`** Google Cloud project, introduces
controlled promotion of immutable, provenance-verified
container image digests across `dev` → `pre-prod` → `prod` with a mandatory GCP-side IAM
approval gate, independent of GitHub, before every environment holding real data, wires
the DHCW Internal Google Workspace OAuth client
via Secret Manager, enables UK backups and point-in-time recovery with a recorded restore
drill, and has the project-hardening org policies enforced in both projects. Strictly
gated on Phase 1 cyber security sign-off before any real data or Google Workspace OAuth
credentials are provisioned; real data also waits for `STY-122`'s retention purges,
security-event export and alerting (epic Sequencing), so the first real sign-in is proven
in `STY-122`, not here.

## Why this is a placeholder

Promotes to `Needs grilling` once `dev` (`STY-125`, `STY-126`) is proven, `STY-120`'s edge module is
designed, and two owner decisions are ready (who approves and real identities in
`pre-prod` are answered, D1–D3):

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
   Deploy promotion (`gcloud deploy releases promote` with `requireApproval: true`). A
   GitHub tag or release trigger also publishes that project's ID on the repository's
   public checks (`STY-119` D6).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- `infra/envs/prod/`, and `infra/envs/pre-prod/` extended from `STY-120`, instantiating the
  shared Terraform modules (including `STY-120`'s custom domain, Load Balancer, Cloud Armor
  and CDN, provisioning `prod`'s Certificate Manager DNS-01 authorisation `CNAME` and `A`
  records in `STY-240`'s delegated `prod` Cloud DNS zone, and skipping `prod` bootstrap
  step 4's bucket creation where `STY-240` already created `$PROJECT_ID-bootstrap-state`) with separate
  remote state buckets, no auto-`apply` in `pre-prod` or `prod`, and project-local
  user-managed service accounts whose `roles/iam.serviceAccountUser` and Cloud Run deploy
  roles stay scoped per target resource/SA (excluding ADR-019 platform operator jobs and
  the platform and purge SAs).
- Bounded `terraform apply`: a dedicated infra-apply SA reached only by a just-in-time or
  two-person grant, applying a reviewed saved plan from a commit on `main` (or in Cloud
  Build behind the promotion approval gate) — covering re-applies of `STY-240`'s
  `infra/dns/` in both `pre-prod` and `prod` before either holds real data — never a local
  working tree under a standing personal credential; who can read and write each state
  bucket named, no secret value in state, and guard alerts on project IAM policy changes
  and Cloud DNS zone/record-set changes before any real data enters `pre-prod` or `prod`
  (routed to DHCW security monitoring in `STY-122`), or the residual risk recorded as
  owner-accepted in `TM-63`.
- The promotion step and both stacks refuse `ROADMAPS_ENV` other than `production` or
  unset, `ROADMAPS_LOCAL_MOCK_OIDC_URL`, and more than one container in `pre-prod` and
  `prod` (ADR-018 _EPC-023 amendments_; the Terraform check starts in `STY-120`).
- Enforced SLSA v1.0 provenance verification by a step of our own in the higher-trust
  project (verifying the DSSE signature against a verifying public key pinned in this
  repository — never resolved from the envelope's `keyid` and never relying on archived
  `slsa-verifier`, `STY-119` D18): it checks the signature and builder, then asserts from
  that same verified payload `buildConfigSource.repository`
  (`DHCW-Digital-Health-and-Care-Wales/roadmaps`), `ref` (`refs/heads/main`), `path` (the
  repo-tracked `cloudbuild.yaml`, refusing inline build configs), `triggerUri`, an
  allow-list of substitutions, that the subject is the production image's repository and
  name (so the `dev` tools image, built by its own trigger per `STY-119` D21, is refused)
  and that the commit is an ancestor of `main`; Binary Authorization, if used, enforces a
  custom attestor only that step signs. Proven by refusing a manual `--sha` trigger run, an
  inline-config build and the `dev` tools image's digest.
  It runs before promoting any immutable image digest into `pre-prod` or `prod`, then
  `api:migrate` runs per target environment before traffic shifts, behind the independent
  GCP IAM approval gate before every environment holding real data.
- Internal DHCW Google Workspace OAuth client (separate from ADR-003's Sheets client,
  redirect URIs for real environments only, never `localhost` in production), with the
  client secret stored in Secret Manager using per-secret IAM bindings (read only by the
  API runtime SA; `gcp-sa-cloudbuild` never holds `roles/secretmanager.admin`), Data Access
  audit logs on and rotation runbook documented.
- Cloud SQL PostgreSQL 18 UK backups and point-in-time recovery verified in `europe-west2`
  (ADR-015), Google-managed encryption with no CMEK (D4), and a documented restore drill
  (since restore bypasses history immutability triggers).
- Set `constraints/iam.disableServiceAccountKeyCreation` and UK-only
  `constraints/gcp.resourceLocations` at project level on `pre-prod` and `prod` (and on
  `dev` unless the owner waived it, `STY-126` D3), whatever is inherited, plus budget alerts
  and image vulnerability scanning / SBOM attestation checks.

## Decisions

- **D1** (owner, 2026-12-01): who approves promotion into a real-data environment → the
  owner, on `pre-prod` and `prod`.
- **D2** (agent, 2026-12-01; confirmed by the owner, 2026-12-02): the owner approves only from a Google account that holds the
  approver role and that no agent session can reach (never signed in to `gcloud` or a
  browser on a host where agents run; hardware security key), over requiring a second
  person, because the owner also merges through the ruleset bypass, and the threat is an
  agent session holding that bypass (`STY-087` D9) merging and approving on its own; no
  credential an agent session can reach can cause, approve or grant itself a deploy or IAM
  change there (the epic's Design 2 lists the rights), and any change to an approval
  setting or its IAM raises an alert.
  Which account approves is named only in DHCW's private governance record, never in this
  repository; an account signed in to `gcloud` or a browser on a host where agents run
  qualifies only once its credentials there are revoked.
- **D3** (owner, 2026-12-01): `pre-prod` mirrors `prod`, real data and DHCW Google
  Workspace sign-in included, behind the same edge, gate and Phase 1 sign-off; the local
  mock provider is never admitted outside `dev` (ADR-018 _EPC-023 amendments_).
- **D4** (owner, 2026-12-02, `STY-119` grilling Q3): no customer-managed Cloud KMS keys
  (CMEK) anywhere; use Google-managed encryption across `dev`, `pre-prod` and `prod`
  (`STY-119` D16, ADR-021 _STY-119 amendments_).
- **D5** (owner, 2026-12-03, `CHO-070` D3, Opus consulted): promotion-time image
  vulnerability scanning before `pre-prod` and `prod` blocks promoting any digest with
  fixable `HIGH` or `CRITICAL` findings under the same threshold and `.trivyignore.yaml`
  policy as GitHub Actions, and refuses promotion when the scan cannot complete
  (fail-closed, covering newly disclosed CVEs after merge once `CHO-070` moves post-merge
  GitHub Actions scanning to notify-only `dependency-audit.yml`).
- **D6** (agent, 2026-12-04, from `STY-126` D3): the `pre-prod` and `prod` stacks take no
  `waived_org_policies`: every policy `infra/org-policies.json` lists is enforced there,
  and a stack built from `infra/envs/dev/` or `infra/bootstrap/` drops the variable or
  validates it empty, rather than inheriting `dev`'s waiver.
- **D7** (owner, 2026-12-08, from `STY-162` D6): `dev`'s acceptance of Google's `TESTING`
  custom-role support level for the four IAP `getSettings` permissions on
  `roadmapsIapPolicyReader` does not carry over to `pre-prod` or `prod` (Google documents
  `TESTING` permissions as not recommended for production use); any `pre-prod` or `prod`
  bootstrap that needs IAP settings checks returns to the owner before applying.
- **D8** (owner, 2026-12-17, from `STY-240` D5): one-time exception to D2 strictly for
  `STY-240`'s initial empty-zone `infra/dns/` apply (zero API code, zero real data, zero
  live traffic); the exception ends when `STY-240`'s apply finishes (`STY-120` and
  `STY-121` follow D2 in full). Before any real data enters `pre-prod` or `prod`, verify
  that the operator/approver account holds no live `gcloud` or browser credential on any
  agent host (re-qualifying under D2) and that the post-`STY-240` full project/bucket/zone
  IAM and service-account key diff recorded no lingering grants.
- **D9** (agent, 2026-12-17, from `STY-240` S4/D7 review): in addition to D8's
  post-`STY-240` diff check, review standing IAM-administration grants and inherited
  folder/organisation and group bindings outright in both `pre-prod` and `prod` before any
  real data enters, since project-level before/after diffs do not surface baseline standing
  grants or ancestor/group inheritance.
