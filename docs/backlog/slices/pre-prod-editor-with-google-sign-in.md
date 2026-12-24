# `pre-prod` editor with DHCW Google sign-in

- **Goal**: The first Tenant Admin can open the editor at its own `pre-prod` address over
  HTTPS, accept their invitation with their DHCW Google account and work in a temporary test
  tenant, behind the load balancer and the protections real staff data needs.
- **Status**: Active — owner answered every slice question (2026-12-23); 13-step path;
  Step 1 (`STY-254`, `STY-255`), Step 2 (`STY-256`), Step 3 (`STY-264`, after `DEF-077` and
  `DEF-079`), Step 4 (`STY-257`), Step 5 (`STY-262`, `STY-104`, `STY-263`, `STY-259`) and
  Step 7 (`STY-260`, `STY-270`) are Done; Step 6 (`STY-258`), Step 11 (`STY-267`) and
  Step 12 (`STY-268`, after `CHO-148`, Done) are `Proposed`, Step 10 (`STY-266`) is `Needs grilling`,
  and Steps 8–9 and 13 are `Placeholder` awaiting story grilling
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
[Platform operator CLI and live `pre-prod` validation](platform-operator-cli.md), which runs
in parallel and numbers them differently: each is delivered once and counts for both slices.
That slice's _Path_ holds their settled rules. Two milestones follow:

- **After Step 6** the editor answers at its `pre-prod` address with TLS and its Google
  client configured, but no tenant exists and nobody can sign in.
- **After Step 13** the first Admin has signed in to the test tenant.

Steps 9–13 (`STY-265`–`STY-269`) were split from `STY-121` and `STY-122` so `pre-prod` does
not wait for `prod`. Steps 9–12 can be written alongside Steps 7–8, except the parts that act
on `STY-260`'s jobs and secret, which follow Step 7. They go live after Step 8, on synthetic
data only. Step 13 comes last and starts with one more reset, which clears that data.

Slice rules settled on 2026-12-23 (owner):

- **Every gate stays** (`STY-265` D1): the split changes who delivers a control, not whether
  it runs before a real person signs in. The split needs no new Phase 1 sign-off.
- **A release starts a deploy and the owner approves it** (`STY-265` D2): publishing a GitHub
  release picks an image `dev` already ran; checks run; nothing changes in `pre-prod` until
  the owner approves in Google Cloud.
- **No standby database in `pre-prod`** (`STY-266` D2); backups and recovery are enough for a
  test environment.
- **Alerts go to the owner and a second person on day 1** (`STY-268` D2); DHCW security
  monitoring follows in `STY-122`.
- **A temporary test tenant, not `dhcw`** (`STY-269` D1–D3): an uninvited account tries Google
  sign-in first. When testing ends, `pre-prod` returns to its empty backup, and the backup
  and reset role retire before `STY-122` creates `dhcw`. That reset needs no new Phase 1
  sign-off (`STY-269` D4).

Parent `NS` delegation is live, the `pre-prod`/`prod` organisation-policy preflight
completed on 2026-12-23 (Step 3), PAM prerequisites are verified privately by the owner
(`STY-268` D6), and formal Phase 1 DPIA sign-off
([CHO-149](../chores/CHO-149-phase-1-dpia-input-pack-for-prod-go-live.md)) gates `prod`
go-live (`STY-122`), not `pre-prod`'s temporary test tenant (`STY-267` D5); `STY-265` Q1
(webhook API key policy) remains open until `STY-265` is grilled.

