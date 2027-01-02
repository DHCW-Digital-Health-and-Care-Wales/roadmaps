# `pre-prod` editor with DHCW Google sign-in

- **Goal**: The first Tenant Admin can open the editor at its own `pre-prod` address over
  HTTPS, accept their invitation with their DHCW Google account and work in a temporary test
  tenant, behind the load balancer and the protections real staff data needs.
- **Status**: Active — owner answered every slice question (2026-12-23)
- **Spans**:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md),
  [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Binding ADRs**:
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)

## Already in place

- Production image serving the API-mode editor and the API from one origin
  ([STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md))
- Google sign-in, sessions and enabled-provider discovery in the API and editor
  ([STY-106](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-106-oidc-sign-in-server-side-sessions-local-mock-provider-and-me.md),
  [STY-109](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-109-editor-sign-in-session-expiry-tenant-switcher-and-account-page-on-the-api.md),
  [STY-123](../_archive/EPC-023-hosting-and-infrastructure-security/STY-123-runtime-sign-in-provider-discovery.md))
- Invitation acceptance, and a Members page where the first Admin invites everyone else
  ([STY-173](../_archive/EPC-025-tenant-members-and-invitations/STY-173-atomic-oidc-invitation-redemption.md),
  [STY-112](../_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md),
  [STY-179](../_archive/EPC-025-tenant-members-and-invitations/STY-179-editor-invite-and-reissue.md))
- Delegated `pre-prod` Cloud DNS zone with external parent `NS` delegation live
  ([STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md);
  public `dig +trace` verified in `STY-264`)
- Live `pre-prod` bootstrap, non-API foundation (VPC with zero default route, private-IP
  Cloud SQL PG18, `audit-logs` bucket, empty Google client secret shell), passwordless
  `bootstrap.sql` with all five caller-role grants and clean-empty `europe-west2` baseline
  backup
  ([STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md),
  after [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md)
  and [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md))
- Phase 1 (Google Workspace) cyber security sign-off, 2026-12-15
  ([identity threat model](../../analysis/identity-threat-model.md) §7)

## Path

Steps 1–8 are the same records as
[Platform operator CLI and live `pre-prod` validation](../_archive/slices/platform-operator-cli.md), which runs
in parallel and numbers them differently: each is delivered once and counts for both slices.
That slice's _Path_ holds their settled rules. Two milestones follow:

- **After Step 6** the editor answers at its `pre-prod` address with TLS and its Google
  client configured, but no tenant exists and nobody can sign in.
- **After Step 16** the first Admin has signed in to the test tenant.

Steps 9–16 (`STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`, `STY-314`, `STY-313`
and `STY-269`) were split from `STY-121` and `STY-122` so `pre-prod` does not wait for
`prod`. Steps 9–14 go live after Step 8, on synthetic data only (`STY-313`'s rolling
audit-log captures start immediately ahead of `2027-01-22`/`2027-01-23` and close last in
Step 15). Step 16 comes last and starts with one more reset (re-applying
`backup_configuration`), which clears that data.

Slice rules settled on 2026-12-23 (owner):

- **Every gate stays** (`STY-265` D1): the split changes who delivers a control, not whether
  it runs before a real person signs in. The split needs no new Phase 1 sign-off.
- **Owner starts and approves every `pre-prod` promotion** (`STY-265` D9–D13, superseding
  D2 on 2026-12-30): the owner publishes a `main` commit SHA to one Pub/Sub topic from an
  isolated host (no webhook or API key); `promote-check` verifies `dev` revisions, SLSA
  v1.0 provenance, Trivy scan (archiving an SBOM), `policy-check` and platform/purge
  currency; nothing changes in `pre-prod` until the owner approves `promote-deploy` in
  Cloud Console within 96 hours.
- **No standby database in `pre-prod`** (`STY-266` D2); backups and recovery are enough for a
  test environment.
- **Alerts go to the owner and a second person on day 1** (`STY-268` D2); DHCW security
  monitoring follows in `STY-122`.
- **A temporary test tenant, not `dhcw`** (`STY-269` D1–D3): an uninvited account tries Google
  sign-in first. When testing ends, `pre-prod` returns to its empty backup, and the backup
  and reset role retire before `STY-328` creates `dhcw`. That reset needs no new Phase 1
  sign-off (`STY-269` D4).
- **All `pre-prod` editor steps run behind temporary IAP without waiting on `STY-310`**
  (`STY-261` D4, D11; `STY-269` D6, owner, 2026-12-30): `STY-261` and `STY-265`–`STY-269`
  proceed with `STY-291` temporary IAP enabled (requiring IAP sign-in on the editor host
  before opening an invitation link; owner confirmed not material to the 2026-12-15 Phase 1
  sign-off); `STY-310` settles the long-term invocation / IAP path and deferred live CDN
  `200` / raw-path proofs before `prod`'s application stack (`STY-121`).

Parent `NS` delegation is live, the `pre-prod`/`prod` organisation-policy preflight
completed on 2026-12-23 (Step 3), PAM prerequisites are verified privately by the owner
(`STY-268` D6), and formal Phase 1 DPIA sign-off
(`CHO-149`) gates `prod`
go-live (`STY-122`), not `pre-prod`'s temporary test tenant (`STY-267` D5).

