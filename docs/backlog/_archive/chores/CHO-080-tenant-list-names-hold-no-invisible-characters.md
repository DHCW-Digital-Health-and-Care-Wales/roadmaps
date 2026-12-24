# CHO-080: A tenant list's name holds no character that cannot be seen

- **Status**: Done
- **Type**: Chore
- **Area**: API + Domain + Features/UI + i18n (en + cy)
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [CHO-077](CHO-077-collapse-internal-whitespace-on-family-and-list-names.md) (Done)
- **Binding ADRs**: ADR-008, ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor
- **Delivered**: _(PR link in merge history)_

## Summary

`CHO-077` made `wire.ListNameValue` the shared rule for a tenant list's name: storable,
then trimmed with each inner run of white space one space, then bounded (`TagNameValue`
runs the same pipeline after refusing tag separators). Both keep any character that is
not ECMAScript white space, so a name may hold a control character (`U+0001`, `U+0085`),
a zero-width space (`U+200B`), a soft hyphen (`U+00AD`), a bidirectional override
(`U+202E`), hidden Unicode Tag characters (`U+E0020`–`U+E007E`), or consist solely of
invisible or non-spacing characters (`U+200B`, `U+034F`, `U+FE0F`). In the editor,
`checkFamilyInput` accepts names made solely of invisible characters because `nameKey`
falls back to trimmed text when no letters or digits remain, and `EditForm` runs no
invisible-character check on newly added or renamed tags.

Done is one standalone stdlib-native validator (`wire.VISIBLE_TEXT` in the API, mirrored
in TypeScript) applied after whitespace normalisation and length bounds across all four
tenant lists (`ListNameValue`, `TagNameValue` including `scratch_payload.py` `newTags`,
and inherited by future `STY-242` category and `STY-243` organisation fields): refusing
every remaining `Cc` character, every `Cf` character except `U+200D` (ZWJ) strictly
between two non-`C`/non-`Z` code points and the three RGI UK subdivision flags
(`🏴󠁧󠁢󠁷󠁬󠁳󠁿`, `🏴󠁧󠁢󠁳󠁣󠁴󠁿`, `🏴󠁧󠁢󠁥󠁮󠁧󠁿`), and any value lacking at least one `L`, `N`, `P` or `S` code
point — closing bidi overrides, `U+200B`/`U+00AD` look-alikes, hidden tag payloads and
`Mn`/`Cn`/`Co`-only blank names while keeping every RGI emoji allowed in list names,
tags and non-list prose, enforced in both the API and editor forms (API and Google
Sheets modes) with shared cross-language test vectors and non-blocking warnings in
`roadmaps-import-sheets`.

## Measurement

At `f172066c` (the `CHO-077` head) and re-verified at `7fe800e6c`:

