# EPC-028: Public read API, Sheets migration, Entra and switch-over — retiring Google Sheets

- **Status**: Active — `STY-157`, `STY-160`, `STY-161`, `STY-158`, `STY-164` and
  `STY-165` Done; remaining Entra and cut-over scope waits on decisions below
- **Progress**: 6 of 6 terminal (`STY-157`, `STY-160`, `STY-161`, `STY-158`, `STY-164`,
  `STY-165` Done); next selectable: none; remaining Entra and cut-over
  scope waits on grilling; blocked on: EPC-023
  (except `STY-162`–`STY-163` and `STY-159`, where `STY-163` and `STY-159` follow
  `STY-161`), EPC-026 and EPC-027 for later cut-over stories
- **Binding ADRs**: ADR-002, ADR-007, ADR-015, ADR-016, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Brings the full platform to production cut-over and retires Google Sheets. Delivers the
unauthenticated public read API (open CORS, OGL v3.0, live list names, current
publications only) and switches `apps/public-site` to read from it; builds the one-off
spreadsheet quarantine import tool (ADR-015); delivers the Microsoft Entra ID spike,
sign-in, guarded identity linking and Google sign-in retirement (ADR-018); and executes
the cut-over after DHCW cyber sign-off (which gates any hosted deployment except the
isolated fake-data `dev`, and real data, ADR-018 _EPC-024_ and _EPC-023 amendments_) and the independent penetration test, removing the Sheets
and GIS adapters and superseding the Sheets-era ADRs (same-origin static editor serving
with ADR-020 document headers moved to [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)
`STY-118`).

## Owner decisions waiting

- Entra ID spike outcomes: verified email claim for invitations, client authentication
  (federated credential vs certificate), and authentication context (`acrs`) for step-up
  on access changes and redaction (ADR-018)
- Cut-over dates: switching deployed editor & public site to the API (including the `ADR-015`
  Option 2 static-site take-down latency amendment), and announcing Google sign-in retirement
  after Entra linking completes
- Data protection assessment sign-off confirming retention periods (ADR-018 Option 17)
- Before cut-over: ship `content:redact` (`EPC-026`), or accept the manual procedure — a
  `'migration'` data fix for earlier saved snapshot content and an owner-level database fix
  for `change_sets.note` (`ADR-015` _STY-184_ and _STY-224 amendments_)
- Before cut-over or any real-data import: deliver
  [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
  (immutable `organisations.key`), then
  [STY-272](../EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)
  (optional bilingual `abbreviation` and bilingual `shortName`, closing `STY-158` D5's
  Welsh organisation short-name question), followed by
  [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md)
  (`'lists'` snapshots `schema_version = 4` without `tags`), which `STY-192` and
  `content:redact`'s v4-only assumption relies on (pre-v4 `'lists'` rows exist only in
  ephemeral or seeded non-production databases)

## Findings

Greenfield for the migration and cut-over steps; inputs as of 2026-11-25:

- ADR-015 requires the Sheets import to quarantine any row database constraints refuse
  (unplaced items, unknown organisation codes, Welsh tags without English) rather than
  loosening constraints, and to record the import as each tenant's `import` change sets
  (amended in `STY-165` to import lists, roadmaps and `publish` change sets into an
  existing tenant whose access already exists).
- ADR-017 and ADR-020 separate the public read onto its own host with open CORS, no
  cookies, OGL v3.0 attribution, and live list-name resolution.
- ADR-018 sequences Google Workspace first, Entra next (via explicit guarded identity
  linking while signed in, locking out Google once linked), then full Google retirement;
  cyber security review of `STY-102`'s threat model and an independent penetration test
  both gate production real-data cut-over.

## Design

_Candidate scope, to be grilled and split into stories when this epic is planned:_

1. **Public read API, canonical public-site model and optional API data source (`STY-157`,
   `STY-161`, `STY-160`, `STY-158`)**: dedicated read-only `roadmaps_site_reader` + restrictive
   RLS, exact-slug `tenants` policy, `categories` `key`/`position` (`'lists'` snapshot v3) and
   `/ready` role check (`STY-157`); host-routed bulk public read endpoint
   (`ROADMAPS_SERVE_MODE=public`, `GET /api/v1/public/{tenantSlug}/roadmaps`, `PUBLIC_READ_ROUTES`,
   open CORS, bilingual OGL v3.0 attribution, split `apps/api/openapi-public.json`,
   `@roadmaps/api-types/public` and `pnpm api:public` in `STY-161`), plus refactoring
   `apps/public-site`'s canonical model (independent `{ en, cy }` details outlines with
   whole-outline fallback, live-ready list metadata and OGL v3.0 footer + `roadmap.json`
   attribution in `STY-160`) and adding an optional build-time API sync (`ROADMAPS_SOURCE=api`,
   Sheets default, `classify-changes.sh` routing `packages/api-types` to `site` and CI full-stack
   proof in `STY-158`). Full switch-over off Google Sheets stays in item 4.
