# STY-121: Prod environment with Cloud Deploy promotion and Google Workspace OIDC

- **Status**: Placeholder — `pre-prod`'s part split into `STY-312`, `STY-266`, `STY-265`,
  `STY-314` and `STY-313` (2026-12-23 & 2026-12-30); promotes to `Needs grilling` once
  `STY-312`, `STY-265`, `STY-266`, `STY-314`, `STY-268` and `STY-310` are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)–`STY-258` and
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard — superseding `STY-120`),
  `STY-312` (hard — supplies `prod`'s initial `infra/bootstrap-env/`, `policy-check`,
  bounded `prod-infra-apply` and first version of `security-alerts`),
  `STY-265` (hard),
  `STY-266` (hard),
  `STY-314` (hard — proves editor Private Google Access egress pattern ahead of `prod`),
  `STY-268` (hard — supplies
  `prod`'s full shared alert module and bounded `projectIamAdmin`/`bootstrap-apply`/
  `infra-apply` PAM entitlements ahead of `prod` app stand-up),
  `STY-310` (hard — settles `prod`'s long-term Cloud Run invocation / per-backend IAP
  posture and deferred live CDN / public-site sync design before `prod`'s application stack;
  does not block `STY-312` or `STY-268`'s `prod` bootstrap controls)
- **Binding ADRs**: ADR-021, ADR-015, ADR-017, ADR-018 §The API runs the sign-in, §EPC-024
  amendments & §EPC-023 amendments, ADR-019 §Platform operators, ADR-020

## Summary

Builds the separate **`prod`** Google Cloud project from the Terraform modules, promotion
and recovery work already proven in `pre-prod` (`STY-255`–`STY-258`, `STY-264`–`STY-266`).
It adds the promotion of an approved image from `pre-prod` to `prod`, `prod`'s own DHCW
Internal Google Workspace OAuth client, and UK backups with regional high availability,
point-in-time recovery and a recorded restore drill. `prod` holds no real data here: that
also waits for `STY-122`'s retention, export and alerting in `prod`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-312`, `STY-265`, `STY-266`, `STY-314`, `STY-268`
and `STY-310` are delivered, to settle:

1. **Promotion topology under `constraints/iam.disableCrossProjectServiceAccountUsage` and
   trust-hierarchy isolation** (a `prod`-capable Cloud Deploy pipeline must **never** live
   in the lower-trust `dev` project). `pre-prod`'s runs in its own project (`STY-265`); for
   `prod`:
   - Per-project Cloud Build/Deploy triggers (each project runs with its own separated
     app-deployer SA and read-only `roles/artifactregistry.reader` on the immutable,
     provenance-verified image repository), versus
   - One Cloud Deploy delivery pipeline hosted in a dedicated higher-trust release project
     whose execution SA lives in that release project and holds scoped deploy IAM roles on
     `pre-prod`/`prod` while each target Cloud Run service attaches its own project's
     runtime SA (hosting the `pre-prod`/`prod` image builder and Artifact Registry in that
     dedicated release project removes `dev` from the `prod` build trust chain altogether).
2. **How a `prod` promotion starts and approves**: whether `STY-265` D9–D10's manual
   Pub/Sub start + two-trigger Cloud Build native approval (`promote-check` →
   `promote-deploy`) is reused in `prod`, or Cloud Deploy (`gcloud deploy releases
promote`) is used instead. Either way it waits for the owner's approval in Google Cloud,
   because an actor holding GitHub's ruleset bypass credential (`STY-087` D9) can push tags
   or create releases. A GitHub-connected tag or release trigger would also publish the
   project's ID on the repository's public checks (`STY-119` D6).
3. **Whether `prod` keeps `STY-265` D12's archived Trivy SBOM or adds a signed SBOM
   attestation.**

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- `infra/envs/prod/`, instantiating the shared Terraform modules (reusing the
  `infra/bootstrap-env/` stack already applied to `prod` by `STY-312` and upgraded with
  the shared alert module and `projectIamAdmin`/`bootstrap-apply`/`infra-apply` PAM
  entitlements by `STY-268` per D16, plus `STY-257`'s custom domain, Load Balancer, Cloud
  Armor and CDN / `STY-310`'s settled per-backend IAP posture, provisioning `prod`'s
  Certificate Manager DNS-01 authorisation `CNAME` and `A` records in `STY-240`'s delegated
  `prod` Cloud DNS zone) with its own remote state bucket, no auto-`apply`, zero standing
  `projectIamAdmin` (via PAM from day 1 of `prod` app stand-up, D16), and project-local
  user-managed service accounts whose `roles/iam.serviceAccountUser` and Cloud Run deploy
  roles stay scoped per target resource/SA (excluding ADR-019 platform operator jobs and
  the platform and purge SAs).
- `STY-312`, `STY-265` and `STY-314`'s controls carried into `prod` before it holds real
  data: provenance verification, SBOM (archived or signed per Q3), scanning (D5), order
  checks, owner approval, refusals, bounded `terraform apply`, `policy-check` (switched
  from `app_deployed = false` to `true`), budget alerts and editor egress. `STY-312`
  already adds `prod`'s initial `infra/bootstrap-env/`, IAM/DNS/IAP/backup alerts and
  bounded `infra/dns/` re-applies, and `STY-313` completes the `pre-prod` access review;
  repeat the access review (D8, D9) before real data enters `prod`.
- `prod` accepts only a digest `pre-prod` has run, with `api:migrate` before traffic shifts.
- Internal DHCW Google Workspace OAuth client for `prod` (`pre-prod`'s client, per-secret
  IAM, Secret Manager Data Access logs and rotation runbook land in `STY-256` and
  `STY-258`, `STY-120` D8), separate from ADR-003's Sheets client, redirect URIs for real
  environments only, never `localhost` in production, with the client secret stored in
  Secret Manager (`user_managed` replication exclusively in `europe-west2`) using
  per-secret IAM bindings (read only by the editor API runtime SA; `gcp-sa-cloudbuild`
  never holds `roles/secretmanager.admin`), Data Access audit logs on and rotation runbook
  documented.
- Cloud SQL PostgreSQL 18 UK backups, regional HA and point-in-time recovery for `prod`
  verified in `europe-west2` (ADR-015), Google-managed encryption with no CMEK (D4), and a
  documented restore drill (since restore bypasses history immutability triggers).
- Enforce every `prod` constraint in `infra/org-policies.json`
  (`constraints/iam.managed.disableServiceAccountKeyCreation`, UK-only
  `constraints/gcp.resourceLocations`, and `constraints/run.allowedIngress` =
  `internal-and-cloud-load-balancing`, `STY-120` D5) at project level with zero waivers
  (D6; organisation-policy preflight completed on 2026-12-23, answers held privately).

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
- **D10** (owner, 2026-12-21, from `STY-120` D5, D8, D13, D16, Opus consulted): `pre-prod`'s
  Google OAuth client, Secret Manager Data Access logs and rotation runbook move forward to
  `STY-256`/`STY-258`, `infra/org-policies.json` splits per environment (enforcing
  `run.allowedIngress` on `pre-prod`/`prod` with zero waivers under D6), and `STY-121`
  revisits Cloud NGFW Standard FQDN editor egress before any environment (`pre-prod` or
  `prod`) holds real data.
- **D11** (owner, 2026-12-22, with Opus): retire `STY-264`/`STY-261`'s `pre-prod`
  clean-empty baseline backup and `pre-prod` reset custom IAM role immediately before the
  first real staff sign-in enters `pre-prod` (after one final clean reset), so real
  sign-in history and `platform_audit_log` rows are never wiped; `STY-261`'s clean
  baseline restore rehearsal does not replace `STY-121`'s HA/PITR restore drill over
  representative synthetic history (repeated over real history once real data enters via
  `STY-122` before cut-over). Optionally consider an IAM Deny policy on
  `cloudsql.instances.restoreBackup` in `prod` with a DR break-glass exception (with
  `STY-122` alerting on `restoreBackup` in every real-data environment: `pre-prod` and
  `prod`).
- **D12** (owner, 2026-12-23): split `pre-prod`'s part of this story into `STY-265` (change
  control and promotion) and `STY-266` (backups, recovery and restore drill), delivered ahead
  of `prod` with every gate kept. D1, D2, D5–D10 and D15 bind both. `STY-265` D2 settles `pre-prod`'s
  release flow only.
