# STY-174: Purge spent and expired invitations after 90 days

- **Status**: Done — retention purge of spent and expired invitations
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-173 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

Operators can remove old invitations without deleting active invitations or breaking a
sign-in transaction.

## Scope

Use the shared purge runner for `roadmaps-purge-invitations`. Add the dedicated
definer and deletion privileges here. Test both issuer kinds, the strict 90-day
boundary from the earliest terminal timestamp, transaction references and replay after
purge.

## Acceptance criteria

### S4: Retention purge CLI removes spent and expired invitations after 90 days

**Given** invitations redeemed, revoked or expired more than 90 days ago
**When** the retention purge CLI runs
**Then** it purges them through the dedicated definer function while leaving recent and
active invitations untouched

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S4 verbatim from
  [STY-110](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2, D4 and D14 govern this scope.

## Delivery

### Departures

- **Column-scoped definer reads.** `STY-110` D14 lists table-wide `SELECT` on
  `invitations` for `roadmaps_auth_definer`. The purge reads only `id`, which
  `0019_invitation_redemption` already grants, and the three terminal timestamps, which
  `0018_invitation_lookup` already grants. So `0020_invitation_purge` adds only `DELETE`
  and its `TO roadmaps_auth_definer` delete policy (agent; `STY-172`'s departure carried
  forward).
- **Revocation no earlier than creation.** `roadmaps_app` may set `revoked_at`, which now
  starts the 90-day clock. `0020_invitation_purge` adds
  `ck_invitations_revoked_after_created` (`revoked_at IS NULL OR revoked_at >= created_at`),
  so a revocation brings a purge forward by no more than an invitation's lifetime. The
  API's revoke writes `now()`, which already holds it (agent, from security review).

### Contract for dependents

- **Scheduling (`STY-122`).** `roadmaps-purge-invitations` takes no arguments and reads
  only `ROADMAPS_PURGE_DATABASE_URL`, like the other purge CLIs. It exits `0` after one
  `purge.done` line with `table: "invitations"` and `deleted_count`, `1` on a refused
  setting or a failed purge (`purge.failed`), and `2` on any argument.
- **Referenced invitations.** An invitation a `sign_in_transactions` row still names,
  consumed or not, is skipped, never an error. `roadmaps-purge-transactions` deletes the
  transaction a day after it expires, and the next invitation purge then deletes the
  invitation. Schedule the two jobs in any order.
- **After a purge.** An invitation's `change_summaries` rows outlive it, holding no email
  (`STY-110` D2). Replaying its create or reissue with the same `Idempotency-Key` answers
  `404 request.not_found` (`STY-110` D11).

### Scenario evidence

| Scenario                    | Held by                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4 retention window         | `test_purge.py` (`test_purge_invitations_counts_from_the_first_terminal_event_and_skips_references`): a person-issued invitation redeemed 91 days ago that expired only 84 days ago, one revoked 91 days ago and a platform job's expired 91 days ago are purged. A pending one and one expired 89 days ago stay. No change summary is written.                                                                               |
| S4 strict boundary          | `test_purge.py` (`test_purge_keeps_invitations_spent_exactly_ninety_days_ago`): reading the purge transaction's own `now()` first, an invitation revoked exactly 90 days before it stays and one a microsecond older goes.                                                                                                                                                                                                    |
| S4 transaction references   | `test_purge.py` (`test_purge_invitations_counts_from_the_first_terminal_event_and_skips_references`): an invitation spent 98 days ago that a consumed sign-in transaction still names stays, and the purge succeeds around it.                                                                                                                                                                                                |
| S4 replay after purge (D11) | `test_invitations.py` (`test_a_replay_of_a_purged_invitation_is_not_found`): an invitation created through the API, aged past the window and removed by the purge answers its create replay with `404 request.not_found`.                                                                                                                                                                                                     |
| S4 CLI                      | `test_purge.py`: the CLI refuses arguments and unexpected `ROADMAPS_*` settings, logs only allow-listed fields, never the planted email or token, and its installed console script runs as `roadmaps_purge`.                                                                                                                                                                                                                  |
| S4 definer and grants       | `test_schema_and_privileges.py`: `purge_invitations()` is owned by `roadmaps_auth_definer` with a fixed `search_path`, callable by `roadmaps_purge` alone; the definer holds `DELETE` and its delete policy on `invitations`; the purge and platform logins hold no table or column grants and cannot read or delete invitations. A delete as the owner without a change set is still refused (`test_access_change_sets.py`). |
| S4 revocation date          | `test_access_change_sets.py` (`test_the_app_cannot_drop_a_revoker_kind_un_end_a_membership_or_edit_a_terminal_invitation`): as `roadmaps_app`, a revocation dated a microsecond before the invitation was created fails `ck_invitations_revoked_after_created`.                                                                                                                                                               |

`test_purge.py`'s CLI cases were written first and ran red: the console script was not
installed, then the module was absent. With the CLI wired, 5 tests failed on the missing
function and `DELETE` grant, and 6 passed. The migration's SQL took its tests after the
code. Each break below, made in a saved copy and restored from it, turned at least one of
the tests above red: `LEAST` as `GREATEST`; `<` as `<=`; 89 or 92 days for 90; dropping
`redeemed_at`, `revoked_at` or `expires_at` from `LEAST`; dropping the `NOT EXISTS` guard
or uncorrelating it from the invitation; dropping `SECURITY DEFINER` or the
`search_path`; and dropping the `DELETE` grant, the delete policy, the `roadmaps_purge`
`EXECUTE` grant, the hand-over to `roadmaps_auth_definer` or
`ck_invitations_revoked_after_created`. Dropping the explicit
`PUBLIC` revoke stayed green: `bootstrap.sql`'s default privileges already withhold
`EXECUTE` from `PUBLIC`. The revoke stays for parity with every other definer migration.
