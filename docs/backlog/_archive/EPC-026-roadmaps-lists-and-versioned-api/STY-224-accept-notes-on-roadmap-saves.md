# STY-224: Attach an optional note to a shared draft save

- **Status**: Done — `POST …/save` and `POST …/save-and-publish` accept optional bounded `note` with shared validation, pass-through, D6 ownership, idempotency hashing and `ADR-015` / threat-model redaction scope
- **Type**: Feature
- **Area**: API + Infrastructure + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-148 (hard, Done), STY-154 (hard, Done), STY-175 (hard, Done), STY-223 (hard, Done), STY-184 (preferred order, Done)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication, §STY-130 and STY-132 amendments, §STY-140 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — note ownership and replay across converging save and publication writes
- **Delivered**: _(PR link in merge history)_

## Summary

A caller can explain a save in version history without creating an
empty change set or duplicating the note on a paired publication. Apply the
same limit and retry rules to both Save routes. Standalone publication
requests stay unchanged until STY-185.

## Acceptance criteria

### S3: `POST …/save` and `POST …/save-and-publish` accept an optional bounded `note`

**Given** an authorised editor saving a scratch via `POST …/save` or
`POST …/save-and-publish`
**When** they send an optional `note` (trimmed via `wire.REQUEST_TEXT`, 1..1000 code
points, or `null`/omitted)
**Then** the API stores the trimmed `note` on the `'save'` change set (and hashes `note`
into the idempotency `request_hash`), rejects blank-only or over-length notes with `422`,
and `GET …/snapshots` returns that `note` on the resulting snapshot
**And** on a convergent no-op save that keeps no `'save'` change set, no empty change set
is written

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S3 verbatim from [STY-185](../../EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md).
  Apply D4 to both Save routes and D6 to every publish mode, including
  publish-only convergence. Prove note visibility via STY-223 and apply
  S4's access-race, contract and full-stack checks to these writes.
- **D2** (owner, 2026-12-16, sizing approval): deliver STY-185 D7 here,
  including ADR-015 and the threat model for notes of every change-set kind.
  Share validation and note pass-through with STY-185; keep notes out of
  logs and error parameters.

## Delivery

### Departures

None.

### Contract for dependents

- **Shared note wire type (`STY-185`, `STY-187`).**
  `apps/api/src/roadmaps_api/wire.py` exports `ChangeSetNote` (trimmed via
  `REQUEST_TEXT`, bounded by `models.NOTE_MAX_LENGTH`, refusing NUL and unpaired
  surrogates with `422`). `SaveRoadmapRequest` and `SaveAndPublishRoadmapRequest`
  both expose optional `note` (`note?: string | null` in `@roadmaps/api-types`,
  keeping existing `ApiRoadmapRepository` callers valid until `STY-187` sends
  notes). Standalone `POST …/publish` and `POST …/unpublish` stay bodyless until
  `STY-185` (which may also broaden `docs/GLOSSARY.md`'s **Save note** entry once
  publish/unpublish notes land).
- **Shared `note` pass-through (`STY-185`).**
  `apps/api/src/roadmaps_api/services/edit_rights.py:open_editable_change`
  accepts keyword-only `note: str | None = None` and forwards it to
  `RoadmapChangeSetRepository.open` (`ChangeSetRepository.open` and
  `open_roadmap_change_set` already persisted `p_note`, requiring zero DB
  migration).
- **Save/publish note ownership, hash shape and interim visibility (`STY-185`, `STY-187`, `STY-188`, `STY-192`).**
  `RoadmapSaveService.save_roadmap` accepts keyword-only `note: str | None = None`,
  hashes normalised `"note"` into `_request_hash` across every `PublishMode`
  (pre-production hash-shape change; no live data exists), and follows `ADR-015`
  _STY-224 amendments_ for ownership across committing saves, publish-only
  convergence and full no-ops. A `'publish'`-owned note from publish-only
  convergence stores no snapshot and is unread by any HTTP route until `STY-192`
  (still inside `content:redact` scope). `REQUEST_TEXT` admits bidirectional
  controls and zero-width characters like other free-text fields, so `STY-187` /
  `STY-188` / `STY-192` should render notes as plain text and consider direction
  isolation.
- **Redaction and non-leakage (`ADR-015` _STY-224 amendments_, `EPC-026`, `EPC-028`).**
  `ADR-015` and `docs/analysis/identity-threat-model.md` (`TM-22`, `TM-28`,
  `TM-44`, `TM-55`) record `change_sets.note` across every change-set kind as in
  `content:redact` (`roadmaps_redaction_definer`) scope (with append-only
  `request_hash` handled alongside other hashed user-typed inputs) and prohibit
  `note` from entering structured logs or error `params`.

### Scenario evidence

| Scenario                                                                                     | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3 wire validation (`ChangeSetNote` on both Save requests)                                   | `apps/api/tests/test_save_roadmap_request.py` (`test_both_save_requests_accept_and_normalise_optional_note`, `test_both_save_requests_refuse_invalid_note`).                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S3, D1, D2 `note` pass-through, D6 ownership across all `PublishMode`s, convergence & replay | `apps/api/tests/integration/test_edit_rights.py` (`test_open_editable_change_forwards_optional_note`); `apps/api/tests/integration/test_roadmap_save.py` (`test_a_save_stores_note_and_hashes_it_into_idempotency`, `test_a_converged_save_with_a_note_keeps_no_change_set_and_drops_the_note`); `apps/api/tests/integration/test_save_and_publish.py` (`test_a_committing_save_stores_note_on_save_and_leaves_paired_publish_note_none`, `test_publish_only_convergence_stores_note_on_publish_with_no_empty_save`, `test_full_convergent_noop_with_note_keeps_no_change_set_and_judges_key_afresh`).              |
| S3, D1, D2 `GET …/snapshots` visibility, HTTP 422/409/403/404 non-reflection, log hygiene    | `apps/api/tests/integration/test_roadmap_save_api.py` (`test_save_routes_trim_note_show_it_in_snapshots_and_hash_it_for_replay`, `test_omitted_and_null_notes_store_none_and_hash_identically`, `test_publish_only_convergence_keeps_note_on_publish_without_creating_snapshot`, `test_full_convergent_noop_with_note_creates_no_snapshot_or_change_set`, `test_invalid_note_answers_422_without_echoing_or_logging_note`, `test_note_never_leaks_into_conflict_errors_or_logs`, `test_a_caller_who_may_not_save_or_a_roadmap_not_there_is_refused`).                                                               |
| D1 (`STY-185` S4) `FOR SHARE` access-change races, authz matrix, OpenAPI & editor contract   | `apps/api/tests/integration/test_access_change_races.py` (`test_a_roadmap_change_queued_behind_an_access_change_is_refused_writing_nothing`, `test_a_save_replay_with_note_queued_behind_an_access_change_is_refused`); `apps/api/tests/integration/test_authorisation.py`; `apps/api/tests/test_wire_contract.py`; `apps/api/tests/test_openapi.py`; `apps/api/tests/test_export_openapi.py`; `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`; `api-roadmap-repository-publish.test.ts`; `apps/editor/src/app/api-mode.test.tsx`; `apps/editor/tests/e2e/full-stack/` (run on PR CI). |
