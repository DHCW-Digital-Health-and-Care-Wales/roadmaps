# CHO-082: A tenant's lists hold a bounded number of entries

- **Status**: Needs grilling — whether to cap a tenant's lists against `'lists'` snapshot history that grows quadratically (Q1–Q4)
- **Type**: Chore
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors; ADR-019; ADR-020
- **Suggested model**: Sonnet — a count under the `'lists'` lock, one error code and the editor's handling of it
- **Delivered**: _(PR link in merge history)_

## Summary

Every write to a family, category, organisation or tag stores one snapshot of all four of
the tenant's lists, retired entries included, and no list has a limit on how many entries
it holds. Adding N entries one at a time therefore stores history that grows with N², and
a large tags list is copied again by every later write to any list. Tags are the widest
way in: every Product Lead can add one by typing it. Raised by the security review of
[PR #477](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/477)
(`STY-144`, P3, left for the owner) and the owner's follow-up question. Nothing has hit it.
Done is the owner's answers to Q1–Q4, and what they set built.

## Measurement

At `1fe7ba89`. `sign_off_lists_change_set_internal`
(`apps/api/src/roadmaps_api/migrations/versions/0008_organisations_and_tags.sql`) builds
one `schema_version = 2` `'lists'` snapshot from every row of the tenant's `families`,
`categories`, `organisations` and `tags`, filtering on the tenant only, so retired rows
stay in it.

| List          | Write routes and permission                      | Limit on entries | Verdict                                       |
| ------------- | ------------------------------------------------ | ---------------- | --------------------------------------------- |
| Families      | `POST`, `PATCH /families`; `lists:edit` (Admins) | None             | Open to Tenant Admins                         |
| Categories    | None yet (post-parity `EPC-026`); `lists:edit`   | None             | In every snapshot; no API way to add one      |
| Organisations | None yet (post-parity `EPC-026`); `lists:edit`   | None             | In every snapshot; no API way to add one      |
| Tags          | `POST /tags`; `tags:edit` (Admins, Leads)        | None             | Open to every Product Lead, the sharpest case |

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
**Then** the API answers the refusal Q3 sets, with no change set, no new `'lists'`
revision and no snapshot, while a `POST /tags` name that an active tag holds still answers
that tag

### S2: A save that needs a tag past the cap says so

**Given** the editor in API mode, on a tenant whose tags are at their cap
**When** a Product Lead saves changes that name a new tag
**Then** the roadmap is not written, the pending changes are kept, and the editor says in
English and Welsh that the tenant can hold no more tags, as Q3 words it

## Open questions

- **Q1**: Which lists are capped: tags alone, the one list a Product Lead can add to, or
  all four, since they share one snapshot? Recommendation: all four, built now for tags and
  families, and by the story that adds each write route for categories and organisations.
- **Q2**: Does the cap count active entries only, or retired ones too? Retired entries stay
  in every snapshot, and their names stay reserved (ADR-015), so counting active entries
  alone leaves the snapshot unbounded through add and retire. Counting both means retiring
  frees no room. Recommendation: count both.
- **Q3**: What are the caps, what does a refusal answer, and where is it held?
  Recommendation: 1,000 tags and 200 of each other list; `409` with a new domain
  `ErrorCode`, as `tag.retired` is, rather than `422 request.invalid`, since the request
  is well formed; checked by the API under the `'lists'` lock rather than by a database
  constraint, leaving the Sheets import (`EPC-028`) to report what it finds over a cap;
  and its own editor message, since `ApiRoadmapRepository` handles only `tag.retired`
  from `POST /tags` and would reject the save as an unexpected failure.
- **Q4**: Is a cap on size enough, with write rate left to the edge and no snapshot
  retention? A cap bounds each snapshot, and the number of snapshots tag adds can store
  while no route changes a tag; it does not bound repeated family renames. ADR-020 puts
  rate limits at the edge, and
  [STY-120](../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md)
  (`Placeholder`) plans a global per-address Cloud Armor ceiling, not one per person or
  per list write. ADR-015 never rewrites a snapshot except by redaction, and reads a past
  version's names from the `'lists'` snapshot of its revision, so dropping or compacting
  snapshots would need that ADR amended. Recommendation: yes; cap now, rely on `STY-120`'s
  ceiling, and take up retention only if measured storage calls for it.

## Decisions

## Out of scope

- Tag rename, retire and reinstate, and category and organisation write routes
  (post-parity `EPC-026`).
- The size of roadmap snapshots and the number of roadmap saves.
