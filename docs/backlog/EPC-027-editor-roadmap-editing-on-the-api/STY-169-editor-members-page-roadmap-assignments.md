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

- **Q1**: Exact Members-page layout for assigned roadmaps and Admin assign/unassign
  controls (e.g. inline popover, drawer/dialog or expandable row, plus the "not leading any
  roadmaps yet → Assign" cue) — to be settled by Prototype 2
  (`members-and-assignments-ux-analysis`) before grilling this story to `Proposed`.
- **Q2**: Confirm whether this story remains separate or folds into `STY-168` based on the
  Prototype 2 outcome (tracked with `STY-168` Q3).
  - (a) Keep separate when Members-page assignment management adds its own interactive
    controls and E2E journey (recommended).
  - (b) Fold into `STY-168` if Prototype 2 makes the Members-page piece display-only or
    trivial.

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #2a, #4a, #6a and R2
  #3a with Opus): keep inviting and assigning separate (with a Prototype 2 cue for newly
  joined Product Leads not yet leading any roadmaps) and layer Members-page assignments on
  top of `STY-113` and `STY-168` so neither the Members page nor the assignments port is
  built twice.

## Out of scope

- Core Members directory, invitations, role changes and member removal (`STY-113`).
- Roadmap detail assigned-leads display, co-lead/self-unassign and quiet read-only cue
  (`STY-168`).
- "Assigned to you" indicator/filter on `RoadmapsPage` and assigned roadmaps on
  `AccountPage` (`STY-170`, follow-on `Placeholder`).
