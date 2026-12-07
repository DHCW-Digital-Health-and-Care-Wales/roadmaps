# DEF-060: The full-stack co-lead conflict spec's move menu stays open now and then

- **Status**: Won't fix — owner, 2026-12-07 (D1); archived. Found by DEF-045 delivery
- **Severity**: Low — `pnpm editor:test:e2e:full-stack`, and so `pnpm verify:gate`,
  fails now and then locally; CI retries the suite's failed tests twice
- **Area**: E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — one menu wait in a full-stack spec to diagnose under load
- **Delivered**: _(add on delivery)_

## Summary

The full-stack spec in which a co-lead publishes first and the Product Lead reviews the
conflict fails now and then before the conflict: the Product Lead moves an item "To the
top", and the move menu is still open five seconds later. It failed in 5 of 36 local
runs on a host with a load average of 12 to 25, with and without the DEF-045 delivery's
migration; the file's other test passed each time it ran. An agent meeting it
reruns the spec.

## Reproduce

At commit `39908f0a` on the default branch, observed on a branch based on it that
changes no editor or API code:

1. Run
   `pnpm editor:test:e2e:full-stack tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts -g "co-lead" --repeat-each=6`
   on a loaded host (load average 12 to 25).

**Expected**: every run passes.
**Actual**: now and then one fails at
`apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts:99`
(`move(page, transfers, "To the top")`): `move` in
`apps/editor/tests/e2e/fixtures/roadmap-journey.ts` clicks the menu item, then
`expect(page.getByRole("menu")).toBeHidden()` times out after 5000 ms. The menu still
reads "In Now: 2 of 3", so the move has not happened, and its "Move to" group shows no
items. Counts: 4 of 19 runs with revision `0014_check_constraint_names`, 1 of 17 without
it.

## Cause

_Suspected._ The click on "To the top" lands while the menu re-renders, or before it
takes clicks, so it neither moves the item nor closes the menu; the empty "Move to"
group suggests a render in progress. The other page's save and publish, just before,
may prompt that render. Not reproduced on demand.

## Decisions

- **D1** (owner, 2026-12-07, triage of PR #498): Won't fix — load issue on an overloaded
  host. Reopen if it recurs in CI or on an unloaded host.
