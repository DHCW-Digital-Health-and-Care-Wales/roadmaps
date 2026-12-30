# STY-304: See what publishing would change before confirming it

- **Status**: Done
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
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
  [question 6](../../../analysis/review-changes-header-ux-analysis.md#outcome)): the confirmation
  repeats the briefing's summary and named removals.
- **D2** (agent, 2026-12-30): a delivery of its own, ahead of STY-303, over a part of it, so
  that publishing never sits above the briefing on a phone without the removals in the
  confirmation.
- **D3** (agent, 2026-12-30): a confirmation too long for the screen starts focus on its heading, an
  exception to STY-293 S3. Focusing **Cancel** either scrolls past the removals or leaves focus out
  of sight, against STY-293 S6. Pinning the buttons on a phone was rejected, since every dialog
  shares that part.
- **D4** (agent, 2026-12-30): the summary comes first in the confirmation. The prototype puts it
  last, under the save and what it replaces, where a long save note or a short window pushes it out
  of sight, against S2.

## Starting point

Audited at `b2965dd5e`.

- The comparison and the words for a removal already exist: `briefingLine` and `CoverNote` in
  `features/roadmaps/comparison/`.
- **Other things make the confirmation long too**: a long save note, a short desktop window, and
  warnings that arrive after it opens.

## Out of scope

- **The full briefing in the confirmation**: it is one step back, on **Changes**.

## Delivery

### Departures

- **S3** (agent): a confirmation without the summary changes in one way. Where its text scrolls on
  its own, that text is now a named stop for the keyboard with a visible focus, as in the other
  dialogs. Browsers that make such text a stop by themselves gave it neither.
- **The prototype's heading** (agent): it said _Changes going live_ (_Newidiadau sy'n mynd yn fyw_).
  The glossary avoids "go live" for **Publish**, and the public site changes only at its next update.

### Contract for dependents

- `BriefingSummary` (`features/roadmaps/comparison/`) is the count and the named removals, on
  **Changes** and in the confirmation. A change to the briefing's words reaches both.
- `PublishVersionDialog` takes the reviewed pair as `review`. Without it, or with no change to name,
  there is no summary and focus starts on **Cancel** as before (S3).
- `useFocusInSight` (`features/roadmaps/editing/`) chooses between the heading and **Cancel**, and
  again as notices come and go, until the person moves focus or scrolls (S2, D3).
- The API-mode fake's `moreRemovals(count)` has the draft remove more items.
- New Welsh to review: _Newidiadau i'w cyhoeddi_.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `roadmap-comparison-review.test.tsx` (the summary on the full draft, and on **Changes** in Welsh) |
| S2 | `publish-confirmation.spec.ts` (phone, wider screen and passing notices), `use-focus-in-sight.test.tsx` |
| S3 | `roadmap-comparison-review.test.tsx` (only the date changed), `roadmap-snapshot-page-publishing.test.tsx` (one version, with no pair to compare) |
| S4 | `roadmap-comparison-review.test.tsx` (withholds publication after the opening check finds a change, where the page says why) |

### Observations

- [experiment:timely-startup-checks] 2026-12-30 STY-304/two-review-rounds counter | delivery agent, Claude Opus 5.6, high | 4e9ef8ee2 | read each new worker's status three minutes after its launch | round 1's four launched together, one had reported and the other three were read at about three minutes; round 2's four were read together at about two | none, every worker had started | STY-304 Delivery
