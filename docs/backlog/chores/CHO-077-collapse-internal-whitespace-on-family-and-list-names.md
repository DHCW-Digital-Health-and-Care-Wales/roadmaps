# CHO-077: Tenant list names collapse internal whitespace as tags do

- **Status**: Proposed — owner requested alignment across list write routes after grilling `STY-144` (2026-12-06)
- **Type**: Chore
- **Area**: API + Domain
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (preferred order — reuses the shared internal-whitespace collapsing validator introduced for tag names; sequenced after the parity editing and copy stories per D1)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — extract/share internal-whitespace collapse across `POST`/`PATCH /families`, editor `checkFamilyInput`, and `EPC-026` delivery notes
- **Delivered**: _(add on delivery)_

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
