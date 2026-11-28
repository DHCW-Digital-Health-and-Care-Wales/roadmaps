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
drift between the fake and Google Sheets makes E2E tests pass while real writes diverge.
Done is either a recorded-response contract suite proving the fake matches real Sheets
behaviour for the operations the editor issues, or an explicit Won't do if EPC-028 will
retire the Sheets adapter before the investment pays back.

## Measurement

At commit `1e15420d`:

| Area                                                                                                                                                                                             | Measurement                                                                                                  | Verdict                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/fixtures/sheets/apply-batch-update.test.ts`                                                                                                                                   | 1,009 lines testing the fake in isolation                                                                    | Largest isolated test-double suite in the repository; no parity check against recorded Sheets responses |
| Other editor test-double tests (`in-memory-roadmap-repository.test.ts`, `opening-focus.test.ts`, `escape-regexp.test.ts`, `fake-auth-client.test.ts`, `parse-csv.test.ts`, `msw-server.test.ts`) | 282 lines across 6 files (`in-memory-roadmap-repository` already shares `describeRoadmapRepositoryContract`) | Proportionate                                                                                           |

## Acceptance criteria

### S1: Each Sheets `batchUpdate` request shape the editor issues is checked against recorded real Sheets behaviour

- **Given** a recorded fixture captured from a real test spreadsheet (`docs/operations/google-cloud-setup.md`) for each `batchUpdate` request kind the editor sends
- **When** the Sheets fake applies the same request sequence
- **Then** the fake's resulting sheet grid and response shape match the recorded Google Sheets outcome

## Decisions

## Out of scope

- Replacing the Google Sheets adapter with the PostgreSQL API (EPC-028).
