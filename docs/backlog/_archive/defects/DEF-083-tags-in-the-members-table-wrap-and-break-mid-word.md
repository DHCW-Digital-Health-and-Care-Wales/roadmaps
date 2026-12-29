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

## Delivery

### Departures

None. How S2 is met narrows where an Admin sees the table, which
[STY-113](../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)
D18 set from `md`: with tags whole, an Admin's table now shows from 1280px in English and
1344px in Welsh, and the cards below that. Everyone else's table, without its last two
columns, still shows from `md`.

### Contract for dependents

- A tag (`Badge`) in a `ListTable` keeps to one line, so a table that gains a tag or a
  column needs its narrowest width checked in Welsh.
- `MANAGED_TABLE_WIDTH` in `member-list.tsx` holds the two widths. A new column, or a
  longer role or tag in either language, needs them measured again. At those widths, with
  the longest dates and a 15px page scrollbar, the table needs 815px of 929px in English
  and 965px of 993px in Welsh.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Lines per tag counted in Chromium at 1280px in English and 1344px in Welsh, one each, by a throwaway capture; no lasting test, as only a browser can see it (D1)                                    |
| S2       | `members-page.test.tsx` (the cards up to a wide desktop, and for longer in Welsh); `apps/editor/tests/e2e/api/members.spec.ts` (the Welsh table fits, now at 1344px, as 1024px shows the cards now) |
