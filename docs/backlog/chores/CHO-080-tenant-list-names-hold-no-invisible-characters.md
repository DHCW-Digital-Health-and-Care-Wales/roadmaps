# CHO-080: A tenant list's name holds no character that cannot be seen

- **Status**: Proposed — refuse Unicode control (`Cc`) and invisible-only (`Cc`/`Cf`/`Z*`) names across all four tenant lists via shared `wire.VISIBLE_TEXT`, keeping emojis allowed, with editor checks and non-blocking Sheets-import warnings (D1–D4)
- **Type**: Chore
- **Area**: API + Domain + Features/UI + i18n (en + cy)
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [CHO-077](../_archive/chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md) (Done)
- **Binding ADRs**: ADR-008, ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — standalone `wire.VISIBLE_TEXT` validator shared by `ListNameValue` and `TagNameValue`, editor family and tag validation with en/cy copy, shared cross-language test vectors, and non-blocking `roadmaps-import-sheets` warnings
- **Delivered**: _(PR link in merge history)_

## Summary

`CHO-077` made `wire.ListNameValue` the shared rule for a tenant list's name: storable,
then trimmed with each inner run of white space one space, then bounded (`TagNameValue`
runs the same pipeline after refusing tag separators). Both keep any character that is
not ECMAScript white space, so a name may hold a control character (`U+0001`, `U+0085`)
or consist solely of invisible characters (`U+200B`, `U+00AD`, `U+202E`, `U+200D`). In the
editor, `checkFamilyInput` accepts a name made solely of invisible characters because
`nameKey` falls back to trimmed text when no letters or digits remain, and `EditForm`
runs no invisible-character check on newly added or renamed tags.

Done is one standalone native validator (`wire.VISIBLE_TEXT` in the API, mirrored in
TypeScript) applied after whitespace collapsing and length bounds across all four tenant
lists (`ListNameValue`, `TagNameValue` including `scratch_payload.py` `newTags`, and
inherited by future `STY-242` category and `STY-243` organisation fields): refusing any
remaining `Cc` character and any name made solely of `Cc`/`Cf`/`Z*` characters (so every
emoji, including the Welsh flag `🏴󠁧󠁢󠁷󠁬󠁳󠁿` and ZWJ emojis `👩‍⚕️`, stays allowed in list
names, tags and non-list prose), enforced in both the API and editor forms (API and
Google Sheets modes) with shared cross-language test vectors and non-blocking warnings in
`roadmaps-import-sheets`.

## Measurement

At `f172066c` (the `CHO-077` head) and re-verified at `7fe800e6c`:

