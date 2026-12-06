# DEF-053: A publication can start before the one it supersedes

- **Status**: Needs triage — found by STY-141 delivery; the fix moves when a publication
  starts, a database contract choice
- **Severity**: Low — no reader of past publications exists yet; the active publication,
  which every read uses, is right
- **Area**: Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-015 §Publication, §History
- **Suggested model**: Sonnet — one revision changing a column default, and a test
- **Delivered**: _(add on delivery)_

## Summary

A publication's `published_at` is its transaction's start time. When two publishes of one
roadmap overlap, the one that began first waits for the roadmap's lock, then supersedes
the other: it ends that publication no earlier than it started (STY-141), yet its own
publication starts at the earlier time. The roadmap's publication history then shows the
newer publication starting before the older one, and both active for a while. Nothing
reads that history today; a history or audit view would show the roadmap's public
versions out of order.

## Reproduce

At commit `c8d5f63c` on the default branch, as `roadmaps_app` in one tenant, on a
published roadmap with a newer saved snapshot:

1. Transaction A: `BEGIN; SELECT now();`
2. Transaction B: open a `'publish'` change set on the roadmap, end its active publication,
   insert one pinning its latest snapshot, sign off, `COMMIT`.
3. Save the roadmap again (a newer snapshot).
4. Transaction A: open a `'publish'` change set, end B's publication at
   `GREATEST(clock_timestamp(), published_at)`, insert one pinning the latest snapshot,
   sign off, `COMMIT`.

**Expected**: A's publication starts no earlier than B's ends.
**Actual**: A's `published_at` (A's `now()`) is before B's `published_at`, and B's
`ended_at` is after A's `published_at`. On the STY-141 branch,
`test_publish_roadmap.py`'s
`test_a_publication_committed_after_the_request_began_is_ended_after_it_started[publish]`
makes this sequence through `POST …/publish`: ordering the roadmap's publications by
`published_at` lists the new, active one first.

## Cause

_Verified._ `publications.published_at` defaults to `now()`, the transaction's start, and
`roadmaps_app` inserts only a publication's keys (`0011_publications.py`,
`APP_INSERT_COLUMNS`), so the app cannot give a later time; the roadmap's lock is taken
after the transaction starts.

- `rg -n 'published_at' apps/api/src/roadmaps_api` — the column's default in
  `models.py` and `0011_publications.py`, and STY-141's `GREATEST` in
  `repositories/publications.py`, the one place a publication is ended at a time chosen
  after the lock.

## Acceptance criteria

### S1: A superseding publication starts no earlier than the one it ends

**Given** a publish whose transaction began before another publish of the same roadmap
committed
**When** it takes the roadmap's lock, ends that publication and adds its own
**Then** its publication's `published_at` is no earlier than the ended one's `ended_at`

## Decisions
