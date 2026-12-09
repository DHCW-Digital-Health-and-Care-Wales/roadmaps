# Public site on the API and `dev` public hosting

- **Goal**: `apps/public-site` can build from the new unauthenticated public read API as an
  opt-in build-time source alongside Google Sheets (keeping live GitHub Pages on Sheets
  while validating the API data source), and a separate IAP-gated scale-to-zero `dev` public
  service (`roadmaps-public`) proves `ROADMAPS_SERVE_MODE=public` ahead of production
  cut-over and Google Sheets removal.
- **Status**: Active — grilled in rounds 1–2 with Opus (owner accepted epic-order bypass and
  settled `STY-157`, `STY-160`, `STY-158`, `STY-159` and `DEF-058`, 2026-12-07) and sized
  into `STY-157` + `STY-161` and `STY-162` + `STY-163` + `STY-159` (owner, 2026-12-08);
  `STY-157`, `STY-160`, `STY-161`, `STY-162`, `STY-158` and `STY-163` are done; `STY-159`
  is in progress: delivered, its live `dev` rollout outstanding
- **Spans**:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)
- **Binding ADRs**:
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)

## Already in place

- Production container image with `ROADMAPS_SERVE_MODE=editor|public` scaffolding
  ([STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md))
- Ephemeral IAP-gated scale-to-zero `dev` Cloud Run service, `dev` tools image, Terraform
  modules, keyless Cloud Build `dev` pipeline and `policy-check`
  ([STY-124](../_archive/EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md),
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md))
- `publications` pinning v2 snapshots, atomic save-and-publish and editor API editing parity
  ([STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md),
  [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md),
  [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md))

## Path

`STY-157` (public-read DB role, restrictive RLS and `categories` key/position), `STY-160`
(canonical public-site data model, independent bilingual details outlines and OGL v3.0
attribution), `STY-161` (the bulk public read HTTP endpoint, public headers, split
OpenAPI contract and `pnpm api:public`) and `STY-162` (bootstrap GCS-pinned `policy-check`,
multi-level IAP guard and 7th alert) are done, as is `STY-158` (on `STY-160`'s model: the
opt-in build-time API sync and CI full-stack proof), as is `STY-163` (the `dev-seed` sidecar,
cookie-stripping public `dev_ingress` and Docker public stack proof). Finally, with `STY-161`
and `STY-163` landed,
`STY-159` provisions `roadmaps-public` in `dev`, switches `policy-check` to
`["roadmaps", "roadmaps-public"]` and runs multi-service SLSA `deploy-dev` (following
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md)). Standalone editor copy
defect
[DEF-058](../_archive/defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md)
is done as its own small PR outside this slice's stories.

| Step | Epic                                                                                   | Story                                                                                                                                                          | Scope to cover                                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a   | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-157](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)        | `roadmaps_site_reader` role + restrictive RLS, exact-slug `tenants` policy + rescoping, `categories` `key`/`position`, `'lists'` snapshot v3, `/ready` role check                            |
| 1b   | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-160](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-160-canonical-public-site-data-model-outlines-and-ogl-attribution.md) | Canonical public-site model: independent `{ en, cy }` details outlines, live-ready list metadata and bilingual OGL v3.0 footer + `roadmap.json` attribution                                  |
| 1c   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)                    | [STY-162](../_archive/EPC-023-hosting-and-infrastructure-security/STY-162-bootstrap-gcs-policy-check-multi-level-iap-guard-and-audit-alert.md)                 | Bootstrap GCS-pinned `policy_check.py`, multi-service-ready evaluator (`["roadmaps"]`), project-level IAP `allow_http_options = false` + 4-level check, `DATA_WRITE` + 7th alert             |
| 2    | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)  | Bulk public read API (`GET /api/v1/public/{tenantSlug}/roadmaps`), `PUBLIC_READ_ROUTES`, public CORS/headers, split `openapi-public.json` + `@roadmaps/api-types/public`, `pnpm api:public`  |
| 3a   | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-158](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)                  | Optional build-time API sync (`ROADMAPS_SOURCE=api`) with fail-closed fetch bounds, `classify-changes.sh` wiring and CI full-stack proof against seeded API                                  |
| 3b   | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)                    | [STY-163](../_archive/EPC-023-hosting-and-infrastructure-security/STY-163-public-mode-dev-tools-seed-sidecar-and-docker-stack-proof.md)                        | `dev-seed` sidecar (minimal stdlib `/health`, no `mock_oidc`), cookie-stripping public `dev_ingress` and Docker public stack proof (`verify-dev-stack.sh`)                                   |
| 4    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)                    | [STY-159](../EPC-023-hosting-and-infrastructure-security/STY-159-dev-scale-to-zero-public-read-service-and-public-site-hosting.md)                             | Second IAP-gated `0..1` `dev` public service (`roadmaps-public`), per-service `containers/<service>.json`, live `["roadmaps", "roadmaps-public"]` `policy-check`, multi-service `deploy-dev` |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-07, grilling R1 #1a)**: starts `EPC-028`'s
  public read API and optional public-site API sync (`STY-157`, `STY-161`, `STY-160`, `STY-158`)
  ahead of remaining `EPC-024` (`STY-104`), `EPC-025` (`STY-094`, `STY-110`–`STY-114`), non-MVP
  `EPC-026`/`EPC-027` stories and `EPC-023`'s `pre-prod`/`prod` edge and promotion
  (`STY-120`–`STY-122`, which wait on Phase 1 cyber sign-off, DNS ownership and org-policy
  confirmation). `EPC-023`'s `STY-162` starts immediately alongside `STY-157` and `STY-160`,
  `STY-163` follows `STY-161`, and `STY-159` follows `STY-161`, `STY-162` and `STY-163` (having
  dropped its conditional dependency on `STY-158` once `dev` was kept API-only) under the same
  bypass. None of the bypassed work is a technical prerequisite for validating the public read
  API and public site locally, in CI and in fake-data `dev`.
