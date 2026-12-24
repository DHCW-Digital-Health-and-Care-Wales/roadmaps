# CHO-101: Tenant list writes guard against concurrent membership end and role change

- **Status**: Done
- **Type**: Chore
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-175 (hard — reuses its `memberships` `FOR SHARE` helper)
- **Binding ADRs**: ADR-015 §STY-166 amendments, ADR-019 §Enforcement
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-175` adds a `role_id`-checked `memberships` `FOR SHARE` guard across all six roadmap
write paths (`PUT /scratch`, `POST /save`, `POST /save-and-publish`, `POST /publish`,
`POST /unpublish`, `POST /roadmaps`). For consistency across every tenant write route,
reuse `STY-175`'s helper right after `ListsChangeSetRepository.open` in the three `'lists'`
write paths (`POST /families`, `PATCH /families/{familyId}`, `POST /tags`), which touch
neither scratches nor assignments and lock `tenant_scopes('lists')` (disjoint from
`tenant_scopes('access')`, so no lock cycle is introduced).

## Measurement

At commit `83759916`:

| Area                                             | Measurement                                                                 | Verdict                                                                         |
| ------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/services/families.py` | 2 write methods (`add_family`, `change_family`) open `'lists'` without lock | Add `STY-175`'s `memberships` `FOR SHARE` helper right after `change_sets.open` |
| `apps/api/src/roadmaps_api/services/tags.py`     | 1 write method (`match_or_add_tag`) opens `'lists'` without lock            | Add `STY-175`'s `memberships` `FOR SHARE` helper right after `change_sets.open` |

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
- **D2** (owner, 2026-12-12, sizing split): the helper moves with S3 to `STY-175`,
  so this chore waits for the write guards, not just the definer.
- **D3** (agent, 2026-12-23, `STY-259` D2): the shared helper, `hold_caller_membership`, now
  answers a disabled caller `404` too. These writes gain that check with it, and this chore
  proves it with a caller disabled while their write is queued.

## Out of scope

- Future category and organisation write routes (will call the same shared helper when
  introduced).

## Delivery

### Scenario evidence

| Scenario | Held by                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 ✅    | `apps/api/tests/integration/test_access_change_races.py`, _CHO-101_: each write queued behind a membership end or role change, and a membership end queued behind a new family |
| D3 ✅    | The same section: each write, retried, whose caller is disabled while it waits for the tenant's lists                                                                          |

### Contract for dependents

- **A further `'lists'` write** calls `hold_caller_membership(session, tenant)` right after
  `ListsChangeSetRepository.open`, before it answers a replay or reads a list entry, and
  joins `list_writes` in `test_access_change_races.py`.
- **A replay is refused too**: a retry whose caller is removed, disabled or moved to another
  role between its authorisation and the hold answers `404` or `403`, though its first write
  stands.
