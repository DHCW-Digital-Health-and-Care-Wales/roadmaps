# STY-277: Choose a product family's colour from swatches

- **Status**: Done — designed and approved with the owner from mock-ups (2026-12-24 and 25)
- **Type**: Feature + Copy
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-248](STY-248-move-families-editing-to-side-panel-and-extract-shared-list-panel.md) (hard — the side panel's family form)
- **Binding ADRs**: ADR-008, ADR-009 §Decision, ADR-010 and ADR-013 (both amended here)
- **Delivered**: _(PR link in merge history)_

## Summary

Adding or changing a product family no longer means knowing a hex value. The form offers
40 colours to click, DHCW's own 16 first, and marks with a dot the ones another family
already uses or that look like one it uses. Any other colour can still be typed, in a
"Use a custom colour" section that stays closed until it is needed. The colour bars in the
navy side navigation gain a thin light outline, so a dark colour shows there. Existing
families keep their colours, and what the editor saves is unchanged.

## Scope

The colour field of the shared family form, so both data sources and both Add and Change;
the domain rule for which colours look alike; the outline of the navigation's colour bars;
and English and Welsh copy, the colours' names included.

## Acceptance criteria

### S1: A colour is chosen by clicking it

**Given** someone who may change families, in either data source
**When** they add or change a family
**Then** the form offers 40 named colours as radio buttons, in two groups: "DHCW colours" (16) and "More colours" (24)
**And** the chosen one has a tick, with its name and a strip of the colour above the groups
**And** pointing at a colour shows nothing more, and the arrow keys move through both groups
**And** saving writes the colour as `#rrggbb`, as before

### S2: Colours other families have are marked, and can still be chosen

**Given** other families with colours
**When** the form is shown
**Then** a dot marks each offered colour that another family has, or that looks like one another family has, with a line saying what the dot means, and to choose the colour to see which family
**And** its name to a screen reader and, once chosen, the line under its name say which: "Used by …", or "Similar to …" when none has exactly that colour
**And** the family's own colour never marks anything
**And** a marked colour can be chosen and saved

### S3: A new family starts with no colour

**Given** the Add a family form
**When** it opens
**Then** it says "No colour chosen", no colour has a tick, and "Use a custom colour" is closed

### S4: Any other colour can be typed

**Given** a colour that isn't one of the 40
**When** the person opens "Use a custom colour" and types it in "Hex colour"
**Then** the field shows the colour as "Custom colour #rrggbb", and says who uses it or one like it
**And** closing the section keeps what was typed
**And** typing one of the 40 chooses it above
**And** a family that already has a custom colour opens with the section open

### S5: A missing or wrong colour is refused where it is put right

**Given** the form with no colour, or with a typed one that isn't `#rrggbb`
**When** the person saves
**Then** nothing is written
**And** with none, the field says "Choose a colour", and focus goes to the first colour if nothing before it is wrong
**And** with a wrong one, "Use a custom colour" opens if it was closed, and "Hex colour" says "Enter a colour like #00796b"

### S6: Colour bars show on navy

**Given** the side navigation, its folded rail or the phone menu, in either theme and either data source
**When** a roadmap's colour bar is shown
**Then** it has a thin light outline, so a dark colour such as DHCW navy can be seen

### S7: The field works in Welsh, on a phone and by keyboard

**Given** the field in English or Welsh, light or dark, at phone and desktop widths
**When** it is used by pointer, keyboard or screen reader
**Then** every name and message is in the interface's language, a family's English name marked as English in Welsh
**And** nothing scrolls sideways, the focused colour shows the focus ring, and axe finds nothing
**And** in high-contrast mode (forced colours) the colours and the dots still show

## Decisions

- **D1** (owner, 2026-12-24): a picker or a typed hex → preset swatches with a hex box, not a free gradient picker: families end up with colours that are DHCW's or sit beside them, and that differ from each other. Amends ADR-013's "typed".
- **D2** (owner, 2026-12-24, first mock-up): offer DHCW's actual brand colours among them. The 40 were approved as mocked up: 16 of DHCW's, and 24 more.
- **D3** (owner, 2026-12-24): outline the colour bars on navy here, since DHCW navy would vanish. Supersedes `STY-189` D7's "without outlines" (2C5D); the rest of D7 stands.
- **D4** (owner, 2026-12-25, second mock-up): mark a used colour with a dot, not the family's initials, and mark similar colours as well as exact matches. A mark never stops a colour being chosen.
- **D5** (owner, 2026-12-25): the hex box is an advanced option, hidden by default → "Use a custom colour".
- **D6** (agent, 2026-12-25): "similar" is a CIEDE2000 difference under 8, which marks what looked alike in the mock-up with the four real families. A plain distance in OKLab, simpler to compute, could not be set to mark the same ones.
- **D7** (agent, 2026-12-25): leave out the focus yellow (`#ffeb3b`), which marks keyboard focus and the current page, white and DHCW's pale tints, and near-duplicates such as its link blue. DHCW navy and DHCW blue are both kept, though alike, as its two best-known colours.
- **D8** (owner, 2026-12-25): pointing at a colour shows nothing; choosing it shows its name, and who uses it or one like it. This replaces the tooltip of the mock-ups. Beside its colour a tooltip covers another, which then can't be pressed unless the pointer passes through it, and further off it can only be reached across colours whose own replace it. WCAG 2.2 SC 1.4.13 asks that it can be pointed at, and also closed without moving the pointer, where Escape closed the whole panel.

## Out of scope

- The hex shown beside each family in the list, in the confirmation and in a conflict's review stays as it is.
- Offered colours are not reserved: two families may have the same one.
- Families' existing colours are not changed to offered ones.
- The public site's use of the colour, which is unchanged.

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): nothing changes, in API
mode or in Google Sheets mode. A family's colour is still sent and stored as lower-case
`#rrggbb`, and the API, its migrations and the public site are untouched.

