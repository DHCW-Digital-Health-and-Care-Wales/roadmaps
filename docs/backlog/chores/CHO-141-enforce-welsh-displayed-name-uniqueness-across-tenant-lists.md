# CHO-141: Enforce Welsh displayed-name uniqueness across tenant lists

- **Status**: Needs grilling — raised during `DEF-065` grilling; scope across the four tenant lists and `409` error shape await owner answers (Q1–Q2)
- **Type**: Chore
- **Area**: API + Domain + Features/UI + i18n (en + cy) + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (Done)
- **Binding ADRs**: ADR-008, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows; ADR-017 §Errors
- **Delivered**: _(PR link in merge history)_

## Summary

All four tenant lists (`families`, `categories`, `organisations`, `tags`) currently enforce
case-and-space uniqueness on `name_en` alone (`lower(btrim(name_en))`), with no uniqueness
constraint on `name_cy`. Because Welsh pages fall back to English whenever `name_cy` is
unset (`coalesce(name_cy, name_en)`), two distinct entries in the same tenant can display
the exact same name on a Welsh screen — either through matching Welsh names or when one
entry's Welsh name equals another entry's English-only fallback — whereas English screens
refuse duplicates cleanly.

Raised during [DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
grilling after settling equal per-language displayed uniqueness (`en` and
`coalesce(cy, en)`) for organisation abbreviations. A single entry may freely hold the
same English and Welsh word or omit Welsh; the gap is only between **two different**
entries in the same tenant. Done adds the matching Welsh displayed-name unique index(es),
error mapping and editor handling once grilled.

## Measurement

At commit `263eb5cc2`:

| Area                                                                                                      | Measurement                                                                                                                                                                                                                                                                                  | Verdict                                                                       |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/models.py:761-777` (`_tenant_list_table_args`)                                 | All four lists share `uq_<table>_tenant_id_name_en_key` on `(tenant_id, lower(btrim(name_en)))`; zero unique index on `name_cy` or `coalesce(name_cy, name_en)`                                                                                                                              | Add `coalesce(name_cy, name_en)` unique index across settled tables (Q1)      |
| `apps/api/src/roadmaps_api/services/families.py`, `categories.py`, `organisations.py` & `routes/lists.py` | Only `uq_families_tenant_id_name_en_key` maps to `409 family.name_taken` (`params = {}`), `uq_categories_tenant_id_name_en_key` to `409 category.name_taken` and `uq_organisations_tenant_id_name_en_key` to `409 organisation.name_taken`; `unique_violations.Refusal` now carries `params` | Map Welsh name collisions cleanly to `409` per Q2                             |
| `apps/api/src/roadmaps_api/repositories/lists.py` (`tag_named`)                                           | `POST /tags` matches existing tags on `lower(btrim(name_en))` and currently stores `name_cy = NULL`                                                                                                                                                                                          | Keep `POST /tags` behaviour consistent with Q1 choice                         |
| `apps/api/tools/seed/lists.py` & `apps/api/src/roadmaps_api/sheets_import/lists.py`                       | Zero colliding Welsh displayed names among seeded families, categories, organisations or tags                                                                                                                                                                                                | Safe to add an upgrade-only index migration ahead of go-live with no backfill |

## Acceptance criteria

_Scenarios replace the open questions once Q1–Q2 are grilled._

## Open questions

- **Q1**: Which tenant lists should enforce Welsh displayed-name uniqueness
  (`UNIQUE (tenant_id, lower(btrim(coalesce(name_cy, name_en))))` across active and
  retired rows, matching `DEF-065` D2 — allowing a single entry to hold the same English
  and Welsh word or omit Welsh, while preventing two different entries from displaying the
  same name on a Welsh screen)?
  - (a) All four tenant lists (`families`, `categories`, `organisations`, `tags`) via
    `_tenant_list_table_args` (recommended) — one uniform rule across every tenant list,
    preventing ambiguous Welsh dropdowns, filters and tag chips once Welsh names can be
    edited (`STY-242`, `STY-243`, `STY-274`, `IDA-005`).
  - (b) Only the three Admin-curated reference lists (`families`, `categories`,
    `organisations`), leaving `tags` English-matched only — avoids touching `POST /tags`
    while tags are English-only, at the cost of a split rule if Welsh tags are added later.
  - (c) Keep English-only name uniqueness (Won't do) — rely on Tenant Admins to avoid
    Welsh duplicates by eye.
- **Q2**: When a write violates the Welsh displayed-name index, how should the `409`
  response identify it?
  - (a) Reuse each list's existing `*.name_taken` code with
    `params: { language: "en" | "cy" }` (matching `DEF-065` / `STY-243`'s
    `organisation.abbreviation_taken`) (recommended) — keeps the `ErrorCode` catalogue
    compact while letting editor forms highlight the exact offending language input.
  - (b) Reuse each list's existing `*.name_taken` code with `params = {}` — smallest wire
    change, at the cost of not identifying whether English or Welsh collided.

## Decisions

## Out of scope

- Organisation abbreviation uniqueness ([STY-272](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md)).
- NFC/NFD composed-vs-decomposed accent normalisation and collation-independent `lower()`
  on non-ASCII names (separate repo-wide text-normalisation concern).
