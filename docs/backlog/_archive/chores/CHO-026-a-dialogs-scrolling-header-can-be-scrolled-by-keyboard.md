# CHO-026: A dialog's scrolling header can be scrolled from the keyboard

- **Status**: Done
- **Type**: Chore
- **Area**: Features/UI + E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Suggested model**: Sonnet — one primitive's header and one axe scenario
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/386

## Summary

At the pinned sizes, a dialog's header taller than two fifths of the screen scrolls by
itself (`DialogHeader`, `pinned:max-h-[40dvh] pinned:overflow-y-auto`), so a very long
item title cannot push the buttons out of view. The removal question's header holds only
its title and description, so the scroll area has nothing focusable in it: where the
browser does not make such a scroller focusable, a keyboard user cannot read the rest of
the title, and axe would flag it (`scrollable-region-focusable`), as it did a scrolling
band STY-076 tried and dropped. STY-076 declined it as reachable only with a very long title.
Done is a header that a keyboard user can scroll whenever it scrolls, with the axe spec
holding that state.

## Measurement

At commit `08c2e3f`.

| Area                         | Measurement                                                                                                                   | Verdict                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `dialog.tsx`, `DialogHeader` | scrolls at the pinned sizes, no `tabIndex`, no region name                                                                    | a scroller with no focus of its own |
| `removal-dialog.tsx`         | its header holds `DialogTitle` and `DialogDescription` only                                                                   | nothing focusable inside            |
| `pinned-dialog.spec.ts`      | at 640×500 an item titled with 80 words makes the removal question's header scroll (`…a removal question … very long title…`) | reachable with a long title         |
| `accessibility.spec.ts`      | no scenario opens a dialog whose header scrolls                                                                               | axe has not looked at the state     |

To measure first: whether axe flags that state, and which of the supported browsers move
focus to a scroller with no focusable content on Tab, so the fix covers those that do not.

## Acceptance criteria

### S1: A keyboard user reads a long title in the removal question

**Given** the removal question about an item whose title makes its header scroll, at
640×500
**When** the Product Lead tabs through the dialog
**Then** focus reaches the header's scroll area, with a visible `focus-ring`, and the
arrow keys scroll it
**And** the axe spec covers that state with no violation, in English and Cymraeg

## Decisions

- **D1** (owner, 2026-12-01, backlog chore triage, after consulting Opus): settles S1 with
  a generic `useScrollableRegionFocus(ref)` hook in `components/ui` (applied to
  `DialogHeader` only), observing the header and child/content growth, setting
  `tabIndex={0}`, `focus-ring` and `role="region"` (`aria-labelledby` → `DialogTitle` id)
  when overflowing, and extending S1 to assert initial focus on it in `pinned-dialog.spec.ts`.

## Out of scope

- A header that fits: it does not scroll and needs no stop in the tab order.

## Delivery

### Departures

- **Measured first** (agent, as Measurement asked): on the base build at 640×500 with an
  80-word title, Chromium's Tab skipped the header (first button, Remove, Cancel, the
  close button, round again) and axe reported `scrollable-region-focusable` on it. The
  hook does not depend on which browsers make such a scroller focusable: it makes it a
  stop in all of them.
- **The header stands 3px inside the popup while it scrolls** (agent, from the after
  captures): the pinned popup clips what reaches past it (`overflow-clip`, DEF-026), so
  the `focus-ring`'s outline showed only along the header's foot. A header that scrolls
  takes a 3px margin at its top and sides, with as much less top padding and height, so
  its text, its foot and the point at which it scrolls stay where they were, and the
  whole ring is drawn. No new focus utility, no change to a header that fits. Where a
  body follows (the conflict review), its hairline is then 3px short of the popup's
  sides. Review found that the first inset, which took 6px of padding at an unchanged
  height, let a header 1–6px over its two fifths stop and start scrolling every frame;
  a pinned-dialog test now holds a header 3px over as it settles.
- **Focus starts on the header but shows its ring once tabbed to** (agent): Base UI moves
  focus to the first stop as the dialog opens, which is now the header, but a dialog
  opened by a click gives it no `:focus-visible`, as with the first button before. The
  ring shows once a keyboard user tabs to it (S1's "tabs through the dialog").
- **Only a box that scrolls counts** (agent): content overflowing a box whose `overflow`
  is `visible` or `hidden` (the header on a phone, whose popup scrolls as one piece)
  makes no stop, since the arrow keys would move nothing.
- **Files beyond the record** (agent, routine): `askToRemove`
  (`apps/editor/tests/e2e/fixtures/dialogs.ts`) waits for the dialog's first stop rather
  than its first button; `focusColours` and `indicatorOf` moved from
  `focus-indicator.spec.ts` to `apps/editor/tests/e2e/fixtures/look.ts`, so
  `pinned-dialog.spec.ts` reads the ring the same way.
- **Tests after the code** (agent, allowed for UI behaviour): each was shown red by
  breaking each condition the change adds (height, width, the overflow style, the child
  and child-list observers, the cleanup, the region props, `aria-labelledby`, the
  caller's title id); the E2E tests ran red against the base build, and the settling
  test against the first inset's build.

### Contract for dependents

- `useScrollableRegionFocus(ref)` (`apps/editor/src/components/ui/`) returns
  `{ tabIndex: 0, role: "region" }` while the element scrolls, else `undefined`; the
  caller adds a name and the focus utility.
- `DialogTitle` inside a `DialogHeader` gives the header its id (the caller's `id` when
  set, as `FormDialog` does), so a scrolling header is a region named by the title.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/components/ui/use-scrollable-region-focus.test.ts` (each case); `apps/editor/src/components/ui/dialog.test.tsx` (`a dialog's header that scrolls (CHO-026)`); `apps/editor/tests/e2e/pinned-dialog.spec.ts` (`… a keyboard user reaches and scrolls the header a very long title makes scroll, its ring whole (CHO-026 S1)`, `… a header a few pixels taller than its two fifths stays a stop as it settles (CHO-026 S1)`, and the laptop question whose header fits is no stop); `apps/editor/tests/e2e/accessibility.spec.ts` (`a removal question whose very long title scrolls its header, at 640×500, in en` and `in cy`) |
