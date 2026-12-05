# CHO-076: Every pre-existing non-list `text` column in PostgreSQL carries an explicit length bound

- **Status**: Proposed — agreed with owner during `STY-130` grilling (2026-12-05, Q1a & Q9a); `STY-130` done
- **Type**: Chore + Refactor
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Sonnet — single Alembic migration adding `char_length` `CHECK` constraints across pre-existing tables, matching ORM models, OIDC sign-in claim bounds and clearing `STY-130`'s legacy allow-list

## Summary

Adds explicit PostgreSQL `char_length` `CHECK` constraints to the 35 pre-existing non-list `text` columns (`tenants`, `people`, `identities`, `platform_audit_log`, `roles`, `role_permissions`, `invitations`, `change_sets`, `change_summaries`, `change_set_signoffs`, `roadmaps`, `sign_in_transactions`) that predate `STY-130`'s DB length-bound policy and standing unbounded-`text` schema guard, and enforces matching identity-claim length bounds at the OIDC sign-in boundary so over-length provider claims never trigger `500` errors. Removes the temporary legacy allow-list from the schema privilege suite so every `public` `text` column in PostgreSQL is bounded by a length, enum or fixed-length format `CHECK` (with zero legacy exemptions).

## Measurement

At commit `c7f61b08` (35 non-list columns beyond the 4 list tables bounded in `STY-130`):

| Area                                                                              | Measurement                                                                                                                                                                       | Verdict                                                                                                                                                                                               |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenancy & identity (`tenants`, `people`, `identities`, `sign_in_transactions`)    | 9 unbounded `text` columns (`name_en/cy`, `display_name`, `issuer`, `subject`, `email`, `nonce`, `code_verifier`)                                                                 | Bound via `char_length` `CHECK`s matching OIDC/Entra/wire limits (`name_* <= 300`, `display_name <= 256`, `email <= 320`, `issuer <= 2048`, `subject <= 255`, `nonce <= 256`, `code_verifier <= 256`) |
| Access & audit (`roles`, `role_permissions`, `invitations`, `platform_audit_log`) | 9 unbounded `text` columns (`name`, `permission`, `email`, `issued_by_platform_execution_id`, `revoked_by_platform_execution_id`, `action`, `actor_ref`, `target_type`, `reason`) | Bound via `char_length` `CHECK`s (`name <= 100`, `permission <= 64`, `email <= 320`, execution IDs / `actor_ref` `<= 256`, `action`/`target_type <= 64`, `reason <= 1000`)                            |
| History (`change_sets`, `change_summaries`, `change_set_signoffs`)                | 7 unbounded `text` columns (`actor_ref`, `idempotency_key`, `note`, `opened_xid`, `entity_type`, `field`, `signed_off_xid`)                                                       | Bound via `char_length` `CHECK`s (`actor_ref <= 256`, `idempotency_key <= 128`, `note <= 1000`, `entity_type`/`field <= 64`, `*_xid <= 32`)                                                           |
| Roadmaps (`roadmaps`)                                                             | 10 unbounded `text` columns (`slug`, `title_en/cy`, `status_label_en/cy`, `product_lead`, `vision_en/cy`, `service_description_en/cy`)                                            | Bound via `char_length` `CHECK`s (`slug <= 1000`, `title_* <= 300`, `status_label_* <= 100`, `product_lead <= 200`, `vision_* <= 2000`, `service_description_* <= 4000`)                              |

Why a standing guard (`STY-130` D5) rather than one-off review: every schema story adds new `text` columns (`STY-135` adds `roadmap_items`), and Alembic autogenerate does not diff `CHECK` constraints (`DEF-045`).

## Acceptance criteria

### S1: Migration and ORM models bound all 35 pre-existing non-list `text` columns

**Given** a PostgreSQL 18 database migrated through `STY-130`
**When** this chore's Alembic migration runs and `models.py` is checked
**Then** all 35 pre-existing non-list `text` columns listed in Measurement carry bare-named `char_length(col) <= N` `CHECK` constraints (nullable columns using `col IS NULL OR char_length(col) <= N`) matching the bounds in `models.py`
**And** every existing seeded dataset (`pnpm api:seed`), Sheets fixture (`fixtures/sheets/Roadmaps.csv`) and integration test passes against the new bounds, including a 100-code-point NFKD-expanding short name (such as `"\u2177" * 100` or `"\u2152" * 100` expanding to up to 400 ASCII slug characters, never tripping `roadmaps.slug <= 1000` or returning `500`), with representative over-length inserts rejected (`23514`) in `test_check_constraints_reject_invalid_values`
**And** `models.py` matches the applied migration with zero Alembic metadata drift, and `EPC-026`'s `delivery-notes.md` drops its outdated note that only `short_name` is DB-bounded on `roadmaps`

### S2: Standing unbounded-`text` schema guard has zero legacy exemptions

**Given** the standing unbounded-`text` catalog test added to `test_schema_and_privileges.py` in `STY-130`
**When** the schema privilege suite runs after this migration
**Then** the temporary legacy allow-list of pre-existing unbounded columns is empty (removed), so every `public` `text` column in PostgreSQL carries an explicit length, enum or fixed-length pattern `CHECK`

### S3: Sign-in boundary enforces identity claim bounds before writing to PostgreSQL

**Given** an OIDC ID token verified by `verify_id_token` (`apps/api/src/roadmaps_api/identity/client.py`)
**When** the provider supplies an over-length `name` (> 256 code points), `email` (> 320 code points) or `sub` (> 255 code points)
**Then**:

- An over-length `name` claim is treated as absent (`display_name = None`, matching a blank `name` claim) so a member with an unusual directory display name is never locked out with a `500`
- An over-length `email` or `sub` claim raises `OidcVerificationError` with the existing `invalid_email` / `invalid_sub` reason, turning into a clean refusal redirect at the sign-in callback rather than a PostgreSQL `23514` / `500`
- Unit and callback tests prove both paths without touching PostgreSQL error handling for real faults

## Decisions

- **D1** (owner, 2026-12-05, `STY-130` grilling Q1a & Q9a): align all pre-existing non-list PostgreSQL `text` columns to explicit `char_length` `CHECK` bounds and clear `STY-130`'s temporary allow-list as a dedicated chore sequenced right after `STY-130`–`STY-134` so it gets done rather than lingering.

## Out of scope

- List tables (`families`, `categories`, `organisations`, `tags`), already bounded in [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md).
- Renaming existing doubled `ck_<table>_ck_<table>_` constraints from earlier migrations ([DEF-045](../defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md)).
