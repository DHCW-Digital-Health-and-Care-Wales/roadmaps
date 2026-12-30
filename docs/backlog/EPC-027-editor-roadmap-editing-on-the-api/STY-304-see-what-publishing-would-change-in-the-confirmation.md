# STY-304: See what publishing would change before confirming it

- **Status**: Proposed — the owner agreed it on 30 December 2026
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §Publication, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

When a lead publishes from a review, the confirmation names the draft and what it replaces, but
not what the public would gain or lose. This repeats the briefing's short summary there, with
any removed items by name, so nobody publishes past a removal they haven't seen. It matters
more once **Publish this draft…** comes before the briefing on a phone (STY-303). Publishing an
earlier version, or publishing for the first time, stays as it is.

## Acceptance criteria

### S1: The confirmation repeats the briefing's summary

**Given** a review of the published version and the latest draft that has a briefing
**When** a lead who may publish chooses **Publish this draft…** on **Changes** or on the full
draft
**Then** the confirmation shows, under its own heading, the same count of changes as the
briefing and the same removed items, by name and where they were
**And** it reads the same in Welsh as the briefing does there.

### S2: Many removals still fit

**Given** a draft that removes more items than fit on a phone's screen
**When** the lead opens the confirmation there
**Then** it names every one, as the briefing does
**And** the confirmation opens at its top, with the summary in view. Focus starts on its heading
where **Cancel** would be out of sight, and on **Cancel** otherwise
**And** it scrolls as one piece to **Publish draft** and **Cancel** at its end, as it does now. On a
wider screen its buttons stay in view and only the text scrolls.

### S3: Nothing is claimed that isn't known

**Given** no reviewed pair (an earlier version, a first publication), versions that are the
same, or only a changed **Last updated** date
**When** the confirmation opens
**Then** no summary of changes shows, and what it says and does today is unchanged.

### S4: The summary is never out of date

**Given** the confirmation of a reviewed pair
**When** the published version turns out to have changed
**Then** it closes and offers a fresh review, as STY-293 S5 sets
**And** where the selected draft is already published, it says so without the summary.

## Decisions

- **D1** (owner, 2026-12-30,
  [question 6](../../analysis/review-changes-header-ux-analysis.md#outcome)): the confirmation
  repeats the briefing's summary and named removals.
- **D2** (agent, 2026-12-30): a delivery of its own, ahead of STY-303, over a part of it, so
  that publishing never sits above the briefing on a phone without the removals in the
  confirmation.
- **D3** (agent, 2026-12-30): a confirmation too long for the screen starts focus on its heading, an
  exception to STY-293 S3. Focusing **Cancel** either scrolls past the removals or leaves focus out
  of sight, against STY-293 S6. Pinning the buttons on a phone was rejected, since every dialog
  shares that part.

## Starting point

Audited at `b2965dd5e`.

- The comparison and the words for a removal already exist: `briefingLine` and `CoverNote` in
  `features/roadmaps/comparison/`.
- **Other things make the confirmation long too**: a long save note, a short desktop window, and
  warnings that arrive after it opens.

## Out of scope

- **The full briefing in the confirmation**: it is one step back, on **Changes**.
