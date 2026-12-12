# STY-180: See assigned leads and read-only status on Roadmap detail

- **Status**: Done — every member sees a roadmap's assigned leads apart from its public
  product lead, and a member who may not change it reads whom to ask
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-139 (hard), STY-177 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015 §People, access and
  permissions, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — assignment permissions and pending edits
- **Delivered**: _(PR link in merge history)_

## Summary

Members can tell who edits a roadmap and distinguish assigned leads from the public
product lead text. Viewers and unassigned leads see why the roadmap is read-only.

## Scope

Introduce the Roadmap-typed read port, adapter, shared assignments query and keys,
tenant-safe refresh and post-create invalidation, stale-data recovery, detail row,
More display and cue. Include the public label rename in both modes, glossary,
snapshots and read-only fixtures. No management controls. Cover the new states in
English and Welsh, including keyboard, axe, phone reflow and session expiry. Keep
FakeApi read-only.

## Acceptance criteria

### S1: Every member sees assigned leads on Roadmap detail, distinct from public "Product lead"

**Given** a signed-in member (Admin, assigned Product Lead, unassigned Product Lead or
Viewer) opening a roadmap in API mode
**When** the page loads
**Then** the roadmap displays its assigned leads (from `STY-167`'s assignments read)
clearly separated from the public free-text "Product lead" product detail
**And** for a Viewer or unassigned Product Lead (`!canEdit`), the quiet read-only cue
identifies who leads the roadmap (or notes that an Admin can assign a lead when none is
assigned) without showing disabled edit controls or "access denied"
**And** Google Sheets mode renders unchanged with no assignment UI

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

### S6: Distinguish assigned leads from public text (STY-168 S4 and D14)

**Given** the two lead labels on Roadmap detail
**When** a reader checks `docs/GLOSSARY.md`
**Then** _Assigned lead_ appears beside _Assignment_ and _Product Lead_, distinct from
the free-text public product lead.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-168](../../EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions). Its
  D3–D5, D7, D9 and D11–D13 govern this scope.
  S1's `STY-167` read is now `STY-177`. Deliver the glossary here; `STY-168` S4
  checks it again with the completed page.
- **D2** (agent, 2026-12-12, implementation): with no side panel until `STY-168`, More's
  `Assigned leads` shows the leads: choosing it moves focus to the `Assigned leads` line,
  letting a stuck header go so the line shows. `STY-168` points it at the panel. Awaits
  the owner's acceptance.

## Delivery

### Departures

- `STY-168` D9 asks for one re-read per answer of the roadmap list while the list says a
  roadmap is read-only and the assignments still name the reader. Re-reading the list
  gives a new answer, so that rule could loop. The page re-reads both once for each
  disagreement, shows the line as loading meanwhile, and names the leads without the
  reader if they still disagree. A Refresh re-reads both anyway.
- The assignments query takes no `useAssignmentKeys()` hook: `assignmentKeysFor(tenantSlug)`
  is the key, used as it is. The query is never run outside a tenant or in Sheets mode,
  where its scope has no repository (`skipToken`).
- In the editable line, the reader's own name is marked `(you)`, as the prototype's `3A1`
  shows.
- The assignments' roadmap is the domain's `roadmapLocation`, compared with
  `Roadmap.itemsLocation`; `ApiRoadmapAssignmentsRepository` maps the API's `roadmapId`
  to it.
- A failed read shows the alert above the line; an expired session shows the leads read
  before it and no alert, since the page's own alert offers to sign in again. While the
  leads are being read, the line is a loading skeleton. A member who may not change the
  roadmap reads the general `roadmaps.readOnly` line while no leads are held and none are
  being read: after a failed read, or a session that expired before the first.
- `FakeApi` lists Gareth as a second lead of the NHS Wales App beside Carys, so the
  read-only specs name a lead. Gareth is an existing persona.
- `apps/editor/AGENTS.md`'s key rule names `assignmentKeysFor()` beside
  `useRoadmapKeys()` and `useMembersKeys()`, so the rule stays true for this read.

### Contract for dependents

- `RoadmapAssignmentsRepository` (`apps/editor/src/domain/assignments/`) has
  `listAssignments` alone; `STY-168` adds `assignLead` and `unassignLead` to it and to
  `ApiRoadmapAssignmentsRepository`. `leadsForRoadmap(data, roadmap)` and
  `roadmapsForPerson(data, roadmaps, personId)` match by `roadmap.itemsLocation`, so
  features pass a `Roadmap`.
