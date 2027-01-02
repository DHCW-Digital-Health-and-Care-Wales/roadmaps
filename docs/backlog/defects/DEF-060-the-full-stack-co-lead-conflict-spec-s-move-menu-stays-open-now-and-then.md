# DEF-060: The full-stack co-lead conflict spec's move menu stays open now and then

- **Status**: Needs grilling — reopened by owner, 2026-12-23 (D2) to monitor for
  further flakes; originally found by DEF-045 delivery
- **Severity**: Low — `pnpm editor:test:e2e:full-stack`, and so `pnpm verify:gate`,
  fails now and then locally; CI retries the suite's failed tests twice
- **Area**: E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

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

_Probable, 2026-12-25._ The same symptom in Sheets mode's `structure.spec.ts` had another
cause, in how the test drove the menu: `openMenu`'s docblock
(`apps/editor/tests/e2e/fixtures/menus.ts`) describes it. `move`
(`apps/editor/tests/e2e/full-stack/fixtures/roadmap-journey.ts`) now opens its menu through
`openMenu`, so it chooses only once the menu has settled. That is not proven to be this
defect's cause. A recurrence on a commit whose `move` calls `openMenu` rules it out as the
whole cause: record it here as Q1 asks.

### Related menu failure on 2026-12-27

At `1a4632d75` the co-lead test passed. In the same file the Welsh mobile
save menu remained open after clicking “Cadw a chyhoeddi…” through `openMenu`.
The dialog was absent at line 475 after five seconds. This happened once
in the four-worker suite, at load 12.3 on eight CPUs. All 45 full-stack
tests passed with two workers on the same images. The failure involved a
different menu, so a common cause remains unconfirmed.

### Related menu failures on 2027-01-02

CHO-153's benchmark ran the suite against images built from `386ae6e1`, seven times at
Playwright's default workers on four CPUs. In two runs a dialog was absent five seconds
after a click in the save menu, in the same file each time:

- The Welsh mobile menu, at line 481, in a serial gate whose load peaked at 12.1.
  It was not rerun alone.
- "Save and publish…", at line 329 through `saveAndPublish`
  (`fixtures/roadmap-journey.ts:129`), beside the editor's unit tests at a load of up to
  14.0. It passed when rerun alone.

The other five runs passed all 46 tests, two of them beside other suites at a load of
up to 15.4.

## Open questions

- **Q1 — When to diagnose and fix:** (a) **keep open and monitor** (recommended, per D2 —
  each agent meeting a recurrence records the commit, host load and rerun outcome here)
  until another local or CI recurrence justifies investigation, or (b) schedule diagnosis of
  the move-menu re-render race now.

## Decisions

- **D1** (owner, 2026-12-07, triage of PR #498): Won't fix — load issue on an overloaded
  host. Reopen if it recurs in CI or on an unloaded host.
- **D2** (owner, 2026-12-23, post-merge triage of STY-259 PR #779): reopened to monitor
  for further flakes despite occurring locally rather than in CI or on an unloaded host,
  after recurring once during `STY-259`'s delta gate on `7849b8a8f`
  (`apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts:137`, host load
  ~6 on 8 cores measured just afterwards; passed 12/12 alone, 39/39 full-stack and CI).
