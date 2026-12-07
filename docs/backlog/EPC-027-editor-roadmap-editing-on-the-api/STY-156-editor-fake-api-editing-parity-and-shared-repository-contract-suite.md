# STY-156: Editor FakeApi editing parity and shared repository contract suite

- **Status**: Proposed — split from `STY-150` with owner (2026-12-06, sizing refinement); ready to select (`STY-150` done)
- **Type**: Feature
- **Area**: Infrastructure + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-006, ADR-012, ADR-015 §Editing, §Publication, ADR-017 §Errors, §The contract with the editor
- **Suggested model**: Opus — completes `FakeApi` editing/merge/conflict/idempotency parity and runs the shared `RoadmapRepository` contract suite against `ApiRoadmapRepository`
- **Delivered**: _(add on delivery)_

## Summary

Completes the API-mode test infrastructure behind roadmap editing by bringing `FakeApi` to full editing, merge, conflict and idempotency parity (`POST /tags`, `PUT /scratch`, `POST /save` with `republishIfPublished`, and `POST /save-and-publish`), fixing `NHS_WALES_APP_ITEMS` 1-based positions, and running the shared `RoadmapRepository` contract suite against `ApiRoadmapRepository` with MSW (factoring out Sheets-only assertions cleanly).

## Scope

API E2E `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) and faked API E2E coverage (`pnpm editor:test:e2e:api`), plus the shared repository contract suite (`apps/editor/src/domain/roadmap/testing/`) and MSW-backed contract execution in `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`. No production API-mode wiring (`STY-149`, `STY-150`) and no Google/Sheets copy cleanup (`DEF-046`, `DEF-044`).

## Acceptance criteria

### S1: `FakeApi` full parity and shared repository contract suite

**Given** `apps/editor/tests/e2e/api/fixtures/fake-api.ts` and `apps/editor/src/domain/roadmap/testing/roadmap-repository-contract.ts`
**When** the contract tests and API-mode E2E suite run
**Then**:

- `FakeApi` implements `POST /tags`, `PUT /scratch`, `POST /save` (with `republishIfPublished`) and `POST /save-and-publish` validated against `@roadmaps/api-types` schemas (fixing `NHS_WALES_APP_ITEMS` 1-based `position`s to match the database contract), enforcing person assertion, permissions, `scratchVersion`, idempotency replay and conflict responses
- `api-roadmap-repository.test.ts` runs the shared repository contract suite against `ApiRoadmapRepository` with MSW (covering `publishRoadmapChanges` and `setRoadmapPublished` with edits alongside existing methods)

## Tests

- MSW-backed shared `RoadmapRepository` contract suite in `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (alongside the existing Sheets and in-memory runs, keeping all Sheets-only contract assertions intact for Sheets).
- Faked API E2E (`pnpm editor:test:e2e:api`) exercising `FakeApi`'s `POST /tags`, `PUT /scratch`, `POST /save`, `POST /save-and-publish`, permissions, idempotency replay and conflict responses.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split `STY-150`'s original S3 (`FakeApi` editing/merge parity and shared repository contract suite) verbatim into `STY-156`, keeping production `setRoadmapPublished` wiring, uniform single-replay settlement and full-stack conflict E2E cleanly sized in `STY-150` while giving `FakeApi` parity and contract-suite factoring dedicated review attention.

## Starting point

- Audited at `1af5178b` (carried from `STY-150`):
  - `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`, ~1,198 lines) currently seeds `NHS_WALES_APP_ITEMS` with 0-based `position` (`0, 1`), whereas `roadmap_items` enforces `position >= 1`.
  - The contract suite under `apps/editor/src/domain/roadmap/testing/` (~4,141 lines across seven `*-contract.ts` files, including `roadmap-repository-contract.ts`) currently mixes shared repository invariants with Sheets-specific assumptions (`twins`, `syncFaults`, `noStartingPoint`, missing-ID rows, `families: null`); separate Sheets-only assertions cleanly so `ApiRoadmapRepository` runs every shared contract test without weakening Sheets coverage.

## Out of scope

- Production `setRoadmapPublished` with edits, uniform single-replay settlement and full-stack PostgreSQL conflict/save-and-publish E2E (`STY-150`).
- Removing remaining Google/spreadsheet wording in API-mode copy (`DEF-046`, `DEF-044`).
