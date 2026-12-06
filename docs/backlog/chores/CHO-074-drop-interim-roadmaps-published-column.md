# CHO-074: Drop the interim `roadmaps.published` column after `publications` ships

- **Status**: Placeholder — second-release expand-contract cleanup (`ADR-015` _STY-115 and
  STY-116 amendments_) runnable any time once `STY-140` (Done) has shipped
- **Type**: Chore + Refactor
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md) (hard, must be deployed in an earlier release while rolling deploys serve the previous revision)
- **Binding ADRs**: ADR-015 §STY-115 and STY-116 amendments; ADR-017 §Migrations
- **Suggested model**: Sonnet — single drop-column Alembic migration and model/test cleanup once `STY-140` is deployed

## Summary

`STY-116` added an interim `roadmaps.published` boolean column until `ADR-015`'s `publications` table landed. `STY-140` stops selecting and writing that column, revokes `UPDATE (published)` from `roadmaps_app`, and drops it from change summaries (`STY-135` drops it from v2 snapshots). Once `STY-140` has shipped in an earlier release (so no serving revision during a rolling deploy still selects `roadmaps.published`, matching `ADR-015` _STY-115 and STY-116 amendments_ and `apps/api/AGENTS.md` _The database_), this chore drops the column cleanly.

## Why this is a placeholder

Cannot run until `STY-140` is implemented and deployed; it can then run immediately without waiting for the rest of Sheets-mode parity (owner, 2026-12-05). Measurement and acceptance criteria will be filled in when promoted.

## Rough shape of the work

_Not acceptance criteria._

- Measure remaining references to `roadmaps.published` across `apps/api/` (confirming zero runtime reads, ORM entity selects or writes remain after `STY-140`).
- Add an upgrade-only Alembic migration dropping `roadmaps.published`, clean up any leftover model declaration or `test_schema_and_privileges.py` allow-list entries, and confirm zero Alembic drift and green PostgreSQL integration tests.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): schedule dropping `roadmaps.published` as a standalone second-release chore runnable any time after `STY-140` ships rather than holding it until the end of parity.
