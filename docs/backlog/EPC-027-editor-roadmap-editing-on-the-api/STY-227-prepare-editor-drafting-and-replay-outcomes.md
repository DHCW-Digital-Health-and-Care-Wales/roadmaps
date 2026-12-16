# STY-227: Distinguish draft saves, pinned publication and replay outcomes

- **Status**: Proposed — split from STY-187 on 2026-12-16.
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-185 (hard), STY-186 (hard), STY-198 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — replay provenance and scoped write holds
- **Delivered**: _(PR link in merge history)_

## Summary

Prepare the editor to save a draft without publishing it and publish
a specific snapshot without writing private edits. A lost answer must not
turn a co-lead's later save into the version offered for publication.
Keep existing visible behaviour until STY-187 switches the controls.

## Acceptance criteria

### S1: Drafting returns confirmed roadmap state (STY-187 D2, D6–D9)

**Given** an API roadmap with snapshot status and private edits
**When** the drafting port saves a draft or publishes a confirmed snapshot
**Then** draft Save omits `republishIfPublished`, resolves active tags through the controller
and sends any note only on Save, while publication uses both confirmed IDs without a scratch write
**And** both return the fresh roadmap, including status, without a second snapshot cache.

### S2: A replay is not a fresh confirmation (STY-187 D9, D11)

**Given** a lost Save answer and a replay under the same key and body
**When** the replay returns a newer roadmap or refuses the scratch version
**Then** the controller exposes replay provenance rather than treating the latest ID as the saved one
**And** a replayed version refusal holds writes until Refresh and checks private edits only
in the original live scope; a first-attempt refusal enters stale-tab recovery instead.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract the non-visual work in
  [STY-187](STY-187-editor-save-to-shared-draft-and-draft-status-cue.md) D2, D6–D9 and D11. Map `draftStatus` from STY-222, retire STY-185's
  temporary cache, support draft write holds and preserve Sheets and current
  production Save behaviour. STY-186 already removed the blind PUT retry.
- **D2** (owner, 2026-12-16, sizing approval): STY-187 still owns the
  original scenarios and changes both user journeys together. CHO-111 must
  wait for STY-187 deployment, not this internal capability.
