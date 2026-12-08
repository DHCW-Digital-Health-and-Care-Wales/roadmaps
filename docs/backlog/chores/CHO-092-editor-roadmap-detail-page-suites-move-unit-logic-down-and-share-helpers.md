# CHO-092: Editor roadmap-detail page suites move hook/component logic down, remove cross-seam duplicates and share setup helpers

- **Status**: Proposed — `CHO-014` D15 follow-up split from `CHO-086` by `$refine-sizing` (2026-12-08)
- **Type**: Refactor
- **Area**: Features/UI (tests only)
- **Epic**: standalone
- **Parent**: CHO-014
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006
- **Suggested model**: Sonnet — adds direct hook/component tests for `useMovedMark` (`moved-mark.ts`) and `field-name.tsx`, trims cross-seam repeats in `roadmap-detail-page-*` suites, and exports shared page-test helpers from `testing/roadmap-page.ts`
- **Delivered**: _(PR link in merge history)_

## Summary

Fifteen `roadmap-detail-page-*.test.tsx` suites (~11,000 lines) carry ~1,100–1,250 lines of slow full-page renders that duplicate lower seams or test hook/component logic at the page layer: `moved-mark` boots the full page 22 times for keep/clear transitions in `editing/moved-mark.ts` (a 152-line `useMovedMark` React hook with no direct hook test); `field-icons` boots the full page 11 times for an untested 40-line `components/field-name.tsx`; `choosing-organisations` stacks `STY-034` and `STY-038` without folding; four files repeat `ProductDetails`/`RoadmapFacts` assertions; and `main()`/`card()`/`titlesUnder()`/`publish()` helpers are copy-pasted across detail-page suites instead of exported from `testing/roadmap-page.ts`. Done looks like: `useMovedMark` (`moved-mark.ts`) and `field-name.tsx` have direct hook/component tests, each detail-page suite keeps only page-level wiring/focus/announcement checks, and touched detail-page suites use shared helpers from `testing/roadmap-page.ts`.

## Measurement

At commit `89fa8d21` (estimates to re-verify case by case at delivery, `CHO-014` D12):

| Area                                                               | Measurement                                                                                                                                                                                                                                                                                                                                            | Verdict                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `roadmap-detail-page-{moved-mark,field-icons}.test.tsx`            | 998 lines (`moved-mark` 649L, 22 full-page renders for keep/clear state transitions in the 152L `useMovedMark` hook `editing/moved-mark.ts`; `field-icons` 349L, 11 full-page renders for 40L `components/field-name.tsx`)                                                                                                                             | Add a direct `useMovedMark` hook/state-transition test (`editing/moved-mark.test.ts` ~100–130L) and `components/field-name.test.tsx` (~40L); slim both page suites to wiring tests (~350–450L / 25–27 full-page renders saved) |
| `roadmap-detail-page-choosing-organisations.test.tsx`              | 581 lines: `STY-034` (`L113–296`) and `STY-038` (`L298–581`) stacked without folding + re-tests `sort-organisations`, `pending-changes`, `OpeningField`                                                                                                                                                                                                | Merge & slim (~170L / 8 tests saved)                                                                                                                                                                                           |
| `ProductDetails` / `RoadmapFacts` / Header repeats across 4 files  | `header.test.tsx:125–150,281–291,323–335,375–383`; `editing.test.tsx:1946–1962,1985–2017`; `last-updated.test.tsx:108–122`; `items.test.tsx:308–315,464–490,757–769`                                                                                                                                                                                   | Delete/merge (~180L / 13–14 renders saved)                                                                                                                                                                                     |
| Remaining detail-page cross-seam & intra-file overlaps             | `adding.test.tsx:1352–1444`, `quick-add.test.tsx:653–708`, `editing.test.tsx:256–269` vs `540–558` (~80L); `compact.test.tsx:477–585` (~55L); `details.test.tsx:536–546,935–978` & `tags.test.tsx:525–535` (~52L); `organisations.test.tsx:47–120` (~50L); `publishing-roadmap.test.tsx:458–556` (~45L); `moving.test.tsx:413–422` (10L verbatim dupe) | Slim/merge (~290L / ~22 tests saved)                                                                                                                                                                                           |
| Copy-pasted setup helpers in touched `roadmap-detail-page-*` files | `main()`, `card()`, `titlesUnder()`, `publish()` repeated across detail-page suites                                                                                                                                                                                                                                                                    | Export from `features/roadmaps/testing/roadmap-page.ts` and adopt across the touched detail-page files (~120–150L saved)                                                                                                       |

## Acceptance criteria

### S1: `useMovedMark` and `field-name.tsx` are tested at their lowest seams

**Given** `editing/moved-mark.ts` (`useMovedMark`) and `components/field-name.tsx`
**When** the chore is delivered
**Then** `editing/moved-mark.test.ts` holds `useMovedMark`'s keep/clear state-transition cases and `components/field-name.test.tsx` holds `field-name.tsx`'s component cases, and `roadmap-detail-page-moved-mark.test.tsx` and `roadmap-detail-page-field-icons.test.tsx` keep only page-level wiring checks.

### S2: Roadmap-detail page suites drop cross-seam duplicates and share helpers

**Given** the `roadmap-detail-page-*.test.tsx` files in Measurement and `features/roadmaps/testing/roadmap-page.ts`
**When** the chore is delivered
**Then** the duplicated cases in Measurement are merged or removed while preserving every focus, announcement, card and wiring assertion
**And** `main`, `card`, `titlesUnder` and `publish` are exported from `features/roadmaps/testing/roadmap-page.ts` and used by the touched detail-page suites.

### S3: All editor checks pass and `CHO-014` guarantees hold

**Given** `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:test`, and `pnpm knip`
**When** the chore is delivered
**Then** every check passes and `CHO-014` S4, S5, S8 and S9 hold for every cut.

## Decisions

- **D1** (owner, 2026-12-08, `$refine-sizing`): split from `CHO-086` as a `CHO-014` sub-chore isolating `roadmap-detail-page-*` suites and shared `roadmap-page.ts` helpers.

## Out of scope

- `roadmaps-api`/`components`/`app`/`domain`/`msw-server.test.ts` (`CHO-086`) and `families-page`/`roadmaps-page*`/`navigation`/`hooks`/`auth`/fake self-tests (`CHO-093`).
- Sheets-only detail-page blocks retired in `EPC-028` (`CHO-014` D13).
- Any change to editor production code.
