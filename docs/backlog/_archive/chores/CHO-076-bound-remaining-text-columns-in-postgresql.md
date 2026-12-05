# CHO-076: Every pre-existing non-list `text` column in PostgreSQL carries an explicit length bound

- **Status**: Done — 2026-12-05; the 35 columns bounded by revision `0009_text_column_bounds`,
  the schema guard exempts none, and sign-in holds the identity claims to their columns
- **Type**: Chore + Refactor
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-130](../EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Sonnet — single Alembic migration adding `char_length` `CHECK` constraints across pre-existing tables, matching ORM models, OIDC sign-in claim bounds and clearing `STY-130`'s legacy allow-list
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/452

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

- List tables (`families`, `categories`, `organisations`, `tags`), already bounded in [STY-130](../EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md).
- Renaming existing doubled `ck_<table>_ck_<table>_` constraints from earlier migrations ([DEF-045](../../defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md)).

## Delivery

### Departures

- **Paths** (agent): the models are `apps/api/src/roadmaps_api/models.py`, and the
  ID-token claim checks are `_verified_identity` in
  `apps/api/src/roadmaps_api/identity/client.py`, which
  `OidcClient.exchange_code_and_verify` calls; there is no `verify_id_token`. The revision
  is `0009_text_column_bounds` (a revision ID holds at most 32 characters).
- **Test order** (agent): S3's unit cases were written first and seen red (three failing:
  `sub past 255`, `email past 320`, `name past 256, as no name`). The callback test, S1's
  and S2's tests followed the code, so their red is not TDD evidence: each was shown to
  discriminate by breaking what it holds (Scenario evidence). Review round 1's
  storability cases (below) were written first and seen red (three failing).
- **How each claim is counted** (agent, S3): `email` and `name` are trimmed (Python's
  `str.strip`) before counting, as they are stored trimmed; `sub` is counted as sent, as it
  is stored. All three count code points, as `char_length` does.
- **Storable claims too** (agent, review round 1): a claim holding a NUL or an unpaired
  surrogate, which no `text` column can hold, also answered `500`. Such a `sub` or `email`
  is now refused with the same reasons, and such a `name` dropped, by the rule request
  text already follows (`is_storable`, moved from `wire.py` to `text.py`). The security
  final pass found sign-in's `returnPath` short of the same rule, so `validate_return_path`
  now refuses an unstorable path too.
- **Models' bounds held to the database's** (agent, S1): Alembic's drift check compares no
  CHECK constraints (DEF-045), so the new
  `test_the_models_bound_text_lengths_as_the_migrations_do` (`test_migrations.py`) compares
  every `char_length(col) <= N` and `length(col) <= N` bound, table, column and number,
  between `models.py` and the migrated catalog. `tenants.slug`'s model now writes its
  `BETWEEN` as the two comparisons PostgreSQL deparses it to, so both sides read it.
- **One helper for every length bound** (agent, refactor): `_max_length` in `models.py`
  declares each bound, the four list tables' and `roadmaps.short_name`'s included, with
  unchanged SQL and names. The wire's product-lead bound moved from `routes/roadmaps.py` to
  `models.py` as `ROADMAP_PRODUCT_LEAD_MAX_LENGTH`, and `wire.LOCALISED_TEXT_MAX_LENGTH`
  is now `LIST_NAME_MAX_LENGTH`, as `ROADMAP_TITLE_MAX_LENGTH` is, so each request bound
  is its column's.
- **The guard, renamed and given a failing case** (agent, S2):
  `test_every_text_column_is_bounded_but_the_legacy_ones` is
  `test_every_text_column_is_bounded`, with `LEGACY_UNBOUNDED_TEXT_COLUMNS` gone. It also
  creates, in a transaction it rolls back, a table with an unbounded `text`, `varchar` and
  `text[]` column beside a bounded one, and asserts the guard names exactly those three.
  `STY-135` D6 records the rename against its S1.
- **Over-length cases name their constraint** (agent, S1): `InvalidInsert` gained an
  optional `constraint`, so each of the twelve tables' over-length case in
  `test_check_constraints_reject_invalid_values` must meet `ck_<table>_<column>_max_length`,
  not merely some CHECK; four use a Welsh letter (two UTF-8 bytes) so a byte count would
  refuse sooner. Two roadmap cases (`title_en`, `product_lead`) join the roadmap table,
  meeting any CHECK.
- **Sheets fixture** (agent, S1): `pnpm api:seed` does not read `fixtures/sheets/`. Measured
  instead: the longest value in `fixtures/sheets/Roadmaps.csv` is 160 code points
  (`Service description (cy)`), against bounds of 100 or more on each column it fills.
