# STY-144: Tenant tags match-or-create API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  `STY-130` is done, so it is ready for the owner to promote to `Needs grilling`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — single `'lists'` change-set endpoint for matching or creating a tenant tag, OpenAPI regeneration and error mapping

## Summary

Adds `POST /api/v1/tenants/{tenantSlug}/tags` for Admins and Product Leads (`tags:edit`) so new tags typed in the editor's item form can be created in the tenant's tag list before writing a roadmap scratch. Matches existing active tags by case-folded, trimmed English name (returning the existing tag cleanly without duplicating it), refuses retired tags with a dedicated `409 tag.retired` code (since only `lists:edit` can reinstate), and records a `'lists'` change set and snapshot when a new tag is inserted.

## Why this is a placeholder

The owner agreed to keep `POST /tags` as its own small story rather than bundling `'lists'` writes with scratch routes (2026-12-05). Exact status code when matching an existing active tag (`200` vs `201`), length bounds and whitespace collapsing rules will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `POST /api/v1/tenants/{tenantSlug}/tags` (`tenant_permission(Permission.TAGS_EDIT)`, `Idempotency-Key`), trimming and collapsing whitespace on `name.en`, matching an existing active tag by `lower(btrim(name_en))` and returning it, refusing a retired match with `409 tag.retired`, or inserting a new tag inside a `'lists'` change set (`list_change`).
- Regenerate OpenAPI and `@roadmaps/api-types`, map `tag.retired` in the editor's API error table, and add the route to the authorisation matrix and cross-tenant 404 sweep.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `ApiRoadmapRepository` resolves/creates new tags through `POST /tags` before writing the scratch, and `POST /tags` matches existing active tags by folded name on the server (removing any need for `GET /tags` in parity).
- **D2** (owner, 2026-12-05, `STY-130` grilling Q1a): `tags.name_en` and `tags.name_cy` enforce `char_length <= 100` and `!~ '[,\r\n]'` in PostgreSQL, so `POST /tags`'s wire model must reject `> 100`-code-point names and commas or line breaks with `422 request.invalid` (never letting a `23514` CHECK violation surface as `500`).
- **D3** (review resolution, 2026-12-05, following `STY-132` D3): because `'lists'` change sets share `scope_id IS NULL` across routes, `POST /tags` computes `request_hash` over canonical JSON combining an operation tag (`"op": "tag.create"`) with the normalized body (`EPC-026` delivery notes).
