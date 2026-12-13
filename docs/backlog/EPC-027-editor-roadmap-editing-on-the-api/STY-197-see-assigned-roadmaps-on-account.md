# STY-197: See assigned roadmaps on Account

- **Status**: Proposed — Ready to implement independently of the Roadmap list changes.
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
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

Apply [STY-170 S9](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#acceptance-criteria)
to this delivery's states. Include `copywriter`, English and Welsh catalogue parity,
fallback language, light and dark themes, 1280px, 375px and 320px reflow, aria
snapshots, focus tours, axe and before/after screenshots. Check the Product Lead
and Admin/Viewer Account layouts.

## Decisions

- **D1** (owner, 2026-12-13, sizing split): take S6 and S7 verbatim from
  [STY-170](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#decisions) D23.
  Record S9 evidence for this delivery's Account states here. `STY-170` keeps the
  combined S9 checks. All other D-numbers refer to that record, including D2, D6,
  D9, D13–D16 and D21–D22. `STY-196` owns the shared roadmaps failure wording.
- **D2** (owner, 2026-12-13, amends S6 and `STY-170` D13): the inline `Manage leads`
  button has been removed from roadmap detail pages (`AssignedLeads`); managing a
  roadmap's leads is reached from the header's `More` menu (`Assigned leads`) instead.
  In S6, the recourse hint for 1 or more assigned roadmaps points Product Leads to
  opening a roadmap and choosing `Assigned leads` from its `More` menu (or asking an
  admin), while the 0-assigned recourse hint keeps its distinct wording without naming
  `More` or `Assigned leads`.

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
