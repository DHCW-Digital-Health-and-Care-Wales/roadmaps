# CHO-101: Tenant list writes guard against concurrent membership end and role change

- **Status**: Proposed — closes the stale-`TenantContext` race on `'lists'` write routes
  deferred from `STY-166` (D5)
- **Type**: Chore
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-166 (hard — reuses its `memberships` `FOR SHARE` helper)
- **Binding ADRs**: ADR-015 §STY-166 amendments, ADR-019 §Enforcement
- **Suggested model**: Sonnet — small reuse of `STY-166`'s `FOR SHARE` helper across two
  list write services plus concurrency proofs
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-166` guards every roadmap write path (`PUT /scratch`, `POST /save`,
`POST /save-and-publish`, `POST /publish`, `POST /unpublish`, `POST /roadmaps`) against a
concurrent membership removal or role change by locking the caller's active `memberships`
row `FOR SHARE` and verifying `role_id == TenantContext.role_id`. The three `'lists'`
write routes (`POST /families`, `PATCH /families/{familyId}`, `POST /tags`) still rely on
the frozen `TenantContext` resolved before `open_session()`. Reusing `STY-166`'s helper
after `ListsChangeSetRepository.open` closes the same stale-authorisation window on list
writes without creating any lock cycle (`tenant_scopes('lists')` is disjoint from
`tenant_scopes('access')`).

## Measurement

At commit `83759916`:

| Area                                             | Measurement                                                                 | Verdict                                                                         |
| ------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/services/families.py` | 2 write methods (`add_family`, `change_family`) open `'lists'` without lock | Add `STY-166`'s `memberships` `FOR SHARE` helper right after `change_sets.open` |
| `apps/api/src/roadmaps_api/services/tags.py`     | 1 write method (`match_or_add_tag`) opens `'lists'` without lock            | Add `STY-166`'s `memberships` `FOR SHARE` helper right after `change_sets.open` |

## Acceptance criteria

### S1: Concurrent membership removal or role change refuses in-flight list writes

**Given** a caller holding `lists:edit` (or `tags:edit`) calling `POST /families`,
`PATCH /families/{familyId}` or `POST /tags` concurrently with a Tenant Admin ending their
membership or changing their role
**When** the two transactions interleave on real PostgreSQL connections
**Then** either the list write finishes before the access change commits, or the list
write observes the ended membership (`404 request.not_found`) or changed `role_id`
(`403 authz.forbidden`) after `change_sets.open` and rolls back without writing a list
entry or `'lists'` change set

## Decisions

- **D1** (owner, 2026-12-10, `STY-166` grilling R1 #4a, with Opus): keep `'lists'` writes
  out of `STY-166` (they leave no orphan scratch or dormant assignment) and track the
  uniform `memberships` `FOR SHARE` guard here once `STY-166`'s helper exists.

## Out of scope

- Future category and organisation write routes (will call the same shared helper when
  introduced).