| Area                                                                                         | Measurement                                                                                                                                                                               | Verdict                                                       |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/wire.py` (`ListNameValue`, `TagNameValue`) & `scratch_payload.py` | A name of only `U+200B`, `U+0085` or `U+0001` is accepted as non-blank; `U+0085` is asserted kept in `test_family_request.py:47` and `test_tag_request.py:41`; `U+FEFF` collapses as `\s` | Refuse remaining `Cc` and invisible-only (`Cc`/`Cf`/`Z*`)     |
| `apps/editor/src/domain/roadmap/family-changes.ts` & `features/roadmaps/families/`           | `checkFamilyInput` admits `U+0001`, `U+0085` and invisible-only names (`"\u200b"`); `ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily` validate `name` even when untouched        | Enforce shared rule on new/changed names; keep untouched free |
| `apps/editor/src/features/roadmaps/editing/edit-form.tsx` & `infrastructure/roadmaps-api/`   | `EditForm` checks `tagTooLong` on new/renamed tags but not invisible characters; a `422` from `PUT /scratch` maps to non-retryable `unknown` (`api-error.ts:25`, `isInvalidScratchWrite`) | Enforce shared rule in `EditForm` after `tagTooLong` + guard  |
| `apps/api/src/roadmaps_api/sheets_import/` (`validate.py`, `items.py`)                       | `read_text` trims without collapsing; `_families_tab`, `_family_cells` and `_check_tag_name` do not warn on control or invisible-only names                                               | Emit non-blocking `findings.warn` (no raw `context`)          |
| Runtime Unicode parity (Python 3.15.0 & Node 22.24.0, both Unicode 17.0)                     | `unicodedata.category` and `/[\p{Cc}\p{Cf}]/u` match 100% identically across all 65 `Cc` and 170 `Cf` code points; zero built-in or seeded list names contain `Cc`/`Cf`                   | Stay 100% stdlib-native on both runtimes                      |

## Acceptance criteria

### S1: Tenant list and tag wire models refuse remaining `Cc` and invisible-only names while allowing emojis

**Given** a caller sending `POST /families`, `PATCH /families/{familyId}`, `POST /tags` or `PUT …/scratch` (`newTags`) — and, when their routes land, `STY-242` category names / family `nameCy` and `STY-243` organisation `name`, `shortName` and `code`
**When** a new or changed value passes `STORED_TEXT`, any separator check, `COLLAPSED_TEXT` and its `Field(min_length=1, max_length=…)` bound, and then meets standalone `wire.VISIBLE_TEXT`
**Then**:

- Any value holding a remaining Unicode control character (`Cc`, such as `U+0001` or `U+0085`) or containing no visible character (every code point in `Cc`, `Cf` or `Z*`, such as `"\u200b"`, `"\u200d"`, `"\u00ad"`, `"\u202e"`, `"\u200b \u200d"` or `"\U000e0067"`) is refused with `422 request.invalid` at the field's location with error type `text_invisible_character`, echoing nothing
- ECMAScript white space (`\t`, `\r`, `\n`, `\v`, `\f` and `U+FEFF` BOM) keeps collapsing per `CHO-077` (`TagNameValue` still refuses `,`, `\r`, `\n` as `tag_name_separator` first), NUL and unpaired surrogates still answer `text_not_storable`, blank/over-length inputs still answer `too_short`/`too_long` before `text_invisible_character`, and emojis (including the Welsh flag `🏴󠁧󠁢󠁷󠁬󠁳󠁿` and ZWJ emojis `👩‍⚕️`) are accepted
- `PATCH` `base` fields stay on `LocalisedTextValue` (trimmed only, without `VISIBLE_TEXT`, per `CHO-077` D2), and non-list text (`LocalisedTextRequest`, `REQUEST_TEXT`) stays unchanged

### S2: Editor family and tag forms enforce the same rule in API and Google Sheets modes

**Given** a user adding or changing a Product Family (API or Sheets mode) or adding/renaming a tag on a roadmap item in `ItemForm` / `EditForm` (API or Sheets mode)
**When** they submit a name or tag failing the `VISIBLE_TEXT` rule (any remaining `Cc` after collapsing, or made solely of `Cc`/`Cf`/`Z*`)
**Then**:

- `checkFamilyInput` refuses the family name before sending, with a dedicated problem key (distinct from colour's `"invalid"`) and `copywriter`-reviewed English and Welsh error copy in `en.ts` and `cy.ts`, while keeping an untouched stored family name unblocked when only its colour changes across both `useFamilyInputCheck`/`ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily`
- `EditForm` (`fieldError`, after `tagTooLong`) refuses newly added or renamed invalid tags before closing the form, with `copywriter`-reviewed English and Welsh error copy, exempting only `kept` tags the item opened with (not `tagsInUse`, which still travel by name through `newTags` / `POST /tags`), backed by programming-error guards in `roadmap-scratch.ts` and `api-roadmap-scratch-repository.ts`
- A shared cross-language vector fixture (mirroring `fixtures/short-names/vectors.json`) holds API and editor validation and check-order parity across valid names (including `🏴󠁧󠁢󠁷󠁬󠁳󠁿` and `👩‍⚕️`), collapsed whitespace, `Cc` refusals, invisible-only refusals, blank and length bounds

### S3: `roadmaps-import-sheets` warns on control or invisible-only list and tag names without quarantining

**Given** a spreadsheet validated by `roadmaps-import-sheets` holding a family name (in the `Families` tab `_families_tab` or derived roadmap index cells `_family_cells`, English or Welsh) or an item tag (`_check_tag_name`, English or Welsh)
**When** `trim(collapse_white_space(value))` fails the `VISIBLE_TEXT` rule
**Then** the validator records a non-blocking `findings.warn(...)` with no raw cell `context` (so control/invisible characters are never copied into reports or terminals), without quarantining the family row or cascading `family.unknown` onto roadmaps, and without falsely flagging collapsed `\t`, `\n` or `U+FEFF`

## Decisions

- **D1** (owner, 2026-12-19, grilling R1 #1a/#2 and R2 #1b, with Opus): Apply one uniform native validator (`wire.VISIBLE_TEXT`, mirrored in TypeScript) to **all four tenant lists** (`ListNameValue` for families and inherited by `STY-242` categories / `STY-243` organisations' `name`, `shortName` and `code`, plus `TagNameValue` for `POST /tags` and `scratch_payload.py` `newTags`), running after `COLLAPSED_TEXT` and length bounds (`422` error type `text_invisible_character`). Refuse any remaining `Cc` character and any name with no visible character (all code points in `Cc`, `Cf` or `Z*`), so every emoji — including the Welsh flag (`🏴󠁧󠁢󠁷󠁬󠁳󠁿`, `Cf` tag characters `U+E0067`–`U+E007F`) and ZWJ emojis (`👩‍⚕️`, `U+200D` `Cf`) — stays allowed in list names, tags and non-list fields while staying 100% stdlib-native on Python 3.15 and ES2023 TypeScript.
- **D2** (owner, 2026-12-19, grilling R1 #2 and R2 #1b, confirmed URL-slug safety): Keep `PATCH` `base` fields free of `VISIBLE_TEXT` (`LocalisedTextValue`, trimmed only per `CHO-077` D2, including nullable `nameCy.base` in `STY-242`) and leave non-list text (`LocalisedTextRequest` / `REQUEST_TEXT`) untouched. Confirmed every URL slug, anchor and query parameter (`tenants.slug`, `roadmaps.slug`, `categories.key`, public-site `?org=…` via `organisationId`) is strictly ASCII `[a-z0-9]` (plus `-` for slugs/keys), so no emoji or control character can appear in a URL slug.
- **D3** (owner, 2026-12-19, grilling R1 #3b, with Opus): Enforce at the API wire layer and in editor forms (both API and Google Sheets modes), plus emit non-blocking `findings.warn(...)` (with no raw `context`) in `roadmaps-import-sheets` across the `Families` tab, derived index family cells and item tags (evaluated on `trim(collapse_white_space(value))`). Add **no PostgreSQL `CHECK` migration** (PostgreSQL 18 ARE `~` has no `\p{Cc}`/`\p{Cf}` escapes, and `[[:cntrl:]]` depends on `LC_CTYPE`), and leave read-only API routes, Sheets read parsers and the public site's snapshot schema unchanged.
- **D4** (owner, 2026-12-19, grilling R1 #2): Because the service is not yet live, pre-existing stored data and legacy compatibility (such as pre-existing stored scratches answering `409 scratch.unreadable` on an invalid `newTags` entry, or `POST /tags` refusing an invalid name before matching) are not blockers; no backfill is required.
- **D5** (agent, 2026-12-19, grilling R1–R2, following `CHO-077` D2 and `STY-155` S2): Keep untouched stored family names unblocked on colour-only edits by sharing `changedFamilyFields`'s untouched-name check across `useFamilyInputCheck`/`ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily`; place editor tag validation in `EditForm` (`fieldError`, after `tagTooLong`, exempting `kept` tags already on the item — not `tagsInUse`, which still travel by name through `newTags`/`POST /tags`) with programming-error guards in `roadmap-scratch.ts` and `api-roadmap-scratch-repository.ts`; hold API/editor parity with a shared cross-language vector fixture.

## Out of scope

- Backfilling stored names or adding PostgreSQL `CHECK` constraints (D3, D4).
- Non-list text (`LocalisedTextRequest`, `REQUEST_TEXT` on roadmaps, items and change-set notes; D2).
- Embedded `Cf` characters inside visible text (`"Single\u200bRecord"`, `"Single\u00adRecord"`, `"Single\u202eRecord"`) — accepted trade-off under D1 to keep full Welsh flag / ZWJ emoji support with zero third-party emoji dependencies or ES2024 target bump (the editor's `nameKey` still flags look-alike family names locally; public-site `<bdi>` / `unicode-bidi: isolate` or emoji-aware `Cf` hardening can be tracked separately if needed).
- Non-`Cc`/`Cf` invisible lookalikes (`U+034F` CGJ, `U+3164`/`U+115F` Hangul fillers, `U+2800` Braille Pattern Blank; Python stdlib lacks `Default_Ignorable_Code_Point`), NFC/NFD composed-vs-decomposed accent normalisation (would alter written bytes / public-site contract), and minor Unicode-table version lag in older user browsers (API stays authoritative).
- Collapsing stored family names inside `roadmaps-import-sheets` (pre-existing gap predating this chore; `CHO-080` collapses only for its warning check).
