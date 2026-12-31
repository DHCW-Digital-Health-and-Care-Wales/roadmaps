# CHO-154: Run the comparison accessibility tests as one Playwright spec

- **Status**: Proposed — Quality follow-up from STY-290
- **Type**: Refactor
- **Area**: E2E
- **Epic**: EPC-032-comparing-versions-and-item-history
- **Depends on**: none
- **Binding ADRs**: ADR-006
- **Delivered**: _(PR link in merge history)_

## Summary

Nine comparison cases share a 93-test browser spec with unrelated journeys.
Give them one spec a developer can run by name when changing the comparison.
Keep the checks that caught a real failure when a Welsh header covered the
current change after resizing.

## Measurement

At `c6e96798`, `apps/editor/tests/e2e/api/accessibility.spec.ts` has 2,378 lines.
`pnpm editor:test:e2e:api --list accessibility.spec.ts` lists 93 cases. The two
theme cases at line 746 and seven cases from lines 1460 to 2053 cover comparing
and choosing versions. [PR #893](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/893)
deferred the split. DEF-088 explains why the Welsh resize assertions matter.

## Acceptance criteria

### S1: Select comparison journeys without losing coverage

**Given** the API-mode accessibility cases before the move
**When** Playwright lists the suite and runs both affected specs
**Then** the comparison cases run together by file, each original case still
runs once and the remaining journeys pass independently. Preserve the themes,
motion and touch settings, axe checks, keyboard focus and visibility assertions,
including the Welsh resize sequence in both views.

## Decisions

None yet.
