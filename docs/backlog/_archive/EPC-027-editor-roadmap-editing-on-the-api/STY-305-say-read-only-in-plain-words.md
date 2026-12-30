# STY-305: Say "Read only" in plain words in place of the sticker

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + E2E
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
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
[prototype](../../../analysis/review-changes-header-ux-analysis/options.html) shows both places: choose
B, then **Latest draft**.

- **Copy link**'s own message can make the strip taller while it shows.
- `viewing-roadmap-snapshots.spec.ts` (full stack) looks for the stamp itself.

## Delivery

### Departures

None. The change from a phone comes at 640 px, where the rest of this page's layout changes.

### Contract for dependents

- `FramedPaper` takes what sits beside **Copy link** as `besideCopyLink`. A comparison gives nothing
  there (D3).
- One place renders the words at a time, chosen by width, so they are in the page once. On a phone
  they are visually hidden while the header is pinned, never removed (S3).
- **Copy link**'s message still takes a row of its own under the strip, 26 px for a success at every
  width and more where the longer failure message wraps. The words don't move.
- Measured at 320, 375, 639, 640, 768, 1024 and 1280 px in both languages: the strip is the height it
  was, two rows at 320 px in Welsh included, and the pinned header is the same on a phone and
  18 to 26 px shorter on a wider screen.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `viewing-roadmap-snapshots.spec.ts` (one row at 768, 1024 and 1280 px, pinned or not), `roadmap-comparison-review.test.tsx` (beside **Copy link** on a full version in a review, and none on **Changes**) |
| S2 | `viewing-roadmap-snapshots.spec.ts` (320 px, in English and Welsh); observed run: the strip's rows and the pinned header's height before and after, as measured above |
| S3 | `roadmap-snapshot-page.test.tsx` (once at either width), `viewing-roadmap-snapshots.spec.ts` (once in the accessibility tree, pinned or not) |

### Observations

- **A changed full-stack spec overrides `--skip-e2e`**: `pnpm verify:gate --skip-e2e` still plans the
  containers and the full-stack suite. With browser runs left to CI, this delivery ran the gate's
  other stages one by one and proved the spec's new checks once over the API-mode fake.
- [experiment:timely-startup-checks] 2026-12-30 STY-305/round-one-reviewers counter | delivery agent, Claude Opus 5.6, high | 97624fd9b | read each new worker's status three minutes after its launch | one of the four had reported by then and the other three were read at about three minutes | none, every worker had started | STY-305 Delivery
