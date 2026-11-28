# CHO-059: The schema suite opens change sets through a harness helper

- **Status**: Proposed — found by the retrospective after `CHO-055`; low priority
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — one helper and two call sites
- **Delivered**: _(add on delivery)_

## Summary

`test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness`
opens its two access change sets by hand: `harness.one_uuid` over a raw call to
`open_access_change_set_internal` with nine positional arguments and a fixed 32-byte
key. The inserts after them are the SQL under test and stay raw, but the opener is
incidental, and it is the only caller of `harness.one_uuid`. Done is a
`harness.open_access_change_set(connection, tenant_id, key)` for a psycopg connection
inside a transaction it rolls back, both call sites using it, and `one_uuid` deleted.
`seeding.access_change_set` does not fit: it opens and signs off a change set over an ORM
session, where this test opens one on its psycopg connection, inside the transaction it
rolls back, and never signs it off.

## Measurement

At commit `1a444938`:

| Area                            | Measurement                                                                         | Verdict                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `test_schema_and_privileges.py` | 2 raw openers (lines 768 and 787), each 5 lines                                     | Incidental; replace                                                         |
| `harness.one_uuid`              | Defined in `tests/harness.py:118`, called only by those 2 openers                   | Delete with them                                                            |
| `test_access_change_sets.py`    | 2 raw calls to `open_access_change_set_internal` (lines 377 and 525) and 1 sign-off | Under test: a cross-tenant scope and the internal routines themselves; keep |

## Acceptance criteria

### S1: The uniqueness test opens its change sets through the harness

- **Given** the partial unique index test in `test_schema_and_privileges.py`
- **When** it opens a change set inside its rolled-back psycopg transaction
- **Then** it calls the harness helper, `harness.one_uuid` no longer exists, and the
  test still admits and refuses the same inserts

## Decisions

## Out of scope

- The raw inserts under test in the same function.
