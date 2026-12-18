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

None. Pre-production idempotency hash shape on `POST …/save` and
`POST …/save-and-publish` now includes normalised `"note"` (`None` when omitted
or `null`) per `STY-185` D4 and D6; no live data exists.

### Contract for dependents

- **Shared note wire type (`STY-185`, `STY-187`).**
  `apps/api/src/roadmaps_api/wire.py` exports `ChangeSetNote = Annotated[str, REQUEST_TEXT, Field(min_length=1, max_length=NOTE_MAX_LENGTH)]`
  (ECMAScript trim, 1..1000 code points, refusing NUL and unpaired surrogates with
  `422`). `SaveRoadmapRequest` and `SaveAndPublishRoadmapRequest` both expose
  `note: ChangeSetNote | None = None` (`note?: string | null` in
  `@roadmaps/api-types`, keeping existing `ApiRoadmapRepository` callers valid
  until `STY-187` sends notes). Standalone `POST …/publish` and
  `POST …/unpublish` stay bodyless until `STY-185`.
- **Shared `note` pass-through (`STY-185`).**
  `apps/api/src/roadmaps_api/services/edit_rights.py:open_editable_change`
  accepts keyword-only `note: str | None = None` and forwards it to
  `RoadmapChangeSetRepository.open` (`ChangeSetRepository.open` and
  `open_roadmap_change_set` already persisted `p_note`, requiring zero DB
  migration).
- **Save/publish note ownership and replay (`STY-185`, `STY-187`, `STY-192`).**
  `RoadmapSaveService.save_roadmap` accepts keyword-only `note: str | None = None`,
  hashes it into `_request_hash` across all three `PublishMode`s (`NONE`,
  `IF_PUBLISHED`, `ALWAYS`), stores it on `'save'` when `'save'` commits (keeping
  any paired `'publish'` in the same `batch_ref` at `note=None`), stores it on
  `'publish'` when `'save'` converges and only `'publish'` commits (writing no
  empty `'save'` change set or snapshot), and writes no change set (dropping
  `note` and not persisting `Idempotency-Key`) on a full convergent no-op.
- **Redaction and non-leakage (`ADR-015` _STY-224 amendments_, `EPC-026`, `EPC-028`).**
  `ADR-015` and `docs/analysis/identity-threat-model.md` (`TM-22`, `TM-28`,
  `TM-44`, `TM-55`) record `change_sets.note` across every change-set kind as in
  `content:redact` (`roadmaps_redaction_definer`) scope (with append-only
  `request_hash` handled alongside other hashed user-typed inputs) and prohibit
  `note` from entering structured logs or error `params`.

### Scenario evidence

| Scenario                                                                                     | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3 wire validation (`ChangeSetNote` on both Save requests)                                   | `apps/api/tests/test_save_roadmap_request.py` (omitted/`null` -> `None`, ECMAScript trim, 1 and 1000 code points including astral, inner newlines, blank-only/`>1000`/NUL/unpaired surrogates/non-strings -> `ValidationError`).                                                                                                                                                                                                                                                                                                                                                                                                  |
| S3, D1, D2 `note` pass-through, D6 ownership across all `PublishMode`s, convergence & replay | `apps/api/tests/integration/test_edit_rights.py` (`test_open_editable_change_forwards_optional_note`); `apps/api/tests/integration/test_roadmap_save.py` (`test_a_save_stores_note_and_hashes_it_into_idempotency`, `test_a_converged_save_with_a_note_keeps_no_change_set_and_drops_the_note`); `apps/api/tests/integration/test_save_and_publish.py` (`test_a_committing_save_stores_note_on_save_and_leaves_paired_publish_note_none`, `test_publish_only_convergence_stores_note_on_publish_with_no_empty_save`, `test_full_convergent_noop_with_note_keeps_no_change_set_and_judges_key_afresh`).                            |
| S3, D1, D2 `GET …/snapshots` visibility, HTTP 422/409 non-reflection, log hygiene            | `apps/api/tests/integration/test_roadmap_save_api.py` (`test_save_routes_trim_note_show_it_in_snapshots_and_hash_it_for_replay`, `test_omitted_and_null_notes_store_none_and_hash_identically`, `test_publish_only_convergence_keeps_note_on_publish_without_creating_snapshot`, `test_full_convergent_noop_with_note_creates_no_snapshot_or_change_set`, `test_invalid_note_answers_422_without_echoing_or_logging_note`, `test_note_never_leaks_into_conflict_errors_or_logs`).                                                                                                                                                 |
| D1 (`STY-185` S4) `FOR SHARE` access-change races, authz matrix, OpenAPI & editor contract   | `apps/api/tests/integration/test_access_change_races.py` (`test_a_roadmap_change_queued_behind_an_access_change_is_refused_writing_nothing`, `test_a_save_replay_with_note_queued_behind_an_access_change_is_refused`); `apps/api/tests/integration/test_authorisation.py`; `test_wire_contract.py`; `test_openapi.py`; `test_export_openapi.py`; `pnpm api:openapi:check`; `pnpm api-types:check`; `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:build`, and focused Vitest (`api-roadmap-repository.test.ts`, `api-roadmap-repository-publish.test.ts`, `api-mode.test.tsx`); full-stack Playwright E2E left to CI. |

Test-first: delivered in three red-green slices before production edits. Slice 1
(`test_save_roadmap_request.py`) failed collection with `ImportError` for
`wire.ChangeSetNote`, then passed green. Slice 2 (`test_edit_rights.py`,
`test_roadmap_save.py`, `test_save_and_publish.py`, `test_access_change_races.py`)
failed 21/21 new tests with `TypeError` for unexpected keyword argument `note`,
then passed 21/21 green. Slice 3 (`test_roadmap_save_api.py`) failed 11/19 new
route-to-service tests before forwarding `body.note` in `routes/roadmaps.py`,
then passed 39/39 green.
