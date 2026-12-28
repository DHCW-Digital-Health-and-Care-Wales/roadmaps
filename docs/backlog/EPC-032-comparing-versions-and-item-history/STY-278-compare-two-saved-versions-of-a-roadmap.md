# STY-278: Compare two saved versions of a roadmap

- **Status**: Needs grilling — the design is settled; three details are left for the owner
- **Type**: Feature
- **Area**: Domain + Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015 §Publication, §STY-147
  amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Anyone in the organisation can choose **Compare with…** on a saved version and see what
differs between it and another. The roadmap appears once, with changed words marked where
they sit. Whatever is the same is folded into quiet panels. It answers "What will the public
see that they don't see now?" without reading two versions and remembering. The briefing and
the steps between changes follow in STY-279, and **Before and after** in STY-280. Three
details wait for the owner.

## Acceptance criteria

### S1: Compare with… offers the useful versions first

**Given** a roadmap with several saved versions, and one of them open
**When** a member opens **Compare with…**
**Then** the menu offers the version before it, what the public sees now and the latest
draft, where there is one, each named, dated and listed once, then the rest under **Another
version…**
**And** it never offers the version that is open
**And** when there is no other version, it says so.

### S2: The comparison says which two versions it shows

**Given** the menu is open
**When** the member chooses a version
**Then** the page is headed **Compare versions**, on the saved version's framed paper, with
the older version as **From** and the newer as **To**, whichever was opened first
**And** each shows when it was saved, by whom, its note, and whether it is the published
version, the latest draft or an earlier one
**And** on a phone, who saved them and why opens on request
**And** where two versions were saved on the same day, every place that gives their dates
gives their times too.

### S3: It shows every difference and nothing else

**Given** two versions that differ in items added, removed, moved, edited and reordered, and
in the product details
**When** the comparison opens
**Then** each difference shows once, as the epic's _What counts as a difference_ defines it
**And** a moved item sits where it is in the newer version, labelled "Moved from Next"
**And** a removed item sits where it was, labelled "Removed"
**And** a changed order shows both orders at its horizon's or section's heading, labelled
"Order changed".

### S4: Changed words are marked where they sit

**Given** an edited item
**When** a member reads its card
**Then** the title comes first, its labels directly below, then each changed field with its
name, removed words struck through and added words underlined
**And** a tag or an organisation is marked as a whole, and a detail line in its place
**And** a screen reader hears which words were removed and which were added
**And** the page is one column, no line is over 80 characters, and each field's name sits
beside its words where there is room.

### S5: What is the same stays out of the way

**Given** items, fields or product details that don't differ
**When** the comparison opens
**Then** they are folded into grey panels that say only how much: "2 items the same", "3
fields the same", "Product details the same"
**And** the whole row opens a panel, with a chevron that turns and no **Show** or **Hide**
**And** an opened panel holds its items inside its own edge, flat and grey
**And** **Show what's the same** opens every panel, and **Hide what's the same** closes them
**And** a panel of whole items has a card's bar under it, and one at the foot of a card has
none
**And** every horizon or section that holds an item keeps its heading.

### S6: Two versions that hold the same content say so

**Given** two versions with the same items and product details
**When** the comparison opens
**Then** it says "These two versions are the same", with no empty list of changes
**And** when only **Last updated** differs, it says so and gives both dates, or says one is not
set.

### S7: A comparison can be left, changed and shared

**Given** a comparison
**When** the member chooses **Stop comparing**
**Then** they return to the saved version they started from
**And** **Compare with…** changes the other version without leaving first
**And** a colleague who follows its copied link through sign-in sees the same comparison, and
both buttons do the same for them.

### S8: Loading and failures are clear

**Given** a comparison that is loading, fails to load, meets an expired session, or names a
version that doesn't exist or can't be read
**When** the page shows
**Then** it follows a saved version's own states, and says which of the two versions is at
fault
**And** the version that did load can still be opened.

### S9: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, or a 320 px screen, or no mouse
**When** a member makes a comparison
**Then** all of it has Welsh copy, the menu and panels work by keyboard with focus always in
view, and nothing scrolls sideways.

## Open questions

- **Q1**: How does the menu list versions when there are many? A roadmap saved every week
  for a year has 52.
  - (a) Ten at a time under **Another version…**, with **Load older versions** at the end
    (recommended) — the same steps as **Version history**, and what the mock-up shows for a
    short list
  - (b) **Another version…** opens **Version history** to choose from — shows each note and
    the **Published versions** filter, but takes the reader to a second place to choose
- **Q2**: In the Welsh interface, which words are "the description"? Carys changes only the
  English description, and Huw compares in Welsh.
  - (a) The names swap (recommended) — in Welsh, the Welsh text is "Disgrifiad" and the edit
    shows as the description in English; in English, it is the other way round, as D13 says
  - (b) The names stay — English text is always the description, and Welsh text is always
    marked as Welsh
- **Q3**: Are these the right words when only **Last updated** differs? "Only the Last
  updated date differs: 3 March 2027 in the older version, 18 March 2027 in the newer." A
  version may have no date, as a new roadmap does: "not set in the older version".
  - (a) Yes (recommended)
  - (b) Different words, given by the owner

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6–D8, D10, D11,
  D13 and D15 to D17.
- **D2** (agent, 2026-12-28): the comparison has its own address naming both versions, over
  keeping it as a state of the saved version's page, because a saved version can already be
  linked to and shared (`STY-229` S8). It also says which of the two was opened first (S7).
  Comparing with the latest draft links to that version, not to whichever is latest later
  on.

## Starting point

_Audited at `e7dd73190`._

- `changedFields` in `domain/roadmap/find-edited-item.ts` compares an item with its edited
  copy for publishing. It treats some differences as nothing (tags by ID alone) and others as
  more than a reader sees (`writtenHorizon`), so check each field before reusing it.
- The API's `position` counts within a placement, and removing one item moves every later
  one up. Compare the order of the items both versions keep, never the numbers.
- `snapshotTimePrecisions` already tells apart versions saved in the same minute.

## Out of scope

- The briefing, **Previous change** and **Next change**: STY-279.
- **Before and after**, and the switch between the views: STY-280.
- **History** on a card: STY-282.
- The names tags and organisations had at the time: STY-283.
