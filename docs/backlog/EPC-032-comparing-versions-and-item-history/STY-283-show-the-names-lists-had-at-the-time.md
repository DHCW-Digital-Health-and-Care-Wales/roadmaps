# STY-283: Show the names lists had at the time

- **Status**: Placeholder — waits for a reader to need the old names
- **Type**: Feature
- **Area**: API + Infrastructure + Features/UI + i18n (en + cy)
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-278 (hard)
- **Binding ADRs**: ADR-008, ADR-015 §History, §CHO-134 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

A saved version, a comparison and an item's history all show today's names for tags,
organisations, families and categories. Someone who renames the tag "Patients" to "Public"
will see "Public" in versions saved before that. This would show the name each had when the
version was saved, and so a rename as a change.

## Why this is a placeholder

The owner chose to ship the comparison with today's names, without saying so on the page
(`STY-192` D8). Promote it to `Needs grilling` when someone is misled by a name, or needs an
exact record of what a version said. The first question is then which of the three places
should change: publishing an old version uses today's names, so its page may be right as it
is.

## Rough shape of the work

_Not acceptance criteria._

- **API**: resolve names at a version's `lists_revision` as ADR-015 _CHO-134 amendments_ and
  `STY-192` D5 set out: the latest version 4 `'lists'` snapshot at or before it, and tags
  replayed from `change_summaries`. A name that can't be found shows a safe placeholder, and
  never today's name or a `409`.
- **Editor**: show those names where they are asked for, and a rename as a change that isn't
  credited to the roadmap's own editor.

## Decisions

- **D1** (owner, 2026-12-20, `CHO-134` grilling R1 #4a and R2 #2a): `STY-192` D5 holds the
  agreed way to work the names out.
