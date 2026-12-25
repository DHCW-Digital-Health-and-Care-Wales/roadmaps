# DEF-081: The seed determinism test can read tied summary rows in another order

- **Status**: Needs triage — found by PR #862
- **Severity**: Low — an intermittent failure in the API test suite; a rerun passes, and no
  production code is affected
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

The test that checks the seeder writes the same data each time now and then fails, though
the data is the same. It reads the change summaries back in an order that leaves some rows
tied, such as the two organisations one change adds to one item, and the database may return
tied rows either way round. Seen once, on 2026-12-25, in a full run of the suite beside
other work; the test then passed three times alone.

## Reproduce

At commit `74859e47c` on the default branch, in
`apps/api/tests/integration/test_seed.py`:

1. In `test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data`, run
   `SET enable_hashjoin = off` and `SET enable_seqscan = off` on `worker_admin` just before
   `second_snapshot` is taken, so that PostgreSQL reads the same rows by another plan.
2. Run `pnpm api:test tests/integration/test_seed.py -k test_repeated_runs` from the root.

**Expected**: the test passes, since both runs wrote the same rows.
**Actual**: `assert first_snapshot.summaries == second_snapshot.summaries` fails, first on a
row that differs only in `new_value`: 296 of the 1,397 rows are in another position. Without
the settings it fails only now and then.

## Cause

Verified. The `summaries` query in `_snapshot_database` orders by the change set, then
`entity_type`, `entity_id`, `action` and `field`, but not by the values. An item's
organisations and tags are each a row with the item's ID and no field, so a change that adds
two of either leaves them tied: 249 groups of rows in the default seed.

- `rg -n 'ORDER BY' apps/api/tests/integration/test_seed.py`: one site,
  `apps/api/tests/integration/test_seed.py:176-191` (`ORDER BY` at lines 188-189). The other
  queries `_snapshot_database` compares order by columns that identify a row.

## Acceptance criteria

### S1: The comparison does not depend on the order of tied rows

**Given** two seeded databases with the same rows, read by different query plans
**When** the determinism test compares their change summaries
**Then** it passes, and still fails if a summary's old or new value differs.

## Decisions