2. **Spreadsheet quarantine import (`STY-164`, `STY-165`)**: temporary, self-contained
   Python CLI (`roadmaps-import-sheets`, packaged in the production image for future
   `pre-prod`/`prod` Cloud Run Jobs and runnable locally) split into two stories:
   `STY-164` delivers the bounded public-sheet/CSV reader, full-sheet quarantine validator
   (measuring live sheet text lengths against `STY-135`/`CHO-076` bounds, keeping valid
   independent `Details (cy)` outlines while reporting partly translated rows, and keeping
   any Sheet `Item ID` to UUID map in memory per `ADR-015` _STY-135 to STY-138 amendments_)
   and `--dry-run` CLI; `STY-165` adds the Alembic migration, forced-RLS `roadmaps_migrator`
   writer importing into an empty tenant's first `import` (and `publish`, for `Enabled = Yes`)
   change sets (failing closed by default when any row is quarantined, with opt-in
   `--skip-quarantined`), `tools.seed --access-only`, `pnpm api:import-sheets`, container
   image proof and runbook. Hosted `dev` is excluded (`STY-164` D1).
3. **Microsoft Entra ID, identity linking and Google retirement**: Entra spike, Entra OIDC
   provider, guarded `link` flow (under-10-minute session, 7-day removal hold, revoking
   other sessions, refusing Google once Entra is linked), Account page linking UI, live
   hosted multi-identity `roadmaps-remove-identity` (`STY-259` S4) success proof once a
   linked account holds two identities (moved from `STY-122`, where Phase 1 Google-only
   users hold a single identity and only last-identity refusal is exercised), step-up
   amendment to ADR-018, and cut-over revoking Google sessions and disabling Google sign-in.
4. **Assurance, switch-over and cleanup**: close DHCW cyber threat-model review and
   independent penetration test; once `pre-prod`/`prod` Cloud SQL exists (`EPC-023`
   `STY-121`), provision and run the temporary `roadmaps-import-sheets` Cloud Run Job under
   the migration SA (settling live fetch vs archived CSV export, egress, and `TM-57`/`TM-58`
   argument-control and execution attribution); switch the
   deployed editor off GitHub Pages/Sheets and
   switch `apps/public-site` to make the public read API its default and only data source;
   record superseding ADR amending ADR-002 and superseding ADR-007, ADR-009, ADR-011,
   ADR-012, ADR-013, ADR-014; remove Sheets copy (including the data-source branches in
   `failure-messages` (`DEF-046`) and all of `publish-timing-key` (`DEF-058`)), editor `google-sheets/`,
   `google-identity/` and `VITE_DATA_SOURCE` switch, all temporary Sheets importer artefacts
   (`apps/api/src/roadmaps_api/sheets_import/`, `[project.scripts]` `roadmaps-import-sheets`,
   root and API `pnpm api:import-sheets` scripts, `tools.seed --access-only`, the `--help`
   check in `scripts/container/verify-image.sh`, the `apps/api/README.md` import runbook,
   and a retirement migration dropping `STY-165`'s temporary `roadmaps_owner` exact-slug
   `tenants` policy and revoking `roadmaps_owner`'s temporary `EXECUTE` grants on the
   lists/roadmap internal routines with matching `ADR-015` and `identity-threat-model.md`
   updates), public-site Sheets sync/CSV/parser
   code (`sheet-roadmaps.ts`, `csv.ts`, `parse-roadmap.ts`, `STY-158`'s source
   selector and `product-roadmaps`' `check-sheet.yml`), the `EPC-028`
   Google Sheets ignore block on `complexityRules` across the ESLint configs —
   including `reactAppConfig`'s temporary `retiringSheetsComplexityIgnores`
   option in `eslint.base.ts` alongside `apps/editor/eslint.config.ts`
   (including `src/domain/roadmap/publish-plan.test.ts`) and
   `apps/public-site/eslint.config.ts` (deleting or reworking
   `apps/editor/src/domain/roadmap/publish-plan.ts` and `published-state.ts`
   alongside `in-memory-roadmap-repository.ts`'s Sheets publish contract so any
   retained shared types/helpers sit under the standing complexity gate;
   `CHO-119` D4, `CHO-135`), and the retiring-Sheets ignore entries in
   `.jscpd.json` along with pruning obsolete fingerprints from
   `.jscpd-baseline.json` (`pnpm repo:duplication:update`; `CHO-135`).

## Shared assumptions and contracts

Any hosted deployment of the API (except the isolated fake-data `dev`, ADR-018 _EPC-023
amendments_) and the Google Workspace OAuth client or real data wait
for **Phase 1 (Google Workspace)** sign-off in
[docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md)
([STY-102](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-102-threat-model-for-sign-in-sessions-invitations-and-linking.md),
ADR-018 _EPC-024 amendments_, `STY-102` D4, D8, D10, D11, held by
[EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)): entered only by
the owner as `Status: Signed off` with disposition `Approved` or
`Approved — conditions met` (open conditions remain `Pending`), date and
`Reviewed revision` commit SHA. Any Entra app registration with a hosted redirect URI,
hosted Entra credential or hosted Entra issuer waits for **Phase 2 (Entra & linking
addendum)** sign-off recorded by the owner under the same rule after the Entra spike
(the spike itself may run before Phase 2 only with a spike-only registration, operators'
own accounts, and nothing persisted to a hosted database, or waits for separate cyber
approval if NHS Wales requires one). Any material change to a signed-off phase's flows
or controls returns that phase to `Pending` until the owner records it as reviewed or
not material. Deliveries that verify controls marked `Mitigated by design` or
`Pending Entra spike` in
[docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md)
promote those rows with their proof (never editing the owner-only §7 sign-off table).
The Phase 2 addendum and all Entra/linking PRs follow `STY-102` D7, D9 and
D12's public-repo hygiene and private-first gap-reporting rules (never publish unfixed
security gaps in an accepted design or merged/deployed code, product threat/risk
severity ratings, internal thresholds, reviewer PII or ticket references in tracked
files, commit messages, PR bodies, Review records or review threads).
Production cut-over of real data additionally requires EPC-023's custom domain, load
balancer, Cloud Armor rate limits, private Cloud SQL, IAM jobs and log export plus the
independent penetration test (ADR-018).

