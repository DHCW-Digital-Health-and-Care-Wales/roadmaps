# CHO-084: API database integration suites drop raw-SQL CHECKs, static column copies and redundant grant loops

- **Status**: Done — 2026-12-08; the database suites drop raw-SQL `CHECK` matrices,
  static column copies, runtime grant loops the privilege maps hold and historical
  upgrade repeats, keeping every RLS, privilege, definer, text-bound, retired-name and
  history-immutability proof
- **Type**: Chore + Refactor
- **Area**: Infrastructure (API database tests only)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006, ADR-015, ADR-017
- **Suggested model**: Sonnet — removes raw-SQL PostgreSQL `CHECK` inserts, static column copies, redundant grant loops and historical migration repeats while preserving all RLS, privilege and catalog proofs
- **Delivered**: _(PR link in merge history)_

## Summary

Across ten database-focused suites in `apps/api/tests/integration/`, ~1,500–1,650 lines repeat checks already guaranteed by PostgreSQL, Alembic or catalog privilege assertions: ~760 lines of raw-SQL `INSERT`s testing PostgreSQL's built-in `CHECK` enforcement (including 23 `_INVALID_DETAILS` regex cases and an 8,000-char timing test copied verbatim from `test_scratch_payload.py`), ~275 lines of static column-list copies duplicating Alembic's drift check, ~350–450 lines of repeated runtime `InsufficientPrivilege` loops already pinned by `test_schema_and_privileges.py:662–820`, two slow fresh-DB historical upgrade tests (`0007`/`0009 -> head`), a duplicate Alembic drift fresh-DB run, a manual create+assign duplicate, and an extension self-test in `test_plpgsql_check.py`. Done looks like: database suites drop raw-SQL `CHECK`, static column-list and runtime grant-loop duplication while keeping every forced-RLS, privilege-map, `SECURITY DEFINER`, text-bound, partial-unique-index and migration-drift proof intact.

## Measurement

At commit `89fa8d21`:

| Area                                                               | Measurement                                                                                                                                                                                                                                                                                                              | Verdict                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `integration/test_schema_and_privileges.py:888–1366`               | ~465 lines (~90 raw-SQL `INSERT`s testing PostgreSQL built-in `CHECK`s; `_over_length_cases` duplicates `test_every_text_column_is_bounded` in the same file; `_seed_tenant_person_role` at `L896–907` is called by the surviving partial-unique-index test at `L1373`)                                                  | Delete the raw-SQL `CHECK` test block while retaining `_seed_tenant_person_role` (`L896–907`) for `test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness`; keep `L1–886` (forced RLS, exact role privilege maps, `SECURITY DEFINER` ownership, text-bound catalog check) |
| 3 more raw-SQL `CHECK` blocks                                      | 296 lines: `test_roadmap_items.py:260–426` (167L, verbatim copy of 23 `_INVALID_DETAILS` cases + 8,000-char timing from `test_scratch_payload.py`), `test_lists_change_sets.py:710–784` (75L), `test_snapshots.py:169–222` (54L)                                                                                         | Delete all 3 blocks                                                                                                                                                                                                                                                                                           |
| 6 static table-column catalog copies                               | 275 lines duplicating Alembic drift check (`test_migrations.py:218–232`): `test_roadmap_change_sets.py:141–174`, `test_lists_change_sets.py:107–146`, `test_snapshots.py:148–166`, `test_roadmap_assignments.py:94–120`, `test_roadmap_items.py:163–233`, `test_roadmap_scratches.py:123–206`                            | Delete all 6 static column-list checks                                                                                                                                                                                                                                                                        |
| Change-set runtime `InsufficientPrivilege` & bad-input boilerplate | ~350–450 lines repeated across `test_roadmap_change_sets.py`, `test_access_change_sets.py`, `test_lists_change_sets.py`, and `test_roadmap_items.py:521–535` (table/column grants and runtime app-role refusal are already pinned in `test_schema_and_privileges.py:662–886`)                                            | Delete redundant per-statement runtime grant loops beyond `ADR-015`'s runtime app-role refusal proofs (`test_schema_and_privileges.py:850–886` and any distinct history-immutability boundary) and consolidate shared change-set guard assertions                                                             |
| Historical migration, drift, assignment & extension duplicates     | `test_snapshots.py:352–383,605–637` (65L fresh-DB `0007`/`0009 -> head` upgrades); `test_roadmap_assignments.py:271–319` (49L duplicating `test_create_roadmap.py`); `test_migrations.py:192–206,271–278` (23L + 1 fresh-DB drift re-run); `test_plpgsql_check.py:87–110` (24L testing `plpgsql_check` extension itself) | Delete all 4 redundant blocks (~161L + 3 fresh-DB runs saved)                                                                                                                                                                                                                                                 |