- **Slice closed** (agent): this was the last open step of its slice, which moves to the
  archive as Done.
- **Declined in review** (agent, round 1): staging the claim checks a release ahead of the
  constraints, so the version before could not write an over-length claim during a
  deploy. No hosted database holds data across a deploy: `dev`'s is seeded in memory on
  every start (the revision's docstring says so).

### Contract for dependents

- Bounds, in code points, as constants in `roadmaps_api.models`: `TENANT_NAME_MAX_LENGTH`
  300, `DISPLAY_NAME_MAX_LENGTH` 256, `ISSUER_MAX_LENGTH` 2048, `SUBJECT_MAX_LENGTH` 255,
  `EMAIL_MAX_LENGTH` 320, `SIGN_IN_SECRET_MAX_LENGTH` 256 (nonce, code verifier),
  `ROLE_NAME_MAX_LENGTH` 100, `IDENTIFIER_MAX_LENGTH` 64 (permission, audit action and
  target type, summary entity type and field), `ACTOR_REF_MAX_LENGTH` 256 (actor refs,
  platform execution IDs), `NOTE_MAX_LENGTH` 1000 (change-set note, audit reason),
  `IDEMPOTENCY_KEY_MAX_LENGTH` 128, `XID_MAX_LENGTH` 32, `ROADMAP_SLUG_MAX_LENGTH` 1000,
  `ROADMAP_TITLE_MAX_LENGTH` 300 (`LIST_NAME_MAX_LENGTH`), `ROADMAP_PRODUCT_LEAD_MAX_LENGTH`
  200, and
  `status_label_*` 100, `vision_*` 2000, `service_description_*` 4000. A wire model taking
  one of these columns reuses its constant.
- Each bound is the CHECK `ck_<table>_<column>_max_length`, nullable columns behind
  `<column> IS NULL OR`. A new `text` column declares its bound with `_max_length`, and its
  revision passes the bare name `<column>_max_length`.
- Sign-in refuses an ID token whose `sub` passes 255 or trimmed `email` passes 320 code
  points, or either holds a NUL or an unpaired surrogate, as `invalid_sub` or
  `invalid_email` (the callback redirects `sign_in_failed`), and treats such a trimmed
  `name`, or one past 256, as no name, so the person's stored display name stays. A path
  that creates a person at sign-in (invitation redemption) gets `display_name = None` for
  such a name and must supply its own, since `people.display_name` is `NOT NULL`.
- A path that stores a case-folded email (invitation redemption) re-checks the 320 bound
  after folding, which can lengthen it (`ß` folds to `ss`), or stores the claim as sent.

### Scenario evidence

- **S1**: `test_check_constraints_reject_invalid_values` refuses an over-length value in a
  column of each of the twelve tables, by name, and two more roadmap columns;
  `test_the_longest_values_are_accepted_counting_code_points[letters folding to four]`
  creates a roadmap named `"\u2177" * 100` (`201`, slug `"viii" * 100`, 400 characters),
  and answered `500` when the revision's slug bound was lowered to 399;
  `test_the_models_bound_text_lengths_as_the_migrations_do` failed naming
  `('roles', 'name', 100)` when the model's bound was raised to 101; `pnpm api:migrate`
  then `pnpm api:seed` succeeded on the slot's database, which then held 46
  `*_max_length` CHECKs, the only doubled name `0005`'s `ck_roadmaps_ck_roadmaps_short_name_max_length` (DEF-045).
- **S2**: `test_every_text_column_is_bounded` passes with no allow-list; with the
  revision's bounds withheld it failed listing the 35 columns.
- **S3**: `test_claim_refusals_carry_the_refused_claim_as_their_reason[sub past 255]`,
  `[email past 320]` and
  `[sub holding a NUL]`, `[email holding an unpaired surrogate]` and
  `test_identity_claims_within_their_bounds_are_kept_and_a_long_name_is_dropped` (a
  255-code-point `sub`, a 320-code-point padded `email` of Welsh letters and a 256-code-point
  padded `name` kept; a 257-code-point `name` and one holding a NUL dropped);
  `test_identity_claims_past_their_columns_refuse_or_drop_the_name_without_500` drives the
  local mock provider: a long `name` signs in keeping `Old Name`, a long `email` redirects
  `sign_in_failed` logging `invalid_email`, and neither value is logged. Against the
  original client it failed: the long name's callback answered `500` from
  `ck_people_display_name_max_length`.