- `features/assignments/` holds `AssignmentsRepositoryProvider`,
  `useAssignmentsRepository(tenantSlug)`, `assignmentKeysFor(tenantSlug)` and
  `useRoadmapAssignments(tenantSlug)`, which returns the query and whether the scope has
  assignments. `STY-182` and `STY-169` read assignments through it without importing
  `features/roadmaps/`.
- `useRoadmapLeads(roadmap, listFetching)` (`features/roadmaps/hooks/`) gives the
  roadmap's leads and `canManageLeads`, which is false in Sheets mode and withholds
  management while the last answer's `assignableMembers` is `null`, even once the session
  has expired; meanwhile a live session is checked again. `STY-168` can open the panel
  from `RoadmapHeader`'s `assignedLeads`, which brings More even to a member who may
  neither change nor publish the roadmap, and add `Manage leads` to `AssignedLeads`.
  Its `useSessionCheck` repeats the session-check effect in
  `features/members/use-member-directory.ts`; `STY-168`'s panel, a third check, is the
  time to share one hook in `features/auth/`. `canManageLeads` can't tell an Admin
  demoted to Product Lead, since the API names assignable members to both, so the panel
  relies on a write's `403` and `refreshSession()` (D6) as well.
- `formatNameList(names, t, { max })` (`apps/editor/src/i18n/format-name-list.ts`)
  joins people's names from the catalogue's `common.nameList`, with Welsh "a" or "ac".
- `useAddRoadmap` binds `tenantSlug` in its `onMutate` scope. `STY-181` can bind it in
  `RoadmapWriteScope` the same way, and invalidate `assignmentKeysFor(tenantSlug)` on
  `forbidden`.
- `FakeApi` answers `GET …/roadmap-assignments` from the roadmaps it lists, and stays
  read-only.

### Scenario evidence

- **S1, domain and adapter.** `roadmap-assignments.test.ts` failed on the missing module
  before `leadsForRoadmap` and `roadmapsForPerson` existed. It covers matching by
  `itemsLocation` and not by slug. `api-roadmap-assignments-repository.test.ts` failed
  the same way. It covers the mapping, a `null` `assignableMembers` and the encoded
  tenant path. `composition.test.ts` holds one repository per tenant and none in Sheets
  mode or outside a tenant. `assignment-queries.test.ts` holds the key under the tenant's
  root, so a sign-out and the tenant's removal drop the assignments read.
- **S1, page.** `roadmap-detail-page-assigned-leads.test.tsx` covers the editable line,
  with the reader marked, `None` and three names with a count. It covers each of the
  four read-only cues and a name with markup shown as written. It also covers More's
  entry: offered to an Admin, to an assigned lead, and to an Admin the roadmap still
  reads as read-only to; not offered to an unassigned Product Lead or in Sheets mode;
  withheld by the drift guard, connected and expired, its session check retried after a
  failed read. It covers Refresh, the stale-data
  check, a failed read with Retry, an expired session, Welsh and Sheets mode. Each
  condition was broken in turn: the start-bound tenant, the reader's filtering, the
  drift guard (connected and expired) and its session check, the stale re-read, the
  Viewer's cue, `isAssignedLead`'s assignment, Refresh, the alert, the fallback line,
  the `(you)` mark, More for a read-only Admin and Sheets mode's lack of assignments.
  Each break turned a test red.
- **S1, add.** `use-add-roadmap.test.tsx` holds that an add re-reads the starting
  tenant's assignments though the tab moved, and none when nothing was added.
- **S1, real API.** `full-stack/roadmap-rights.spec.ts` shows the seed's Viewer `HUW`
  the Viewer's cue naming Lowri and Nia, and the zero-leads cue. Unassigned Product Lead
  `LOWRI` reads the zero-leads cue on a roadmap no one leads. Admin and assigned lead
  pages name their leads.
- **S5.** `api/accessibility.spec.ts` scans the editable line, the read-only cue and a
  failed read in light and dark. `api/read-only-roadmap.spec.ts` keeps the Welsh cue and
  Refresh whole at 375, 640, 768 and 1024px, at the top and stuck.
- **S6.** `docs/GLOSSARY.md` defines _Assigned lead_ beside _Assignment_ and _Product
  Lead_. The label rename passes the Sheets structure snapshots, the add and header specs,
  and the full-stack add and edit specs.
