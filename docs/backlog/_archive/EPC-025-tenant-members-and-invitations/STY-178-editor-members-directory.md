# STY-178: Open the tenant Members directory

- **Status**: Done — every member reads the tenant's directory, names and roles alone unless they may manage members, in English and Welsh
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-109 (hard), STY-112 (hard), STY-176 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — session boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Members can open the directory from the API-mode sidebar. Admins see management
details; other members see only names and roles.

## Scope

Introduce the route, navigation, tenant-scoped query key, members read port and
adapter, responsive directory, refresh and permission drift handling. Cover the Admin
and non-Admin layouts, read-only fixtures, folded rail and phone cards. No action
placeholders or Sheets changes. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S1: Non-admin members see a calm, read-only member list ✅

**Given** a signed-in Product Lead or Viewer in API mode
**When** they open the tenant's Members page
**Then** they see every member's display name and role(s) in alphabetical order, with no
email addresses, last sign-in times, pending invitations section or admin action buttons
(ADR-019 Option 9)

### S5: Accessible English and Welsh states (owner sizing split) ✅

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-113](../../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md#decisions). Its D6,
  D8–D10, D12, D15 and D18 govern this scope.

## Delivery

### Departures

- **Alphabetical order is the API's.** The page lists members in the order
  `GET …/members` answers them, which the API sorts by trimmed, case-folded display name
  (`apps/api/src/roadmaps_api/repositories/members.py`); the editor sorts nothing again
  (agent, routine).
- **Who sees management details.** Emails, the last sign-in and the disabled tag need
  a connected session that claims `members:manage` and an answer whose every member
  carries `management`; `MemberList` strips them once otherwise. The subtitle follows the
  session's claim alone, so it does not flicker while the members load. When the two
  disagree, in either direction, or the API refuses a read (`forbidden`, or `not-found`
  once the membership has ended), the page hides the details and checks the session
  again (D15), on every such answer, so a failed check is retried by the next read. A
  changed claim reads the members again; an expired session keeps names and roles on
  screen, hiding the details until the same person signs in again (agent, review).
- **Summary and "(you)" for every member.** The count by role and the signed-in person's
  "(you)" show to non-Admins too, as prototypes `1B1` and `1B7` draw them: they reveal
  only names and roles. The "No pending invitations" fold is left to `STY-179`, which
  reads invitations (agent).
- **Non-Admin subtitle.** "People in {organisation} and the roadmaps they lead." is
  `1B7`'s wording, kept as final copy as D12 keeps the Admin subtitle (agent,
  `copywriter`).
- **Empty list.** An empty answer shows "No members" with no table or cards. The API
  cannot answer it to a member, so it is held by a page test alone (agent).
- **Shared failure states.** The members' load, refresh and session-expiry states reuse
  the roadmaps' `RoadmapsErrorState`, `RefreshButton` and `useRoadmapsProblem`, with a
  `members` subject, rather than a second copy (agent).
- **Per-tenant adapters.** `composition.ts`'s private `perTenant` caches both the roadmap
  and the members adapter by tenant (agent, refactor).
- **Copy settled in delivery** (agent, `copywriter`): the Admin's disabled tag reads
  "Account disabled", a member never signed in "Not signed in yet", extra emails
  "+N more", and a member list in an unexpected format "The member list was in an
  unexpected format." Welsh is machine-assisted and listed in the PR's Copy section for
  the launch read (ADR-008).

### Contract for dependents

- **The port (`STY-179`, `STY-113`).** `MembersRepository.listMembers({ signal })`
  (`apps/editor/src/domain/members/`) resolves to `Member[]`: `personId`, `displayName`,
  role `{ id, name, systemKey }` and `management` (`emails`, `lastSignInAt` in epoch ms
  or `null`, `disabled`) or `null` to a member who may not manage members.
  `ApiMembersRepository` is its adapter; add the invitation, role and membership methods
  there. `composeApp`'s `membersRepositoryFor(tenantSlug)` gives one per tenant in API
  mode and `null` in Sheets mode or outside a tenant; `renderWithProviders` takes
  `membersRepositoryFor`.
- **Keys.** `tenantQueryKey(tenantSlug)` lives in `features/auth/auth-scoped-queries.ts`;
  `membersKeysFor(tenantSlug)` / `useMembersKeys(tenantSlug)` give `all` and `list()`
  beneath it, so a sign-out and a removed tenant drop them. Invalidate `all` after a
  member write.
- **The directory.** `useMemberDirectory(tenantSlug)` returns the members query and
  `manages`; `MemberList` renders the table at `md` and up and cards below it. Add the
  `Assigned roadmaps` and `Actions` columns there (D6).
- **Navigation.** `tenantLinks(tenantSlug).members` leads to `/$tenantSlug/members`;
  `RoadmapNavigation` shows it only when the links carry it.
- **Catalogue.** The `members.*` keys hold this story's copy; `LoadSubject` takes
  `members`.
- **E2E.** `FakeApi` answers `GET …/members` with `DHCW_MEMBERS` (two emails for Bethan,
  none and a disabled account for Huw), with `management` only when the signed-in
  membership holds `members:manage`; `BETHAN` signs in as DHCW's Admin.

### Scenario evidence

| Scenario                        | Held by                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1, names and roles alone       | `members-page.test.tsx` (`lists every member's name and role, in the API's order, with the signed-in person marked`; `shows no email, last sign-in or disabled account, even where the API answers them`; `lists them as cards on a phone, names and roles alone`); `api-members-repository.test.ts`; `apps/api/tests/integration/test_members.py` (the API's order by display name) |
| S1, management details drift    | `use-member-directory.test.tsx` (every case)                                                                                                                                                                                                                                                                                                                                         |
| S1, reached from the navigation | `api-mode.test.tsx` (`leads from the navigation, beneath the families, to the tenant's members`); `tests/e2e/api/members.spec.ts` (folded rail tooltip and focus; phone drawer)                                                                                                                                                                                                      |
| S5, loading, empty, failure     | `members-page.test.tsx` (`says the members are loading`; `says there are no members, with no table, when the API lists none`; `says the members couldn't be loaded, and loads them on Retry`; `keeps the members read before above a failed refresh`)                                                                                                                                |
| S5, session expiry              | `members-page.test.tsx` (`keeps the members on screen once the session expires, asking to sign in again`; `asks to sign in again when the session expires before the members are read`); `tests/e2e/api/accessibility.spec.ts` (expired session, both themes)                                                                                                                        |
| S5, Welsh, reflow and axe       | `members-page.test.tsx` (`speaks Welsh`); `role-counts.test.ts`; `tests/e2e/api/members.spec.ts` (1024px table and 375px cards in Welsh); `tests/e2e/api/accessibility.spec.ts` (Admin's members page, both themes)                                                                                                                                                                  |
