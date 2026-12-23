# `pre-prod` editor with DHCW Google sign-in

- **Goal**: DHCW's first Tenant Admin can open the editor at its own `pre-prod` address
  over HTTPS, accept their invitation with their DHCW Google account and work in DHCW's
  tenant, behind the load balancer and the protections real staff data needs.
- **Status**: Needs grilling — path drafted 2026-12-23; Steps 1–8 use existing records
  (Steps 7 and 8 are still `Placeholder`), Steps 9–13 wait on the owner's answers below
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
  [STY-179](../_archive/EPC-025-tenant-members-and-invitations/STY-179-editor-invite-and-reissue.md))
- Delegated `pre-prod` Cloud DNS zone, with the parent `NS` request handed to DHCW's DNS
  team
  ([STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md))
- Phase 1 (Google Workspace) cyber security sign-off, 2026-12-15
  ([identity threat model](../../analysis/identity-threat-model.md) §7)

## Path

Steps 1–8 are the same records as
[Platform operator CLI and live `pre-prod` validation](platform-operator-cli.md), which runs
in parallel and numbers them differently: each is delivered once and counts for both slices.
That slice's _Path_ holds their settled rules. Two milestones follow:

- **After Step 6** the editor answers at its `pre-prod` address with TLS and its Google
  client configured, but no tenant exists and nobody can sign in.
- **After Step 13** the first Admin has signed in to DHCW's tenant.

Steps 9–13 are new. Today their scope sits in `STY-121` and `STY-122`, tied to building
`prod`. Steps 9–12 can be written alongside Steps 7–8, except the parts that act on
`STY-260`'s jobs and secret, which follow Step 7. They go live after Step 8, on synthetic
data only. Step 13 comes last and starts with one more reset, which clears that data.

Hosting records follow `infra/AGENTS.md`,
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md); API records follow
[EPC-024's delivery notes](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md).

| Step | Epic                                                                  | Story                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Scope to cover                                                                                                                                                                                                                                                                                                       |
| ---- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-254](../EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md), [STY-255](../EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md)                                                                                                                                                                                                                                                                                           | Shared, in parallel: passwordless database access; project bootstrap, organisation policies and image registry                                                                                                                                                                                                       |
| 2    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-256](../EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)                                                                                                                                                                                                                                                                                                                                                                                                                                     | Shared: network, Cloud SQL, Cloud Run, migration job and an empty Google client secret, as Terraform                                                                                                                                                                                                                 |
| 3    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-264](../EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Shared, live: public DNS check, foundation, database roles and clean backup                                                                                                                                                                                                                                          |
| 4    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-257](../EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)                                                                                                                                                                                                                                                                                                                                                                                                                                 | Shared: load balancer, DNS records, TLS certificates and rate limits, as Terraform                                                                                                                                                                                                                                   |
| 5    | [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | [STY-262](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md), [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md), [STY-263](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md), [STY-259](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) | Shared, beside Steps 2–4: the operator commands. `create-tenant` adds a tenant and its first Admin invitation; `STY-258` waits for all four                                                                                                                                                                          |
| 6    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-258](../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)                                                                                                                                                                                                                                                                                                                                                                                                                                               | Shared, live: image, Google client, migration, load balancer, DNS and certificates proven end to end                                                                                                                                                                                                                 |
| 7    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-260](../EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Shared, ready once Steps 4 and 5 land: the operator commands as `pre-prod` jobs                                                                                                                                                                                                                                      |
| 8    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | [STY-261](../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Shared, live: operator jobs proven on a throwaway tenant, then `pre-prod` reset                                                                                                                                                                                                                                      |
| 9    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-121](../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md))                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pre-prod` change control: provenance-checked, scanned deploys and `terraform apply` behind an approval in Google Cloud, `policy-check` and editor egress. In `prod`'s project too, whose DNS zone delegates `pre-prod`'s name: access and DNS change alerts, DNS re-apply rules and access review                   |
| 10   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-121](../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md))                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pre-prod` recovery: UK backups, point-in-time recovery and a restore drill on synthetic data                                                                                                                                                                                                                        |
| 11   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | `pre-prod` retention: scheduled purges, clean-up of unread operator secrets, and two-year locked export of security events and Cloud Audit Logs                                                                                                                                                                      |
| 12   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | `pre-prod` security alerts to a named responder, and time-limited or two-person rights to start operator jobs                                                                                                                                                                                                        |
| 13   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)   | `To add` (from [STY-122](../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md))                                                                                                                                                                                                                                                                                                                                                                                                                           | Live, once Steps 9–12 are proven, in order: final clean reset; retire the clean backup and reset role; inventory confirming both are gone; uninvited sign-in test; create the `dhcw` tenant and trace that job to its operator in the locked export; prove the first Admin's invitation, Google sign-in and sign-out |

