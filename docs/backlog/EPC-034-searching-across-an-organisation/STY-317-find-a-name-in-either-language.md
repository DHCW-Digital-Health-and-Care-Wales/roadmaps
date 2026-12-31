# STY-317: Find a roadmap or tag by its name in either language

- **Status**: Proposed — the behaviour is agreed
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Boxes that find a name work differently today: the sidebar and a member's roadmap checklist
search only the language on screen, and the tag picker only English. Someone who types a tag's
Welsh name finds nothing and may add a duplicate. This story makes all of them find a name in
English or Welsh. It also renames the sidebar's box **Filter roadmaps**, in Google Sheets mode
too, so that it isn't confused with the search that follows.

## Acceptance criteria

### S1: The sidebar finds either language

**Given** a roadmap or family with an English and a Welsh name
**When** the reader types part of either in the sidebar's box, in either interface language
**Then** the roadmap is listed, ignoring capitals and accents as today.

### S2: A match in the other language explains itself

**Given** a roadmap found only by its name in the language that isn't on screen
**When** it is listed in the sidebar or the checklist
**Then** the name that matched is shown with it, marked as in that language for a screen reader
**And** the part that matched is underlined where the list underlines matches today
**And** a roadmap listed because its family matched says so in the same way.

### S3: A member's roadmap checklist finds the same roadmaps

**Given** the checklist of roadmaps a member leads
**When** a Tenant Admin types a name in either language
**Then** it finds what the sidebar would, by the same rules.

### S4: The tag picker finds a tag by its Welsh name

**Given** API mode, and a tag named "Patient safety" with the Welsh "Diogelwch cleifion"
**When** someone editing an item types "diogelwch"
**Then** "Patient safety" is offered, with its Welsh name shown.

### S5: Typing a tag's whole Welsh name doesn't make a duplicate

**Given** the same tag
**When** they type its whole Welsh name and add it, or rename a tag to it
**Then** the item gets the existing tag, and the field says which, as it does for a different
spelling today
**And** a tag whose English name is what they typed comes first
**And** where two tags share that Welsh name, neither is chosen for them, and both are offered.

### S6: The sidebar's box is called Filter roadmaps

**Given** API mode or Google Sheets mode
**When** the reader looks at or hears the sidebar's box, its button when the sidebar is
narrowed, and what they say as it finds, finds nothing and is cleared
**Then** they speak of filtering, not searching, in English and Welsh.

### S7: Google Sheets mode

**Given** Google Sheets mode
**When** the reader uses the sidebar's box
**Then** S1, S2 and S6 hold
**And** the tag picker works as it does today, since that mode has no list of tags with Welsh
names.

### S8: The tags haven't loaded yet

**Given** the tag of S4, before the organisation's tags have loaded
**When** someone editing an item adds its Welsh name, and the tags load while they are still
editing
**Then** the item's tag becomes the existing one, and the field says so
**And** if they finish first, or the tags can't be read, the tag is kept as typed, as today.

## Decisions

- **D1** (owner, 2026-12-30, EPC-034 grilling round 1 Q8 #a): every box that finds a name finds
  either language. Adds S1 to S5 and S8.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1): the sidebar's box is renamed in Google
  Sheets mode too, over the agent's API mode alone. Adds S6 and S7.
- **D3** (agent, 2026-12-31): a Welsh name shared by two tags picks neither, because Welsh names
  need not be unique (`CHO-141`).

## Starting point

- _Audited at `a4d228625`._ The member checklist's box is already labelled **Filter roadmaps**,
  in both languages, so the words exist.
- The sidebar works out the part to underline from the name on screen alone, separately from
  what it lists.

## Out of scope

- Searching items, or anything beyond names: `STY-320`.
- The filters of **Version history** and **Members**, which don't find names in two languages.
