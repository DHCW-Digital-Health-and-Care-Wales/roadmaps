# CHO-082: A tenant's lists hold a bounded number of entries

- **Status**: Needs grilling — whether to cap a tenant's lists against `'lists'` snapshot history that grows quadratically (Q1–Q5)
- **Type**: Chore
- **Area**: API + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors; ADR-019; ADR-020
- **Suggested model**: Sonnet — a count under the `'lists'` lock, one error code and the editor's handling of it
- **Delivered**: _(PR link in merge history)_

## Summary

Any write to a family, category, organisation or tag stores a snapshot of all four of the
tenant's lists, retired entries included, and no list limits its entries. History
therefore grows with the square of the entries added, and every Product Lead can add a tag
by typing it. Raised by the security review of
[PR #477](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/477)
(`STY-144`, P3) and the owner's follow-up question. Nothing has hit it. Done is the
owner's answers to Q1–Q5, and what they set built.

## Measurement

At `1fe7ba89`. `sign_off_lists_change_set_internal`
(`apps/api/src/roadmaps_api/migrations/versions/0008_organisations_and_tags.sql`) builds
one `schema_version = 2` `'lists'` snapshot from every row of the tenant's `families`,
`categories`, `organisations` and `tags`, filtering on the tenant only, so retired rows
stay in it.

| List          | Write routes and permission                                           | Limit on entries | Verdict                                       |
| ------------- | --------------------------------------------------------------------- | ---------------- | --------------------------------------------- |
| Families      | `POST /families`, `PATCH /families/{familyId}`; `lists:edit` (Admins) | None             | Open to Tenant Admins                         |
| Categories    | None yet (post-parity `EPC-026`); `lists:edit`                        | None             | In every snapshot; no API way to add one      |
| Organisations | None yet (post-parity `EPC-026`); `lists:edit`                        | None             | In every snapshot; no API way to add one      |
| Tags          | `POST /tags`; `tags:edit` (Admins, Leads)                             | None             | Open to every Product Lead, the sharpest case |

What makes tags the sharpest case:

- `tags:edit` is a role permission (`apps/api/src/roadmaps_api/authz/permissions.py`), so a
  Product Lead holds it with no roadmap assigned. `lists:edit` is the Admin's alone.
- A tag is free text typed on an item. `ApiRoadmapRepository` adds each new one through
  `POST /tags` before it writes the scratch, so a save then refused or failed leaves its
  tags in the list.
- No API or UI renames or retires a tag (post-parity `EPC-026`), and retiring one would
  not take it out of later snapshots.

The size of one snapshot holding only tags, entries shaped as the migration builds them,
with short synthetic English names and no Welsh name (PostgreSQL 18.7, `pg_column_size`
of the stored `jsonb`; real names will compress less well):

| Tags   | One snapshot, as text | One snapshot, stored | Stored by adding them one at a time (about N × size / 2) |
| ------ | --------------------- | -------------------- | -------------------------------------------------------- |
| 100    | 12 kB                 | 3 kB                 | 0.2 MB                                                   |
| 500    | 59 kB                 | 15 kB                | 4 MB                                                     |
| 1,000  | 119 kB                | 29 kB                | 15 MB                                                    |
| 10,000 | 1.2 MB                | 290 kB               | 1.5 GB                                                   |

A name that matches an active tag writes nothing (`STY-144` D4), and the `'lists'`
change-set lock already serialises every list writer, so a count taken under it cannot be
raced past.

## Acceptance criteria

### S1: An entry past a list's cap is refused and nothing is written

**Given** a tenant whose list holds as many entries as its cap (the lists Q1 caps, counted
as Q2 says)
**When** a caller holding the list's write permission sends a request that would add one
more (`POST /tags` with a name no tag holds, or `POST /families`, and, when their routes
land, a category's or an organisation's)
**Then** the API answers the refusal Q4 sets, with no change set, no new `'lists'`
revision and no snapshot, while a `POST /tags` name that an active tag holds still answers
that tag, and an exact replay of an earlier addition still answers it

### S2: A save that needs a tag past the cap says so

**Given** the editor in API mode, on a tenant whose tags are at their cap
**When** a Product Lead saves changes that name a new tag
**Then** the roadmap is not written, the pending changes are kept, and the editor says in
English and Welsh that the tenant can hold no more tags, as Q4 sets

## Open questions

- **Q1**: Which lists are capped? A Product Lead can add only tags; a Tenant Admin can add
  families too; all four share one snapshot.
  - (a) All four (recommended) — built now for tags and families; the story that adds a
    category's or an organisation's write route adds its cap.
  - (b) Tags alone — closes the Product Lead's way in; S1 drops families, and the other
    three stay unbounded, for Admins only.
- **Q2**: Does a cap count retired entries? No route retires one yet, so the two differ
  only once one does: an Admin at the cap then retires a tag and adds another.
  - (a) Count active and retired (recommended) — every snapshot stays bounded; retiring
    frees no room, so a tenant at its cap needs the cap raised.
  - (b) Count active only — retiring frees room, but retired entries stay in every
    snapshot and keep their names (ADR-015), so adding and retiring grows it without end.
- **Q3**: What are the caps? At the cap, nobody in the tenant can add another entry.
  - (a) 1,000 tags and 200 of each other list (recommended) — the tags alone take about
    29 kB of each stored snapshot, and 15 MB to add one at a time (Measurement); the
    other three lists add to both.
  - (b) 500 tags and 100 of each other list — about 15 kB and 4 MB for the tags alone;
    reached sooner.
- **Q4**: What does a refusal answer? A Product Lead saving an item with a new tag, in a
  tenant at its cap, is told why the save failed.
  - (a) `409` with a new domain `ErrorCode`, as `tag.retired` is, and its own editor
    message (recommended) — the API checks under the `'lists'` lock, with no database
    constraint, so a writer other than these routes is not held to the cap.
    `ApiRoadmapRepository` gains handling for the code, without which it rejects the save
    as an unexpected failure.
  - (b) `422 request.invalid` with its own error type — no new code, but a well-formed
    request reads as malformed, and the editor reads the error type to say why.
- **Q5**: Is a cap enough, or is more needed against repeated writes? A cap bounds each
  snapshot, and how many snapshots tag adds store while no route changes a tag; an Admin
  renaming a family back and forth still stores one each time.
  - (a) The cap alone (recommended) — write rate stays at the edge (ADR-020), where
    [STY-120](../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md)
    (`Placeholder`) plans a global per-address Cloud Armor ceiling, not one per person or
    per list write.
  - (b) Also a limit on list writes per person in the API — amends ADR-020, which gives
    the API a cap on invitations only.
  - (c) Also drop or compact old snapshots — amends ADR-015, which rewrites one only by
    redaction and reads a past version's names from the `'lists'` snapshot of its
    revision.

## Decisions

## Out of scope

- Tag rename, retire and reinstate, and category and organisation write routes
  (post-parity `EPC-026`).
- The size of roadmap snapshots and the number of roadmap saves.
