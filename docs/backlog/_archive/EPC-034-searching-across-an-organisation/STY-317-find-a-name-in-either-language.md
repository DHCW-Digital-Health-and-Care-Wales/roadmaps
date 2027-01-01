# STY-317: Find a roadmap or tag by its name in either language

- **Status**: Done — the sidebar, a member's checklist and the tag picker find a name in English or Welsh, and the sidebar's box is **Filter roadmaps**
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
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

## Delivery

Nothing changes in what the editor writes. A tag found by its Welsh name is added by its English
name, as one picked from the offers is, through the same Save.

### Departures

None. Choices the scenarios leave open:

- **The sidebar underlines a family's name where it matched**, in either language. Only titles were
  underlined before, which would have left a match in the other language underlined and one on
  screen not. The checklist underlines nothing, as before.
- **The other language's name shows only where it alone matched.** It is a line under the name on
  screen, and is never in the interface's language.
- **The code says filter too**: `NavigationSearch…` is now `NavigationFilter…`, before `STY-320` adds a
  search beside it. The checklist's words for no match are now the sidebar's.
- **The filter's icon replaces the magnifying glass** in the sidebar's box and narrowed button, and
  in the checklist's box, which is the same component. The box shows its whole name, **Filter
  roadmaps**, while it is empty.
- **A tag's whole Welsh name is matched as its English is**, ignoring capitals and spacing but not
  accents. Without its accents the tag is still offered.
- **An English name in use wins even where it is only typed so far**: on the item, or on another
  item of the roadmap with an unsaved edit.
- **A Welsh name two tags share asks which tag it means** (D3), however it came to be there: added,
  pasted, renamed to, typed as the field was shut, or added before the tags loaded. Its row asks,
  with a button for each tag that has the name, those already on the item among them, and the field
  says so, open or shut. **Done** keeps the form open until one is chosen, and asks beside **Add a
  tag** of a name typed there but not added. Otherwise it would
  create a third tag, which nobody can yet rename or retire (`IDA-005`).
- **A tag's whole name comes first in both groups of offers**, and the rest of **Used elsewhere in
  this roadmap** stays in order of use.
- **Only tags typed since the form opened are changed once the tags load** (S8), so an item opened
  with one kept as typed still has it. A tag being renamed waits until that ends. If the change
  takes the control that held focus, focus goes to **Add a tag**.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

Paths are from `apps/editor/src/features/`, but for the browser's.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `roadmaps/find-name.test.ts`, `roadmaps/navigation/narrow-roadmaps.test.ts`, `roadmaps/navigation/navigation-filter.test.tsx` (both interface languages) |
| S2 | `roadmaps/navigation/navigation-filter.test.tsx` (a title, a family), `roadmaps/navigation/navigation-change-cues.test.tsx` (read after the cues), `members/pages/members-page-assignments.test.tsx` |
| S3 | `members/pages/members-page-assignments.test.tsx` |
| S4, S5 | `roadmaps/editing/item-tags.test.ts`, `roadmaps/editing/tags-field.test.tsx`, `roadmaps/pages/roadmap-detail-page-tenant-tags.test.tsx` (**Done** held open), `tests/e2e/api/accessibility.spec.ts` (a phone in Welsh) |
| S6 | `roadmaps/navigation/navigation-filter.test.tsx`, `tests/e2e/structure.spec.ts`, `tests/e2e/navigation-welsh.spec.ts` |
| S7 | `roadmaps/navigation/navigation-filter.test.tsx` (that mode), `roadmaps/pages/roadmap-detail-page-tags.test.tsx` (unchanged) |
| S8 | `roadmaps/editing/tags-field.test.tsx` (open, shut, focus, a rename under way), `roadmaps/pages/roadmap-detail-page-tenant-tags.test.tsx` (**Done** before and after) |

### Observations

- [experiment:timely-startup-checks] 2027-01-01 STY-317/four-launches counter | delivery agent, Claude Opus 5.6, high | 02be917ee | read each new worker's status three minutes after its launch | round 1's four, round 2's four, the final pass and its recheck were each read at about three minutes, round 1's just after a compaction | none, every worker had started | STY-317 Delivery
- [experiment:interaction-cases-before-review] 2027-01-01 STY-317/shared-welsh-name support | delivery agent, Claude Opus 5.6, high | e1b95fb1e | work through layout and focus changes before review | the two tested ways to type a shared Welsh name worked, but a paste, a rename left for another control, closing the field and a late load did not; round 2 then found a late load during another tag's rename | the choice was redesigned as a row of its own, then a second round of fixes | STY-317 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-01 STY-317/gate-held counter | delivery agent, Claude Opus 5.6, high | c6ba9263b | run the gate once the reviews have settled the code | the brief asked for it then; focused suites ran after each round of fixes and the gate waited for the final recheck | no gate was cancelled | STY-317 Delivery
