# STY-282: See who changed an item, when and why

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
- **Depends on**: STY-278 (hard), STY-281 (hard), STY-287 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History
- **Delivered**: _(PR link in merge history)_

## Summary

On a saved version, **History** on each card or compact row opens a side panel with the
saves that changed the item. Readers see who saved each change, when, their note and the
words they changed. The shared draft's own page stays as it is.

## Scope

Use the words and marks from STY-278. S1 and S3 apply here to a saved version, including
**Viewing** when the open version left the item alone. STY-289 adds comparison markers.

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
- **D7** (owner, 2026-12-28, EPC-032 sizing): keep Cards and Compact together
  on saved versions. Share S1–S6 with `STY-289`, which adds comparisons and takes S8.
  Both precede **Before and after** (D2).

## Starting point

- `STY-281` returns only the saves that touched the item, so a version S3 marks that
  isn't among them comes from the page's own data. Order by revision, never by date alone.

## Out of scope

- **History** on the shared draft's own page (epic, _Out of scope_).
- When a version was public, and publishing notes: STY-284.

## Delivery

Nothing the editor or the public site writes has changed.

### Observations

- **The page's own version waits for the saves around it.** Where it left the item alone it
  joins the list only once an older save is loaded, or no more are left, so no save is ever
  added above it. It says "No change to this item."
- **Loading older saves leaves the page still and moves focus to the first date added**, which
  takes the button's place on the screen. The new saves push the button itself out of view, so
  focus kept on it would be lost to a keyboard user. A failed page puts focus on **Retry**, or
  on the notice where there is nothing to press. A reader who scrolls away while it loads
  isn't pulled back.
- **Each opening reads the history afresh**, and nothing of it is kept once the panel closes.
  The page behind isn't read again, so the panel works out which version is the latest draft,
  or the published one, from every version it lists.
- **The save that added an item shows each text once**, in the reader's language where it has
  it, as a comparison shows an added item. An edit shows both languages.
- **The panel's body is a stop for the keyboard while it scrolls** (`DialogTextBody`). An item's
  only save can be the version behind the panel, whose date is no link, leaving nothing else in
  the body to scroll it from.
- **The messages say "this history"**, so they serve the product details' history too.

- [experiment:timely-startup-checks] 2026-12-29 STY-282/eight-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | round 1's five read together at just over three minutes, after screenshots were retaken in between, and the three later ones each at about three, one having reported by then | none, every other worker was running | STY-282 Delivery

### Contract for dependents

For `STY-289`, and the cards in `STY-280` and `STY-290`. Paths are under
`apps/editor/src/features/roadmaps/`, and the panel is in `item-history/`.

- **To add History to a card**: call `useItemHistoryPanel()` once on the page, give each card an
  `ItemHistoryButton` with its `open`, and render `ItemHistoryPanel` while `item` is set, as
  `LoadedSnapshotView` does. The item is only an `id` and a `title`, so a removed one works.
  The page must unmount when the person signed in changes, as a saved version's does, or the
  heading would keep the last person's item.
  `RoadmapItemCard` takes the button as its `corner`.
- **To mark other versions**: `historyEntries` takes the one version the panel is `viewing`, puts
  it in its place and says which entry it is (`isViewing`). The panel marks that one **Viewing**
  and gives its date no link. A comparison needs both to take two versions and say which is
  which. `kindBeside` already weighs any number of versions, and `SavedVersionEntry` shows
  whatever `mark` it is given.
- **For the product details**: `useOlderSaves`, `HistoryLoading`, `HistoryUnavailable`,
  `LoadOlderButton` and `historyReadState` know nothing of items. `historyEntries`,
  `useItemHistory` and `ItemChangeDetails` are typed for an item's changes.
  `editedItemFields` (`apps/editor/src/domain/roadmap/compared-fields.ts`) turns the API's
  texts, tags and organisations into marked fields, and
  `apps/editor/src/infrastructure/roadmaps-api/to-item-save.ts` maps a save.
- **Keys**: `snapshotKeysFor().itemHistory` sits under the roadmap's lists, so **Refresh** and a
  save make it stale. Give the product details' a key there too.
- **In a test**, `FakeApi` serves the history of any NHS Wales App item its shared draft holds.
  Every card's button is named "History of" its item, so look for the page's own with
  `exact: true`.

### Scenario evidence

`page` is `apps/editor/src/features/roadmaps/item-history/item-history.test.tsx`, and
`accessibility` is `apps/editor/tests/e2e/api/accessibility.spec.ts`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `page` (`opens from an item's card and gives focus back to its button`); `accessibility` (the page's scroll position, and a phone's icon) |
| S2 | `page` (`says who, when, why and what of each save`, `opens the version a date names`); `compared-fields.test.ts`; `api-roadmap-snapshots-repository.test.ts` (`listItemHistory`); `viewing-roadmap-snapshots.spec.ts` (against the real API) |
| S3 | `history-entries.test.ts`; `page` |
| S4 | `page` (`loads older saves at the end, focus going to the first of them`); `accessibility` (the panel's scroll position, and that focus stays in view as a page loads or fails, or finds the reader on **Done**) |
| S5 | `page` (failed, expired and refused reads, and a change of person); `accessibility` (focus on what a failed page offers) |
| S6 | `page` (`reads in Welsh, marking the English it shows`); `accessibility` (320 px in Welsh by keyboard, larger text, and axe in both themes) |
| S7 | `page` (`is at the end of a compact row`, on a desktop and a phone); `accessibility` |
