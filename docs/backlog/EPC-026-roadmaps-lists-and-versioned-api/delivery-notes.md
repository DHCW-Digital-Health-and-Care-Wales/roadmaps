# EPC-026 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A table-level grant appears per column in `information_schema.column_privileges`**:
  `test_schema_and_privileges.py`'s `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES` lists every
  column of a table `roadmaps_app` may `INSERT` into, beside its column-scoped `UPDATE`
  (`STY-115`).
- **Until `snapshots` lands, only the seeder writes working tables** (`ADR-015` _STY-115
  and STY-116 amendments_): a scope's internal open routine accepts only its ordinary kind
  and grants `EXECUTE` to no role beyond its definer owner, so `_assert_public_routines`
  expects no grantee for it (`STY-115` D7).
- **A new change-set scope's repository subclasses `ChangeSetRepository`**
  (`apps/api/src/roadmaps_api/repositories/change_set.py`) with its open and sign-off
  statements, and its seed helper sits beside `system_lists_change_set` in
  `tools/seed/factories.py`.
