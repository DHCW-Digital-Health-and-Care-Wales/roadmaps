# STY-169: Assign roadmaps from Manage member

- **Status**: Done — Admins spot a Product Lead leading no roadmap, and assign and
  unassign their roadmaps from Manage member, with a role change in the same save
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-182 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-019 §What members and
  assigned leads may do
- **Suggested model**: Sonnet — shared query state and role transitions
- **Delivered**: _(PR link in merge history)_

## Summary

Admins can spot a new Product Lead who needs a roadmap, adjust their role and
assignments together and confirm any direct unassignment.

## Scope

Add the zero-roadmap action, grouped checklist, filter from eight roadmaps, bounded
scrolling, live role changes, counted warnings, self-demotion guard, intent-based
sequential saves and partial-failure recovery. Finish D12’s full-stack onboarding and
combined-save proofs and verify S3 across the completed page. Cover the new states in
English and Welsh, including keyboard, axe, phone reflow and session expiry. Keep
FakeApi read-only.

## Acceptance criteria

### S2: Tenant Admins assign and unassign roadmaps from the Members page

**Given** a signed-in Tenant Admin (`assignments:manage`) on `/$tenantSlug/members`
**When** they assign one or more active roadmaps to an eligible Product Lead (including a
newly joined Product Lead flagged as not leading any roadmaps yet) or unassign a roadmap
(with confirmation noting unsaved edits on that roadmap will be discarded)
**Then** the API updates assignments immediately, refreshes the shared assignments and
roadmaps caches, and announces the change accessibly
**And** the assigned Product Lead can open and edit that roadmap on their next load
(proved end-to-end in full-stack Playwright E2E)

### S3: Loading, empty, error, expired-session and Welsh states hold

**Given** loading, a Product Lead with zero assigned roadmaps, a tenant with zero active
roadmaps, API failure, expired session (`401`) and Welsh (`cy`) locale states on desktop
and phone
**When** rendered
**Then** every state renders cleanly with DHCW tokens, keyboard focus management, zero axe
violations and complete English/Welsh copy

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #2a, #4a, #6a and R2
  #3a with Opus): keep inviting and assigning separate (with a Prototype 2 cue for newly
  joined Product Leads not yet leading any roadmaps) and layer Members-page assignments on
  top of `STY-113` and `STY-168` so neither the Members page nor the assignments port is
  built twice.
- **D2** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../../analysis/members-and-assignments-ux-analysis.md)
  Journey 1 grilling; settles Q1 and Q2): keep `STY-169` as its own follow-on story after
  `STY-113` and `STY-168`, implementing **Design `1B`** (`1B1`–`1B7`) — plain roadmap
  links in the `Assigned roadmaps` column with no `Not published` tags, inline `"Show all
N"` truncation after 3 roadmaps (`1B3`), consistent `Manage` buttons opening the `512px`
  right-hand `Manage member` panel (`DialogContent position="right"`, bottom sheet on
  phone) with unified pinned `Save changes` / `Cancel` footer (running role `PATCH` first,
  then added/removed assignment writes), family-grouped checklist with `"Filter roadmaps"`
  and bounded scroll box at 30+ roadmaps (`1B4`), and hidden checklist with a quiet
  explanation + Admin-only dormant `Clear` for Viewers and Admins (`1B5`).