- **D13** (owner, 2026-12-23): `pre-prod` has no regional high availability; `prod` keeps it
  (`STY-266` D2).
- **D14** (owner, 2026-12-23): amends D11. The first real sign-in uses a temporary test
  tenant (`STY-269`), so `pre-prod`'s clean backup and time-limited reset role stay until
  testing ends. The empty database is then restored and both are retired before `STY-122`
  creates `dhcw`. The testers' sign-ins and operator audit rows leave the database;
  `STY-267`'s locked export keeps the record of them. The rest of D11 stands, with `STY-266`
  holding `pre-prod`'s restore drill and `STY-268` its `restoreBackup` alert.
- **D15** (owner, 2026-12-24, from `STY-264` D11): second one-time empty-project exception
  to D2 strictly for `STY-264`'s `pre-prod` foundation, passwordless `bootstrap.sql` and
  clean-empty baseline backup session (zero real data, zero users, zero invitations); the
  exception ended on 2026-12-24 when `STY-264` closed (`STY-258`, `STY-121` and all
  subsequent sessions follow D2 in full). Extends D8's checks to cover the post-`STY-264`
  state (gated on `STY-258` starting for re-qualification, and on `STY-265` before any real
  data enters `pre-prod`): confirm the operator/approver account holds no live `gcloud`,
  ADC or browser credential on any agent host (re-qualifying under D2), confirm the staged
  `STY-264` private evidence was moved off the host into DHCW's private governance record
  and deleted (and decide whether host session transcripts are deleted or recorded as
  accepted residue), verify the post-`STY-264` full inventory diff recorded no lingering
  grants, and independently review operator audit logs across `pre-prod`, `dev`, `prod` and
  inherited scopes for the `STY-264` session window (an operator on a clean host captures
  that window by `2027-01-22` — with `CHO-147` if ready, or by hand if not — before 30-day
  Data Access and Policy Denied retention begins expiring on `2027-01-23`, `CHO-147` D1).
  `CHO-147` has since delivered its script (2026-12-24): follow
  [_Review an operator session's audit logs_](../../operations/google-cloud-hosting.md#review-an-operator-sessions-audit-logs).
- **D16** (owner, 2026-12-24, `STY-268` D5 & D7, with Opus): `STY-265` applies `prod`'s
  initial `infra/bootstrap-env/` (importing `STY-240`'s state bucket, with minimal IAM/DNS
  alerts); `STY-268` adds the shared alert module and `projectIamAdmin`/`bootstrap-apply`
  PAM entitlements so `prod` holds zero standing `projectIamAdmin` from day 1 of `STY-121`.
- **D17** (owner, 2026-12-25; amended 2026-12-29, 2026-12-30 & 2026-12-31, `STY-258` D11,
  D14, D15 & `STY-261` D5, D15): amends D8 and D15 for `STY-258` and `STY-261` alone.
  Extends D15's empty-project host-isolation exception through `STY-258` (zero tenants,
  zero users, zero invitations; OAuth client secret created and uploaded directly by the
  owner out of band) and one final time through `STY-261`'s `infra/bootstrap-env/` and
  `infra/envs/pre-prod/` applies and live proof (_"one synthetic tenant, synthetic
  invitations never accepted, zero people, zero real data"_, with temporary IAM removed on
  pause and close, temp dirs/plans deleted on close, zero browser session on the agent
  host, and synthetic links revoked and wiped; per `STY-261` D15, the owner narrowly
  deferred final `gcloud`/ADC revocation on the host at close while completing immediate
  follow-on tasks, revoking both directly afterwards — removing temporary IAM alone does
  not requalify an authenticated account, so revocation must complete with private
  evidence before `STY-312` D1's live entry gate (under D2) or any subsequent live session). Because
  Stage 4 and Stage 5 temporarily hold `roles/secretmanager.admin`, `google-client-secret`
  v1 is treated as exposed. Before any real data enters `pre-prod`, verify host
  re-qualification under D2 (private evidence of both `gcloud` and ADC revocation, host
  browser sign-out, private temporary directories and saved plans deleted, and staged
  evidence moved off the host and deleted), run a fresh post-revocation `pre-prod`
  inventory diff, rotate `google-client-secret` once from an isolated host after
  `STY-261`'s revocation, and complete rolling non-overlapping `CHO-147` cross-scope
  audit-log captures (`STY-264` by `2027-01-22`; `STY-258` initial capture from
  `2026-12-25` by `2027-01-23`; each next capture starting where the last ended no later
  than 29 days after the oldest uncaptured entry through verified post-`STY-261`
  revocation; hard stop returning to the owner if any retention gap opens), **plus** an
  explicit all-principal `audit-logs` query (alongside `review_operator_audit_logs.py`,
  which filters out unrelated principals' successful Data Access calls) reconciling every
  `AccessSecretVersion` on `google-client-secret` and `platform-operator-output` by any
  principal, every Cloud Run job execution's service account and command, and `STY-261`'s
  `bootstrap-env` custom-role/log-view/state-bucket entries.
- **D18** (owner, 2026-12-29; clarified 2026-12-30, `STY-291` D1 & `STY-310` D1): `prod`
  never uses the temporary IAP inputs unless `STY-310` explicitly amends this decision
  before `prod`'s application stack starts. Check the production stack keeps anonymous
  public read and Cloud CDN when it wires the service and edge modules.
- **D19** (owner, 2026-12-30, `STY-265` & `STY-266` grilling R1–R2, with Opus): settles D7
  by approving predefined GA `roles/iap.viewer` for `policy-check` in `pre-prod` and `prod`
  (zero `TESTING` custom roles, `STY-312` D2); splits `STY-265` into `STY-312` (guard rails,
  bounded apply, `prod` bootstrap, budget), `STY-265` (manual Pub/Sub + Cloud Build native
  approval promotion, archived Trivy SBOM, 96h freshness), `STY-314` (Private Google Access
  editor egress) and `STY-313` (`pre-prod` access review); and promotes `STY-310` to `Needs
grilling` now that IAP is likely to remain active in `pre-prod` and `prod` (D18 still
  holds until `STY-310` amends it).
- **D20** (agent, 2027-01-01, from `STY-328` D1 and D2): `STY-328`, not `STY-122`, creates
  `dhcw` in `pre-prod`, so D11's real data enters through it and D14's clean backup and reset
  role retire before it. The restore drill over real history stays in `STY-122`.
