# STY-278: Compare two saved versions of a roadmap

- **Status**: Proposed — the design and its details are agreed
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
they sit. Whatever is the same is folded into quiet panels. **See what's changed**, on the
shared draft's page, answers "What will the public see that they don't see now?" in one step.
The briefing and the steps between changes follow in STY-279, and **Before and after** in
STY-280.

## Acceptance criteria

### S1: Compare with… offers the useful versions first

**Given** a roadmap with several saved versions, and one of them open
**When** a member opens **Compare with…**
**Then** the menu offers the version before it, what the public sees now and the latest
draft, where there is one, each named, dated and listed once, then **Another version…** where
there are more (S10)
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
**And** when only **Last updated** differs, it says "Only the date the roadmap was last updated
has changed, from 3 March 2027 to 18 March 2027."
**And** where one version has no such date, it says "Only the date the roadmap was last updated
has been added: 18 March 2027.", or "removed" with the date it was.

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
view, and nothing scrolls sideways
**And** a changed text is named as the epic's _Words_ sets out: with the interface in Welsh, an
edit to an English description that has no Welsh is "Disgrifiad", and one that has Welsh is
"Disgrifiad (Saesneg)".

### S10: Another version… chooses from Version history (grilling Q3)

**Given** a roadmap saved every week for a year
**When** a member chooses **Another version…**
**Then** the **Version history** panel opens, and says which version the one they choose will be
compared with
**And** it shows each save's date, author and note, with **Published versions** and **Load older
versions**, as it does today
**And** choosing a version opens the comparison, and the version it would be compared with is
marked and can't be chosen
**And** closing the panel instead returns focus to **Compare with…**
**And** opened by **History**, the panel still opens the version chosen.

### S11: The shared draft's page leads straight to what has changed (grilling Q2)

**Given** a published roadmap whose shared draft is ahead of what the public sees
**When** any member opens the shared draft's page
**Then** the strip that says so offers **See what's changed**, which compares the published
version with the latest draft
**And** it isn't offered when the draft has nothing unpublished, or the roadmap isn't published
**And** the member's own private edits are not in the comparison
**And** there, **Stop comparing** goes back to the shared draft, and **Compare with…** keeps the
latest draft and changes the other version.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D6–D8, D10, D11,
  D13 and D15 to D17.
- **D2** (agent, 2026-12-28): the comparison has its own address naming both versions, over
  keeping it as a state of the saved version's page, because a saved version can already be
  linked to and shared (`STY-229` S8). It also says which of the two was opened first (S7).
  Comparing with the latest draft links to that version, not to whichever is latest later
  on.
- **D3** (owner, 2026-12-28, EPC-032 grilling Q2 #a): the shared draft's page gets a link
  straight to the comparison, beside "Unpublished draft changes". Adds S11. The strip's words
  differ for a member with private edits ("Unpublished changes"), and it has the link either
  way.
- **D4** (owner, 2026-12-28, EPC-032 grilling Q3 #a, with Opus): **Another version…** opens the
  **Version history** panel, over listing every version in the menu as the mock-up does,
  because the panel shows each save's note and already pages and filters. Changes S1, adds S10.
- **D5** (owner, 2026-12-28, EPC-032 grilling Q6 #a and Q7 #a): the words when only the date
  differs (S6), and how an edit to English text is named in Welsh (S9 and the epic's _Words_).
  S6's words for a missing date are the agent's, to match.
- **D6** (owner, 2026-12-28, EPC-032 grilling Q4 #a): comparing a version with the one before
  it is enough to show what one save changed, so there is no list of every save's changes.
- **D7** (agent, 2026-12-28): a comparison opened from the shared draft goes back there, and
  its address says so for a colleague too (S7), over going back to the latest draft's saved
  page, which the member never opened.

## Starting point

_Audited at `e7dd73190`._

- `changedFields` in `domain/roadmap/find-edited-item.ts` compares an item with its edited
  copy for publishing. It treats some differences as nothing (tags by ID alone) and others as
  more than a reader sees (`writtenHorizon`), so check each field before reusing it.
- The API's `position` counts within a placement, and removing one item moves every later
  one up. Compare the order of the items both versions keep, never the numbers.
- `snapshotTimePrecisions` already tells apart versions saved in the same minute.
- `GET …/snapshots?beforeRevision=<revision>&limit=1` finds the version before any other in
  one read, however old it is.
- `SnapshotHistoryRow` draws the version marked **Viewing** as plain text, not a link, which is
  what S10 needs for the version that can't be chosen.

## Out of scope

- The briefing, **Previous change** and **Next change**: STY-279.
- **Before and after**, and the switch between the views: STY-280.
- **History** on a card: STY-282.
- The names tags and organisations had at the time: STY-283.
