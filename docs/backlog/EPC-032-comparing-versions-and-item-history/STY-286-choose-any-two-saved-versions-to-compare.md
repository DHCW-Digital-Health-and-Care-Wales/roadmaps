# STY-286: Choose any two saved versions to compare

- **Status**: Proposed — the design and its details are agreed
- **Type**: Feature
- **Area**: Domain + Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-278 (hard)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-015 §Publication, §STY-147
  amendments
- **Delivered**: _(PR link in merge history)_

## Summary

**Compare with…** on a saved version offers the most useful versions first. **Another
version…** opens Version history to choose any other save. Readers can change their choice
without leaving the comparison, including one opened from the shared draft.

## Scope

Complete S2, S7, S9 and S11 for the menu and picker. A copied link keeps both saved IDs
and which version the reader started from, or that they started on the shared draft. Keep
STY-278's loading, failure and expired-session behaviour (S8) when changing the pair.

## Acceptance criteria

### S1: Compare with… offers the useful versions first

**Given** a roadmap with several saved versions, and one of them open
**When** a member opens **Compare with…**
**Then** the menu offers the version before it, what the public sees now and the latest
draft, where there is one, each named, dated and listed once, then **Another version…** where
there are more (S10)
**And** it never offers the version that is open
**And** when there is no other version, it says so.

### S2: The comparison says which two versions it shows

**Given** the menu is open
**When** the member chooses a version
**Then** the page is headed **Compare versions**, on the saved version's framed paper, with
the older version as **From** and the newer as **To**, whichever was opened first
**And** each shows when it was saved, by whom, its note, and whether it is the published
version, the latest draft or an earlier one
**And** on a phone, who saved them and why opens on request
**And** where two versions were saved on the same day, every place that gives their dates
gives their times too.

### S7: A comparison can be left, changed and shared

**Given** a comparison
**When** the member chooses **Stop comparing**
**Then** they return to the saved version they started from
**And** **Compare with…** changes the other version without leaving first
**And** a colleague who follows its copied link through sign-in sees the same comparison, and
both buttons do the same for them.

### S9: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, or a 320 px screen, or no mouse
**When** a member makes a comparison
**Then** all of it has Welsh copy, the menu and panels work by keyboard with focus always in
view, and nothing scrolls sideways
**And** a changed text is named as the epic's _Words_ sets out: with the interface in Welsh, an
edit to an English description that has no Welsh is "Disgrifiad", and one that has Welsh is
"Disgrifiad (Saesneg)".

### S10: Another version… chooses from Version history (grilling Q3)

**Given** a roadmap saved every week for a year
**When** a member chooses **Another version…**
**Then** the **Version history** panel opens, and says which version the one they choose will be
compared with
**And** it shows each save's date, author and note, with **Published versions** and **Load older
versions**, as it does today
**And** choosing a version opens the comparison, and the version it would be compared with is
marked and can't be chosen
**And** closing the panel instead returns focus to **Compare with…**
**And** opened by **History**, the panel still opens the version chosen.

### S11: The shared draft's page leads straight to what has changed (grilling Q2)

**Given** a published roadmap whose shared draft is ahead of what the public sees
**When** any member opens the shared draft's page
**Then** the strip that says so offers **See what's changed**, which compares the published
version with the latest draft
**And** it isn't offered when the draft has nothing unpublished, or the roadmap isn't published
**And** the member's own private edits are not in the comparison
**And** there, **Stop comparing** goes back to the shared draft, and **Compare with…** keeps the
latest draft and changes the other version.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): take S1 and S10 from `STY-278`
  and complete the shared scenarios here. Its D2, D4, D6 and D7 apply. Keep one comparison
  page whichever way the member arrived.

## Starting point

_Audited at `e7dd73190`._

- `GET …/snapshots?beforeRevision=<revision>&limit=1` finds the version before any other in
  one read, however old it is.
- `SnapshotHistoryRow` draws the version marked **Viewing** as plain text, not a link, which is
  what S10 needs for the version that can't be chosen.
