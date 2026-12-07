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
more. Done is the kind, its notice and its catalogue entries deleted, once the owner
answers Q1.

## Measurement

At `1a9dd943`, the `STY-150` commit that served the last stub,
`rg -n 'not-implemented|notAvailableTitle' apps/editor/src`:

| Area                                                        | Measurement                                                      | Verdict     |
| ----------------------------------------------------------- | ---------------------------------------------------------------- | ----------- |
| `src/lib/errors.ts`                                         | The `AppErrorKind` member, and its row in `errors.test.ts`       | Unraised    |
| `src/features/roadmaps/components/roadmaps-error-state.tsx` | The "Not available yet" branch and its `Exclude`, with two tests | Unreachable |
| `src/i18n/locales/en.ts`, `cy.ts`                           | Six lines: `en.ts` 506, 1236, 1409; `cy.ts` 467, 1047, 1224      | Unshown     |

## Acceptance criteria

### S1: The editor holds no error kind for a method not served

**Given** the editor in either data source
**When** its error kinds, the roadmaps' error state and both catalogues are read
**Then** none holds `not-implemented` or its notice, and every kind left is raised by an
adapter.

## Open questions

- **Q1**: Delete the `not-implemented` kind, its "Not available yet" notice and its copy,
  or keep them for an API method a later story may stub again? Today no screen can show
  them: every method `ApiRoadmapRepository` holds is served.
  - (a) Delete them (recommended) — the error kinds are only those an adapter raises; a
    later stub adds its kind and copy back with it.
  - (b) Keep them — nothing changes, and this chore is closed as Won't do.

## Decisions

## Out of scope

- The Sheets adapter and the API's own error codes.
