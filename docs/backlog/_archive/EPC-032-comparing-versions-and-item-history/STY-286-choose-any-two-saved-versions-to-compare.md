# STY-286: Choose any two saved versions to compare

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Routing + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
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
- **D2** (owner, 2026-12-30, recorded as `STY-303` D6): **Stop comparing** moves into **Compare
  with…**, and stays a link where the version that menu belongs to can't be read. When it is
  offered, and where it goes, are unchanged.

## Starting point

_Audited at `e7dd73190`._

- `GET …/snapshots?beforeRevision=<revision>&limit=1` finds the version before any other in
  one read, however old it is.
- `SnapshotHistoryRow` draws the version marked **Viewing** as plain text, not a link, which is
  what S10 needs for the version that can't be chosen.

## Delivery

### Observations

- **The menu names the version that stays.** It is headed "Compare the version saved on
  6 March 2027, 10:00 with", which the mock-up doesn't have: on a comparison, "The version
  before it" could be before either of the two.
- **The menu always gives times**, so two versions of one day need no rule of their own, to
  the second where two in it share a minute.
- **A version that fits two descriptions has the first**: the version before, what the public
  sees now, then the latest draft. The version before says **Published version** as well where
  it is that.
- **On a comparison, the version already shown stays in the menu**, marked **Shown** as the
  mock-up has it, and is a link like any other in Version history. Choosing it changes nothing.
- **The menu reads each time it opens**, and keeps nothing once closed: the version before,
  the versions published last and the five newest, as one read that fails whole. It takes none
  of them from Version history's cache, which could name as public a version since replaced.
  Four versions at most are kept or offered, so any other is among the five newest, and
  **Another version…** needs no count.
- **The menu reads the roadmap again too**, after the lists, and offers nothing until it has,
  nor where the two differ on which version is public or latest: a comparison says by the
  roadmap which version is public, so it can't call one the latest draft that the menu has
  just called public. The panel reads it again as **History** does.
- **When the versions can't be read, Another version… is still there**, since the panel says
  why, tries again and handles an expired session.
- **A message in the menu isn't `aria-disabled`.** Base UI passes over such an item as the
  menu opens, which left the keyboard on the menu itself with no focus in view. The versions
  take the message's place, and its focus, once read.
- **A comparison that can't be shown offers Compare with… too**, where the version kept could
  be read. It goes back by **Stop comparing** in place of **Back to shared draft**, to
  wherever it was started.

### Contract for dependents

Everything is under `apps/editor/src/features/roadmaps/`.

- **Two addresses, one page.** `RoadmapComparisonPage` takes `startedFrom`, `"draft"` or
  `"savedVersion"`. `comparisonLinks` (`navigation/workspace-links.ts`) gives where **Stop
  comparing** goes and the address with another version. Build a link to a comparison with it
  or with `tenantLinks()`, so a new control keeps where the reader started.
- **`STY-279`, `STY-287` and `STY-280`:** `RoadmapComparisonPage` puts **Compare with…** and
  **Stop comparing** together, and `ComparisonBanner` takes them as `actions`, which the
  pinned header leaves out. `toolbar` is still what stays there. Changing the pair mounts
  `LoadedComparisonView` afresh, so what it holds starts again.
- **`STY-282` and `STY-289`:** a saved version's page passes `CompareWith` to
  `FramedPaperSnapshot` as `compareWith`. `SnapshotHistoryPanel` compares rather than opens
  when given `comparisonLinkTo`.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `comparison-offers.test.ts`; `compare-with.test.tsx` (`offers the useful versions first`, `says when the version before`, `says so when there is no other version`, `offers no version it read before`) |
| S2 | `compare-with.test.tsx` (`offers the useful versions first`, `tells apart saves of one minute`, `says a version is what the public sees now`, `offers none until the roadmap is read again`, `offers none where a version was published`); `STY-278`'s tests of the page |
| S7 | `compare-with.test.tsx` (`comes back`, `changes the other version and keeps the saved version`); `api-routing.test.tsx`; `full-stack/viewing-roadmap-snapshots.spec.ts` |
| S8, changing the pair | `compare-with.test.tsx` (`changes a version that couldn't be opened`, `keeps the keyboard's place while the versions load`, `asks once where the versions are refused`) |
| S9 | `api/accessibility.spec.ts` (320 px in Welsh by keyboard, and axe in both themes) |
| S10 | `compare-with.test.tsx` (`Another version…`); `full-stack/viewing-roadmap-snapshots.spec.ts` |
| S11 | `compare-with.test.tsx` (`keeps the latest draft where it was started from the shared draft`) |
