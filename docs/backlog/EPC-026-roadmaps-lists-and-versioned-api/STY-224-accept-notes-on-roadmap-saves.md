# STY-224: Attach an optional note to a shared draft save

- **Status**: Proposed — split from STY-185 on 2026-12-16.
- **Type**: Feature
- **Area**: API + Infrastructure + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-148 (hard, Done), STY-154 (hard, Done), STY-175 (hard, Done), STY-223 (hard), STY-184 (preferred order)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication, §STY-130 and STY-132 amendments, §STY-140 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — note ownership and replay across converging save and publication writes
- **Delivered**: _(PR link in merge history)_

## Summary

A caller can explain a save in version history without creating an
empty change set or duplicating the note on a paired publication. Apply the
same limit and retry rules to both Save routes. Standalone publication
requests stay unchanged until STY-185.

## Acceptance criteria

### S3: `POST …/save` and `POST …/save-and-publish` accept an optional bounded `note`

**Given** an authorised editor saving a scratch via `POST …/save` or
`POST …/save-and-publish`
**When** they send an optional `note` (trimmed via `wire.REQUEST_TEXT`, 1..1000 code
points, or `null`/omitted)
**Then** the API stores the trimmed `note` on the `'save'` change set (and hashes `note`
into the idempotency `request_hash`), rejects blank-only or over-length notes with `422`,
and `GET …/snapshots` returns that `note` on the resulting snapshot
**And** on a convergent no-op save that keeps no `'save'` change set, no empty change set
is written

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S3 verbatim from [STY-185](STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md).
  Apply D4 to both Save routes and D6 to every publish mode, including
  publish-only convergence. Prove note visibility via STY-223 and apply
  S4's access-race, contract and full-stack checks to these writes.
- **D2** (owner, 2026-12-16, sizing approval): deliver STY-185 D7 here,
  including ADR-015 and the threat model for notes of every change-set kind.
  Share validation and note pass-through with STY-185; keep notes out of
  logs and error parameters.
