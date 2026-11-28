# CHO-056: The database test guide points at the seeding helpers

- **Status**: Done — delivered by the retrospective after `CHO-055`; archived
- **Type**: Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: CHO-055 (Done; its PR
  [#351](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/351) added
  `apps/api/tests/seeding.py`)
- **Binding ADRs**: none
- **Suggested model**: Sonnet — one guide line, checked against the authoring rules
- **Delivered**: [#352](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/352)

## Summary

`CHO-055` added `apps/api/tests/seeding.py`, the seed factories with test defaults, and
converted the database suites to it. `apps/api/tests/integration/AGENTS.md` still names
only `apps/api/tools/seed/factories.py` for setting up rows, so the next database test
is likely to rebuild the boilerplate the helpers remove. A delivery may not add that
pointer (a new rule), so it waited for the module to reach the default branch. Done is
the guide's setup bullet naming `tests/seeding.py` as the first choice, the factories as
the fallback for a value a helper fixes.

## Measurement

_At commit `1a444938`,
`git grep -n seeding 1a444938 -- apps/api/tests/integration/AGENTS.md` finds nothing,
and five integration suites import the module
(`git grep -l 'import.*seeding' 1a444938 -- apps/api/tests/integration`)._

## Acceptance criteria

### S1: A new database test finds the helpers from its guide

- **Given** `apps/api/tests/integration/AGENTS.md`
- **When** an agent reads how to set up rows a test does not exercise
- **Then** the guide names `tests/seeding.py` first and the factories for values its
  helpers fix, and the line passes the authoring guide's recur and sharpen rules

## Decisions

- **D1** (agent, 2026-11-28, review of #352): the retrospective that recorded this chore
  makes the edit itself, since `#351` has merged `apps/api/tests/seeding.py` and the line
  sharpens an existing rule in place.

## Delivery

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                           |
| -------- | --------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/AGENTS.md`, the bullet on setting up rows (by review) |
