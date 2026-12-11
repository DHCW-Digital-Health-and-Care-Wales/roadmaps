# STY-169: Editor Members-page roadmap assignments

- **Status**: Needs grilling — surfaces each Product Lead's assigned roadmaps on the
  Members page and lets Tenant Admins assign or unassign roadmaps there (after Prototype 2)
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-112 (hard — full-stack E2E exercises invitation acceptance),
  STY-113 (hard), STY-168 (hard), `members-and-assignments-ux-analysis` (`ux-prototypes`
  pass, hard — UX settled before grilling to `Proposed`)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads
  may do
- **Suggested model**: Sonnet — extends `STY-113`'s Members page using `STY-168`'s
  assignments port/adapter and Prototype 2's settled layout
- **Delivered**: _(PR link in merge history)_

## Summary

Completes `ADR-019` Option 9 on the tenant `Members` page (`/$tenantSlug/members`) in API
mode, following Prototype 2 (`members-and-assignments-ux-analysis`). Every tenant member
sees which roadmaps each Product Lead is assigned to lead (reusing `STY-168`'s cached
tenant-wide assignments query). Tenant Admins (`assignments:manage`) can also assign and
unassign roadmaps directly from a Product Lead's entry — including a clear cue for a newly
joined Product Lead who is not leading any roadmaps yet — without leaving the Members
page. Never shown in Sheets mode.

## Scope

Extends `apps/editor/src/features/members/` (`STY-113`) using the assignments port,
adapter and hooks introduced in `STY-168` (consuming `STY-167`'s API), plus bilingual copy
(`en.ts`, `cy.ts` via `copywriter`), component/page tests and an API-mode full-stack
Playwright E2E covering the end-to-end Admin-invites-Product-Lead → Product-Lead-accepts →
Admin-assigns-roadmap → Product-Lead-edits journey.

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

## Open questions

None — Prototype 2 (`members-and-assignments-ux-analysis`) is settled across all three
journeys (D2–D3 below); ready for implementation grilling to `Proposed`.

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #2a, #4a, #6a and R2
  #3a with Opus): keep inviting and assigning separate (with a Prototype 2 cue for newly
  joined Product Leads not yet leading any roadmaps) and layer Members-page assignments on
  top of `STY-113` and `STY-168` so neither the Members page nor the assignments port is
  built twice.
- **D2** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../analysis/members-and-assignments-ux-analysis.md)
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

## Out of scope

- Core Members directory, invitations, role changes and member removal (`STY-113`).
- Roadmap detail assigned-leads display, co-lead/self-unassign and quiet read-only cue
  (`STY-168`).
- "Assigned to you" indicator/filter on `RoadmapsPage` and assigned roadmaps on
  `AccountPage` (`STY-170`, follow-on `Placeholder`).
