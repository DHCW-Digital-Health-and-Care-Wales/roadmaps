# STY-182: See assigned roadmaps in the Members directory

- **Status**: Done — every member sees who leads which roadmaps on the Members page,
  each linked to its page, with no false "no roadmaps" for an Admin or a Viewer
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-113 (hard), STY-168 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-019 §What members and
  assigned leads may do
- **Suggested model**: Sonnet — shared query state and role transitions
- **Delivered**: _(PR link in merge history)_

## Summary

Members can follow links from a Product Lead to their roadmaps, without misleading
warnings for Admins or Viewers.

## Scope

Add desktop and phone links, sorting, Show all after three, partial failures, bounded
stale-data refresh and assignment invalidation on role changes, removal and Refresh.
Include read fixtures and passive empty states. Defer the actionable zero-roadmap cue
until assignment is available. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S1: Every member sees who leads which roadmaps on the Members page

**Given** a signed-in member (Admin, Product Lead or Viewer) opening `/$tenantSlug/members`
in API mode
**When** the page loads
**Then** each eligible Product Lead displays their active assigned roadmaps (linked to
each roadmap's detail page), while Admins (who edit every roadmap without assignments) and
Viewers (who hold no edit right) are represented clearly without false "no roadmaps"
warnings
**And** non-admins see no assign/unassign controls

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-169](../../EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md#decisions). Its D2–D5, D8
  and D11–D12 govern this scope.

## Delivery

### Departures

- **Admin cells** (STY-169 D8): an Admin is known by `role.systemKey === "admin"` alone.
  The members read carries no permissions, and the API leaves Admins (who hold
  `roadmaps:edit-any`, not `roadmaps:edit`) out of `assignableMembers`, so the key is
  the only signal, and it lets an Admin's cell show while the reads load (D11).
- **The failure alert** (D11) reuses the Members page's list-load alert, renamed from
  `InvitationLoadError` to `ListLoadError` with a `title` prop (agent, routine). It shows
  whenever either read's latest attempt failed with anything but a 401, above whatever
  was read before; a cell keeps assignments read earlier and shows a dash only with none.
- **A dash is named for screen readers** (agent): "Not loaded" where a read failed, "No
  roadmaps" for a custom role leading none, as a bare dash reads as nothing.
- **A refused read checks the session** (agent): a `403` or `404` on the assignments or
  roadmaps read calls `useSessionCheck`, as the members read does (`STY-113` D15).
- **Refresh** shows as busy while the assignments or roadmaps are read too, since it
  reads them again (D11).
- **`useMemberWrite`** also reads the assignments again after a removal refused because
  the member had already gone, and after the person's own role change once the session
  check settles (agent), beside D11's role changes and removals.
- **FakeApi's Product Lead leading nothing** (D12) is opt-in: `addUnassignedLead()` adds
  Nia Williams to the members and to who may be assigned. Listing her by default would
  change `STY-168`'s "every product lead is already assigned" panel state (agent).
- **Phone cards** label the line "Roadmaps:", as Prototype 2's `1B1` phone frame does.

### Contract for dependents

- `useMemberRoadmaps(tenantSlug)` (`features/members/use-member-roadmaps.ts`) joins the
  tenant's assignments and roadmaps reads for the page: `of(member)` gives an
  `AssignedRoadmaps` cell (`features/members/assigned-roadmaps.ts`, pure:
  `assignedRoadmapsOf`, `namesUnlistedRoadmap`), `problem` a non-401 failure, and `retry`
  reads both again with `JOIN_READ`. While the page is open, it reads the roadmaps again
  at most once per assignments answer that names a roadmap they lack, the cells loading
  until that read settles. `STY-169` adds the actionable
  zero-roadmap cue on the `notLeading` cell for `assignments:manage` callers.
- `MemberList` takes `assignedRoadmaps` (`(member) => AssignedRoadmaps`); without it,
  there is no column or card line. Which members show all their roadmaps is a per-list
  `Set` of person IDs, reset with each tenant.
- `titleOrder(language)` and `textOrder(language)` (`features/roadmaps/title-order.ts`)
  hold one `Intl.Collator` per language; `groupRoadmaps` uses them, and `STY-169`'s
  checklist and confirmation lists should too.
- Catalogue keys: `members.columns.assignedRoadmaps` and `members.assignedRoadmaps.*`.
  Accessible names for E2E: `Show all {n} roadmaps for {name}` and `Show fewer roadmaps
for {name}`.
- `useMemberWrite` reads `assignmentKeysFor(tenantSlug)` again after role changes and
  removals, unless the write was let go.
- FakeApi read helpers: `addUnassignedLead()` and `moreRoadmaps(count)` (more roadmaps,
  each led by Carys Evans).
- The editor writes nothing new. The API contract, the data's format and what the
  public site reads are unchanged.

### Scenario evidence

The Vitest tests followed the code. Breaking each condition the change adds turned at
least one test red: 33 breaks in all, across the cell rules, the hook's loading,
failure, 401 filtering, self-heal bound and session check, the page's alert and Refresh,
`useMemberWrite`'s invalidations and let-go guard, the collator cache, and truncation,
its toggle and its accessible name.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/features/members/assigned-roadmaps.test.ts` (Admin, Viewer, Product Lead with none, custom role, `assignableMembers` first with the role-key fallback, raw count before links, loading, failure, self-heal, Welsh order)                                                                                                                |
| S1       | `apps/editor/src/features/members/pages/members-page-roadmaps.test.tsx` (Admin's five columns and non-Admin's three with no Manage; a Viewer's Product Leads; links by title to each roadmap's page; `Show all` / `Show fewer` names and focus; state across layouts, reset per tenant)                                                                  |
| S1       | `apps/editor/src/features/members/use-member-write.test.tsx` (assignments read again after role changes and removals, a read already under way cancelled first; not after an invitation is gone or the tenant is let go; after a self-demotion only once the session is checked)                                                                         |
| S1       | `apps/editor/src/features/members/use-member-roadmaps.test.tsx` (at most one roadmaps read per assignments answer, the cells loading until it settles) and `apps/editor/src/features/roadmaps/title-order.test.ts` (order by language, one collator per language)                                                                                        |
| S1       | `apps/editor/tests/e2e/full-stack/members.spec.ts` (a new Product Lead shows `Not leading any roadmaps yet`, then `Read-only` as a Viewer; Lowri Williams sees the two roadmaps she leads and follows the NHS Wales App to its page)                                                                                                                     |
| S5       | `members-page-roadmaps.test.tsx` (loading cells but an Admin's; failure alert with dashes and Try again; a roadmaps failure; a 401 ending the session and opening the reconnect dialog, with no failure alert; a refused read checking the session; Refresh; Welsh copy and `lang="en"` on an English title)                                             |
| S5       | `apps/editor/tests/e2e/api/accessibility.spec.ts` (light and dark axe scans of the Admin's five columns and a Product Lead's three, `Show all` open with focus on `Show fewer`) and `apps/editor/tests/e2e/api/members.spec.ts` (Welsh table at 1024px and Welsh cards at 375px, `Show all` open, a title of one long word wrapping, no sideways scroll) |
