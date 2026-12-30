# STY-305: Say "Read only" in plain words in place of the sticker

- **Status**: Proposed — the owner asked for it on 30 December 2026
- **Type**: Feature
- **Area**: Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-304 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

Every saved version carries a large tilted **Read only** sticker beside its heading. It takes
room and doesn't earn its place. The words stay, as small plain text with the eye icon: beside
**Copy link** in the plum strip, or after the save time on a phone, where the strip has no room.
Comparisons have no sticker today and gain no label.

## Acceptance criteria

### S1: On a wider screen, in the plum strip

**Given** a saved version of any kind, opened by itself or as a full version in a review
**When** a member reads it on a tablet or desktop
**Then** the sticker is gone, and an eye icon and **Read only** (_Darllen yn unig_) sit in the
strip beside **Copy link**, as text that doesn't look like a button or link
**And** they stay there while the strip is pinned, which keeps to one row.

### S2: On a phone, after the save time

**Given** the same page on a phone, down to 320 px, in English or Welsh
**When** the member reads the top of the page
**Then** the icon and words follow the save time, on the next line where they don't fit
**And** the strip stays on one row wherever it is now
**And** the words may scroll out of sight, but the pinned header grows no taller than today.

### S3: Said once, to everyone

**Given** a screen reader, at any width
**When** the member reads the top of the page
**Then** "Read only" is there once, as text, whether or not it is in sight.

## Decisions

- **D1** (owner, 2026-12-30, while the review's layout was settled): remove the sticker. Say it
  elsewhere in plain text or an icon, "perhaps" in the plum strip by **Copy link**. Supersedes
  STY-250 D4 and S3 for the stamp only.
- **D2** (agent, 2026-12-30): after the save time on a phone, over the strip. At 375 px the
  strip has 36 px free beside its two controls in Welsh, and the icon and words need 128. The icon alone
  was rejected, since an eye by itself more often means "show".
- **D3** (agent, 2026-12-30): no label on a comparison, which has none today and shows nothing
  that looks editable.

## Starting point

Audited at `b2965dd5e`. The
[prototype](../../analysis/review-changes-header-ux-analysis/options.html) shows both places: choose
B, then **Latest draft**.

- **Copy link**'s own message can make the strip taller while it shows.
- `viewing-roadmap-snapshots.spec.ts` (full stack) looks for the stamp itself.
