# STY-157: Unauthenticated public read API for published roadmaps

- **Status**: Placeholder — awaits grilling of endpoint shape, caching, CORS, OGL v3.0
  attribution and public-mode tenant lookup
- **Type**: Feature + Docs
- **Area**: API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)
  (hard),
  [STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md)
  (hard),
  [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)
  (hard)
- **Binding ADRs**: ADR-015 §Publication, Options 2, 4 & 5, §STY-135 to STY-138 amendments
  & §STY-140 amendments; ADR-017 §The public read; ADR-019; ADR-020 §Decision & §STY-118
  amendments
- **Suggested model**: Opus — public-mode route policy, unauthenticated tenant-scoped
  reads, live list resolution, OpenAPI contract and response-header boundaries

## Summary

Adds the unauthenticated, read-only public API endpoints served only in public serving mode
(never on the editor host) so callers — starting with the public site's optional build-time
sync — can read a tenant's current published roadmaps. Each response reads pinned published
snapshots joined with the tenant's live product families, categories, organisations and
tags (preserving retired list entries still referenced by published roadmaps), while
keeping unpublished roadmaps, drafts, scratches, retired roadmaps, history and people
strictly unreachable. Leaves the public site's sync wiring and Google Sheets cut-over to
later stories. May split at grilling.

## Why this is a placeholder

The API design and contract need grilling before scenarios are written:

1. **Endpoint shape and granularity**: whether to serve a bulk tenant snapshot endpoint
   (one JSON document of all current publications for build-time sync), per-roadmap REST
   endpoints (list + detail), or both; URL structure (for example
   `/api/v1/public/{tenantSlug}/…` vs host-scoped paths); and response ordering.
2. **Response schema and shared types**: exact camelCase payload for roadmaps, items, live
   list names (preserving referenced retired families, categories, organisations and tags
   per `ADR-015` _Model the domain, not the spreadsheet_), independent per-language
   `{ en, cy }` details outlines (`ADR-015` §STY-135 to STY-138 amendments), and whether
   the OpenAPI document and `@roadmaps/api-types` export public-read schemas alongside
   editor routes or separately.
3. **Caching, take-down latency and open CORS**: `Cache-Control` `max-age` (taking
   unpublish and redaction take-down latency into account alongside `STY-158` Q5),
   `ETag` / `If-None-Match` behaviour, open CORS (`Access-Control-Allow-Origin: *`, no
   credentials, no cookies) wired through `RequestContext` endpoint identity (`ADR-020`
   §STY-118 amendments), and ensuring editor mode never sends CORS headers or mounts public
   routes.
4. **OGL v3.0 attribution and refusal contract**: how Open Government Licence v3.0
   attribution is stated on public API responses and documentation (`ADR-017` §The public
   read), exact `404` behaviour for unknown or retired tenants and unpublished or retired
   roadmaps, and whether an unknown tenant and a tenant with no current publications answer
   alike.
5. **Unauthenticated tenant lookup, database role and non-leakage boundary**: tenant RLS
   separates tenants, not published from unpublished data or people, so query shape and
   explicit non-leakage tests are the controls that keep drafts, scratches, retired
   roadmaps, history and people out of public responses. Grilling needs to settle:
   - the unauthenticated tenant-address lookup mechanism (today's
     `tenant_or_active_member_select` policy hides `tenants` rows when neither tenant nor
     person is set) and its `ADR-015` amendment (new `SECURITY DEFINER` routine vs widened
     policy), plus the `ADR-019` `verify_app_routes` public route policy;
   - whether the internet-facing public service connects as `roadmaps_app` (matching
     `ADR-015` _Publication_'s "the database has no public role", with the read/write login
     accepted as a named residual risk) or uses a narrower read-only database role
     (amending `ADR-015` _Roles_ and _Publication_).
6. **Local and CI public-mode startup**: how developers and CI start the API locally in
   `ROADMAPS_SERVE_MODE=public` against the seeded database so the public site's optional
   API sync and contract tests can run against it.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the questions above settle:_

- Public-read route module mounted in `apps/api/src/roadmaps_api/app.py` only when
  `ROADMAPS_SERVE_MODE=public` (never in editor mode, with zero session or sign-in routes,
  preserving `verify_app_routes` and `PublicSettings`'s fail-closed allow-list).
- Read-only service and repository querying a tenant's current `publications`
  (`ended_at IS NULL`) and their pinned v2 snapshots, joining live `families`,
  `categories`, `organisations` and `tags` (`ADR-015` Option 2, preserving referenced
  retired list entries) without reading drafts, scratches, retired roadmaps or people.
- `ApiResponseModel` wire contracts, updated `apps/api/openapi.json` and generated
  `@roadmaps/api-types` schemas via `pnpm api:contract`.
- Open CORS (`*`, no credentials) and public caching headers applied strictly by matched
  endpoint identity on public-read `200`/`304` responses (`ADR-020` §STY-118 amendments).
- Real PostgreSQL integration tests proving cross-tenant isolation, live list-name
  resolution on rename, preservation of referenced retired list entries, and non-leakage of
  unpublished roadmaps, saved-but-unpublished draft changes, scratches, retired roadmaps
  and people.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q3): lives in `EPC-028` as a
  `Placeholder` beside `STY-158`, serving `STY-158`'s build-time API sync option (Q3c); API
  design (bulk JSON vs REST endpoints, caching, CORS, tenant lookup and OGL v3.0
  attribution) is left for dedicated grilling.
