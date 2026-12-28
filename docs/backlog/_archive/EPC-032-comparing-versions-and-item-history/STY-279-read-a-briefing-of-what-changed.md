# STY-279: Read a briefing of what changed

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-278 (hard), STY-286 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

A one-line briefing tells a busy reader how much changed. It opens to a grouped list whose
names take the reader to each change. The words say only what differs, never why or whether
it is good.

## Scope

Each name targets the same change in page order that STY-287 will step to. Both entries
for a moved and edited item go to one place. S6 covers the briefing and its jumps here.

## Acceptance criteria

### S1: One line says how much changed

**Given** a comparison with 6 items moved (one to Recently delivered, one to Not doing and
five of them also edited), 1 added, 1 removed and the product details edited
**When** it opens
**Then** the briefing's first line, in ordinary weight, reads "6 items moved (1 to Recently
delivered, 1 to Not doing), 1 added, 1 removed and the product details edited. 5 of the moved
items were also edited."
**And** each item is counted once
**And** moves and additions are named only where they cross into or out of the delivered and
Not doing sections
**And** a changed order is counted by its horizon or section
**And** where the two versions are the same, or only **Last updated** differs, there is no
briefing, count or step, just `STY-278` S6's message.

### S2: The full briefing lists every change

**Given** the first line
**When** a member chooses **Show full briefing**
**Then** it opens to **Moved**, **Added or removed** and **Edited**, leaving out any that is
empty, with a bullet for each change that starts with its name
**And** an item both moved and edited is in both groups, and a changed order is under
**Moved**
**And** an edit names its fields, and a renamed item gives its old name
**And** it ends by saying how many items are the same in both versions, if any are
**And** **Hide full briefing** folds it away.

### S3: A name in the briefing goes to its change

**Given** the full briefing
**When** a member chooses a name in it
**Then** the page goes to the start of that change, clear of the pinned header, and outlines
it
**And** keyboard focus and a screen reader go there too.

### S6: It works in Welsh and with motion turned off

**Given** the interface in Welsh, or a device set to reduce motion
**When** a member reads the briefing or steps through the changes
**Then** each sentence is right in Welsh for every number and place name in it
**And** the page goes straight to a change, without scrolling there, when motion is reduced.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6 and D10–D14:
  a cover note clipped across the page, the words in S1 and S2, bullets, and a header that
  pins sooner than a saved version's.
- **D2** (owner, 2026-12-28, EPC-032 sizing): move S4 and S5 to `STY-287`
  and share S6. Check the bilingual sentences and their links before adding the pinned
  controls and tracking the reader's place.

## Starting point

_Audited at `e7dd73190`._

- Welsh changes a word after some numbers and prepositions, and has more plural forms than
  English. Give each count and each place its own whole phrase in the catalogue; don't build
  the sentence from single words.
- The
  [mock-up](../../../analysis/compare-versions-ux-analysis/compare-versions-chosen-design.html)'s
  `firstLine`, `crossings` and `briefing` functions hold every form of the English,
  including "Both moved items were also edited."

## Delivery

### Observations

- **The note is under the pinned header's dotted line**, not inside the banner as the mock-up
  has it, since the banner pins and the briefing scrolls away with the page. It is on the muted
  surface, as the theme has no plum tint.
- **A change is outlined in blue when gone to by pointer, and has the yellow focus ring when
  gone to by keyboard** (ADR-010). Either goes when focus leaves the change.
- **A name is a link to the page's own address** that moves within the page: a button's name
  can't wrap within a line of text at 320 px. The address stays the comparison's.
- **In Welsh each part of the line starts with its verb** ("Symudwyd 6 eitem, ychwanegwyd 1"),
  so nothing after a number changes, and "a" or "ac" goes by the verb that follows it.
- **An order change ends the line**, naming its horizons and sections.
- **The header could stay unpinned after a jump**, in 3 of 200 jumps made just after going to
  the top of the page. `useScrolledPast` took the first of two crossings the browser delivered
  together; it now takes the last. A fault from before this story, on every pinned header.
- [experiment:timely-startup-checks] 2026-12-28 STY-279/late-bloat-check support | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read a new worker's status three minutes after its launch | first read at 4 min 7 s, after a round of fixes | none, the worker was running | STY-279 Delivery

### Contract for dependents

Everything is under `apps/editor/src/`.

- **Where a change is:** `changeTargetId(change)`
  (`features/roadmaps/comparison/use-change-jump.ts`) is the DOM ID of the element that starts
  a change: `change-product-details`, `change-order-<placement>` or `change-item-<item ID>`. It
  is exported once something outside that file needs it. Each entry of `comparison.changes`
  has one and only one, and both bullets of an item moved and edited go to it.
  `comparison.changes` is in page order, so `STY-287` counts and steps through it as it is.
- **Going there:** `LoadedComparisonView` calls `useChangeJump()` once and passes it on as
  `jump`. `goTo(change)` moves focus, scrolls and outlines; an element that starts a change
  takes `targetProps(change)`, and merges its `className`. `STY-280`'s layout needs the same on
  its own elements.
- **The outline goes when focus leaves the change.** A step that leaves focus on **Next
  change** never blurs the target, so `STY-287` needs its own rule for when it goes.
- **Clear of the pinned header:** `scrollBetweenBars(element, "start")`
  (`components/layout/scroll-between-bars.ts`, which was `revealMoved`) follows the header for a
  second as it pins, until the reader scrolls or its returned `stop` is called, as
  `useChangeJump` does when focus moves on. It is instant under reduced motion. `scroll-mt-3`
  adds the gap.
- **`briefingOf(comparison)`** (`features/roadmaps/comparison/briefing.ts`) groups the changes by
  kind, each the same object as in `changes`.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `briefing-line.test.ts`; `roadmap-comparison-page.test.tsx` (`the briefing (STY-279)`, and no briefing where the versions are the same) |
| S2 | `roadmap-comparison-page.test.tsx` (`the briefing (STY-279)`); `api/accessibility.spec.ts` (axe in both themes) |
| S3 | `roadmap-comparison-page.test.tsx` (`the briefing (STY-279)`); `api/accessibility.spec.ts` (320 px in Welsh by keyboard, clear of the pinned header); `pinning.test.ts` |
| S6 | `briefing-line.test.ts` (Welsh counts and places); `roadmap-comparison-page.test.tsx` (an instant jump); `api/accessibility.spec.ts` |