## Acceptance criteria

### S1: Raw-SQL `CHECK` inserts, static column copies and redundant grant loops are removed

**Given** `apps/api/tests/integration/`
**When** the chore is delivered
**Then** the raw-SQL `CHECK` test block in `test_schema_and_privileges.py` (`L888–1366`, explicitly retaining `_seed_tenant_person_role` at `L896–907` used by `L1373`), the three raw-SQL `CHECK` blocks in `test_roadmap_items.py`, `test_lists_change_sets.py` and `test_snapshots.py`, the six static column-list assertions, and the duplicated per-statement runtime `InsufficientPrivilege` loops beyond `ADR-015`'s required proofs are removed
**And** `test_schema_and_privileges.py:1–886` (forced RLS, role privilege maps, `SECURITY DEFINER` ownership, text-bound catalog guard, and runtime app-role refusal proofs), `test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness`, the `ADR-015` retired-name reservation proofs (`test_roadmap_change_sets.py:177` `test_slugs_stay_reserved_and_lists_belong_to_the_roadmap_s_tenant` and `test_lists_change_sets.py:148` `test_names_stay_reserved_within_a_tenant_across_retired_rows`), `test_check_constraint_names.py`, `test_migrations.py` drift checks, and `test_rls_isolation.py` remain intact.

### S2: Historical upgrade, assignment, drift and extension self-test duplicates are removed

**Given** `test_snapshots.py`, `test_roadmap_assignments.py`, `test_migrations.py`, and `test_plpgsql_check.py`
**When** the chore is delivered
**Then** `test_snapshots.py:352–383,605–637`, `test_roadmap_assignments.py:271–319`, `test_migrations.py:192–206,271–278`, and `test_plpgsql_check.py:87–110` are deleted while linear migration upgrade/drift and live `plpgsql_check` checks remain intact.

### S3: Every API check passes with zero loss of security or schema coverage

**Given** `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:test`, and `pnpm api:openapi:check`
**When** the chore is delivered
**Then** every check passes and all RLS, privilege, purge and bootstrap proofs remain covered.

## Decisions

- **D1** (owner, 2026-12-08, workspace test audit): approved Chore C2 as recommended.
- **D2** (owner, 2026-12-08, `$refine-sizing`): split HTTP Pydantic/edit-rights, `test_authorisation`, `test_auth`, `test_publications`, and root DB-test moves into `CHO-089` to keep each DB integration PR within one context window (~10 files, ~6.8kL read surface).

## Out of scope

- Changing API production code, migrations, or PostgreSQL `CHECK` constraints/privileges themselves.
- Seeder/unit suites (`CHO-083`) and HTTP/authz/root-DB-test integration slimming (`CHO-089`).

## Delivery

### Departures

- **Counts** (agent): the ten suites go from 6,617 to 5,272 lines (−1,345, against
  ~1,500–1,650) and from 81 test functions to 64: `test_schema_and_privileges.py` 1,410 → 959,
  `test_roadmap_items.py` 816 → 558, `test_snapshots.py` 696 → 536,
  `test_lists_change_sets.py` 784 → 638, `test_roadmap_assignments.py` 384 → 304,
  `test_access_change_sets.py` 854 → 784, `test_roadmap_change_sets.py` 917 → 848,
  `test_roadmap_scratches.py` 357 → 310, `test_migrations.py` 289 → 251 and
  `test_plpgsql_check.py` 110 → 84. The shortfall is what stays below: the per-routine guard
  and bad-input tests, the history boundary, the scratch grant guard and the review's grantee guard.
- **Line references** (agent): the Measurement's lines are at `89fa8d21`; in
  `test_schema_and_privileges.py` everything below `test_every_text_column_is_bounded`
  sits 3 lines lower since `CHO-083` D4 added its `checked` column probe, which stays.
  The raw-SQL `CHECK` block (`InvalidInsert`, the four case builders and
  `test_check_constraints_reject_invalid_values`) goes; `_seed_tenant_person_role` stays
  for `test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness`,
  now returning the tenant, person and role alone, since only the deleted cases read
  the identity or its Google issuer.
