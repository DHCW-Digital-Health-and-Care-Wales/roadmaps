# `pre-prod` editor with DHCW Google sign-in

- **Goal**: DHCW's first Tenant Admin can open the editor at its own `pre-prod` address
  over HTTPS, accept their invitation with their DHCW Google account and work in DHCW's
  tenant, behind the load balancer and the protections real staff data needs.
- **Status**: Needs grilling — path drafted 2026-12-23; Steps 1–8 use existing records,
  Steps 9–12 wait on the owner's answers below
- **Spans**:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md),
  [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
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
  [STY-113](../_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md))
- Delegated `pre-prod` Cloud DNS zone, with the parent `NS` request handed to DHCW's DNS
  team
  ([STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md))
- Phase 1 (Google Workspace) cyber security sign-off, 2026-12-15
  ([identity threat model](../../analysis/identity-threat-model.md) §7)

## Path

Steps 1–8 are the same records as
[Platform operator CLI and live `pre-prod` validation](platform-operator-cli.md), which runs
in parallel: each is delivered once and counts for both slices. That slice's _Path_ holds
their order and settled rules. Two milestones follow:

- **After Step 6** the editor answers at its `pre-prod` address with TLS and its Google
  client configured, but no tenant exists and nobody can sign in.
- **After Step 12** the first Admin is signed in to DHCW's tenant.

Steps 9–12 are new. Today their scope sits in `STY-121` and `STY-122`, tied to building
`prod`, though a `pre-prod` sign-in needs only the `pre-prod` half.
Steps 9–11 can be built alongside Steps 7–8. Step 12 comes last, since Step 8 ends by
resetting the database, which would erase a real tenant.

Hosting records follow `infra/AGENTS.md`,
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md); API records follow
[EPC-024's delivery notes](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md).

| Step | Epic                                                                  | Story                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Scope to cover                                                                                                                                               |
| ---- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-254](../EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md), [STY-255](../EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md)                                                                                                                                                                                                                                                                                           | Shared, in parallel: passwordless database access; project bootstrap, organisation policies and image registry                                               |
| 2    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-256](../EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)                                                                                                                                                                                                                                                                                                                                                                                                                                     | Shared: network, Cloud SQL, Cloud Run, migration job and Google client secret, as Terraform                                                                  |
| 3    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-264](../EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Shared, live: public DNS check, foundation, database roles and clean backup                                                                                  |
| 4    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-257](../EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)                                                                                                                                                                                                                                                                                                                                                                                                                                 | Shared: load balancer, DNS records, TLS certificates and rate limits, as Terraform                                                                           |
| 5    | [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-262](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md), [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md), [STY-263](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md), [STY-259](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) | Shared, beside Steps 2–4: the operator commands. `create-tenant` adds a tenant and its first Admin invitation; `STY-258` waits for all four                  |
| 6    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-258](../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)                                                                                                                                                                                                                                                                                                                                                                                                                                               | Shared, live: image, Google client, migration, load balancer, DNS and certificates proven end to end                                                         |
| 7    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-260](../EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Shared, ready once Steps 4 and 5 land: the operator commands as `pre-prod` jobs                                                                              |
| 8    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-261](../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Shared, live: operator jobs proven on a throwaway tenant, then `pre-prod` reset                                                                              |
| 9    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-121](../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md))                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pre-prod` recovery and change control: point-in-time recovery and restore drill, owner-approved deploys and `terraform apply`, access review, editor egress |
| 10   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | `pre-prod` retention: scheduled purges, clean-up of unread operator secrets and two-year security log export                                                 |
| 11   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | `pre-prod` security alerts to a named responder, and time-limited or two-person rights to start operator jobs                                                |
| 12   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | Live: retire the clean backup and reset role, create the `dhcw` tenant, and prove the first Admin's invitation, Google sign-in and sign-out                  |

## Bypassed by this slice

- **Epic-order bypass (awaiting owner acceptance)**: `EPC-023` puts the first real sign-in
  after all of `STY-121`. This slice goes ahead of these parts, which `pre-prod` sign-in
  does not technically need:
  - `STY-121`: the `prod` project and the automated Cloud Deploy promotion pipeline.
  - `STY-122`: the `prod` rollout, hosted tracing, `security.txt` and the live
    person-command proofs on real accounts.
  - [CHO-115](../chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md)
    (allow-listing every human access grant), which waits on `STY-121`.
- **Not in this slice**: importing DHCW's roadmaps from Google Sheets and Microsoft sign-in
  ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).

## Points to settle when grilling

1. **How the first real sign-in gets its protections.** A staff name and email are real
   data wherever they are stored, so ADR-018 and ADR-021 hold sign-in until purges, log
   export and alerting run.
   - (a) _Recommended:_ split the `pre-prod` half out of `STY-121` and `STY-122` as Steps
     9–12, keeping every gate. ADR-021 and `EPC-023` name `STY-122` as the gate, so the
     split updates both.
   - (b) Allow an owner-only trial before Steps 9–11, then reset. Quicker, but it amends
     both ADRs and needs a ruling on whether it reopens the Phase 1 sign-off.
   - (c) End the slice at Step 8, with no sign-in.
2. **How much of `STY-121` Step 9 needs.** Recommended: point-in-time recovery, a restore
   drill, the access review and the egress decision, with `STY-258`'s owner-run image copy
   as the approval gate until Cloud Deploy exists. Open: whether `pre-prod` also needs
   regional high availability, which `STY-121` asks for before real data.
3. **Inputs only DHCW can give.** Where security alerts go and who responds; time-limited
   or two-person operator access; and whether the data protection assessment must finish
   before the first sign-in. Outside approvals also pace Step 3: the parent `NS` records
   and any organisation-policy change.
4. **Testing Google sign-in early.** Recommended: during Step 6, have the owner sign in
   uninvited and land on "You haven't been invited". That proves the client, callback and
   domain check while storing no person record. Open: whether that fits `STY-258`'s
   zero-real-data rule, since the API would briefly handle a real staff account and the
   restricted request logs would record its callback.
5. **What the first Admin finds.** `create-tenant` leaves families, categories and
   organisations empty (`STY-104` D15). An Admin can add families and uncategorised
   roadmaps, but not categories until
   [Tenant Admin category and organisation management](tenant-admin-categories-and-organisations.md)
   lands. Recommended: accept that here. Also agree who the first and backup Admins are,
   recorded privately.
