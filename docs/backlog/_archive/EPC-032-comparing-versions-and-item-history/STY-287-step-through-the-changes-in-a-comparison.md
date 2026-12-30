# STY-287: Step through the changes in a comparison

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-279 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

**Previous change** and **Next change** take readers through a comparison in page order.
The dates, controls and count stay in view as they scroll.

## Scope

Use the destinations of STY-279 S3, counting each once even when two bullets lead there.
Keep those jumps clear of the pinned header. STY-279 S1 rules out steps and counts for
identical versions or a date change alone. S6 applies here to stepping.

## Acceptance criteria

### S4: Previous change and Next change step through in page order

**Given** a comparison with nine changes, and the reader at the third
**When** they choose **Next change**
**Then** the page goes to the start of the fourth, outlines it, and shows and announces
"Change 4 of 9"
**And** the product details count as one change, and so does each horizon's or section's
order
**And** the count follows the reader as they scroll
**And** **Previous change** does nothing at the first, and **Next change** nothing at the
last.

### S5: The way through stays on screen

**Given** a comparison longer than the screen
**When** the member scrolls down
**Then** the header pins as soon as its slim form fits, keeping both dates, the count and the
two buttons
**And** the briefing scrolls away with the page
**And** nothing the keyboard reaches is hidden behind the header.

### S6: It works in Welsh and with motion turned off

**Given** the interface in Welsh, or a device set to reduce motion
**When** a member reads the briefing or steps through the changes
**Then** each sentence is right in Welsh for every number and place name in it
**And** the page goes straight to a change, without scrolling there, when motion is reduced.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): take S4 and S5 from `STY-279`
  and share S6. Its D1 sets when the header pins.
- **D2** (owner, 2026-12-30, recorded as `STY-303` D4): the two dates may scroll away. The count
  and the two buttons still pin, under the briefing. Changes S5.

## Delivery

### Observations

- **The outline stays until the reader leaves the change**, by scrolling to another one or by
  moving focus off it and off the two buttons. Focus stays on the button that was pressed, so
  focus alone couldn't say when. The same rule now holds for a change the briefing went to,
  which `STY-279` had outlined until focus left it.
- **Moving focus on before the page gets to a change stops it there**, and the count is read
  from where it stopped. Otherwise the page would run on past the control just reached, or
  the count would name a change the page never went to.
- **Only a scroll by the reader ends a step's hold on the count**, not the header growing or
  shrinking, as when **Copy link** says it has copied, or the window changing size.
- **A step also says the change's name** to a screen reader ("Change 4 of 9: Book GP
  appointments"), as in the mock-up, since focus doesn't go there to read it. Following a
  scroll says nothing.
- **Before the first change the header shows the total**, "9 changes", as in the mock-up.
- **At the foot of the page the count can stop short of the last change by scrolling alone**,
  as in the mock-up: the last changes can't reach the header there. **Next change** still goes
  to each and counts it.
- **The header is drawn slim once, unseen, to learn its height**, and again at each new width,
  language or pair of dates. That is how it can pin exactly when the slim form fits, and why
  the first jump no longer waits for a header it hasn't measured.
- **A control reached in the part a pinned header leaves out is now brought into view** once
  the header lets go, on every pinned header. The whole header can be taller than a phone.
- **Nothing pins on a screen under 500 px tall**, as on every page (`STY-052` D18).
- **On a phone the pinned header drops the comparison's icon with its heading**, which had a
  row to itself. The two buttons show their arrows alone, with their names for a screen reader
  and as a tooltip.
- **Chromium ignores a wheel turned while the page glides**, on any page. A browser test that
  scrolls after a step first turns on reduced motion.
- [experiment:timely-startup-checks] 2026-12-28 STY-287/four-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | all four launches read at about three minutes, with short local checks run in between | none, every worker was running or finished | STY-287 Delivery

### Contract for dependents

For `STY-280`. Everything is under `apps/editor/src/features/roadmaps/`: the hook and
`ChangeSteps` in `comparison/`, `LoadedComparisonView` in `pages/roadmap-comparison/`,
`FramedPaper` in `components/`, and `usePlacementNavigation` and
`useKeepInViewOnViewChange` in `placement-navigation/`.

- **One hook does it all:** `LoadedComparisonView` calls `useChangeJump(comparison.changes)`
  once. `at` is the place in `changes` of the change the reader is at, or -1 above the first,
  so its number is `at + 1`. `goTo(change)` takes focus there and `step(1 | -1)` leaves focus
  alone. `steppedTo` is what `ChangeSteps` announces.
- **A layout only has to spread `targetProps(change)`** on the one element that starts each
  change, merging its `className`. The count, the steps, the outline and the briefing all find
  a change by that element's ID, so only one layout can be on the page at a time, with its
  changes going down the page in the order of `changes`.
- **Keeping the change in view when the layout switches is not built.** `goTo` is the wrong
  call for it, since it takes focus, outlines and glides. Add a way to hold `changes[at]` in
  place at once, without focus or an outline, as `align` does in `usePlacementNavigation`
  and `useKeepInViewOnViewChange` for Cards and Compact. The count is read again on a
  scroll, a resize or a new `changes`, not when elements move without one.
- **`ChangeSteps`** is in the header's `toolbar`, at the end of a row that wraps. The view
  switch goes before **Show what's the same** in that row.
- **`FramedPaper`'s `slimContent`** pins the header once its slim form fits, and
  `--pinned-top` holds that height from the start. It is what in the slim form can change its
  height, which is measured again when that or the page's width changes: the dates, whether
  **Show what's the same** reads **Hide**, and whether the count is still the total. Add
  whatever the view switch can change.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S4 | `roadmap-comparison-page.test.tsx` (`stepping through the changes (STY-287)`, and no steps where the versions are the same); `api/accessibility.spec.ts` (the count while the page glides, and a step back halfway) |
| S5 | `api/accessibility.spec.ts` (320 px in Welsh: where the header pins and what it keeps, and every stop back through the header and from the footer up to it; axe in both themes) |
| S6 | `roadmap-comparison-page.test.tsx` (`steps in Welsh, straight to a change where motion is reduced`); `api/accessibility.spec.ts` |
