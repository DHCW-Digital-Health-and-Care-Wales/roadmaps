# STY-324: Search what the public site shows

- **Status**: Placeholder — needs a read of published items that carries the editor's IDs
- **Type**: Feature
- **Area**: API + Features/UI + i18n (en + cy)
- **Epic**: [EPC-034-searching-across-an-organisation](README.md)
- **Depends on**: STY-322 (hard), STY-323 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §Publication, ADR-017, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Members will be able to switch a search from shared drafts to what the public site shows now,
and to see which single items aren't public yet. It answers "is it public yet?" for an item,
where the first releases can only say it of a whole roadmap. It isn't a search box on the public
site itself.

## Why this is a placeholder

Nothing reads every published item with the IDs that links in the editor need: the public site's
own service reads the publications without them. Shape that read, and split it from the editor's
part, once `STY-322` is delivered.

## Rough shape of the work

_Not acceptance criteria._

- A read, for members, of the items in every current publication, each with its own and its
  roadmap's ID.
- A switch between shared drafts and the public site, kept in the address.
- "Not public yet" on an item whose published version differs, or that has none, and a filter for
  them.
- A search that finds nothing in one version says when the other has a match.
- What opening a result does when the draft no longer has the item.

## Decisions

- **D1** (owner, 2026-12-30, global search analysis Q4 #a): shared drafts first, then a switch to
  the public site, which needs its own read.
- **D2** (owner, 2026-12-30, EPC-034 grilling round 1 Q3 #a): it comes last, after `STY-323`.
