# STY-280: See both versions side by side

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-287 (hard), STY-289 (hard)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Where two cards fit, **Before and after** puts the versions side by side. Readers can
switch back to **Marked up** without losing their place. The device remembers their choice.

## Scope

S1–S3 and S7 apply where two cards fit, with the wide layout in S6 and S8. Until
STY-290, a narrower window shows only **Marked up**, keeping the current change in view
and leaving the stored choice intact for when there is room again.

## Acceptance criteria

### S1: Switching keeps the reader's place

**Given** a comparison in **Marked up**, with the reader at the fourth change
**When** they choose **Before and after**
**Then** the same change is in view, with the same number
**And** the same is true switching back
**And** the switch stays in the header while it is pinned.

### S2: Both versions sit side by side where two cards fit

**Given** a screen wide enough for two cards
**When** a member reads **Before and after**
**Then** the older version is on the left and the newer on the right, each headed with its
date
**And** each change has one row, its title, labels and first field level on both sides, with
removed words marked on the left and added words on the right
**And** both sides carry the change's labels
**And** where a moved item landed, the left shows its older words, marked "Was in Next", and
where it left, a note says where it went
**And** where one version lacks the item, that side says so.

### S3: What is the same lies across both versions

**Given** items or product details that don't differ
**When** a member reads **Before and after**
**Then** the same panels as in **Marked up** lie across both sides, opening to one item to a
row
**And** a panel that was open stays open when the view changes
**And** a changed card shows its fields that are the same too, unmarked.

### S6: It works in Welsh and at any width

**Given** the interface in Welsh, or any width from 320 px
**When** a member reads **Before and after**
**Then** all of it has Welsh copy and nothing scrolls sideways
**And** resizing the window changes between the two layouts without losing the reader's place.

### S7: The view chosen is remembered (grilling Q5)

**Given** a member who last chose **Before and after**
**When** they open any comparison on the same device, now or on a later visit
**Then** it opens in **Before and after**
**And** someone who has never chosen sees **Marked up**
**And** a copied link doesn't carry the view, so each reader sees it in their own.

### S8: Each card has its History (grilling Q1)

**Given** **Before and after**, in either layout
**When** a member looks at the card of any item, changed or the same, or of the product details
**Then** **History** is in the corner as in **Marked up**, and opens the same panel
**And** side by side, each item has it once: on the newer version's card, or on the older
version's where the newer lacks the item
**And** a card that turns has it on both sides.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6, D14, D15 and
  D17.
