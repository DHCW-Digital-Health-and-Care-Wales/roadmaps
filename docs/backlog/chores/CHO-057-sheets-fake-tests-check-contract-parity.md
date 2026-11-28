# CHO-057: Sheets fake tests prove parity with recorded Google Sheets behaviour

- **Status**: Needs grilling — decide whether to invest in fake-to-real parity before EPC-028 retires Google Sheets
- **Type**: Chore
- **Area**: Infrastructure + E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-006
- **Suggested model**: Opus — contract design across the Sheets fake and recorded live responses
- **Delivered**: _(add on delivery)_

## Summary

`apps/editor/tests/fixtures/sheets/apply-batch-update.test.ts` is 1,009 lines testing the
E2E Google Sheets `batchUpdate` fake in isolation. Because those tests exercise only the
fake's own assumptions and never compare against recorded real Google Sheets responses,
drift between the fake and Google Sheets lets E2E tests pass while real writes diverge.
Three proposed manual chores (`CHO-019`, `CHO-020`, `CHO-025`) already plan one-off
checks of move, reorder and removal writes against a real test spreadsheet. Done is
either a scrubbed recorded-response contract suite proving the fake matches real Sheets
behaviour (using fixtures captured during those manual runs), or Won't do if EPC-028
will retire Sheets first.

## Measurement

At commit `1e15420d`:

| Area                                                                                                                                                                                             | Measurement                                                                                                  | Verdict                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/fixtures/sheets/apply-batch-update.test.ts`                                                                                                                                   | 1,009 lines testing the fake in isolation                                                                    | Largest isolated test-double suite in the repository; no parity check against recorded Sheets responses |
| Other editor test-double tests (`in-memory-roadmap-repository.test.ts`, `opening-focus.test.ts`, `escape-regexp.test.ts`, `fake-auth-client.test.ts`, `parse-csv.test.ts`, `msw-server.test.ts`) | 282 lines across 6 files (`in-memory-roadmap-repository` already shares `describeRoadmapRepositoryContract`) | Proportionate                                                                                           |

A parity check would catch request-shape or grid-mutation mismatches between the fake and
Google Sheets whenever a new `batchUpdate` request kind is added (three write shapes have
already needed standalone manual checks in `CHO-019`, `CHO-020` and `CHO-025`).

## Acceptance criteria

### S1: Each Sheets `batchUpdate` request shape the editor issues is checked against scrubbed real Sheets recordings

- **Given** a recorded fixture captured from a real test spreadsheet (`docs/operations/google-cloud-setup.md`) for each `batchUpdate` request kind the editor sends, containing the request bodies, the grid before and after, and the response bodies — with no HTTP headers and with spreadsheet IDs and personal emails replaced by synthetic placeholders
- **When** the Sheets fake applies the same request sequence to the starting grid
- **Then** the fake's resulting sheet grid and response shape match the recorded Google Sheets outcome

## Open questions

- **Q1**: Should we invest in recorded-response contract tests for the Google Sheets fake now, given that EPC-028 plans to retire Google Sheets?
  - (a) **Won't do (recommended if EPC-028 is next)** — Keep the current isolated fake tests plus the targeted manual checks (`CHO-019`, `CHO-020`, `CHO-025`) until EPC-028 removes the Sheets adapter. Adds no new fixtures or maintenance; leaves fake-to-real drift caught only by manual verification.
  - (b) **Record scrubbed fixtures for the remaining write shapes** — Capture scrubbed request bodies, before/after grids and response bodies during the manual runs of `CHO-019`, `CHO-020` and `CHO-025` (no HTTP headers, tokens, spreadsheet IDs or personal emails committed) and drive the fake against them. Adds recorded fixtures and a parity runner alongside those chores' write and README checks; eliminates silent fake drift while Sheets remains live.
  - (c) **Trim isolated fake tests without adding recordings** — Keep only tests covering editor-issued request shapes and drop speculative edge cases in `apply-batch-update.test.ts`. Reduces test maintenance immediately; does not prove parity with real Google Sheets.

## Decisions

## Out of scope

- Replacing the Google Sheets adapter with the PostgreSQL API (EPC-028).