- **Multi-branch `CHECK`s** (agent): `apps/api/tests/integration/AGENTS.md` keeps
  standing tests for multi-branch predicates where SQL `NULL` can slip. The kind-keyed
  `CHECK`s the raw-SQL matrix exercised (actor, inviter, revoker, redemption, change-set
  and snapshot scope, and sign-in purpose) name each nullable column with
  `IS [NOT] NULL` and wrap their branches in `IS TRUE`, so none can pass on `NULL`. The
  two-branch ones it also exercised are `x IS NULL OR …` whose second branch compares only
  that column and non-null ones, testing any other nullable column only with
  `IS NOT NULL` (`*_cy_needs_en`, `*_non_blank`, and publications'
  `ended_after_published` against the non-null `published_at` and
  `ended_by_another_change_set` against the non-null `published_by_change_set_id`), so
  they cannot yield `NULL` either. All are declarative constraints the owner's D1 leaves
  to PostgreSQL. The revocation with no `revoked_by_kind` that stays in
  `test_access_change_sets.py` proves the app's update policy refuses it (now asserting
  `InsufficientPrivilege` alone, since the policy meets it before any `CHECK`), not
  `ck_invitations_revoker_exclusive`.
- **Change-set guard and bad-input tests stay per routine** (agent): S1's "consolidate
  shared change-set guard assertions" found nothing shared. Each scope's
  `open_*_change_set_internal`, sign-off routine and guard trigger is its own PL/pgSQL
  body with its own copy of each validation branch (`0004`, `0006`, `0007`, `0011`
  `.sql`), so each `test_routines_refuse_bad_input_with_static_messages` and
  `test_guard_refuses_*` tests a distinct branch and stays whole. What goes is the
  runtime `InsufficientPrivilege` loops: roadmaps (10 statements and the app's
  `UPDATE … revision`), lists (18), items (9), and in
  `test_the_app_cannot_drop_a_revoker_kind_un_end_a_membership_or_edit_a_terminal_invitation`
  (was `test_invitation_update_guards_against_null_revoker_retargeting_and_terminal_edits`)
  the column-grant inserts and updates and the 30-day lifetime `CHECK`. Each RLS proof
  around them stays (an unset tenant reads and updates nothing, another tenant's row is
  invisible, `WITH CHECK` refuses its insert, an ended membership and a terminal
  invitation take no update). Two tests are renamed for what they now hold:
  `test_rls_isolates_tenants_across_roadmaps` and
  `test_rls_isolates_tenants_across_the_four_lists`.
- **History immutability stays whole** (agent):
  `test_access_change_sets.py`'s `test_history_audit_immutability_and_app_refusals` is
  ADR-015's runtime boundary for history and the platform audit log (the app refused
  every write, `roadmaps_owner` refused by the trigger), so its loop stays, as does
  `test_snapshots.py`'s `test_the_app_reads_its_tenant_s_snapshots_and_nobody_rewrites_one`.
- **`test_roadmap_scratches.py` keeps its grant guard** (agent): of the Measurement's
  `L123–206`, only `test_the_table_holds_the_story_s_columns_and_keys` (`L123–168`) is a
  column copy. `test_only_the_app_is_granted_and_policed_and_no_trigger_guards_the_table`
  asserts that no role but the owner and the app, `PUBLIC` included, holds a grant on a
  person's private scratch, narrower than the schema-wide grantee guard below (which
  admits the two definer roles on every table), so it stays.
- **Grants to `PUBLIC` or an unnamed role** (agent, review round 1): the privilege maps
  read only the roles they name, so once the runtime loops went, a later revision's
  `GRANT TRUNCATE ON public.item_tags TO PUBLIC`, which every login inherits and which
  `TRUNCATE` takes past RLS and the row triggers, would have passed every test.
  `test_exact_privileges_and_definer_bounds_after_migration` now asserts the closed set
  of grantees on every relation and column in `public` (the owner, the app and the
  history and auth definers).
- **PostgreSQL's regex time at the bound** (agent, review round 1): the deleted
  `test_details_at_their_bound_are_judged_promptly` in `test_roadmap_items.py` was not a
  copy of `tests/test_scratch_payload.py`'s: it timed PostgreSQL's own regex engine on
  accepted 8,000-character details, where the unit test times Python's `re` on refused
  ones. A later change to `ROADMAP_ITEM_DETAILS_PATTERN` that PostgreSQL matches slowly
  on a valid value is no longer caught by a test; the save's 10 s `statement_timeout`
  (`ROUTE_DEADLINES`) still bounds it, answering `503`. Left as the owner's D1 ordered.
