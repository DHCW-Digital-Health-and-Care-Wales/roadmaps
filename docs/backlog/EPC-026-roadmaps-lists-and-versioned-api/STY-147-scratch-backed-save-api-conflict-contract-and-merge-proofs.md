# STY-147: Scratch-backed POST save API, conflict contract and merge proofs

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-143`, `STY-144` and `STY-146` land
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-143](STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md) (hard), [STY-144](STY-144-tenant-tags-match-or-create-api.md) (hard), [STY-146](STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md) (hard)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §History, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — transactional roadmap/item writes, `FOR SHARE` list locks, `409` conflict wire contract, OpenAPI and PostgreSQL merge proofs

## Summary

Adds `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save`, promoting the caller's server scratch into the roadmap's shared draft inside one idempotent `'roadmap'` change set. Under the roadmap lock, validates referenced active families, categories, tags and organisations (`FOR SHARE`), runs the three-way merge engine (`STY-145`/`STY-146`), refuses on `409` with structured field, order and removal conflicts or missing items without writing, or applies all updates, item inserts, removals and `1..n` position rewrites, signs off the `'save'` change set and v2 snapshot, and deletes the caller's scratch.

## Why this is a placeholder

Split from atomic save-and-publish (`STY-148`) so the core transactional save path, `409` conflict contract and overlapping/non-overlapping merge proofs land cleanly on their own (owner, 2026-12-05). Exact `409` conflict envelope shape and replay response will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` (`Idempotency-Key`, expected `scratchVersion`, guarded by `STY-137`'s edit-right check plus an explicit retired-roadmap refusal), evaluating exact `Idempotency-Key` replay before missing-scratch checks, reading exclusively from the caller's `roadmap_scratches` row (`ADR-015` Option 28), bounding details length before line-by-line canonicalisation (`fullmatch`), and refusing with `409` if `scratchVersion` no longer matches (`ADR-015` _Editing_, preventing a concurrent tab's `PUT` from silently displacing edits).
- Lock referenced active `families`, `categories`, `tags` and `organisations` rows `FOR SHARE`, run `STY-145`/`STY-146` merge, return `409` with structured field/order/removal conflicts and missing items on any conflict (writing nothing), or apply all working-table mutations (enforcing `0007`-style upfront cross- and same-tenant client `UUID7` collision checks before other domain checks with an indistinguishability proof and `TM-40` update, mapping collisions to `request.idempotency_conflict`, never writing `retired_at` or `published`, and rewriting contiguous `1..n` positions via single-statement `UPDATE … FROM (VALUES …)` under `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint), sign off `'save'` (v2 snapshot + change summaries) and delete the scratch.
- Regenerate OpenAPI and `@roadmaps/api-types`, map new `ErrorCode`s in the editor's API error table, add `POST /save` to `CALL_SPECS` and the authorisation matrix (including Viewer and unassigned Product Lead rows) and cross-tenant 404 sweep, and prove concurrent overlapping and non-overlapping saves against real PostgreSQL.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): separate `POST /save` (`STY-147`) from atomic `save-and-publish` and republish-if-published (`STY-148`) so each transactional backend story stays small and reviewable.
- **D2** (owner, 2026-12-05, `STY-135` grilling R1 Q2a & R2 Q1a, with Opus): no `public_id` generation (`ADR-015` _STY-135 to STY-138 amendments_); enforce contiguous `1..n` placement positions in the service and rely on `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint for single-statement rewrites.
- **D3** (owner, 2026-12-05, `STY-140`/`STY-141` grilling R1 Q2a, Q5a, with Opus): because `'publish'` and `'unpublish'` advance `roadmaps.revision`, `POST /save` merges against per-field/order/removal bases (`ADR-015` _EPC-026 amendments_) rather than treating a raw `roadmaps.revision` bump as a content conflict, and refuses retired roadmaps with `404` (`EPC-026` delivery notes); coordinate with `STY-148` D2 when grilling whether `POST /publish` gains a content-snapshot precondition once saves can advance a draft ahead of the active publication.