- **Remaining `EPC-028` cut-over work (kept for later)**: Google Sheets quarantine import,
  Microsoft Entra ID spike/linking and Google sign-in retirement, penetration test,
  production switch-over (including `ADR-015` Option 2 static-site take-down amendment) and
  removal of Sheets code and adapters.

## Settled decisions

Recorded in each story's Decisions and the amended ADRs (owner, 2026-12-07, grilling rounds
1–2 after consulting Opus; sized into seven stories by owner, 2026-12-08, `refine-sizing` `1a`):

- **Public read API (`STY-157`, `STY-161`, `ADR-015`, `ADR-017`, `ADR-019`, `ADR-020`)**:
  dedicated read-only caller role `roadmaps_site_reader` with `AS RESTRICTIVE` `SELECT` policies
  on `publications` and `snapshots`, exact-slug GUC policy on `tenants` (rescoping
  `tenant_or_active_member_select`), `categories` `key` + `position` migration (`'lists'`
  snapshot v3) and `/ready` role check (`STY-157`); bulk-only
  `GET /api/v1/public/{tenantSlug}/roadmaps` in `REPEATABLE READ READ ONLY`, natural keys only
  (zero UUIDv7s), bilingual OGL v3.0 `licence` object (English + Welsh National Archives URLs)
  and `Link` header, `PUBLIC_READ_ROUTES` allow-list admitted only in public mode, separate
  committed `apps/api/openapi-public.json` + `@roadmaps/api-types/public`,
  `Cache-Control: public, max-age=300` (no ETag until `STY-120`), `ACAO: *` + `no-store` on
  `404`/`5xx`, `OPTIONS` `405` and `pnpm api:public` (`STY-161`).
- **Public site (`STY-160`, `STY-158`, `DEF-058`)**: canonical model refactor and bilingual OGL
  v3.0 footer + `roadmap.json` attribution split to `STY-160`; production static site stays on
  GitHub Pages (`product-roadmaps`) at `/product-roadmaps/<lang>/<slug>/` for MVP (multi-tenant
  URLs wait for moving off GitHub Pages / custom domain); `ROADMAPS_SOURCE=sheets|api` with
  IP-literal loopback HTTP (`127.0.0.1` / `[::1]` only), streamed 10 MiB cap, 15 s timeout and
  fail-closed empty-list refusal (`STY-158`); `DEF-058` promoted to `Proposed` as its own
  standalone PR with neutral API-mode copy (_"after the public site's next update"_).
- **`dev` public hosting (`STY-162`, `STY-163`, `STY-159`, `ADR-021`)**: bootstrap-owned GCS
  `policy_check.py` verified against an inline-pinned `filesha256` with a `dev-policy-checker`-only
  exact-object condition, project-level IAP settings (`allow_http_options = false`),
  multi-level IAP `allow_http_options` check, `iap.googleapis.com` `["DATA_WRITE"]` audit config
  and 7th guard alert on `UpdateIapSettings` (`STY-162`); `dev-seed` minimal `/health` sidecar
  (no `mock_oidc`), cookie-stripping public `dev_ingress` and Docker public stack proof
  (`STY-163`); `dev` Cloud Run hosting `roadmaps-public` API-only, sharing `dev-runtime` SA
  (asserted zero extra grants), per-service `containers/<service>.json`, live two-service `policy-check`
  declaration and multi-service SLSA `deploy-dev` (`STY-159`); OpenTelemetry traces/spans
  already active in public mode (exported locally via Jaeger, hosted export in `STY-122`).
