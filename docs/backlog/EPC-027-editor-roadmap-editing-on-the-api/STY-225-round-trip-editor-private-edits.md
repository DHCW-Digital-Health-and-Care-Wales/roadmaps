# STY-225: Round-trip editor private edits without losing their original values

- **Status**: Proposed — split from STY-186 on 2026-12-16.
- **Type**: Feature
- **Area**: Domain + Infrastructure
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-183 (hard), STY-185 (preferred order)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, ADR-017, ADR-018, ADR-019
- **Suggested model**: Opus — lossless conversion between stored payloads and editor changes
- **Delivered**: _(PR link in merge history)_

## Summary

Prepare the API-mode editor to read and write private edits without
losing the values used for conflict review. Pending tag names stay private.
The new adapter is exercised at its HTTP boundary, not connected to live
editing yet. The current Save paths and Sheets mode keep working.

## Acceptance criteria

### S1: Private edits survive a round trip (STY-186 S1, D2, D7–D10)

**Given** edits to roadmap fields, items, orders, new items and a removal with dormant edits
**When** the adapter serialises, hydrates over changed shared data and serialises again
**Then** the original revision, edited bases, removal baseline and pending tag identities survive
**And** it distinguishes dropped orphan edits for reconciliation, prunes unused private tags
and makes no tenant tag write during private sync.

### S2: Versioned requests preserve the server outcome (STY-186 D2, D10)

**Given** the API-only scratch port and the revision read with the roadmap items
**When** it reads, writes or discards private edits through the generated contract
**Then** it distinguishes absence, unreadable data, stale versions and request failures
**And** PUT carries the expected version and DELETE supports a structured version query
or explicit unconditional recovery without widening the Sheets repository.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract the adapter and conversion
  obligations of [STY-186](STY-186-editor-live-server-scratch-sync-hydration-and-discard.md) D2, D7–D10. Use STY-220's writes and STY-221's read
  and private tags. Share the revision reader, keep stable normalised pending
  IDs and preserve dormant edits separately from Save's effective changes.
- **D2** (owner, 2026-12-16, sizing approval): leave production writers
  untouched. STY-226 owns serialisation of requests; STY-186 activates the
  controller and owns the original end-to-end scenarios.