| Area                                                                                                                                    | Measurement                                                                                                                                                                                                                            | Verdict                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/wire.py` (`ListNameValue`, `TagNameValue`) & `scratch_payload.py`                                            | A name of only `U+200B`, `U+0085` or `U+0001` is accepted as non-blank; `U+202E`, `U+00AD` and `U+E0067` are kept; `U+0085` is asserted kept in `test_family_request.py:47` and `test_tag_request.py:41`; `U+FEFF` collapses as `\s`   | Refuse `Cc`, non-emoji `Cf` and names lacking an `L`/`N`/`P`/`S` char |
| `apps/editor/src/domain/roadmap/family-changes.ts` & `features/roadmaps/families/`                                                      | `checkFamilyInput` admits `U+0001`, `U+0085`, `U+202E` and invisible-only names (`"\u200b"`, `"\u034f"`); `ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily` validate `name` even when untouched                               | Enforce shared rule on new/changed names; keep untouched free         |
| `apps/editor/src/features/roadmaps/editing/edit-form.tsx` & `infrastructure/roadmaps-api/`                                              | `EditForm` checks `tagTooLong` on new/renamed tags but not invisible characters; a `422` from `PUT /scratch` maps to non-retryable `unknown` (`api-error.ts:25`, `isInvalidScratchWrite`)                                              | Enforce shared rule in `EditForm` after `tagTooLong` + guard          |
| `apps/api/src/roadmaps_api/sheets_import/` (`validate.py`, `items.py`)                                                                  | `read_text` trims without collapsing; `_families_tab`, `_family_cells` and `_check_tag_name` do not warn on control, non-emoji `Cf` or invisible-only names                                                                            | Emit non-blocking `findings.warn` (bounded ASCII-escaped `context`)   |
| Runtime Unicode parity (`.nvmrc` / `package.json` pin Node `>= 26`; checked locally on Python 3.15.0 & Node 22.24.0, both Unicode 17.0) | `unicodedata.category` and `/[\p{Cc}\p{Cf}]/u` match 100% identically across all 65 `Cc` and 170 `Cf` code points; `gbwls`/`gbsct`/`gbeng` are the only 3 RGI tag-sequence flags; zero built-in or seeded list names contain `Cc`/`Cf` | Stay 100% stdlib-native on both runtimes                              |

## Acceptance criteria

### S1: Tenant list and tag wire models refuse `Cc`, non-emoji `Cf` and non-visible names while allowing RGI emojis

**Given** a caller sending `POST /families`, `PATCH /families/{familyId}`, `POST /tags` or `PUT …/scratch` (`newTags`) — and, when their routes land, `STY-242` category names / family `nameCy` and `STY-243` organisation `name.{en,cy}`, `shortName.{en,cy}` and optional `abbreviation.{en,cy}` (per `DEF-065` / D7)
**When** a new or changed value passes `STORED_TEXT`, any separator check, its whitespace normalisation (`COLLAPSED_TEXT` for names/short names/tags; `REQUEST_TEXT` trim for `STY-243` `abbreviation`) and its `Field(min_length=1, max_length=…)` bound, and then meets standalone `wire.VISIBLE_TEXT`
**Then**:

- Normalising each of the three literal RGI UK subdivision flags (`🏴󠁧󠁢󠁷󠁬󠁳󠁿`, `🏴󠁧󠁢󠁳󠁣󠁴󠁿`, `🏴󠁧󠁢󠁥󠁮󠁧󠁿`) once in a single pass to `U+1F3F4` (`So`) for inspection, any value is refused with `422 request.invalid` at the field's location with error type `text_invisible_character` (echoing nothing) when:
  - it contains no code point in general category `L`, `N`, `P` or `S` (blocking `Mn`-only, `Cn`-only, `Co`-only and `C`/`Z`-only blank names such as `"\u200b"`, `"\u200d"`, `"\u034f"`, `"\ufe0f"`, `"\u2065"`, `"\ue000"`), OR
  - it contains any remaining `Cc` character (such as `U+0001` or `U+0085`), OR
  - it contains any remaining `Cf` character other than `U+200D` (ZWJ) strictly between two code points whose general categories do not start with `C` or `Z` (blocking bidi controls `U+202A`–`U+202E` and `U+2066`–`U+2069`, `U+200B`, `U+00AD`, `U+200C`, `U+2060`, bare/leading/trailing/spaced/doubled `U+200D`, and arbitrary `U+E0001`/`U+E0020`–`U+E007F` tag payloads)
- ECMAScript white space (`\t`, `\r`, `\n`, `\v`, `\f` and `U+FEFF` BOM) keeps collapsing per `CHO-077` (`TagNameValue` still refuses `,`, `\r`, `\n` as `tag_name_separator` first), NUL and unpaired surrogates still answer `text_not_storable`, blank/over-length inputs still answer `too_short`/`too_long` before `text_invisible_character`, and every RGI emoji (including `"Cymru 🏴󠁧󠁢󠁷󠁬󠁳󠁿"`, `"🏴󠁧󠁢󠁷󠁬󠁳󠁿"`, `"Clinical 👩‍⚕️"`, `"🏳️‍🌈"`, `"👨‍👩‍👧‍👦"`, `"🏥"`) and punctuation-only names such as `"&"` are accepted
- `PATCH` `base` fields stay on `LocalisedTextValue` (trimmed only, without `VISIBLE_TEXT`, per `CHO-077` D2), and non-list text (`LocalisedTextRequest`, `REQUEST_TEXT`) stays unchanged

### S2: Editor family and tag forms enforce the same rule in API and Google Sheets modes

**Given** a user adding or changing a Product Family (API or Sheets mode) or adding/renaming a tag on a roadmap item in `ItemForm` / `EditForm` (API or Sheets mode)
**When** they submit a name or tag failing the `VISIBLE_TEXT` rule
**Then**:

- `checkFamilyInput` refuses the family name before sending, with a dedicated problem key (distinct from colour's `"invalid"`) and `copywriter`-reviewed English and Welsh error copy in `en.ts` and `cy.ts`, while keeping an untouched stored family name unblocked when only its colour changes across both `useFamilyInputCheck`/`ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily`
- `EditForm` (`fieldError`, after `tagTooLong`) refuses newly added or renamed invalid tags before closing the form, with `copywriter`-reviewed English and Welsh error copy, exempting only `kept` tags the item opened with (not `tagsInUse`, which still travel by name through `newTags` / `POST /tags`), backed by programming-error guards in `roadmap-scratch.ts` and `api-roadmap-scratch-repository.ts`
- A shared cross-language vector fixture (mirroring `fixtures/short-names/vectors.json`) holds API and editor validation and check-order parity across valid names (`"Cymru 🏴󠁧󠁢󠁷󠁬󠁳󠁿"`, `"🏴󠁧󠁢󠁷󠁬󠁳󠁿"`, `"Clinical 👩‍⚕️"`, `"🏳️‍🌈"`, `"&"`), collapsed whitespace, `Cc` refusals (`U+0001`, `U+0085`), embedded `Cf` refusals (`"Single\u202eRecord"`, `"Can\u200bcer"`, `"Single\u00adRecord"`, `"Cancer"` + `U+E0067` tags, a subdivision flag followed by a second tag run, an unknown subdivision flag `U+1F3F4` + `ustx` tags + `U+E007F`, bare/trailing/spaced/doubled `U+200D`), non-`L`/`N`/`P`/`S` blank refusals (`"\u200b"`, `"\u034f"`, `"\ufe0f"`, `"\u2065"`, `"\ue000"`), blank and length-bound precedence

### S3: `roadmaps-import-sheets` warns on invalid list and tag names without quarantining

**Given** a spreadsheet validated by `roadmaps-import-sheets` holding a family name (in the `Families` tab `_families_tab` or derived roadmap index cells `_family_cells`, English or Welsh) or an item tag (`_check_tag_name`, English or Welsh)
**When** `trim(collapse_white_space(value))` fails the `VISIBLE_TEXT` rule
**Then** the validator records a non-blocking `findings.warn(...)` carrying bounded `context` (matching `category.out_of_step` at `validate.py:333` and quarantine findings, since `report.py` keeps `context` out of stdout/stderr and writes `--report-path` as ASCII JSON with `ensure_ascii=True`, escaping control and bidi characters so operators can identify the offending character safely), without quarantining the family row or cascading `family.unknown` onto roadmaps, without falsely flagging collapsed `\t`, `\n` or `U+FEFF`, and `CHO-080`'s delivery records in `docs/operations/replacing-google-sheets.md` that the live production cut-over runs only with zero `VISIBLE_TEXT` warnings in the source spreadsheet

## Decisions

- **D1** (owner, 2026-12-19, grilling R1 #1a/#2 and R2 #1b, with Opus): Apply one uniform stdlib-native validator (`wire.VISIBLE_TEXT`, mirrored in TypeScript) to **all four tenant lists** (`ListNameValue` for families and inherited by `STY-242` categories / `STY-243` organisations' `name`, `shortName` and `code`, plus `TagNameValue` for `POST /tags` and `scratch_payload.py` `newTags`), running after whitespace normalisation and length bounds (`422` error type `text_invisible_character`), keeping emojis — including the Welsh flag (`🏴󠁧󠁢󠁷󠁬󠁳󠁿`) and ZWJ emojis (`👩‍⚕️`) — allowed in list names, tags and non-list fields. Initially settled as `Cc` + invisible-only (`Cc`/`Cf`/`Z*`), then tightened in D6 after Round 1 review showed non-emoji `Cf` can be refused natively without losing any emoji. _(Organisations' field names updated to bilingual `shortName` and optional bilingual `abbreviation` in D7 / `STY-272`.)_
- **D2** (owner, 2026-12-19, grilling R1 #2 and R2 #1b, confirmed URL-slug safety): Keep `PATCH` `base` fields free of `VISIBLE_TEXT` (`LocalisedTextValue`, trimmed only per `CHO-077` D2, including nullable `nameCy.base` in `STY-242`) and leave non-list text (`LocalisedTextRequest` / `REQUEST_TEXT`) untouched. Confirmed every public-site and database URL slug, anchor and query parameter (`tenants.slug`, `roadmaps.slug`, `categories.key`, public-site `?org=…` via `organisationId`) is strictly ASCII `[a-z0-9]` (plus `-` for slugs/keys); `STY-243`'s organisation `code` stays trimmed and subject to `DEF-065` / `STY-243` Q4, so whether emoji-only codes are refused depends on how `DEF-065` and `STY-243` Q4 settle (Q4's recommended answer refuses them). _(Superseded for organisations by D7 / `DEF-065`.)_
- **D3** (owner, 2026-12-19, grilling R1 #3b, with Opus): Enforce at the API wire layer and in editor forms (both API and Google Sheets modes), plus emit non-blocking `findings.warn(...)` in `roadmaps-import-sheets` across the `Families` tab, derived index family cells and item tags (evaluated on `trim(collapse_white_space(value))`). Add **no PostgreSQL `CHECK` migration**: while `Cc` alone is a closed range PostgreSQL ARE could match, the full `Cf`/subdivision-flag rule is not native in PostgreSQL ARE and D3's warn-only import path itself precludes a hard DB `CHECK` (so `roadmaps-import-sheets` and seed writes bypass the wire validator and any warned spreadsheet row is still written unless cleaned first). Leave read-only API routes, Sheets read parsers and the public site's snapshot schema unchanged.
- **D4** (owner, 2026-12-19, grilling R1 #2): Because the service is not yet live, pre-existing stored data and legacy compatibility (such as pre-existing stored scratches answering `409 scratch.unreadable` on an invalid `newTags` entry, or `POST /tags` refusing an invalid name before matching) are not blockers and no backfill is required. At production cut-over, any `VISIBLE_TEXT` warning reported by `roadmaps-import-sheets` (especially on an imported tag, since tags have no rename route yet and tags picked from `tagsInUse` travel by name through `newTags` / `POST /tags`) must be resolved in the spreadsheet before the live import.
- **D5** (agent, 2026-12-19, grilling R1–R2, following `CHO-077` D2 and `STY-155` S2): Keep untouched stored family names unblocked on colour-only edits by sharing `changedFamilyFields`'s untouched-name check across `useFamilyInputCheck`/`ChangeFamilyForm` and `ApiRoadmapRepository.changeFamily`; place editor tag validation in `EditForm` (`fieldError`, after `tagTooLong`, exempting `kept` tags already on the item — not `tagsInUse`, which still travel by name through `newTags`/`POST /tags`) with programming-error guards in `roadmap-scratch.ts` and `api-roadmap-scratch-repository.ts`; keep bounded ASCII-escaped `context` on S3 importer warnings (`report.py` keeps it off stdout/stderr); hold API/editor parity with a shared cross-language vector fixture.
- **D6** (owner, 2026-12-19, Round 1 review follow-up #1a, adopting Opus & Fable P2/P3): Refine D1's `VISIBLE_TEXT` rule to refuse all remaining `Cc`, all remaining `Cf` except `U+200D` (ZWJ) strictly between two non-`C`/non-`Z` code points and the three RGI UK subdivision flags (`🏴󠁧󠁢󠁷󠁬󠁳󠁿`, `🏴󠁧󠁢󠁳󠁣󠁴󠁿`, `🏴󠁧󠁢󠁥󠁮󠁧󠁿`), and any value lacking at least one `L`, `N`, `P` or `S` code point. Closes bidi overrides (`U+202A`–`U+202E`, `U+2066`–`U+2069`), `U+200B`/`U+00AD` look-alikes, hidden `U+E0020`–`U+E007E` tag payloads and `Mn`/`Cn`/`Co`-only blank names natively on Python 3.15 and ES2023 TypeScript while keeping every RGI emoji allowed.
- **D7** (owner, 2026-12-20 & 2026-12-21, `DEF-065` grilling D1–D3): Updates D1–D2's forward reference to `STY-243`: [DEF-065](../../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) adds immutable ASCII `organisations.key` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, `<= 64`, replacing `organisationId()` for `?org=…`), and [STY-272](../../EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md) (split from it, 2026-12-24) renames `code` to optional bilingual `abbreviation` (`{ en, cy } | null`) and promotes `shortName` to bilingual (`{ en, cy }`), closing `STY-243` Q4 as moot. On `STY-243` writes, `wire.VISIBLE_TEXT` applies to `name.{en,cy}`, `shortName.{en,cy}` and `abbreviation.{en,cy}` (each `PATCH` `base` remains trimmed-only without `VISIBLE_TEXT`).
- **D8** (owner, 2026-12-21, `STY-243` grilling R1 #2a & R2 #1a, with Opus): Refines S1 and D2's forward references to `STY-242` and `STY-243` — (1) `organisation.abbreviation.{en,cy}` on `POST` and changed `PATCH` `.value` halves runs `COLLAPSED_TEXT` (`STORED_TEXT` → `COLLAPSED_TEXT` → `Field(1..32)` → `VISIBLE_TEXT`), closing multi-space/NBSP visual-duplicate collisions and embedded `U+2028`/`U+2029` line breaks so every single-line field across all four tenant lists runs one uniform normalisation pipeline; (2) per `STY-242` D9 / `STY-243` D9–D10, S1's `"family nameCy"` and D2's `"nullable nameCy.base"` references read paired `name.{base,value}.{en,cy}` (and `shortName`/`abbreviation` on `PATCH /organisations`), with `PATCH` `.base` halves and any untouched `.value` half equal to `.base` (compared trimmed-only) staying free of `COLLAPSED_TEXT` and `VISIBLE_TEXT` so single-language edits never fail on legacy stored text in the other language (D5). Changes: S1, D2 (forward references to `STY-242`/`STY-243`).

## Out of scope

- Backfilling stored names or adding PostgreSQL `CHECK` constraints (D3, D4).
- Non-list text (`LocalisedTextRequest`, `REQUEST_TEXT` on roadmaps, items and change-set notes; D2).
- Residual accepted edge cases under D6's stdlib-native rule: a bare `U+200D` (ZWJ) placed strictly between two non-`C`/non-`Z` characters (e.g. `"a\u200db"`), embedded invisible `Mn` (`U+034F` CGJ, variation selectors `U+FE00`–`U+FE0F` / `U+E0100`–`U+E01EF`, `U+180B`–`U+180F`, `U+17B4`–`U+17B5`), `Cn` (`U+2065`, `U+FFFF`) and `Co` (`U+E000`) characters inside a visible name (Python stdlib lacks `Default_Ignorable_Code_Point`), non-`Cc`/`Cf` blank lookalikes in `L`/`S` (`U+3164`/`U+115F` Hangul fillers, `U+2800` Braille Pattern Blank), and any future non-UK RGI subdivision flag if Unicode adds one — accepted to avoid a third-party Python `emoji` dependency and an ES2024 target bump.
- NFC/NFD composed-vs-decomposed accent normalisation (would alter written bytes / public-site contract), and minor Unicode-table version lag in older user browsers (API stays authoritative).
- Collapsing stored family names inside `roadmaps-import-sheets` (pre-existing gap predating this chore; `CHO-080` collapses only for its warning check).

## Delivery

### Departures

- **S2, where the editor's rule lives** (agent): `isVisibleText` (`apps/editor/src/lib/text.ts`)
  is the twin of `is_visible_text` (`apps/api/src/roadmaps_api/text.py`), which
  `wire.VISIBLE_TEXT` and the importer share. `tagNameProblem` (`field-length.ts`) puts a
  tag's length before it, so `EditForm` judges its tags there and a Tags field no longer takes
  a `maxLength`.
- **S2, an untouched family name** (agent): `checkFamilyInput` takes the family being changed,
  as read, in place of its ID. A name typed as it holds it is never judged, though it is still
  compared with other families' names.
- **S2, length** (agent, as `CHO-077`): `checkFamilyInput` holds no length bound, since the
  form's input caps a name, so the editor runs the vectors on a tag's name alone.
- **S2, the tag error names no tag** (agent): it says a tag added or renamed is at fault,
  not which, as `tagTooLong` does. Only a tag touched since the form opened can be.
- **CI** (agent): `fixtures/list-names/` runs the editor's and the API's jobs (ADR-007's
  CHO-080 amendment).
- **S3, one finding per cell** (agent, `RowFindings`): a `Labels` cell with several such tags
  is one warning, naming the first, so a cleaned sheet is validated again.

### Contract for dependents

- **A category or organisation write route** gets the rule with `wire.ListNameRequest` or
  `wire.ListNameValue`; any other field of a list takes `VISIBLE_TEXT` last, after
  `COLLAPSED_TEXT` and its `Field` bound. A `base` never takes it (D2).
- **A list form in the editor** calls `isVisibleText` on the name as
  `collapseWhiteSpace` gives it, only on a half that was changed (D5).
- **What is written changes** (both modes): a new or changed family name, and an added or
  renamed tag, that breaks the rule is refused, as the root `README.md`'s _What the editor
  writes_ states. What the public site reads keeps its shape.
- **The rule's cases** are `fixtures/list-names/vectors.json`, which both sides test.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `apps/api/tests/test_list_names.py` (every vector, on a list's name); `test_family_request.py`, `test_tag_request.py` and `test_scratch_payload.py` (each field, the check order and a base kept as stored); `tests/integration/test_family_writes.py` (a `422` that echoes nothing)                                                                                                            |
| S2 ✅    | `apps/editor/src/domain/roadmap/list-names.test.ts` (every vector, on a tag's name); `family-changes.test.ts`, `families-page.test.tsx` and `api-roadmap-repository-lists.test.ts` (the error, and a colour-only change); `roadmap-detail-page-tags.test.tsx` (kept, added, renamed and offered tags); `roadmap-scratch.test.ts` and `api-roadmap-scratch-repository-save.test.ts` (the guards) |
| S3 ✅    | `apps/api/tests/sheets_import/test_validate.py` (_CHO-080 S3_); `docs/operations/replacing-google-sheets.md` (step 7)                                                                                                                                                                                                                                                                           |
