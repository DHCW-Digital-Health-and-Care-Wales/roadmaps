# STY-282: See who changed an item, when and why

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-278 (hard), STY-281 (hard), STY-279 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History
- **Delivered**: _(PR link in merge history)_

## Summary

A comparison shows what differs between two versions, but not who changed it or why.
**History**, on every item of a comparison or a saved version, opens a side panel with that
item's story: each save that changed it, newest first, who made it, their note, and the words
they changed. The product details have one too. It is read-only, for everyone in the
organisation. The shared draft's own page doesn't have it.

## Acceptance criteria

### S1: Each card opens its item's history

**Given** a comparison, or a saved version's page in **Cards**
**When** a member chooses **History** in the top-right corner of an item's card
**Then** a side panel opens, headed **Item history** with the item's name
**And** on a phone the corner holds the icon alone, still named for a screen reader with the
item it belongs to
**And** closing the panel returns focus to that button, with the page where it was.

### S2: Each save says who, when, why and what

**Given** the panel for an item changed in several saves
**When** the member reads it
**Then** each save, newest first, shows its date and time, its author, its note where there is
one, and what it changed, in the same words and marks as a comparison
**And** a move gives its whole route, "Moved from Next to Now"
**And** the save that added the item shows it as it was then, and one that removed it says
where it was
**And** its date opens that saved version, as in **Version history**, unless that version is
already the page behind the panel.

### S3: It marks the versions on the page

**Given** the panel opened from a comparison
**When** the member reads it
**Then** the two versions compared are marked "Comparing from" and "Comparing to", even
where they left the item alone, or don't hold it
**And** each sits in its place by date, once the saves around it have loaded
**And** opened from a saved version, that one is marked **Viewing**, as in **Version history**
**And** no other save that left the item alone is mentioned.

### S4: More saves load on request

**Given** an item with more saves than the first page holds
**When** the member asks for more
**Then** the next page of older saves joins the end of the list, and focus and the reading
position stay put.

### S5: Loading and failures are clear

**Given** a history that is loading, fails to load or meets an expired session
**When** the panel is open
**Then** it follows the **Version history** panel's own states, and the page behind it is
untouched.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, or a 320 px screen, or no mouse
**When** a member opens an item's history
**Then** all of it has Welsh copy, notes stay in the language they were written in, and
nothing scrolls sideways.

### S7: Compact view has it at the end of each row (grilling Q11)

**Given** a saved version's page in **Compact**
**When** a member looks at an item's row, open or closed
**Then** **History** is at the row's end, in words on a desktop and as the icon alone on a phone,
still named for a screen reader with its item
**And** choosing it opens the same panel, without opening or closing the row
**And** a press anywhere else on the row still opens and closes it.

### S8: The product details have a history too (grilling Q9)

**Given** a roadmap whose product details have changed
**When** a member chooses **History** for them, in the top-right corner of their card on a
comparison, or at the foot of the opened **Product details** on a saved version's page
**Then** the panel opens headed **Product details history**, and works as an item's does
**And** **Last updated** is never listed.

## Decisions

- **D1** (owner, 2026-12-28): this story takes its design from `STY-192` D9, D16 and D17.
- **D2** (owner, 2026-12-28, EPC-032 grilling Q1 #a, with Opus): this story comes before
  **Before and after**, which adds **History** to its own cards (`STY-280` S8). Changes S1 and
  the dependencies.
- **D3** (owner, 2026-12-28, EPC-032 grilling Q8 #a and Q10 #a): the newest save comes first,
  its date opens that version, and saves that didn't touch the item aren't mentioned. Changes
  S2 to S4.
- **D4** (owner, 2026-12-28, EPC-032 grilling Q9 #a): the product details have a history too.
  Adds S8. On a saved version they have no card, so **History** goes where the mock-up has it.
- **D5** (owner, 2026-12-28, EPC-032 grilling Q11 #a, with Opus): **Compact** has **History** at
  the end of each row, over making people switch to **Cards**. Adds S7.
- **D6** (agent, 2026-12-28): the versions on the page keep their marks in S3 even where they
  left the item alone, as in the mock-up, because they show which saves fall between them. The
  open version's mark is **Viewing**, over the mock-up's "This version", to match **Version
  history**.

## Starting point

- `STY-281` returns only the saves that touched the item, so a version S3 marks that
  isn't among them comes from the page's own data. Order by revision, never by date alone.

## Out of scope

- **History** on the shared draft's own page (epic, _Out of scope_).
- When a version was public, and publishing notes: STY-284.