### Departures

- **The outline is the same light grey in both themes and both data sources.** Google Sheets
  mode's navigation already had one, but in the page's border colour, which is a dark slate
  in the dark theme and hardly shows on navy.
- **The line that says what the dot means is left out when there are no other families.**
- **The chosen colour shows its tick in place of its dot** (S2), as the approved mock-up
  did, since the two would overlap. The line under its name still says who uses it.
- **Every roadmap's and family's strip of colour now shows in high-contrast mode** (S7), not
  only this field's, since one component paints them all.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **`FAMILY_PALETTE`** (`features/roadmaps/families/family-palette.ts`) is the offered
  colours. A new one needs a name in both catalogues, and `family-palette.test.ts` refuses
  one too like another.
- **`colourUse`** (`domain/roadmap/colour-use.ts`) says which families have a colour, or
  one like it.
- **`RoadmapSwatch`** takes a `variant` (`strip`, `navigation` or `tile`) in place of
  `solid`, and stays the only component that paints a colour from the data (ADR-010).
- **`checkFamilyInput`** gives a blank colour the problem `not-chosen`, apart from `invalid`.
- **`DisclosureTrigger`** (`components/layout/`) is "Product details"' quiet disclosure
  button, shared.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `src/features/roadmaps/families/family-colour-field.test.tsx`; `tests/e2e/families.spec.ts` (a colour chosen, and written); `focus-indicator.spec.ts` (the arrow keys)                                         |
| S2 ✅    | `src/domain/roadmap/colour-use.test.ts` and `colour.test.ts`; `family-colour-field.test.tsx`; `src/features/roadmaps/pages/families-page.test.tsx` (never the family's own)                                    |
| S3 ✅    | `family-colour-field.test.tsx`                                                                                                                                                                                 |
| S4 ✅    | `family-colour-field.test.tsx`; `tests/e2e/families.spec.ts`                                                                                                                                                   |
| S5 ✅    | `src/domain/roadmap/family-changes.test.ts`; `families-page.test.tsx`                                                                                                                                          |
| S6 ✅    | `tests/e2e/api/navigation-cues.spec.ts` (the dark theme); `src/styles/contrast.test.ts` (the outline on navy)                                                                                                  |
| S7 ✅    | `family-colour-field.test.tsx` (Welsh); `tests/e2e/families.spec.ts` (375px, and forced colours), `accessibility.spec.ts` (axe, both themes) and `focus-indicator.spec.ts`; before/after screenshots in the PR |
