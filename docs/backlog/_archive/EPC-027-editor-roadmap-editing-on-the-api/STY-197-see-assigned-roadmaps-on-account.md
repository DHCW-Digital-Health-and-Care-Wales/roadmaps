# STY-197: See assigned roadmaps on Account

- **Status**: Done — Product Leads see the roadmaps assigned to them on Account, beside
  their role, in Design `2C`'s grid that every role now shares.
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-167 (hard), STY-168 (hard), STY-182 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — shares the Members links and reads the existing roadmap cache
- **Delivered**: _(PR link in merge history)_

## Summary

Product Leads can open their assigned roadmaps from Account and see whom to ask
about changing assignments. Everyone sees their profile and organisation together,
with sign-in methods and sessions below. The links are read-only.

## Scope

Deliver Design `2C` using `useRoadmaps()` and the membership's permissions and tenant
slug. Filter strictly by `canEdit`, including after access loss (D16). Share the capped
link list with Members, preserving its named toggles. Give initial failures their own
`LoadSubject` and allow `titleAs="div"` on `RoadmapsErrorState` (D21–D22).

## Acceptance criteria

### S6: Unified Design `2C` Account page with read-only assigned roadmaps for Product Leads (`D6`, `D9`, `D13`, `D14`, `D15`, `D22`)

**Given** a signed-in member opening `/account` in API mode
**When** the page renders with an active tenant membership
**Then** every role uses Design `2C`'s unified grid: full-width `Profile and organisation`
card over `Sign-in methods` beside `Sessions`
**And** for a Product Lead (`roadmaps:edit` without `roadmaps:edit-any`), `Assigned
roadmaps (n)` sits beside `Role` inside `Profile and organisation` (via a per-membership
component deriving links and permissions from `membership.tenantSlug`), listing editable
roadmaps (`canEdit: true`) in `titleOrder(language)` as plain underlined links without
colour swatches, `Not published` tags or `Unpublished changes` tags, capped at 3 with
`Show all N` / `Show fewer` via a `RoadmapLinkList` shared with `Members` (using
Account-specific accessible toggle names)
**And** with 1 or more assigned roadmaps the recourse hint explains opening a roadmap and
choosing `Manage leads` (or asking an admin), whereas with 0 assigned roadmaps the section
shows `"No roadmaps assigned to you yet"` and a distinct recourse hint asking an admin or
assigned lead (including adding one from the roadmap list only when `roadmaps:create` is
held, never mentioning `Manage leads`)
**And** for Admins and Viewers, the right-hand `Assigned roadmaps` column is omitted.

### S7: `AccountPage` loading, error, expired-session and zero-membership states (`D6`, `D9`, `D21`, `D22`)

**Given** a Product Lead opening `/account` in API mode
**When** `useRoadmaps()` is loading, fails initially, fails on background refetch, returns
`403`, or the session is expired / has zero memberships
**Then** an initial load shows a `Skeleton` plus screen-reader loading text inside `Assigned
roadmaps`
**And** an initial failure with nothing cached renders `RoadmapsErrorState`
(`variant="panel"`, `titleAs="div"`, titled `"Couldn't load the assigned roadmaps"` or a
copywriter-approved Account key per `D21`, with a Retry action when retryable and no
heading larger than `<h3>Assigned roadmaps</h3>`), a failed background refetch renders
`variant="alert"` above cached roadmaps, a `403` calls `useSessionCheck`, and
`unauthenticated` is filtered out
**And** an expired session continues rendering `AccountExpired`, and a zero-membership
account stays in `HeaderOnlyShell` with no assigned-roadmaps block.

## Tests

Check the shared empty-state wording against D13 in both languages.

Cover the shared link list and accessible toggle names in component tests. Exercise
membership links, role differences, access loss, hints and query/session states in
Account page tests. Check the existing Members behaviour after extraction.

