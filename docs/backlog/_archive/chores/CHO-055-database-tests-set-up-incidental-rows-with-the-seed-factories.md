# CHO-055: Database tests set up incidental rows with the seed factories

- **Status**: Done
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — each fixture needs reading to tell setup from the SQL
  under test
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/351

## Summary

`apps/api/tests/integration/AGENTS.md` has a test set up the rows it does not itself
exercise with `apps/api/tools/seed/factories.py`. Four suites still insert such rows in
raw SQL — in fixtures, a shared helper and test bodies — and are the nearest examples for
a new database test. Done is each of those rows coming from a factory, or from an ORM row
where no factory fits, with a comment saying why wherever SQL stays.

## Measurement

_At commit `267df749`, lines in `apps/api/tests/integration/` matching
`INSERT INTO (?:public\.)?(tenants|tenant_scopes|people|identities|roles|role_permissions|memberships|invitations)\b`,
setup and SQL under test together (`create_tenant` writes `tenant_scopes` and
`create_person_with_identity` writes `identities`, so those rows convert with them):_

| Area                            | Measurement | Verdict                                                                                                                      |
| ------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `test_rls_isolation.py`         | 29 lines    | 19 are setup in `two_tenants` and 2 in a test body; keep the 8 in test bodies that exercise RLS write refusals               |
| `test_access_change_sets.py`    | 22 lines    | 11 are setup in `access_env`; judge the 11 in test bodies, keeping the SQL under test                                        |
| `test_schema_and_privileges.py` | 27 lines    | 5 are setup in `_seed_tenant_person_role`; judge the other 22, keeping the SQL whose refusal a test checks                   |
| `test_auth.py`                  | 4 lines     | 3 are identity setup in test bodies; keep the 1 disabled-trigger rogue permission row                                        |
| `test_seed.py`                  | 3 lines     | Keep, out of S1: each is a sentinel whose wiping or survival the test checks, written independently of the seeder under test |

The factories do not make every such row as it stands (an ended membership, a `google`
invitation, a second identity for an existing person).

## Acceptance criteria

### S1: Incidental setup comes from the factories

- **Given** the four suites' fixtures, helpers and test bodies (`test_rls_isolation.py`,
  `test_access_change_sets.py`, `test_schema_and_privileges.py`, `test_auth.py`)
- **When** they insert a row that the test it serves does not exercise
- **Then** a factory makes it, or an ORM row over `harness.admin_session()` where no
  factory fits, and any SQL that stays has a comment saying why
- **And** the suites' tests pass, each assertion unchanged

## Decisions

- **D1** (owner, 2026-11-28, delivery request): also "do a general sweep for places where
  raw SQL can be replaced with the factories/utility functions etc. Ideally the use of
  raw SQL would be minimal". The sweep converts the setup writes beside S1's suites:
  `test_authorisation.py`'s person helper and ended memberships, and `test_auth.py`'s
  mid-test state changes (an expired transaction, a disabled person, a revoked session).
  Reads of the state under test stay SQL.
- **D2** (owner, 2026-11-28, delivery request): the correctness lane adds a third
  reviewer, Gemini 4 Neon, beside Opus and Sol.

## Delivery

### Departures

- The factories gained what the Measurement says they lacked, rather than ORM rows in
  each suite: `create_identity` (a further identity for an existing person),
  `create_role` (one role with chosen permissions; `create_shipped_roles` now calls it),
  `MembershipInput.ended_at`, and `InvitationInput`'s provider, platform issuer and
  revoked or redeemed state (now keyword-only). The seeder's rows are unchanged.
- `apps/api/tests/seeding.py` is new: each helper calls one factory with test defaults
  (a fixed seed time, an identity's subject and email from the person's name, an
  invitation issued now for seven days), so a suite names only the values its
  assertions read. `apps/api/tests/integration/AGENTS.md` does not point at it yet: that
  pointer is a new rule, left to the retrospective.
- `platform_audit_log` rows, which no factory writes, are ORM rows (`PlatformAuditLog`).
- The fixtures' change sets are the factories' `'access_change'` kind, not the
  `'migration'` kind the raw SQL used; no assertion reads a seed change set's kind.
- `test_auth.py`'s unknown permission, which the Measurement kept, is an ORM row inside
  an access change set too (review): no trigger checks a permission's value, so the
  disabled triggers it was written under were never needed.

### Contract for dependents

- A database test sets up rows through `tests/seeding.py`, or the factories directly
  when it needs a value the helpers fix (a deterministic ID, a timestamp), inside
  `seeding.access_change_set` for access rows.
- Raw SQL stays where it is the subject: the statement whose refusal or acceptance a
  test asserts (privileges, row-level security, triggers, CHECK and unique
  constraints), and a `'lists'` change set (no routine opens one yet). Each such block in
  a fixture or setup step carries a comment saying why.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Raw inserts into the access tables in `apps/api/tests/integration/` fell from 85 lines to 39, one under the 40 the Measurement keeps (8 RLS write refusals in `test_rls_isolation.py`, 6 refusals in `test_access_change_sets.py`'s bodies, 22 CHECK and unique-index cases in `test_schema_and_privileges.py`, 3 sentinels in `test_seed.py`; `test_auth.py`'s unknown permission became an ORM row, and its test goes red, 200 for 403, without that row). `pnpm api:test`: 770 passed, 100% coverage; the only assertion line removed is the raw insert's own `RETURNING` guard in `test_auth.py`. The factories' new shapes are held by `test_seed.py`'s `test_factories_make_custom_roles_ended_memberships_extra_identities_and_invitation_states`, written after the factories and shown red by breaking each new field in turn (ended_at and its updated_at, provider, platform issuer kind, revoked_by_kind, redeemed_at, a role's permission and system key, an identity's issuer). |