- **D3** (owner, 2026-12-10, Prototype 2 Journey 3 grilling R2 #1 & R3 #1a; amends D2):
  because role changes leaving `roadmaps:edit` now soft-end active assignments in the same
  `'access'` transaction (`ADR-019` Option 15 amendment, `STY-111` D3, `STY-167` D2), drop
  Admin-only dormant `Clear` from `1B1`/`1B5`. When changing an assigned Product Lead's
  role in `Manage member` (`1B2`), show a one-line inline note before `Save changes`
  stating their N active roadmap assignments will be removed straight away (and, for
  Viewer only, that any unpublished changes they have on roadmaps can no longer be
  published; promoting to Admin preserves unpublished changes via `roadmaps:edit-any`).
- **D4** (owner, 2026-12-11, `STY-113` grilling R1 #3, #5a & R2 #2a, with Opus): `STY-113`
  D12 keeps the final page subtitle and omits the `Assigned roadmaps` column (4 Admin / 2
  non-Admin columns) so `STY-169` inserts column 3 directly with no throwaway placeholder
  code, and `STY-113` D14 ships the generic permission-driven role-change warning that
  `STY-169` refines with exact active assignment counts per D3.
- **D5** (owner, 2026-12-11, `STY-168` grilling R1 #1a, #2a, #8a & R2 #2a, with Opus):
  `STY-169` builds directly on `STY-168` D5–D7's shared `RoadmapAssignmentsRepository`
  under `apps/editor/src/domain/assignments/` (passing `Roadmap` into `assignLead` /
  `unassignLead` and using `roadmapsForPerson(data, roadmaps, personId): Roadmap[]`,
  replayed once via
  `sendReplayingOnce` off `WriteHoldProvider`) and shared provider, pure
  `assignmentKeysFor(tenantSlug)` and hooks under `apps/editor/src/features/assignments/`,
  plus `STY-168` D12's read-only `GET …/roadmap-assignments` `FakeApi` stub and second
  seeded `cwm-aur` Product Lead (`cwm_aur_co_lead`).
- **D6** (owner, 2026-12-12, grilling R1 #1a, with Opus; narrows S2): **Direct-unassign
  confirmation in `Manage member`.** On `Save changes`, whenever direct unassignments
  (`removed.length > 0` while the selected role keeps `roadmaps:edit`) are included, open
  one centred destructive `AlertDialog` listing the unassigned roadmap(s) in localised
  title order (up to 3 + `"and N others"`), stating edit access ends straight away and any
  unpublished changes `"can no longer be published"` (matching `1B6`, `3B2` and `STY-168`
  D4, narrowing S2's draft `"will be discarded"` wording), adding a one-line last-lead note
  when unassigning leaves a roadmap with zero assigned leads (computed from cached
  `assignments`, matching `STY-168` D4), and returning focus to `Save changes` on Cancel.
  Assign-only saves run immediately; role changes leaving `roadmaps:edit` keep D3's inline
  warning with no extra modal (matching `STY-113` D14).
- **D7** (owner, 2026-12-12, grilling R1 #2a, with Opus): **Intent-toggle draft model,
  sequential fail-fast `Save changes`, partial-failure rebase and success announcement.**
  Model both role and checklist edits as explicit intent — a `roleDraft` (`string | null`,
  sent only when the Admin changed the picker in this panel session; if `member.role.id`
  changes server-side under an open panel, reset `roleDraft` and any hidden toggles with an
  inline notice so retries never silently re-promote a concurrently demoted member) and an
  intent-toggle map (`Map<roadmapId, boolean>`, displayed as `baseline` overlaid with
  explicit toggles) so background refreshes never turn an untouched concurrent co-lead
  addition into a silent `DELETE`. Execute `Save changes` **sequentially, fail-fast**,
  bound to starting `tenantSlug` and `useWriteStart()` (`letGo()` checked before each step
  and before settling): (1) role `PATCH` first if `roleDraft` changed (stopping immediately
  on failure/`"unconfirmed"`; `404` follows `STY-113` D15 — close panel, invalidate lists,
  show `"already gone"`; send **zero assignment writes** — neither `PUT` nor `DELETE` — if
  the new role lacks `roadmaps:edit`, since `STY-111` D3 soft-ends active assignments
  atomically); (2) assignment `PUT`s then `DELETE`s in localised title order via
  `RoadmapAssignmentsRepository.assignLead` / `unassignLead` (whose infrastructure adapter
  replays once under `Idempotency-Key` via `sendReplayingOnce`; accepted residual from
  `PUT`-first fail-fast: a failed `PUT` defers confirmed `DELETE`s in the same save until
  the Admin retries from the inline alert); (3) on first
  failure/`"unconfirmed"`/`"not-eligible"`/`"not-found"`, stop the loop, follow `STY-168`
  D6 (`401` → `ReconnectDialog`; `403` / `"not-found"` → `refreshSession()`, closing the
  panel if the caller lost access or target is gone), invalidate affected queries
  (`members`, `roadmap-assignments`, `roadmaps.list()`), and keep the panel open with an
  inline alert naming what saved vs what failed — fresh server data rebases `baseline` so
  clicking `Save changes` retries **only** remaining unapplied toggles; (4) on full
  success, invalidate `assignmentKeysFor(tenantSlug)` and
  `roadmapKeysFor(tenantSlug).list()` (plus `STY-113` D15's role-change invalidations when
  role changed), close the panel, and (while still in `tenantSlug` and `!letGo()`) show a
  tenant-keyed dismissible page-level `DismissibleNotice` (`variant="success"`,
  `role="status"`, matching `FamilyOutcomeNotice` / `3C4`) and return focus to that row's
  `Manage` button. Block all dismissal (`Escape`/`×`/`Cancel`/`Remove member`) while
  saving, and keep `Save changes` focusable while disabled (`focusableWhenDisabled`) when
  `!isDirty` or `busy`.
- **D8** (owner, 2026-12-12, grilling R1 #3a, with Opus): **`Assigned roadmaps` cell
  representation, cue gating, shared title collation and accessible truncation (`1B1`,
  `1B3`, `1B7`).** Determine row eligibility primarily from `GET …/roadmap-assignments`'s
  `assignableMembers` (`STY-167` D5, populated for `assignments:manage` and `roadmaps:edit`
  callers with no dependency on `GET …/roles`), falling back to `role.systemKey` only when
  `assignableMembers === null` (e.g. Viewers, matching `STY-113` D14): `Admin`
  (`roadmaps:edit-any` / `systemKey === "admin"`) → muted `"All roadmaps (Admin)"`;
  `Viewer` (`systemKey === "viewer"` and not assignable) → muted `"Read-only"` (unknown
  future custom role with 0 assignments → `"—"`). For eligible Product Leads, check the
  **raw** assignment count in `data.assignments` before deciding cue vs links (preventing
  a false 0-roadmaps cue if a newly added roadmap is not yet in cached `roadmaps`; render
  `<Skeleton>` only while D11's single bounded `roadmaps.list()` refetch is in flight,
  falling back cleanly to matched links or `"—"` once settled rather than claiming 0
  roadmaps): `≥1` roadmap → plain `<Link>`s built via `useWorkspaceLinks()`
  (`textLinkClasses` + `<ContentText>` for `ADR-008` Welsh marking), sorted by localised
  title through a shared cached-per-language `Intl.Collator(language, { numeric: true })`
  helper (shared with `groupRoadmaps`), truncated after 3 with an inline link-styled
  `<button type="button">` rendered **after** the links (`"Show all {{count}}"` / `"Show
fewer"`, unique accessible name `"Show all {{count}} roadmaps for {{name}}"` / `"Show
fewer roadmaps for {{name}}"` for WCAG 2.5.3 and `focus-indicator.spec.ts`, no redundant
  `aria-expanded`; local per-tenant `Set<string>` state); `0` roadmaps → `<Badge
variant="warning">Not leading any roadmaps yet</Badge>` + left accent border (`border-l-4
border-status-info-border`, `1B1`) **only** for `assignments:manage` callers when
  `roadmaps.length > 0`, and plain muted `"Not leading any roadmaps yet"` for non-Admins
  (`1B7`) or when `roadmaps.length === 0`.
- **D9** (owner, 2026-12-12, grilling R2 #4a, with Opus; amends D2's `30+` threshold):
  **Family-grouped checklist, `>= 8` filter/scroll threshold and empty states (`1B2`,
  `1B4`, `S3`).** Reuse `groupRoadmaps` / `namesFamilies` / `useGroupName` and
  `searchKey` / `narrowGroups` from `features/roadmaps/` (clarifying `STY-168` D5's import
  note applied to assignment hooks; `<ContentText>` already lives in `features/roadmaps/`)
  with `<fieldset>`/`<legend>` family groups and `<Checkbox size="sm">` (`STY-113` D17) +
  `<ContentText>` rows. Render a clean unboxed checklist for 1–7 active roadmaps (identical
  to `1B2`), and switch at **`>= 8` active roadmaps** (amending D2's `30+` threshold so
  typical 8–29 roadmap NHS Wales organisations are searchable and never push `Remove
member` off-screen) to `"Filter roadmaps"` + bordered bounded scroll box (`max-h-72
overflow-y-auto`) + `"{{count}} active roadmaps"` (and a polite `role="status"` `"Showing
{{shown}} of {{total}} roadmaps"` while filtering, replacing `1B4`'s static scroll-count
  hint with zero custom scroll-geometry code), `"No roadmaps match “{{query}}”"` + `"Clear
filter"` on 0 matches, and total selected count across hidden filtered items in `"Assigned
roadmaps ({{count}} selected)"` (hidden selections stay intact in the toggle map). Render
  a calm bordered empty state (`Empty`) when `roadmaps.length === 0`.
- **D10** (owner, 2026-12-12, grilling R1 #5a, with Opus): **Live role transitions,
  self-demotion guard, fresh read on open and fail-closed gating (`D3`, `STY-168`
  D9–D10).** Keep `Manage` gated on `members:manage` in v1 (avoiding an unreachable
  no-emails/no-roles panel layout) and gate the `Assigned roadmaps` checklist on
  `assignments:manage && assignableMembers !== null` (fail-closed: if the session claims
  `assignments:manage` while `assignableMembers === null` — bounded once per
  `assignments.dataUpdatedAt` — or `GET …/members` returns `management: null` per
  `STY-113` D15 covering Admin → Product Lead demotion, call `refreshSession()`, withhold
  the checklist and close the panel if no management rights remain). Drive checklist vs
  quiet Viewer/Admin note + D3 inline warning live from the **selected role's**
  `permissions` (if `GET …/roles` failed and no role picker renders per `STY-113` D16,
  derive current-role checklist visibility from `assignableMembers` so assignment editing
  still works). **Self-row demotion guard:** when `member.personId === currentPersonId`
  and the chosen role holds `roadmaps:edit` while dropping `assignments:manage` (e.g. an
  Admin demoting themselves to Product Lead; demoting to Viewer uses the Viewer note
  instead), hide the checklist (sending zero `PUT`s, which would `403` after `PATCH`
  removes `assignments:manage` per `STY-167` D10) and show a quiet note that another admin
  will need to assign their roadmaps. Otherwise, selecting a `roadmaps:edit` role reveals
  the checklist immediately (preserving in-progress toggles if switched away and back) so
  promote + assign completes in one save; selecting a role lacking `roadmaps:edit` hides
  the checklist and shows the quiet Viewer/Admin note plus D3's exact-count `Alert
variant="warning"` (using the raw `data.assignments` count) when `activeCount > 0`
  (falling back to `STY-113` D14's generic warning if assignments failed to load, and
  omitting the assignment-removal line when `activeCount === 0`). Trigger background
  `refetch(JOIN_READ)` of both `roadmap-assignments` and `members` when `Manage member`
  opens.
- **D11** (owner, 2026-12-12, grilling R1 #6a, with Opus): **Non-blocking cross-query
  loading, partial failure, staleness self-heal and `STY-113` hook coherence (`S3`).** Keep
  `MembersPage` reads non-blocking: while `roadmap-assignments` or `roadmaps` loads, render
  compact `<Skeleton>` in every cell not already known to be `roadmaps:edit-any` / `Admin`
  (and in `Manage member`'s checklist, disabling `Save changes` for assignable roles until
  loaded); on non-401 failure of either query, render a retryable inline `Alert
variant="destructive"` above the table (and inside `Manage member`'s checklist section,
  still allowing role changes with `STY-113` D14's generic warning and `Remove member`) and
  `"—"` in non-Admin/non-Viewer cells (never falsely showing `"Not leading any roadmaps
yet"`). Trigger one bounded `roadmaps.list()` invalidation (per `assignments.dataUpdatedAt`)
  if `data.assignments` references a `roadmapId` absent from cached `roadmaps`. Update
  `STY-113`'s `useMemberWrite` role changes and removals (when `!letGo()`) to also
  invalidate `assignmentKeysFor(tenantSlug)` (leaving `STY-113` D15's self-role-change
  `roadmaps.list()` invalidation intact) and include `roadmap-assignments` +
  `roadmaps.list()` in `MembersPage`'s `Refresh` (`JOIN_READ`). Leave `RoadmapDetailPage`
  (shares cache keys automatically), `RoadmapsPage`/`AccountPage` (`STY-170`),
  `FamiliesPage` and Google Sheets mode untouched.
- **D12** (owner, 2026-12-12, grilling R1 #7a, with Opus): **Read-only `FakeApi` fixtures
  and real-API `full-stack/` E2E (`ADR-006`, `S2`, `S3`).** Extend `FakeApi`'s strictly
  read-only DHCW fixtures (zero write routes) with multi-member assignments (including a
  0-roadmap Product Lead cue and a read-only helper for `>3` / `>=8` / `30+` roadmaps),
  extending `apps/editor/tests/e2e/api/accessibility.spec.ts` (light + dark WCAG 2.2 AA axe
  scans on Admin 5-column `MembersPage`, non-Admin 3-column `MembersPage`, open `Manage
member` checklist + filter + unassign `AlertDialog`) and the Welsh 375px phone reflow
  spec. Add `apps/editor/tests/e2e/full-stack/members-assignments.spec.ts` in `cwm-aur`
  (reusing `STY-113` D18's shared invitation-redemption helper and filter-resilient
  checklist locators since parallel specs add roadmaps to `cwm-aur`) with 2 tests: (1) S2
  end-to-end onboarding — `IWAN` adds a fresh roadmap, invites a new `*.example` Product
  Lead, colleague redeems on `otherPage` → `IWAN` sees `"Not leading any roadmaps yet"` on
  `MembersPage`, assigns the roadmap in `Manage member` → colleague opens that roadmap on
  `otherPage` and makes one quick edit & save → `IWAN` unassigns via confirmation →
  colleague's reload is read-only; (2) single-save promote + assign & demotion — `IWAN`
  invites and redeems a Viewer, switches `Viewer → Product lead` + ticks a roadmap in one
  `Save changes`, verifies assignment, then demotes back to `Viewer` verifying the
  exact-count `"1 active roadmap assignment"` inline note and cleared assignment. Keep
  partial-failure, `"unconfirmed"`, `409`, `403`, `401` and self-demotion matrices in
  Vitest hook/page tests.

- **D13** (owner, 2026-12-12, sizing split): `STY-182` takes S1, links and cache
  coherence. Keep the actionable empty cue, checklist and onboarding journey with S2 here.
  Both increments cover their S3 states; complete S3 here.
- **D14** (owner, 2026-12-29, on PR #896; amends D8): `Not leading any roadmaps yet` is
  muted plain text for an Admin too, like `Read-only`, not a tag. The bar beside the row
  stays
  ([DEF-083](../defects/DEF-083-tags-in-the-members-table-wrap-and-break-mid-word.md) D2).

## Starting point

- The upstream reads are in place (`STY-176` for members and roles, `STY-177` for
  roadmap assignments).
  - `GET …/members` (`STY-111` D5) returns `role: { id, name, systemKey }` without
    `permissions`, and `GET …/roles` is `members:manage`-only (`STY-111` D6), while
    `GET …/roadmap-assignments` (`STY-167` D5) returns `assignableMembers` for
    `assignments:manage` and `roadmaps:edit` callers and `null` for Viewers — why D8 uses
    `assignableMembers` first and falls back to `role.systemKey` only when
    `assignableMembers === null`.
- Existing editor code audited at `cc2bbda0` (2026-12-12):
  - `apps/editor/src/features/roadmaps/group-roadmaps.ts` (`groupRoadmaps`,
    `namesFamilies`) and `apps/editor/src/features/roadmaps/navigation/narrow-roadmaps.ts`
    (`searchKey`, `narrowGroups`) are pure, framework-free functions implementing family
    grouping and accent-folding locale-aware filtering; reuse them directly and extract a
    shared cached-per-language `Intl.Collator(language, { numeric: true })` title
    comparator so row links, checklist groups and confirmation lists sort identically
    without per-render collator allocation (D8, D9).
  - `apps/editor/src/components/ui/checkbox.tsx` currently renders 40px (`size-10`) only;
    `size="sm"` lands in `STY-179` (`STY-113` D17). `apps/editor/src/components/ui/button.tsx`
    already wraps `@base-ui/react/button` with `data-disabled` styling, supporting
    `focusableWhenDisabled` natively (D7).
  - `apps/editor/tests/e2e/full-stack/fixtures/test.ts:89-90` runs parallel full-stack
    specs against one seeded database, so `cwm-aur`'s active roadmap count grows during a
    run and can cross D9's `>= 8` filter threshold; keep checklist locators resilient
    whether or not `"Filter roadmaps"` is visible (D12).

## Out of scope

- Core Members directory, invitations, role changes and member removal (`STY-113`).
- Roadmap detail assigned-leads display, co-lead/self-unassign and quiet read-only cue
  (`STY-168`).
- "Assigned to you" indicator/filter on `RoadmapsPage` and assigned roadmaps on
  `AccountPage` (`STY-170`, follow-on `Placeholder`).

## Delivery

### Departures

- **The draft's toggles are keyed by `itemsLocation`** (D7, agent, routine): the
  assignments read names each roadmap by the address its items are kept under, and
  `Roadmap.id` is its slug, so the intent map is `Map<itemsLocation, boolean>`.
- **A session that ends mid-save** (D7, agent): a `401` keeps the panel open with
  `STY-113`'s "Your session ended before we could save the change" alert, as a role
  change's `401` does, and the reconnect dialog opens on the next session action, as it
  does everywhere else, rather than straight away. Members, assignments and the
  roadmaps list are read again, so a retry after signing in sends only what is left.
- **A roadmap write refused as `not-found`** (D7, agent): when the member is no longer
  listed, the panel closes with `STY-113`'s "already gone" notice; when the roadmap is
  gone, the panel stays open naming it, over the assignments read again.
- **The success notice** (D7, agent): a save that assigns or unassigns says "Saved
  {name}'s roadmap assignments.", or "{name} is now {role}, and their roadmap assignments
  are saved." with a role change; a save that changes only the role keeps `STY-113`'s
  notice.
- **The cue's accent** (D8, agent, routine): `border-l-4 border-l-status-info-border`,
  so only the left edge takes the colour, on the row's header cell and on the phone's
  card.
- **The checklist's axe scans** (D12, agent): the open checklist, its filter (no match
  included) and the Unassign question are scanned in both themes in
  `apps/editor/tests/e2e/api/members.spec.ts`, beside the Manage panel's other scans, as
  `apps/editor/tests/e2e/AGENTS.md` has a spec extend the one that owns its dialog.
  `accessibility.spec.ts` scans the cue on the Admin's page in both themes.
- **FakeApi** gained nothing: `moreRoadmaps(8)` gives the filter, and the panel's
  writes are opened and left there.

### Contract for dependents

- `useMemberWrite`'s `MemberChange` kind `"role"` is now `"access"`
  (`{ member, role, from, assign, unassign }`): a role `PATCH` when `role` is given, then
  the assignment writes in title order, assigns first (`features/members/assignment-writes.ts`).
  Its problems add `"unconfirmed"` (a role change no answer confirmed held back the
  assignment writes) and `AssignmentsProblem` (what saved, the write that failed and
  why), each settling only once the lists it may have changed are read again, with what
  the answers confirmed (the role, each assignment written) held in the cached lists as each lands, so a read that fails never resends a write; its notices add `assignmentsSaved`.
- `locationsForPerson(data, personId)` (`domain/assignments/roadmap-assignments.ts`)
  gives where each roadmap a person leads is kept, unlisted roadmaps included; the cell,
  the warning's count and the checklist's baseline all read it. `withLeadWrites(data,
lead, assigned, unassigned)` gives the assignments once those writes landed.
- `features/members/assignment-draft.ts` (pure): `isSelected`, `toggleRoadmap`,
  `assignmentChanges`, `selectedCount`, `leftWithoutLeads` and `roadmapAccess`, which
  says from the chosen role, or from `assignableMembers` without the roles read, whether
  the panel shows the checklist or which note.
- `useMemberRoadmaps` also returns `assignments`, `roadmaps`, `loading` and
  `managesAssignments` (`assignments:manage`, unless the assignments read disagrees, when
  the session is checked once per answer). `useMemberChanges` and `ManageMemberPanel`
  take it as `memberRoadmaps`; `MemberList` shows the cue with `cuesUnassigned`.
- Catalogue keys: `members.manage.roadmaps.*`, `members.manage.assignments.*`,
  `members.manage.unassign.*`, `members.manage.warnings.endsCount*`,
  `members.manage.roleChangedMeanwhile`, `members.manage.unconfirmed` and
  `members.notice.assignmentsSaved*`; `members.manage.warnings.endsAssignments*` stays
  for an unread count.
- Accessible names for E2E: the region `Assigned roadmaps ({n} selected)`, the searchbox
  `Filter roadmaps`, each checkbox by its roadmap's title, the alertdialog `Unassign
{name} from {title}?` (or `from {n} roadmaps?`) and its button `Unassign and save`.
  `full-stack/fixtures/invite.ts`'s `createInvitationLink` invites from the Members page.
- The editor writes nothing new: assignments go through the API's existing `PUT` and
  `DELETE …/roadmaps/{roadmapId}/assignments/{personId}` routes, and what the public site
  reads is unchanged.

### Scenario evidence

The tests came first: `assignment-draft.test.ts` was red on the missing module, the
hook's access tests red before `useMemberWrite` sent assignment writes, and breaking
`useMemberRoadmaps`' disagreement check turned its session test red. Each review fix's
test turned red with that fix undone.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2       | `apps/editor/src/features/members/assignment-draft.test.ts` (toggles over a baseline, changes in title order, listed roadmaps only, counts, roadmaps left with no lead, the checklist or note by role and self-demotion)                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| S2       | `apps/editor/src/features/members/use-member-write-assignments.test.tsx` (role first, assigns then unassigns, no writes for a role without `roadmaps:edit`, fail-fast with what saved, `not-eligible` against `forbidden`/`not-found` checking the session, a member gone, `401`, let go between writes, each answer held as it lands so a later read still stands)                                                                                                                                                                                                                                                                                                     |
| S2       | `apps/editor/src/features/members/pages/members-page-assignments.test.tsx` (the cue to an Admin only; assign, notice and focus back on Manage; read again on open; the Unassign question, its titles and "and N others", Cancel to Save, closing when a read leaves nothing to unassign; promote and assign in one save; a partial failure holding Save until the read lands, then retrying only what is left, even when that read fails; a saved role and its ticks kept when the members read after it fails; an unconfirmed role change keeping the panel and its ticks; a saved role changed back meanwhile never sent again; focus on the notice when unconfirmed) |
| S2       | `apps/editor/tests/e2e/full-stack/members-assignments.spec.ts` (a new Product Lead is cued, assigned, edits and saves, is unassigned and reads view only; a Viewer promoted with a roadmap in one save, then demoted, the exact count warned)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S3       | `members-page-assignments.test.tsx` (the filter from exactly eight and none at seven, hidden selections counted, no match announced; no roadmaps; exact count, none when zero; self-demotion, and a self Viewer note; a role that may lead none; loading holds Save; a failed read with the role still saving, and a later failed read over the kept checklist; fail-closed gating; `401`; every way out blocked while saving; Welsh copy and `lang="en"`)                                                                                                                                                                                                              |
| S3       | `apps/editor/src/features/members/pages/members-page-changes.test.tsx` (a role changed meanwhile resets the draft with its notice) and `use-member-roadmaps.test.tsx` (the session checked once per disagreeing answer)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S3       | `apps/editor/tests/e2e/api/members.spec.ts` (light and dark axe of the checklist, its filter and the Unassign question; Welsh at 375px with a long title, no sideways scroll) and `apps/editor/tests/e2e/api/accessibility.spec.ts` (the Admin's cue in both themes)                                                                                                                                                                                                                                                                                                                                                                                                    |