Apply [STY-170 S9](../../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#acceptance-criteria)
to this delivery's states. Include `copywriter`, English and Welsh catalogue parity,
fallback language, light and dark themes, 1280px, 375px and 320px reflow, aria
snapshots, focus tours, axe and before/after screenshots. Check the Product Lead
and Admin/Viewer Account layouts.

## Decisions

- **D1** (owner, 2026-12-13, sizing split): take S6 and S7 verbatim from
  [STY-170](../../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#decisions) D23.
  Record S9 evidence for this delivery's Account states here. `STY-170` keeps the
  combined S9 checks. All other D-numbers refer to that record, including D2, D6,
  D9, D13–D16 and D21–D22. `STY-196` owns the shared roadmaps failure wording.
- **D24** (owner, 2026-12-13, amends S6): S6's 1-or-more recourse hint directs Product
  Leads to a roadmap's `More` menu (`Assigned leads`) rather than the removed `Manage
leads` button, and the 0-assigned hint still avoids naming that menu item; see
  [STY-170](../../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#decisions)
  D24 and
  [STY-168](STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions)
  D15.

## Starting point

Audited at `11ff330a`:

- `AlertTitle` (`apps/editor/src/components/ui/alert.tsx`) renders any heading element at
  `text-heading-m` and already accepts `as="div"` (`text-body-xs font-bold`), so adding
  `"div"` to `RoadmapsErrorState`'s `titleAs` avoids heading-scale customisation (`D22`).
- `useWorkspaceTenant()` falls back to `memberships[0]` on `/account` (outside
  `/$tenantSlug/`); building Account links from `membership.tenantSlug` (exporting
  `tenantLinks` from `workspace-links.ts` or adding a per-tenant helper) keeps
  `AccountPage` ready for `EPC-030` multi-tenant memberships while reading the already-mounted
  `useRoadmaps()` cache today.

## Out of scope

- Assignment writes (`STY-168`, `STY-169`), the Roadmap list (`STY-196`, `STY-170`),
  multi-tenant reads, organisation headings and tenant switching (`EPC-030`).

## Delivery

### Departures

- **S6's `>= 1` hint follows D24**, not the criterion's `Manage leads`: "To add a co-lead
  or unassign yourself, open a roadmap and choose Assigned leads from its More menu, or
  ask an admin." The `0` hint, "Ask an admin or an assigned lead to add you to a
  roadmap", adds ", or add one from the roadmap list." only with `roadmaps:create`, and
  names neither menu item (D13).
- **`MembershipRoadmaps` reads its membership's tenant** by providing
  `RoadmapScopeContext` with `membership.tenantSlug` around its `useRoadmaps()`, so the
  read, its keys and its repository are that tenant's, and links through
  `tenantLinks(membership.tenantSlug)` (now exported from `workspace-links.ts`). Today
  that is the workspace's own cached read; with `EPC-030` each membership reads its own.
  `Membership` on the Account page gates it on `useEditsAssignedOnly` (`roadmaps:edit`
  without `roadmaps:edit-any`, now shared with the roadmap list's view switch) and gives
  the profile a second column only then (D15).
- **Load subject `assignedRoadmaps`** (D21): its panel is
  `account.assignedRoadmaps.loadFailed` ("Couldn't load the assigned roadmaps", the
  members' wording) and its alert `roadmaps.refreshFailed`, as the analysis settles.
  The loading text reuses `roadmaps.loading` ("Loading roadmaps…") in a `status` under
  the section's heading.
- **`unauthenticated` needs no filter of its own** (S7): `useRoadmapsProblem` already
  drops a connected session's leftover 401, and an expired session renders
  `AccountExpired`, which holds no section; a separate filter was unreachable, so it was
  not kept.
- **`refusedRead` moved to `features/auth/use-session-check.ts`** beside
  `useSessionCheck`, from the members' directory hook, so Account and Members share it.
- **The link list's visible toggle text** moved from `members.assignedRoadmaps.showAll`
  and `showFewer` to `roadmaps.linkList.*`, beside the component; each page keeps its own
  accessible names (`members.assignedRoadmaps.showAllNamed`/`showFewerNamed`, and
  `account.assignedRoadmaps.showAllNamed`/`showFewerNamed`: "Show all 5 roadmaps
  assigned to you").
- **The section is a heading and its content**, with no group or region role of its
  own: `<h3>` `Assigned roadmaps (n)` at the size of the `Role` label, without a count
  until the read lands.
- **Sessions' buttons wrap** (`sm:flex-wrap`): Sessions is now half the page wide, and
  beside the widest navigation at 1024px its two buttons no longer fit on one row.
- **Account's aria snapshots are inline** in `tests/e2e/api/account.spec.ts`, as the
  roadmap list's are (`STY-196`).

### Contract for dependents

- `RoadmapLinkList` (`features/roadmaps/components/roadmap-link-list.tsx`) takes the
  roadmaps in the order shown, `linkTo` (a `WorkspaceLinks["roadmap"]`), a controlled
  `expanded` and `onToggle`, and `toggleNames` (`showAll`, `showFewer`); it caps at 3 and
  keeps `DEF-071`'s subtle toggle. `AssignedRoadmapsCell` renders it for a member's
  roadmaps.
- `MembershipRoadmaps` (`features/auth/components/membership-roadmaps.tsx`) takes the
  `membership` and an optional `className`; the caller decides who sees it.
- `RoadmapsErrorState` accepts `titleAs="div"`; `LoadSubject` adds `assignedRoadmaps`.
- `useEditsAssignedOnly(tenantSlug)` (`features/auth/use-tenant-permission.ts`) is the
  one test for a Product Lead's role, for the list's switch and Account alike.
- `renderInScope` (`apps/editor/src/test/render-with-providers.tsx`) renders a component
  alone in the providers, a router and a scope of its own.
- `tenantLinks(tenantSlug)` is exported for links into a tenant other than the
  workspace's.
- `STY-170`'s combined S9 checks can extend `tests/e2e/api/account.spec.ts`.
- The editor writes nothing new. The API contract, the data's format and what the public
  site reads are unchanged.

### Scenario evidence

- **S6, S7**: `account-page-assigned-roadmaps.test.tsx` (page) and
  `roadmap-link-list.test.tsx` (component) followed the code. Breaking each condition the
  change adds turned a test red: the `canEdit` filter (D16 included), title order, the
  tenant's links, the `roadmaps:create` hint, the `roadmaps:edit` and `roadmaps:edit-any`
  gates, the session check on a refused read, `titleAs="div"`, panel versus alert, the
  cap at three and the toggle's names (Members' too, in
  `members-page-roadmaps.test.tsx`), the loading `status`, and
  `useEditsAssignedOnly`'s `roadmaps:edit-any` (`use-tenant-permission.test.tsx`).
  `membership-roadmaps.test.tsx` renders a membership other than the workspace's: it
  failed with the section's own `RoadmapScopeContext` removed (D22).
- **S9 for these states**: `tests/e2e/api/account.spec.ts` holds the 1280px grid (the
  roadmaps beside the role, Sign-in methods beside Sessions under the full-width
  profile), Sessions' buttons inside their card at 1024px beside the widest navigation
  (red before they wrapped), 320px in Welsh with unspaced titles and no sideways scroll collapsed or shown
  all, the link focus on the links and the fill on the toggle, and aria snapshots of a
  Product Lead with five roadmaps, with none and an Admin.
  `tests/e2e/api/accessibility.spec.ts` runs axe in light and dark on the list shown all
  and on the failed first read. `members.spec.ts` (including `DEF-071`'s toggle) passed
  unchanged after the extraction.
