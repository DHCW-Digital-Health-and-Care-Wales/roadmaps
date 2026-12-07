# CHO-078: No error kind or notice is kept for an API method not served yet

- **Status**: Needs grilling — raised by `STY-150`, which served the last stub
- **Type**: Refactor
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008
- **Suggested model**: Sonnet — a bounded deletion across one component, two catalogues and their tests
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-107` D11 gave `ApiRoadmapRepository`'s stub methods a non-retryable
`AppError("not-implemented")`, a calm "Not available yet" notice on the roadmaps' error
state, and a line in each errors catalogue. `STY-150` served the last stub
(`setRoadmapPublished` with changes), so nothing in `apps/editor/src/` raises the kind any
more. Done is either the kind, its notice and its catalogue entries deleted, or the owner
keeping them for a method a later API story may stub again.

## Measurement

At the head of the `STY-150` PR, `rg -n '"not-implemented"' apps/editor/src` outside the
catalogues:

| Area                                                        | Measurement                                                                       | Verdict     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------- |
| `src/lib/errors.ts`                                         | The `AppErrorKind` member, and its row in `errors.test.ts`                        | Unraised    |
| `src/features/roadmaps/components/roadmaps-error-state.tsx` | The "Not available yet" branch and its `Exclude`, with two tests                  | Unreachable |
| `src/i18n/locales/en.ts`, `cy.ts`                           | `roadmaps.notAvailableTitle` and a `not-implemented` line in each errors list (2) | Unshown     |

## Acceptance criteria

### S1: The editor holds no error kind for a method not served

**Given** the editor in either data source
**When** its error kinds, the roadmaps' error state and both catalogues are read
**Then** none holds `not-implemented` or its notice, and every kind left is raised by an
adapter, unless the owner keeps them (Decisions).

## Decisions

## Out of scope

- The Sheets adapter and the API's own error codes.