- **D2** (owner, 2026-12-28, EPC-032 grilling Q1 #a, with Opus): item history is built before
  this story, because it answers something nothing else does. So this story adds **History** to
  its own cards. Adds S8 and the dependency on `STY-282`.
- **D3** (owner, 2026-12-28, EPC-032 grilling Q5 #a): the view chosen is remembered on that
  device, as **Cards** or **Compact** is. Adds S7.
- **D4** (owner, 2026-12-28, EPC-032 sizing): move S4 and S5 to `STY-290`
  and share S6 and S8. Check alignment and place on wide screens first. `STY-287` supplies
  numbered changes and `STY-289` the comparison's History controls (D2).

## Delivery

Nothing the editor or the public site writes has changed. The view chosen is kept on the
device alone.

### Departures

From the mock-up, not from a scenario; the analysis lists them under _What the stories
changed_.

- **A change gone to is outlined across both its sides**, and is one article named by the
  item, with a group for each version. The mock-up outlined the newer card, so a screen reader
  sent there would have started past the older words.
- **"Not in this version"** is said on either side. The mock-up said "Not on the roadmap yet"
  of an added item, which one removed and added back would make false, and "Removed" beside a
  removed item's own label.

### Observations

- **Two cards fit from 42rem of page**, measured on the page rather than the screen, since the
  navigation can be folded or dragged wider. That is a 768 px tablet, or a 1024 px screen with
  the navigation open. A scrollbar's width counts, or a page near the limit that scrolls in
  only one view would switch back and forth.
- **The switch is offered only where two cards fit**, as narrower there is one view to choose.
- **Switching puts the start of the reader's change under the pinned header**, wherever they
  were in it, as **Cards** and **Compact** do for a horizon. Above the first change nothing
  moves.
- **A moved item's older words are shown twice**, as in the mock-up: beside where it is now, and
  where it was, so that the left is the older version whole. Only the first is a change with a
  number and an outline.
- **Each side is headed by the title its reader sees there.** Where Welsh was added or removed, a
  Welsh reader has English on one side and Welsh on the other. English fields whose Welsh came or
  went are shown on both sides, unmarked, though **Marked up** folds such a field away only where
  the Welsh went.
- **Hide what's the same closes only the view's own panels**, so a card's fields opened in
  **Marked up** are still open there afterwards.
- **A new width or height moves the page, not the reader.** The old layout is drawn at the new width before
  its room is measured, and a glide can go on after a jump, so the reader's change is held for
  three frames. It goes back under the header if the layout changed, if the reader hadn't scrolled
  since going to it, or if it was no longer the one there or in view. Folding the navigation is a
  new width too, without a window resize.
- **What had focus keeps it when the window changes the layout**, zooming in included, and stays on
  screen if it was, by moving the reader's change a little above the header. Where the two don't
  both fit, the change stays, as it is the one counted. Focus on the switch itself is lost, as it
  goes: `STY-290` keeps it at every width.
- [experiment:timely-startup-checks] 2026-12-29 STY-280/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five launched together; two had reported before the check, and two were read once at about four minutes; the fifth, a subagent, was left to its completion notice | none, every worker had started | STY-280 Delivery
- **A Welsh speaker should check** "Wedi'u marcio" for **Marked up** and "Fersiwn fwy newydd" for
  **Newer version**.

### Contract for dependents

For `STY-290`. Everything is under `apps/editor/src/features/roadmaps/`, and in `comparison/`
unless it says otherwise.

- **`useComparisonView`** gives the `view` to draw, the `choose` for the switch and `roomForTwo`.
  Turning cards are the third layout: draw them where `before-and-after` was chosen without
  `roomForTwo`, and show the switch at every width. Without room `view` is already `marked-up`, so
  the hook must return the choice too. `LoadedComparisonView` renders one layout at a time.
- **Name the layout, not the view, to `useChangeJump(changes, layout)`** once a view has two. When
  that name changes it keeps the change the reader is at in view, and the keyboard's place
  (`useFocusAcrossLayouts`) by DOM ID: a panel's button's, **History**'s, or else the change's.
- **History's button has an ID** for its item or the product details, by which the panel finds
  it to give focus back after a change of layout. A card with **History** on both its sides needs
  the side facing away left out, or an ID of its own, and the panel given the one that shows.
- **`beforeAndAfterPage(comparison, markedUp)`** has every place either version has an item in,
  with each version's count. A turning card shows an item once, so leave out `movedAway`, and the
  places with nothing in `parts`.
- **`itemOn(entry, side, language)`** gives a changed item's title and fields on one side, marked
  with that side's words alone. An added or removed item has one side, whose words are its card's
  own `title` and `fields`.
- **For "Not filled in"**, start from `fieldsShown(entry.fields, language)`, the fields this reader
  is shown of either version, without its titles that are the same or that head the side. Ask
  `fieldOn(field, side)` (`version-side.ts`) of each: `null` is not filled in. Asked of all of
  `entry.fields`, it would name fields the reader isn't shown.
- **Both orders at once** (S4) is `OrderChanged`, private to `marked-up-comparison.tsx`: export it.
- **`ChangeLabels`** says a move three ways, by where the card is. `SameItemsPanel`,
  `SameProductDetailsPanel`, `OrderedTitles` and `VersionKindBadge` serve any layout, and
  `ComparedFieldList` puts names beside words only in an `@container` with room.
- **`FramedPaper`'s `slimContent`** already has whether the switch and **Show what's the same**
  are there.
- **In a page test**, jsdom has no layout: `giveRoom` (`apps/editor/src/test/stub-layout.ts`) says
  how much there is, and `testing/comparison-page.tsx` has the page and its two versions.

### Scenario evidence

`page` is `pages/roadmap-comparison-page-before-and-after.test.tsx`, `stepping` is
`pages/roadmap-comparison-page.test.tsx`, and `accessibility` is
`apps/editor/tests/e2e/api/accessibility.spec.ts`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `stepping` (`keeps the change the reader is at in view, and counted, in the other view`); `accessibility` (`a Welsh comparison keeps its change in view`) |
| S2 | `before-and-after.test.ts`; `page` (`puts each change's two versions in one row`); `accessibility` (side by side and level) |
| S3 | `page` (`keeps the panels of what is the same as they were`); `before-and-after.test.ts` |
| S6 | `page` (`is Marked up without room for two cards`, `keeps focus on a panel in another layout`, `shows an English-only item to a Welsh reader`); `accessibility` (768 and 320 px in Welsh, stepped to and scrolled to; `a step through a comparison still ends at its change`; axe in both themes) |
| S7 | `use-remembered-choice.test.ts`; `page` (`opens in the view last chosen`, `is Marked up without room for two cards`) |
| S8 | `page` (`has History once for each item`); `accessibility` (focus back after a change of layout) |