- **ADR-015's citation** (agent): its _STY-130 and STY-132 amendments_ cited
  `test_version_1_lists_snapshots_stay_as_stored_beside_version_2` for version 1
  snapshots staying as stored; S2 deletes it, so the citation now names
  `test_the_app_reads_its_tenant_s_snapshots_and_nobody_rewrites_one`, whose
  immutability trigger is what keeps any stored snapshot as it is. The deleted test showed a
  version 1 snapshot unchanged across the upgrade, beside a new version 2 one; no test,
  then or now, exercises a reader that handles both. A stale path fixed in
  place (`ADR-FORMAT.md`); the decision is unchanged.
- **Alembic's command line** (agent): S2 deletes
  `test_alembic_s_command_line_drafts_from_the_pyproject_configuration`, the one test that
  ran `src/roadmaps_api/migrations/env.py`'s own connection (`L32–38`), which only
  `alembic revision --autogenerate` takes; `pnpm api:migrate` and every test hand
  `env.py` a connection. The `src/roadmaps_api` floor holds (99.9% against 98%), and a
  break there shows the next time a revision is drafted, before any deploy.
- **Dead names** (agent): `SIGN_OFF_ROADMAP_INTERNAL` in `test_roadmap_items.py`,
  `HASH_TWO` in `test_roadmap_assignments.py` and `RoadmapsFixture.category_a` in
  `test_roadmap_change_sets.py`, unused on the base too, go with the touched files.

### Scenario evidence

Each red below was a grant planted inside a transaction the check rolled back, run
through the surviving guard from a throwaway test; nothing was committed.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `test_schema_and_privileges.py` (`test_exact_privileges_and_definer_bounds_after_migration`), red on each of a sample of 20 planted grants: to `roadmaps_app`, `UPDATE` of `roadmaps.revision` or `.slug`, `DELETE` on `roadmaps` or `families`, `TRUNCATE` on `roadmap_items`, `UPDATE` of `roadmap_items.roadmap_id`, `item_tags.tag_id` or `organisations.tenant_id`, `INSERT` on `memberships`, `UPDATE` of `memberships.person_id` or `invitations.email`, `INSERT` of `invitations.created_at`, and `EXECUTE` on `open_lists_change_set_internal` or `sign_off_roadmap_change_set_internal`; to `PUBLIC`, `TRUNCATE` on `item_tags` or `roadmap_items`, `UPDATE` of `roadmaps.slug`, `DELETE` on `families` and `SELECT` on `roadmap_scratches`; and `SELECT` on `tenants` to `roadmaps_platform`. `test_roadmap_scratches.py` (`test_only_the_app_is_granted_and_policed_and_no_trigger_guards_the_table`) also red on the `PUBLIC` scratch grant. Forced RLS, `SECURITY DEFINER` ownership, the text-bound guard with `CHO-083` D4's probe, the platform, purge and app login refusals, the partial unique indexes, both retired-name proofs, the history immutability boundary, `test_check_constraint_names.py` and `test_rls_isolation.py` are unchanged, and the RLS assertions of each `test_rls_isolates_*` stay |
| S2       | `test_migrations.py` (`test_the_command_brings_the_database_to_the_latest_revision_as_the_owner`, `test_the_models_match_the_migrations` with its standing failing case); `test_plpgsql_check.py` (`test_plpgsql_check_finds_nothing_in_any_routine`); `test_bootstrap.py` (`test_the_file_makes_the_roles_and_a_second_run_changes_nothing`, no default ACL granting `PUBLIC`) and `test_schema_and_privileges.py` (`_assert_public_routines`, no routine executable by `PUBLIC`) hold what `test_no_routine_in_public_is_executable_by_public` did; `test_create_roadmap.py` (`test_a_product_lead_creates_an_unpublished_roadmap_and_is_assigned_to_it`, `test_the_writes_run_in_lock_order`) holds the create-and-assign transaction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| S3       | `pnpm api:lint`, `pnpm api:typecheck`, `pnpm api:openapi:check` and `pnpm api:test` pass on the head, with `src/roadmaps_api` coverage above its 98% floor (counts in the PR body)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