## Bypassed by this slice

- **Epic-order bypass (awaiting owner acceptance)**: `EPC-023` puts the first real sign-in
  after all of `STY-121`. This slice goes ahead of these parts, which `pre-prod` sign-in
  does not technically need:
  - `STY-121`: `prod`'s application stack and promotion into `prod`.
  - `STY-122`: the `prod` rollout, hosted tracing, `security.txt`, the restore drill over
    real history, and the live proofs of member promotion and the person commands. Until
    those run, `disable-person` has never succeeded live, so its first use could be in an
    incident.
  - [CHO-115](../chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md)
    (allow-listing every human access grant), which waits on `STY-121`.
- **Not in this slice**: importing DHCW's roadmaps from Google Sheets and Microsoft sign-in
  ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).

## Points to settle when grilling

1. **How the first real sign-in gets its protections.** Staff names and emails are real
   data. ADR-021 and `EPC-023` hold any real sign-in until `STY-122`'s purges, export and
   alerting run, and `EPC-023` also requires a Google Cloud approval gate.
   - (a) _Recommended:_ split the `pre-prod` half out of `STY-121` and `STY-122` as Steps
     9–13, keeping every gate. Every record naming those stories as the gate is updated
     with it, and the owner rules whether the split is material to the Phase 1 sign-off.
   - (b) An owner-only trial before Steps 9–12. Quicker, but it breaks ADR-021's gate,
     ADR-019's rule on operator jobs near real data and `STY-260`'s secret clean-up gate.
     It could not simply be reset afterwards: `STY-121` D11 never wipes real sign-in
     history, and the audit logs may keep the invited email.
   - (c) End the slice at Step 8, with no sign-in.
2. **How deploys are approved once real data is in.**
   - (a) _Recommended:_ a small Cloud Build promotion in `pre-prod` that checks provenance,
     scans the image and waits for the owner's approval, ahead of `STY-121`'s choice for
     `prod`. It is started by hand in Google Cloud, since a GitHub trigger would publish the
     project's ID.
   - (b) Keep repeating `STY-258`'s owner-run copy. Less to build, but the checks then rest
     on the owner following a procedure, so it amends ADR-021 and needs the risk accepted
     in the threat model (TM-63).
3. **Whether `pre-prod` needs regional high availability** (Step 10). `STY-121` asks for it
   before real data; it adds running cost.
4. **Inputs only DHCW can give.** Where security alerts go and who responds; time-limited
   or two-person operator access; how long raw request logs are kept; and whether the whole
   data protection assessment must finish first (`STY-122` already needs it to cover
   `lookup-person`; it should also cover the first Admin's email, which Step 11's two-year
   export may hold). Outside approvals also pace Step 3: the parent `NS` records and any
   organisation-policy change.
5. **When Google sign-in is first tried.**
   - (a) _Recommended:_ in Step 13, just before the tenant is created, with an uninvited
     account that lands on "You haven't been invited". That tests the client and callback
     before any person is stored.
   - (b) The same test in Step 6, to find a misconfigured client sooner. It stores no person
     record, but Google still returns a real name and email and the request logs keep an IP
     address, so `STY-258` and `EPC-023` would need an agreed exception.
6. **What the first Admin may add.** `create-tenant` leaves the tenant's lists empty
   (`STY-104` D15), and the Google Sheets import refuses a tenant that holds any family,
   category, organisation, tag or roadmap. Recommended: keep `dhcw` empty until the import
   is rehearsed there, and try editing in a separate test tenant. No
   command removes a tenant, so that one is permanent, and anything published in `pre-prod`
   is readable by the public.
7. **Who the first and backup Admins are**, recorded privately. Any account used in
   Step 13 that also operates or approves deploys signs in only from a browser no agent
   session can reach (`STY-121` D2).