## Stories

| ID      | Story                                                                                                                                                                                                                                                    | Area                                                | Depends on                      | State |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------- | ----- |
| STY-157 | [Public-read database role, restrictive RLS and `categories` key/position](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)                                 | API + Docs                                          | `STY-118`, `STY-140`, `STY-148` | ✅    |
| STY-161 | [Bulk public read endpoint, public headers, split OpenAPI and local public startup](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)                  | API + Docs                                          | `STY-157`                       | ✅    |
| STY-160 | [Canonical public-site data model, independent bilingual details outlines and OGL v3.0 attribution](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-160-canonical-public-site-data-model-outlines-and-ogl-attribution.md) | Infrastructure + Features/UI + i18n (en + cy) + E2E | none                            | ✅    |
| STY-158 | [Optional build-time API data source for the public site alongside Google Sheets](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)                                    | Infrastructure + CI/CD + E2E + Docs                 | `STY-161`, `STY-160`            | ✅    |
| STY-164 | [Google Sheets and CSV quarantine validator and `--dry-run` CLI](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-164-google-sheets-quarantine-validator-and-dry-run-cli.md)                                               | API                                                 | `STY-157`, `STY-161`, `STY-158` | ✅    |
| STY-165 | [PostgreSQL migration, atomic Sheets import writer, `--access-only` seed and container readiness](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-165-postgresql-sheets-import-writer-and-migration.md)                   | API + Docs                                          | `STY-164`                       | ✅    |

Remaining epic scope (Microsoft Entra ID & identity linking,
Google sign-in retirement, penetration test, production cut-over and Sheets removal) is
split into stories when grilled.

## Sequencing

Follows [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) and
[EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) (except `STY-163` and
`STY-159`, which follow `STY-161`). Within this epic, `STY-157` (public-read DB role,
restrictive RLS and `categories` key/position), `STY-160` (canonical public-site data model
and OGL v3.0 attribution), `STY-161` (bulk public read endpoint, headers,
split OpenAPI and `pnpm api:public`) and `STY-158` (optional build-time API sync and CI
full-stack proof), `STY-164` (Google Sheets & CSV quarantine validator and
`--dry-run` CLI) and `STY-165` (PostgreSQL migration, atomic import writer,
`--access-only` seed and container readiness) are done. Entra and full switch-over
follow. The Entra spike can run earlier once
the NHS Wales Entra app registration lead time starts (EPC-023).

## Out of scope

- Provisioning Google Cloud infrastructure, DNS, Cloud Armor, log buckets and same-origin
  static editor serving with ADR-020 document headers:
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md) (`STY-118`,
  `STY-121`–`STY-126`, `STY-240`, `STY-254`–`STY-258`, `STY-264`–`STY-269`).

## Defects

None.

## Related

- [Identity threat model](../../analysis/identity-threat-model.md)
- [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-007](../../adr/ADR-007-github-pages-deployment.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)
- [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md),
  [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- [Replacing Google Sheets](../../operations/replacing-google-sheets.md)
