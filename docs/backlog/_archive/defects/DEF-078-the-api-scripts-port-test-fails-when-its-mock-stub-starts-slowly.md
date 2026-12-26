# DEF-078: The API script's port test fails when its mock's stub starts slowly

- **Status**: Done — 2026-12-25; found by `CHO-144` delivery
- **Severity**: Low — an intermittent failure in the API test suite; a rerun passes, and no
  production code is affected
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

The test that checks the API's local script uses its worktree's own ports now and then
fails, though the script is right. The test replaces the sign-in mock with a stand-in that
notes how it was called. On a busy machine the script can finish and stop that stand-in
before it writes its note, and the test then finds none. Seen twice on 2026-12-23: once in a
full run of the suite, and once in five runs of the file alone beside other work.

## Reproduce

At commit `552b365e9` on the default branch:

1. In `_prepare_api_script_sandbox` (`apps/api/tests/test_api_script.py`), start the `uv`
   stub with `[[ "$*" == *mock_oidc* ]] && sleep 0.5`, as a busy machine would delay it.
2. Run `uv run --locked pytest tests/test_api_script.py -k serves_on_the_slot` in `apps/api`.

**Expected**: the test passes, since the script asks for the mock on the slot's port.
**Actual**: `assert any(call.endswith("-m tools.mock_oidc --port 21646") …)` fails. Without
the delay it fails only now and then.

## Cause

Verified. `start_mock_oidc` in `apps/api/scripts/api.sh` starts the mock in the background.
The stubbed readiness check and the API's stub return at once, so `cleanup_serve` can kill
the mock's stub before it logs its call.

- `rg -n 'tools.mock_oidc' apps/api/tests/test_api_script.py`: the assertion in
  `test_api_script_serves_on_the_slot_s_ports`, for both `dev` and `e2e`. The other use is
  of `docker run`, which the script waits for.

## Acceptance criteria

### S1: The port test does not depend on how fast the mock's stub starts

**Given** the mock's stub takes half a second to start
**When** `test_api_script_serves_on_the_slot_s_ports` runs for `dev` and `e2e`
**Then** it passes, and still fails if the script gives the mock another slot's port.

## Decisions

- **D1** (owner, 2026-12-25, chat): fix now.

## Delivery

The `uv` stub's `tools.readiness process` now returns once the process it names has ended,
as the real one returns once the mock answers. The mock's stub logs its call and then ends,
so `api.sh` can't stop it before it has. `api.sh` is unchanged.

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_api_script.py` (`test_api_script_serves_on_the_slot_s_ports`); observed runs: with the half-second delay _Reproduce_ gives, it failed for both commands before and passes for both now, and still fails for both when `api.sh` gives the mock another port |
