# EPC-026 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A table-level grant appears per column in `information_schema.column_privileges`**:
  `test_schema_and_privileges.py`'s `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES` lists every
  column of a table `roadmaps_app` may `INSERT` into, beside its column-scoped `UPDATE`
  (`STY-115`).
- **Until `snapshots` lands, no route, import, job or data fix writes lists or roadmaps**
  (`ADR-015` _STY-115 and STY-116 amendments_): review holds that rule, not the database,
  since `roadmaps_app` writes lists through its person-scoped routines. For lists only,
  `STY-115` D7 also narrowed the internal routines to `list_change` with no grantee; a
  later scope takes its kinds and grants from its own scenarios.
- **List names are unbounded and `btrim` strips only spaces**: a tab-only name passes the
  non-blank check, so the lists write-route story bounds and normalises names at its wire
  model.
- **A new change-set scope's repository subclasses `ChangeSetRepository`**
  (`apps/api/src/roadmaps_api/repositories/change_set.py`) with its open and sign-off
  statements, and its seed helper sits beside `system_lists_change_set` in
  `tools/seed/factories.py`.
