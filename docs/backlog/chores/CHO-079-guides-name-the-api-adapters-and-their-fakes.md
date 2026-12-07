# CHO-079: The guides name the API adapters and their fakes beside Google's

- **Status**: Proposed — raised by the `STY-156` retrospective's correctness review
- **Type**: Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006
- **Suggested model**: Sonnet — two guide lines sharpened in a retrospective-style PR
- **Delivered**: _(PR link in merge history)_

## Summary

Two guide lines still describe the editor's ports as if Google's were the only
adapters. They were written before the API adapters (`infrastructure/roadmaps-api/`)
and the API fakes existed, so an agent changing the API client or adding a port reads a
rule that leaves out half the work. Done is each line naming the API adapters and their
fakes beside Google's, as a retrospective-style guide PR that changes no other rule.

## Measurement

At `39908f0a`:

| Area                                                      | Measurement                                                                                                                                                                                           | Verdict    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `.agents/skills/codebase-design/DEEPENING.md:29`          | "each has a Google adapter … A new port needs the same two adapters"; `RoadmapRepository` and `AuthClient` each also have an API adapter                                                              | Incomplete |
| `.agents/skills/implement-story/references/validation.md` | The **Infrastructure (Sheets, GIS)** bullet names only `apps/editor/tests/e2e/fixtures/`, not the API's MSW tests or its fakes (`tests/e2e/api/fixtures/fake-api.ts`, `tests/fixtures/roadmaps-api/`) | Incomplete |

## Acceptance criteria

### S1: The guides name every adapter a port change touches

**Given** `DEEPENING.md`'s seams and `validation.md`'s infrastructure checks
**When** an agent reads them before changing an adapter or adding a port
**Then** they name the API adapters and the fakes they are checked against beside
Google's, and no other rule changes.

## Decisions

## Out of scope

- The repository contract's two tiers: the `STY-156` retrospective already states them.
