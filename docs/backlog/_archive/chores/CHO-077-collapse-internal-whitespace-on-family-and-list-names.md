# CHO-077: Tenant list names collapse internal whitespace as tags do

- **Status**: Done — 2026-12-07; a family's new names are collapsed at `wire.ListNameRequest`
  and `wire.ListNameValue`, a rename's base stays trimmed only (D2), and the editor's
  `checkFamilyInput` collapses alike
- **Type**: Chore
- **Area**: API + Domain
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (preferred order — reuses the shared internal-whitespace collapsing validator introduced for tag names; sequenced after the parity editing and copy stories per D1)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — extract/share internal-whitespace collapse across `POST`/`PATCH /families`, editor `checkFamilyInput`, and `EPC-026` delivery notes
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-144` collapses runs of internal whitespace on `POST /tags` (matching the editor's existing `item-tags.ts` rule and preventing visually identical duplicates such as `"Clinical  Safety"` beside `"Clinical Safety"`). Today `POST /families`, `PATCH /families/{familyId}` and the editor's `checkFamilyInput` only trim leading and trailing whitespace (`wire.REQUEST_TEXT` and `name.trim()`). This chore aligns family writes (and documents the rule for future category and organisation write routes) onto the same single-space collapsing normalisation, leaving existing stored rows untouched until updated.

## Measurement

At commit `1af5178b`:

| Area                                                                                | Measurement                                                                                                                                               | Verdict                                             |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| API family wire models (`apps/api/src/roadmaps_api/routes/families.py`)             | `POST /families` (`LocalisedTextRequest`) and `PATCH /families/{familyId}` (`REQUEST_TEXT`) trim ends only (`text.trim`), no internal whitespace collapse | Align onto shared single-space collapsing validator |
| Editor family validation (`apps/editor/src/domain/roadmap/family-changes.ts`)       | `checkFamilyInput` (`:80`) and duplicate check (`:279`) call `name.trim()` without collapsing runs of internal whitespace                                 | Align onto single-space collapsing normalisation    |
| Editor tag normalisation (`apps/editor/src/features/roadmaps/editing/item-tags.ts`) | `clean` (`:43`) already runs `text.replace(/\s+/g, " ").trim()`                                                                                           | Reference rule shared with `STY-144`                |

## Acceptance criteria

### S1: `POST /families` and `PATCH /families/{familyId}` collapse runs of internal whitespace

**Given** an Admin calling `POST /api/v1/tenants/{tenantSlug}/families` or `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}` with a family name containing repeated internal whitespace (such as `"Single   Record"`, tabs or non-breaking spaces)
**When** the request is validated and processed
**Then**:

- For `POST /families`, the wire model trims ECMAScript whitespace at the ends and collapses runs of internal horizontal whitespace into a single ASCII space (`"Single   Record"` → `"Single Record"`) on `name.en` (and `name.cy` when non-null) before applying length checks, `request_hash` computation and SQL writes (matching `STY-144`'s normaliser)
- For `PATCH /families/{familyId}`, the wire model applies the same internal-whitespace collapse to `nameEn.value`, while leaving `nameEn.base` **trimmed only** (`wire.REQUEST_TEXT`, never collapsing internal spaces on `base`) so renaming any pre-existing family whose stored `name_en` contains repeated spaces (e.g. `"Single  Record"` → `"Community Record"` or `"Single Record"`) matches `FamilyChange.conflicts` without a false `409 family.conflict`
- A `POST /families` or `PATCH /families/{familyId}` whose collapsed new name matches an existing active or retired family's `lower(btrim(name_en))` is refused with `409 family.name_taken`
- Integration tests explicitly cover renaming a pre-existing family stored with repeated internal spaces (`"Single  Record"` → `"Community Record"` and `"Single  Record"` → `"Single Record"`)

### S2: Editor `checkFamilyInput` collapses internal whitespace consistently

**Given** a user typing or pasting a family name with repeated internal spaces in the Families form (API or Sheets mode)
**When** `checkFamilyInput` validates and normalises the input
**Then**:

- Runs of whitespace collapse to a single space after trimming (`"Single   Record"` → `"Single Record"`), matching the API and `item-tags.ts`
- Duplicate-name checks compare against collapsed names so `"Single  Record"` is flagged against `"Single Record"` before submission

### S3: Shared rule recorded for future list write routes

**Given** `docs/backlog/EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md`
**When** this chore is delivered
**Then**:

- The list-write delivery note states that all tenant list names (`families`, `categories`, `organisations`, `tags`) use the shared trim-and-collapse normaliser at the wire model so future category and organisation write routes inherit it automatically

## Decisions

- **D1** (owner, 2026-12-06, grilling R3 Q1): file this chore and sequence it after the parity editing and copy stories rather than bundling unrelated `families` churn into `STY-144`.
- **D2** (agent, 2026-12-06, Round 1 review): keep `PATCH /families/{familyId}`'s `nameEn.base` trimmed only (uncollapsed) so pre-existing rows containing repeated internal spaces can still be renamed cleanly without false `409 family.conflict`.

## Out of scope

- Backfilling or rewriting pre-existing database rows or snapshots, or changing `uq_families_tenant_id_name_en_key` (nothing is in production yet; any pre-existing row with repeated spaces stays as stored until renamed).
- Adding write routes for `categories` or `organisations` (reserved for post-parity `EPC-026` stories).

## Delivery

### Departures

- **S1, where the rule lives** (agent, path drift): the shared normaliser is a new wire
  model, `wire.ListNameRequest` (`{ en, cy }`) over `wire.ListNameValue`
  (`STORED_TEXT`, then `COLLAPSED_TEXT`, then the 1–300 code-point bound), rather than a
  change to `LocalisedTextRequest`, which a roadmap's title also takes and which stays
  trimmed only. `CreateFamilyRequest.name` takes it and `FamilyNameChange.value` takes
  `ListNameValue`; `FamilyNameChange.base` stays `LocalisedTextValue` (D2). The OpenAPI
  document and `@roadmaps/api-types` gain a `ListNameRequest` schema of the same shape and
  bounds as `LocalisedTextRequest`.
- **S2, the duplicate check** (agent): `checkFamilyInput`'s duplicate check already
  compared names by `nameKey`, which ignores every space and punctuation mark, so
  `"Single  Record"` was already flagged against `"Single Record"`; the chore adds tests
  that hold it, and changes only the name `checkFamilyInput` returns, now collapsed.
- **S2, a name left as read** (agent, review round 1): collapsing in `checkFamilyInput`
  made an untouched name stored with inner spaces read as a rename when only the colour
  changed, or nothing did. `changedFamilyFields` (`family-changes.ts`) now decides a
  change form's fields: a name typed as its base holds it, outer spaces aside, is not
  renamed, so a stored name stays as it is until it is renamed.
- **S2, length** (agent): `checkFamilyInput` holds no length bound (the family form's
  input caps a name at 300 characters), so the bound counted once collapsed is the API's
  alone, held by its wire-model tests.

### Contract for dependents

- **What is written changes** (both modes): a family's name, added or renamed, is now
  written with each inner run of white space one space, in the database (API mode) and in
  the spreadsheet's family list (Sheets mode, through `checkFamilyInput`), as the root
  `README.md`'s _What the editor writes_ states. Names stored before stay as they are
  until renamed: a change form sends a name only when `changedFamilyFields` finds it
  renamed.
- A category or organisation write route takes `wire.ListNameRequest` for a new name and
  `wire.ListNameValue` for a rename's value, with its `base` as `LocalisedTextValue` (D2).
- The API's `family.name_taken` still compares `lower(btrim(name_en))`, so a new
  `"Single Record"` beside a stored `"Single  Record"` is not refused by the API (no
  backfill, out of scope); the editor's `nameKey` refuses it before sending.
- Whether a list's name refuses control and format characters is
  [CHO-080](../../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md)'s
  question.
- `FakeRoadmapsApi` reads a family body as the API does (`readNewFamily`,
  `readFamilyChange` in `tests/fixtures/roadmaps-api/scratch-request.ts`): storable, then
  collapsed before the schema bounds it, a rename's base only trimmed; its idempotency
  check compares the normalised body, as the API's request hash does.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_family_request.py` (every case of collapse, bound once collapsed, a NUL among white space, a base kept uncollapsed and bounded as sent); `apps/api/tests/integration/test_family_writes.py` (`test_a_new_family_s_names_are_kept_and_hashed_collapsed`, `test_a_family_stored_with_inner_spaces_is_renamed_from_its_name_as_read`, `test_a_name_in_use_by_any_family_is_refused_and_nothing_is_kept[with inner white space]` and `[folded with a no-break space]`, `test_a_rename_to_a_name_in_use_is_refused_and_nothing_is_kept[with inner white space]`). Written first: 16 failed against the trim-only models.             |
| S2       | `apps/editor/src/domain/roadmap/family-changes.test.ts` (`collapses each run of white space in the name …`, `finds the name "Single  Record" taken`); `apps/editor/tests/fixtures/roadmaps-api/fake-roadmaps-api.test.ts` (`a family's name (routes/families.py)`). Written first: the three collapse cases and the three fake cases failed; the duplicate cases passed already (`nameKey`). A name left as read: `family-changes.test.ts` (`changedFamilyFields`) and `families-page.test.tsx` (`recolours a family stored with inner spaces without renaming it`), written first, both failing (the page test on a `name` sent beside the colour). |
| S3       | `docs/backlog/EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md` (_A tenant list's name is collapsed at its wire model_)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
