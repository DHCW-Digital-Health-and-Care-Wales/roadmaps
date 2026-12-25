# STY-121: Prod environment with Cloud Deploy promotion and Google Workspace OIDC

- **Status**: Placeholder — `pre-prod`'s part split into `STY-265` and `STY-266`
  (2026-12-23); promotes to `Needs grilling` once `STY-265`, `STY-266` and `STY-268` are
  delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)–[STY-258](STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) and
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard — superseding `STY-120`),
  [STY-265](STY-265-pre-prod-change-control-and-approved-promotion.md) (hard),
  [STY-266](STY-266-pre-prod-backups-recovery-and-restore-drill.md) (hard),
  [STY-268](STY-268-pre-prod-security-alerts-and-operator-start-rights.md) (hard — supplies
  `prod`'s shared alert module and bounded `projectIamAdmin`/`bootstrap-apply` PAM
  entitlements ahead of `prod` app stand-up)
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

Promotes to `Needs grilling` once `STY-265`, `STY-266` and `STY-268` are delivered, to
settle:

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
2. **How a `prod` promotion starts**: whether `STY-265` D2's release and webhook flow is
   reused, or the owner promotes by hand what `pre-prod` runs
   (`gcloud deploy releases promote`). Either way it waits for the owner's approval in Google
   Cloud, because an actor holding GitHub's ruleset bypass credential (`STY-087` D9) can push
   tags or create releases. A GitHub-connected tag or release trigger would also publish the
   project's ID on the repository's public checks (`STY-119` D6).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- `infra/envs/prod/`, instantiating the shared Terraform modules (reusing the
  `infra/bootstrap-env/` stack already applied to `prod` by `STY-265` and upgraded with
  the shared alert module and `projectIamAdmin`/`bootstrap-apply` PAM entitlements by
  `STY-268` per D16, plus `STY-257`'s custom domain, Load Balancer, Cloud Armor and CDN,
  provisioning `prod`'s Certificate Manager DNS-01 authorisation `CNAME` and `A` records in
  `STY-240`'s delegated `prod` Cloud DNS zone) with its own remote state bucket, no
  auto-`apply`, zero standing `projectIamAdmin` (via PAM from day 1 of `prod` app stand-up,
  D16), and project-local user-managed service accounts whose `roles/iam.serviceAccountUser`
  and Cloud Run deploy roles stay scoped per target resource/SA (excluding ADR-019 platform
  operator jobs and the platform and purge SAs).
- `STY-265`'s controls carried into `prod` before it holds real data: provenance
  verification, SBOM attestation check, scanning (D5), order checks, owner approval,
  refusals, bounded `terraform apply`, `policy-check`, budget alerts and editor egress.
  `STY-265` already adds `prod`'s IAM and DNS change alerts, bounded `infra/dns/` re-applies
  and access review; repeat the review (D8, D9), and pass D17's gate if D17 is in force,
  before real data enters `prod`.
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
- **D17** (agent, 2026-12-25): **Proposed**. It takes effect only once this line records the
  owner's acceptance and its date, as D2's does; until then D2 applies as it stands, whether
  or not this is merged. It amends D2, and D8 and D15 where they apply D2 "in full": until
  `pre-prod` or `prod` first holds real data, an agent may run a fixed list of set-up steps
  there, with short-lived access the owner opens and closes, in place of an exception for
  each story. The list and the procedure are the runbook's
  [_Let an agent run set-up steps_](../../operations/google-cloud-hosting.md#let-an-agent-run-set-up-steps).
  Nothing changes for the approver's account, any approval, or `dev`.
  - **What moves to an agent**: read-only and edge checks, `api-migrate`, platform operator
    jobs on synthetic data and, of the applies, stage 3 and any later change that touches
    nothing the runbook keeps for the owner. The image copy and stages 1, 2, 4 and 5 stay the
    owner's, each handed over as one script (`infra/AGENTS.md`, _Live commands_).
  - **Records it changes**, once it is in force: `STY-258` (D11), `STY-261` (D4) and `STY-269`
    (D6). Any other that cites D2 keeps D2 as it stands, the live proofs of `STY-265` to
    `STY-268` included: they prove controls on agents and operators, which an agent's own
    report cannot.
  - **Limits**: the access belongs to a service account made for one session in one project,
    never to the owner's own sign-in, which reaches every project the owner can. Its token
    lasts an hour at most and its grants two. It holds no role that can set access on
    anything, or manage a service account, a key, an organisation policy or audit logs. It
    writes no DNS record in either project: `prod`'s zone delegates `pre-prod`'s, so DNS access
    in an empty `prod` could redirect real sign-ins to `pre-prod`. These roles are what bound a
    compromised session; the owner's approval of each saved plan only catches mistakes. The
    script that opens the access records each grant it makes, and closing it removes every one
    and proves it gone, whatever else fails. Google cannot revoke a token already made, so no
    session counts as closed, and no other opens, until its last token has expired. None of
    that stops what the session started, so the owner then finds and removes whatever still
    runs.
  - **Until when**: real data is a real person's sign-in, a real roadmap or a copy of either,
    `STY-269`'s test tenant included. From that day D2 applies to that environment with no
    exception, and emptying the database does not bring this allowance back.
  - **Gate**: once this decision is in force, after the last session in which an agent held
    live access there, under it or any exception to D2, and before that day, the owner confirms
    all of the following from a D2 account. Anything missing or unexplained keeps real data out.
    - No set-up account or grant remains, and D8, D9 and D15's checks pass for every such
      session, covering access on single resources (each Cloud Run service and job too) and
      every key (Cloud Storage HMAC keys too). A list of every Cloud Run service, job,
      execution, instance and worker pool, in all regions, holds only what the plans made.
    - A plan from `main`, with the owner's own copy of the variables, changes nothing. The DNS
      zone holds only the record sets the plans made.
    - Every image in the project's repository, tagged or not, passes the runbook's check
      against its provenance in `dev` again, since a copy brings none with it, and any that
      fails is gone. Google deletes a tagged one only with immutable tags off.
    - The database is restored to the clean backup recorded before its first migration, or
      rebuilt empty, since a session that can deploy as the migration account can change
      anything in it. A backup may itself date from an agent's session, as `pre-prod`'s does
      (D15), so before migrating it with a verified image the owner checks that it holds only
      what Google and `bootstrap.sql` make: roles and their memberships, schemas, functions,
      triggers, event triggers, extensions and default privileges.
    - Every secret the access could reach, itself or through an account it could deploy or run a
      job as, is renewed.
    - Public certificate logs, read at least a day after the last session closed since entries
      can be late, show no unexpected certificate for the environment's host names, or it is
      revoked. Any browser that has visited those hosts has their site data cleared.
    - The audit logs of each session, and of every account it could deploy or run a job as,
      were reviewed before they expired.
  - **Risk it adds**: during a session, whatever controls the agent, or can read files on its
    host, can change or destroy the empty environment. It could also leave something for
    later: a workload, a certificate or a copied secret. A session that may change a service
    can answer on its real host name, which is enough to obtain a certificate for it and to
    leave data in a visiting browser. The limits narrow all this, and the gate looks for it but
    cannot prove that nothing was left, so rebuild the environment if a finding cannot be
    explained. The session's transcript holds private values from its plans, such as the
    project's ID and host names. `TM-63` stands: no credential an agent can reach acts on an
    environment that holds real data.
  - **Before the first use**:
    - The project has the IAM Service Account Credentials API, which making the token needs and
      `infra/bootstrap-env/` does not enable. A reviewed change adds it and the owner applies it.
      Google logs each token made without being asked to.
    - One script opens and closes the access. It is reviewed for threats, then tried by the
      owner in an empty development project before it merges, since no one has yet seen this
      pattern work here. The trial shows that closing removes every grant and proves it gone,
      even after one of its steps fails, and that Terraform and `gcloud` take the token without
      printing it or passing it as an argument.
    - The roles for each listed step are settled and tried there too, ending with a plan that
      changes nothing. The trial stack is as small as it can be while holding each kind of
      resource such a plan reads, Cloud SQL's private connection included.
    - The trial also has to prove three things. Until it proves one, the owner keeps the steps
      that rely on it:
      - Google takes a grant that expires on one Cloud Run job, and Terraform can update the job
        with it (`STY-268` S5 item 3 asks the first part). Every later change to a job, later
        run of `api-migrate` and platform operator job relies on this.
      - Terraform can update a service whose invoker check is already off with
        `roles/run.developer` on that service alone. Every later change to a service relies on
        this.
      - A grant on the `request-logs` bucket's one view is enough to read it, as `STY-258` S3's
        check of those logs needs.
    - The owner records in `docs/analysis/identity-threat-model.md` §7 whether the change is
      material to the Phase 1 sign-off.
  - **Rejected**: D2 with an exception for each story, which decides the same question again
    each time; the owner's own sign-in on an agent host, as D8 and D15 allowed; and access to
    everything while an environment is empty, since a right to manage access would outlast any
    expiry. So was splitting stages 4 and 5 so that an agent could apply part of each: Google
    wants the right to set a service's access before it turns off the invoker check, and the
    owner would still apply first. So was the image copy: it would give an agent access to
    `dev` as well and more to prove, for one script. `STY-126` D4 refused a bootstrap service
    account for `dev` because it would hold standing rights to manage access; this one lasts a
    session and holds none.
