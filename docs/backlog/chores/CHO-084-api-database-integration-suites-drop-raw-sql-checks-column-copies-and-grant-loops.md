# CHO-084: API database integration suites drop raw-SQL CHECKs, static column copies and redundant grant loops

- **Status**: Proposed — owner selected from the 2026-12-08 workspace test audit (refined by `$refine-sizing`)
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
