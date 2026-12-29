# DEF-083: Tags in the Members table wrap onto several lines and break mid-word

- **Status**: Done
- **Severity**: Low — every tag stays readable or guessable and nothing is lost, but the
  table looks broken, worst in Welsh
- **Area**: Features/UI
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

On the Members page, an Admin sees `Product lead` split over two lines inside its tag, and
the row grows to fit. The narrower the table, the worse it gets: beside the navigation at
1024px the role tag takes three lines in English and six in Welsh, breaking inside words,
and `Account disabled` and `Not leading any roadmaps yet` wrap too. In Welsh it happens at
1280px as well. The phone's cards show the role tag whole. There is no workaround but a
wider window.

## Reproduce

At commit `c418b879b` on the default branch:

1. Build the editor in API mode and sign in as an Admin of a tenant with a Product Lead, a
   disabled member and a Product Lead who leads no roadmap.
2. Open `/#/dhcw/members` at 1024px, then at 1280px in Welsh.

**Expected**: each tag in the table is on one line.
**Actual**: lines per tag, measured in Chromium:

| Tag                          | 768px and 1024px, en | 768px and 1024px, cy | 1280px, en | 1280px, cy |
| ---------------------------- | -------------------- | -------------------- | ---------- | ---------- |
| Admin                        | 2                    | 4                    | 1          | 1          |
| Product lead                 | 3                    | 6                    | 1          | 2          |
| Viewer                       | 2                    | 3                    | 1          | 1          |
| Account disabled             | 2                    | 4                    | 1          | 1          |
| Not leading any roadmaps yet | 2                    | 2                    | 1          | 2          |

At 1280px in English the role tag still wraps once longer emails or roadmap titles take
the room, as in the owner's screenshot.

## Cause

_Verified._ `Badge` wraps anywhere, as a status label is free text, so in an automatic
table layout a tag's narrowest width is one letter and its column gives way to the others.

Keeping the tags whole is not enough alone. With all three tags present an Admin's five
columns then need at least 810px in English and 978px in Welsh, and the table has 688px at
768px and at 1024px beside the navigation, so its `Manage` buttons would leave the page.

- `rg -n '<ListTable' apps/editor/src` — 3 sites:
  - `apps/editor/src/features/members/components/member-list.tsx` — affected, by its three
    tags: `RoleBadge`, `Account disabled` in `MemberName`, and the tag in
    `AssignedRoadmapsCell`.
  - `apps/editor/src/features/roadmaps/organisations/organisation-list.tsx` — one tag,
    `National`, a single word in a full-width name column.
  - `apps/editor/src/features/roadmaps/categories/categories-table.tsx` — no tag.

## Acceptance criteria

### S1: A tag in the Members table is always on one line

**Given** an Admin's Members table with a Product Lead, a disabled member and a Product
Lead who leads no roadmap, in English or Welsh
**When** it shows at any width
**Then** each role tag, `Account disabled` and `Not leading any roadmaps yet` is on one line

### S2: An Admin reaches Manage without scrolling sideways where the table can't fit

**Given** the same members on a screen too narrow for the table with its tags whole
**When** the Admin opens Members
**Then** the members show as the cards a phone shows, each with its `Manage` button, and
the page does not scroll sideways

## Decisions

- **D1** (owner, 2026-12-29, triage of a screenshot): fix — tags in the Members table
  should never wrap. Without E2E tests.
- **D2** (owner, 2026-12-29, on PR #896): `Not leading any roadmaps yet` is not a tag but
  plain text, styled as a Viewer's `Read-only`, and may wrap. This takes it out of S1 and
  replaces the tag of
  [STY-169](../EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)
  D8, whose bar beside the row stays.

## Delivery

### Departures

- **An Admin's table no longer shows from `md`**, as
  [STY-113](../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)
  D18 has it, but where the page has room for it with tags whole, and the cards elsewhere.
  With the navigation at its starting width that is from 1104px in English and 1232px in
  Welsh. The agent chose it to meet D1 and put it to the owner in the PR: the table can't
  hold whole tags at `md`, and scrolling it would hide `Manage`. Everyone else's table,
  without its last two columns, still shows from `md`.

### Contract for dependents

- A tag (`Badge`) in a `ListTable` keeps to one line, so a table that gains a tag or a
  column needs its narrowest width checked in Welsh.
- `hasRoomForManagedTable` in `member-list.tsx` holds the room an Admin's table needs in
  each language: 48rem and 56rem, for a table that needs 714px and 857px at its widest
  (without the tag D2 removed), and a 15px scrollbar. A new column, or a longer role or
  tag, needs them measured again.
- `hasRoomFor` in `apps/editor/src/lib/use-measure.ts`, taken from the comparison page's
  own check, tells whether an element has a given room. A layout beside the navigation
  needs it rather than a media query, since a person can fold the navigation or widen it
  to 400px.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | A throwaway Chromium sweep of 23 widths from 320px to 1600px, with the navigation at 256px, at 400px and folded, in both languages, as an Admin and as a Product Lead: no tag in a table wrapped. No lasting test, as only a browser can see it (D1) |
| S2       | The same sweep, where nothing scrolled sideways; `members-page.test.tsx` (the cards where the table has no room, and more room needed in Welsh); `apps/editor/tests/e2e/api/members.spec.ts` (the Welsh table fits, now at 1280px, not 1024px)       |