Hosting records follow `infra/AGENTS.md`,
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md); API records follow
[EPC-024's delivery notes](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md).

| Step | Epic                                                                           | Story                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Scope to cover                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md), [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md)                                                                                                                                                                                                                                                                                                             | Shared, in parallel: passwordless database access (✅ Done); project bootstrap, organisation policies and image registry (✅ Done)                                                                                                                                                                                                                                                                                |
| 2    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Shared: network, Cloud SQL, Cloud Run, migration job and an empty Google client secret, as Terraform (✅ Done)                                                                                                                                                                                                                                                                                                    |
| 3    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Shared, live (after [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) and [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md)): public DNS check, foundation, database roles and clean backup (✅ Done)                                                                                                     |
| 4    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Shared: load balancer, DNS records, TLS certificates and rate limits, as Terraform (✅ Done)                                                                                                                                                                                                                                                                                                                      |
| 5    | [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-262](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md), [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md), [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md), [STY-259](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) | Shared, beside Steps 2–4: member promotion (`STY-262`, ✅ Done), then the operator commands. `create-tenant` (`STY-104`, ✅ Done) adds a tenant and its first Admin invitation; `invite-admin` and `revoke-invitation` (`STY-263`, ✅ Done) replace and withdraw one; `lookup-person`, `disable-person`, `enable-person` and `remove-identity` (`STY-259`, ✅ Done) act on a person; `STY-258` waits for all four |
| 6    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-258](../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Shared, live: image, Google client, migration, load balancer, DNS and certificates proven end to end                                                                                                                                                                                                                                                                                                              |
| 7    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md), [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md)                                                                                                                                                                                                                                                                                                                                          | Shared, in parallel: the reusable `pre-prod` platform-operator jobs Terraform module + `audit-logs` bucket (`STY-260`, ✅ Done) and the stdlib-only Python operator wrapper (`STY-270`, ✅ Done)                                                                                                                                                                                                                  |
| 8    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-261](../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Shared, live: operator jobs proven on a throwaway tenant, then `pre-prod` reset                                                                                                                                                                                                                                                                                                                                   |
| 9    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-265](../EPC-023-hosting-and-infrastructure-security/STY-265-pre-prod-change-control-and-approved-promotion.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `pre-prod` change control: checked, owner-approved deploys, controlled `terraform apply`, `policy-check` and editor egress. In `prod`'s project too, whose DNS zone delegates `pre-prod`'s name: access and DNS change alerts, DNS re-apply rules and access review                                                                                                                                               |
| 10   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-266](../EPC-023-hosting-and-infrastructure-security/STY-266-pre-prod-backups-recovery-and-restore-drill.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `pre-prod` recovery: UK backups, point-in-time recovery and a restore drill on synthetic data                                                                                                                                                                                                                                                                                                                     |
| 11   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-267](../EPC-023-hosting-and-infrastructure-security/STY-267-pre-prod-retention-purges-and-locked-audit-export.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `pre-prod` retention (`Proposed`): 6-hourly DB purges, 12-hourly unread-output clean-up (`>12h`), bootstrap log-bucket move and 730-day locked export with project lien                                                                                                                                                                                                                                           |
| 12   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [CHO-148](../_archive/chores/CHO-148-emit-authz-refused-structured-api-security-event.md), [STY-268](../EPC-023-hosting-and-infrastructure-security/STY-268-pre-prod-security-alerts-and-operator-start-rights.md)                                                                                                                                                                                                                                                                                                                                                                                                   | `pre-prod` security alerts and PAM start rights (`Proposed`): `authz.refused` and `platform.person_created` API events (`CHO-148`), bootstrap-consolidated security controls, alerts to owner and second person (in `pre-prod` and `prod`), and tiered tag-conditioned PAM entitlements                                                                                                                           |
| 13   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)            | [STY-269](../EPC-023-hosting-and-infrastructure-security/STY-269-first-live-google-sign-in-to-a-pre-prod-test-tenant.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Live, once Steps 9–12 are proven: reset, uninvited sign-in test, test tenant, then the first Admin's invitation, Google sign-in and sign-out. After testing, reset again and retire the clean backup and reset role                                                                                                                                                                                               |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-23)**: this
  slice goes ahead of these parts of `EPC-023`, which `pre-prod` sign-in does not technically
  need:
  - `STY-121`: `prod`'s application stack, promotion into it and its recovery.
  - `STY-122`: the `prod` rollout, hosted tracing, `security.txt`, the restore drill over
    real history, and the live proofs of member promotion and the person commands. Until
    those run, `disable-person` has never succeeded live, so its first use could be in an
    incident.
  - [CHO-115](../chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md)
    (allow-listing every human access grant), which waits on `STY-121`.
- **Not in this slice**: importing DHCW's roadmaps from Google Sheets and Microsoft sign-in
  ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
