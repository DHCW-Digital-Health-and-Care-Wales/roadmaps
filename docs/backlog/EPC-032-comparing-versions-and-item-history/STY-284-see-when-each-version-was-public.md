# STY-284: See when each version was public, and why

- **Status**: Placeholder — not yet designed
- **Type**: Feature
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008, ADR-015 §History, §Publication, §STY-224 amendments; ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

**Version history** shows when a version was last published, but not every period it was
public, when it was taken down or why. The API already keeps all of that, and accepts a note
on publishing or unpublishing that the editor never asks for. This would show those periods
and let whoever publishes or unpublishes say why.

## Why this is a placeholder

The owner put this off from the first publishing stories (`STY-192` D2–D4), and none of the
comparison's design needs it. Promote it to `Needs grilling`, with `ux-prototypes-slim`, when
someone needs to know what the public could see on a given date.

## Rough shape of the work

_Not acceptance criteria._

- **API**: a read of a roadmap's publication periods, ended ones included, with who published
  and unpublished each and their notes.
- **Editor**: show the periods in or beside **Version history**, and add an optional note to
  the publish and unpublish dialogs (deferred from `STY-218`).

## Decisions

- **D1** (owner, 2026-12-13 and 2026-12-16): `STY-192` D2–D4 keep publication periods and
  notes together, apart from the list of saved versions.