Hosting records follow `infra/AGENTS.md`,
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md); API records follow
[EPC-024's delivery notes](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md).

<!-- prettier-ignore -->
| Step | Epic | Story | Scope to cover |
| --- | --- | --- | --- |
| 1 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-254`, `STY-255` | Shared, in parallel: passwordless database access; project bootstrap, organisation policies and image registry |
| 2 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-256` | Shared: network, Cloud SQL, Cloud Run, migration job and an empty Google client secret, as Terraform |
| 3 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-264` | Shared, live (after [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) and [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md)): public DNS check, foundation, database roles and clean backup |
| 4 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-257`, `STY-291` | Shared: load balancer, DNS records, TLS certificates and rate limits (`STY-257`), plus `pre-prod`'s temporary opt-in Load Balancer IAP toggle (`STY-291`, pausing `public-read` CDN while administrators settle the long-term invocation policy), as Terraform |
| 5 | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | `STY-262`, `STY-104`, `STY-263`, `STY-259` | Shared, beside Steps 2–4: member promotion (`STY-262`), then the operator commands. `create-tenant` (`STY-104`) adds a tenant and its first Admin invitation; `invite-admin` and `revoke-invitation` (`STY-263`) replace and withdraw one; `lookup-person`, `disable-person`, `enable-person` and `remove-identity` (`STY-259`) act on a person; `STY-258` waits for all four |
| 6 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-258` | Shared, live: image, Google client, migration, load balancer, DNS and certificates proven end to end |
| 7 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-260`, `STY-270`, `STY-309` | Shared: the reusable `pre-prod` platform-operator jobs Terraform module + `audit-logs` bucket (`STY-260`), the stdlib-only Python operator wrapper (`STY-270`), and the bootstrap custom roles, `_Default` `platform-job-stdout` log view, wrapper view query and reset runbook (`STY-309`) |
| 8 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-261` | Shared, live: operator jobs proven on a throwaway tenant behind temporary IAP, then `pre-prod` reset (deferred CDN `200` / IAP retirement moves to `STY-310` ahead of `prod`) |
| 9 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-312` | `pre-prod` guard rails & `prod` bootstrap (host-isolation entry gate): shared 6h `policy-check` (zero waivers, GA `roles/iap.viewer`, per-backend `iap_backends`), first version of `security-alerts` (permanent IAP logging/alerts, IAM, DNS, approval/trigger, backup/PITR), bounded `<env>-infra-apply` SAs, budget alerts and `prod`'s initial `infra/bootstrap-env/` + bounded `infra/dns/` |
| 10 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-266` | `pre-prod` recovery (before first promotion): 7d/7d UK backups + PITR, full end-to-end PITR clone→restore drill on synthetic history, clean-baseline confirmation and post-restore `backup_configuration` re-apply / access-revocation replay runbook |
| 11 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-265` | `pre-prod` owner-approved promotion pipeline: narrow read-only `dev` grants for `pre-prod-checker`, manual Pub/Sub start, archived Trivy SBOM, two-trigger Cloud Build approval (96h freshness, offline provenance, zero pre-approval `actAs`), `api-migrate` + digest-only rollout, platform/purge lag check and scoped `ignore_changes` |
| 12 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-267` | `pre-prod` retention (live proof outside the restore drill): 6-hourly DB purges, 12-hourly unread-output clean-up (`>12h`), bootstrap log-bucket move and 730-day locked export with project lien |
| 13 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `CHO-148`, `STY-268` | `pre-prod` security alerts and PAM start rights: `authz.refused` and `platform.person_created` API events (`CHO-148`), bootstrap-consolidated security controls, extended `security-alerts` to owner and second person (in `pre-prod` and `prod`), and tiered tag-conditioned + apply PAM entitlements |
| 14 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-314` | `pre-prod` editor egress: static Google OIDC endpoints in code + `ALL_TRAFFIC` Private Google Access (`private.googleapis.com`, zero Cloud NAT, zero `0.0.0.0/0` route), proven live with a bogus OAuth code (`invalid_grant`) |
| 15 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-313` | Pre-real-data assurance gate (rolling `CHO-147` captures begin immediately ahead of `2027-01-22`/`2027-01-23`): host re-qualification, fresh inventory diff, isolated-host `google-client-secret` rotation, continuous cross-scope + all-principal `audit-logs` reconciliation and platform-team ancestor confirmation |
| 16 | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) | `STY-269` | Live, once Steps 9–15 are proven: reset (with `backup_configuration` re-apply), uninvited sign-in test, test tenant, then the first Admin's invitation, Google sign-in and sign-out. After testing, reset again and retire the clean backup, reset role and standing `projectIamAdmin` |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-23)**: this
  slice goes ahead of these parts of `EPC-023`, which `pre-prod` sign-in does not technically
  need:
  - `STY-121`: `prod`'s application stack, promotion into it and its recovery.
  - `STY-122`: the `prod` rollout, hosted tracing, `security.txt` and the restore drill over
    real history.
  - `STY-328`: the lasting `dhcw` tenant, and the live proofs of member promotion and the
    person commands. Until those run, `disable-person` has never succeeded live, so its first
    use could be in an incident.
  - `CHO-115`
    (allow-listing every human access grant), which waits on `STY-121`.
- **Not in this slice**: importing DHCW's roadmaps from Google Sheets and Microsoft sign-in
  ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
