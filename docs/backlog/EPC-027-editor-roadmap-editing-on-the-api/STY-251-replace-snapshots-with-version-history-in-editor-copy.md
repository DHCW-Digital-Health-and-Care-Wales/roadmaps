# STY-251: Replace Snapshots with History and Version history in editor copy

- **Status**: Proposed — owner selected History, Version history and saved versions taxonomy on 2026-12-19; ready to deliver after STY-250
- **Type**: Copy + Docs
- **Area**: Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-250 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §History, §Publication
- **Suggested model**: Sonnet — focused bilingual copy rename across the history trigger, Version history panel and unreadable-version notice, plus glossary and test updates
- **Delivered**: _(PR link in merge history)_

## Summary

Retires the technical word "snapshot" (`ciplun` in Welsh) from user-facing editor copy, aligning the remaining panel chrome with the "version" and "version history" language the editor already uses across its save dialog, read-only version pages and publication flows. The trigger button reads **History** (`Hanes`), the side panel is titled **Version history** (`Hanes fersiynau`), and its filter tabs read **All versions** and **Published versions** (`Pob fersiwn` and `Fersiynau a gyhoeddwyd`), with **Load older versions** for pagination. Internal API routes, domain types, catalogue keys and shareable snapshot URLs stay unchanged.

## Scope

Bilingual catalogue copy in `apps/editor/src/i18n/locales/` (`roadmaps.snapshots.history.*` and `roadmaps.publishVersion.notice.unreadableBody`, with no runtime behaviour or component logic changes), alignment of live product vocabulary in `docs/GLOSSARY.md` on delivery, updated string assertions across unit/component, API-mode and full-stack editor tests, and before/after UI screenshots of the draft header, framed-paper banner and **Version history** panel.

## Acceptance criteria

### S1: Every history trigger and recovery reference uses "History" ("Hanes" in Welsh)

**Given** an active roadmap in API mode on its draft page or any read-only saved version page (after `STY-250`'s unified framed-paper layout)
**When** any tenant member views the draft header status slot, the framed-paper version banner, the snapshot load-failure recovery panel (`3L5`), or the unreadable publish-version notice
**Then** the default history trigger button (`roadmaps.snapshots.history.trigger`) reads **`History`** in English and **`Hanes`** in Welsh with `<HistoryIcon />` unchanged
**And** the unreadable publish-version notice (`roadmaps.publishVersion.notice.unreadableBody`) reads `"This saved version couldn't be read to publish. Choose another version from History."` in English and `"Doedd dim modd darllen y fersiwn hon a gadwyd i'w chyhoeddi. Dewiswch fersiwn arall o Hanes."` in Welsh
**And** explicit **Choose another version** overrides (`3R2` unreadable snapshot page and `PublishVersionNotice`) keep their wording unchanged, and Google Sheets mode continues to render no history UI

### S2: The history panel speaks "Version history" and "versions" across every state

**Given** a tenant member opens the history panel on desktop or phone in English (`en`) or Welsh (`cy`)
**When** viewing the panel title, segmented filter, list landmark, off-page viewing heading, empty state, loading states, pagination button and announcement, or error/expired/unavailable recovery states
**Then** the `roadmaps.snapshots.history.*` strings below use the settled English and Welsh copy (keeping unchanged keys such as `neverPublishedSelection*`, `nonePublished`, `openVersionSuffix`, `markers.*` and `done` as-is):

| Key               | English (`en.ts`)                                                  | Welsh (`cy.ts`)                                                                                              |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `trigger`         | `History`                                                          | `Hanes`                                                                                                      |
| `title`           | `Version history`                                                  | `Hanes fersiynau`                                                                                            |
| `listLabel`       | `Saved versions`                                                   | `Fersiynau a gadwyd`                                                                                         |
| `filterLabel`     | `Filter version history`                                           | `Hidlo hanes fersiynau`                                                                                      |
| `filterAll`       | `All versions`                                                     | `Pob fersiwn`                                                                                                |
| `filterPublished` | `Published versions` _(unchanged)_                                 | `Fersiynau a gyhoeddwyd` _(unchanged)_                                                                       |
| `viewingHeading`  | `Viewing {{date}} — load older versions to reach it in this list.` | `Wrthi'n gweld {{date}} — llwythwch fersiynau hŷn i weld y fersiwn hon yn y rhestr.`                         |
| `noneSaved`       | `No saved versions yet.`                                           | `Does dim fersiynau wedi'u cadw eto.`                                                                        |
| `showAll`         | `Show all versions`                                                | `Dangos pob fersiwn`                                                                                         |
| `loadOlder`       | `Load older versions`                                              | `Llwytho fersiynau hŷn`                                                                                      |
| `loading`         | `Loading version history…`                                         | `Wrthi'n llwytho hanes fersiynau…`                                                                           |
| `loadingOlder`    | `Loading older versions…`                                          | `Wrthi'n llwytho fersiynau hŷn…`                                                                             |
| `loadedOlder`     | `Loaded {{count, number}} older version.` / `…older versions.`     | `_zero`: `Dim fersiynau hŷn wedi'u llwytho.`; `_one`–`_other`: `Wedi llwytho {{count, number}} fersiwn hŷn.` |
| `loadFailed`      | `Couldn't load version history`                                    | `Doedd dim modd llwytho hanes fersiynau`                                                                     |
| `refreshFailed`   | `Couldn't refresh version history`                                 | `Doedd dim modd adnewyddu hanes fersiynau`                                                                   |
| `loadOlderFailed` | `Couldn't load older versions`                                     | `Doedd dim modd llwytho fersiynau hŷn`                                                                       |
| `expired`         | `Sign in again to load version history.`                           | `Mewngofnodwch eto i lwytho hanes fersiynau.`                                                                |
| `unavailable`     | `Version history isn't available for this roadmap.`                | `Dydy hanes fersiynau ddim ar gael ar gyfer y map trywydd hwn.`                                              |

**And** zero user-facing string values matching `snapshot`, `ciplun`, `giplun`, `chiplun` or `nghiplun` (case-insensitive) remain anywhere in `en.ts` or `cy.ts`

### S3: Internal snapshot identifiers and shareable URLs stay intact while the glossary aligns on delivery

**Given** existing shareable read-only URLs (`#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`), API endpoints, domain types and catalogue keys
**When** the copy change is delivered
**Then** the hash route, API calls, domain/component identifiers and catalogue key paths stay unchanged so existing shared links continue to work without redirects
**And** `docs/GLOSSARY.md` is updated in the delivery PR: **Snapshot** states in its body that interface copy says **saved version** (or **version**) and opens the list via **History** / **Version history** (keeping `_Avoid_: Backup, copy`, matching **Scratch**'s body wording); a **Version history** entry under _Tenancy and history_ defines the panel opened by **History** (**All versions** and **Published versions**) with `_Avoid_: Snapshots (in interface copy)` (matching **Your private edits**); **Publish** quotes `"History"` in place of `"Snapshots"`; and **Save note** names the **Version history** panel

### S4: Catalogue parity, accessibility, Welsh layout and before/after screenshots hold

**Given** English (`en`) and Welsh (`cy`) locales, light and dark themes, and desktop (`1280 px`) and phone (`375 px`) viewports
**When** `pnpm editor:typecheck`, `pnpm editor:lint`, Vitest, API-mode Playwright and full-stack Playwright checks run
**Then** catalogue key, placeholder and 6-form Welsh plural parity pass with zero literal-string lint errors, every updated surface wraps cleanly with zero horizontal overflow, WCAG 2.2 AA contrast and zero axe violations, and before/after screenshots capture the draft header (`History`), framed-paper banner (`History`) and **Version history** panel (`All versions` | `Published versions`)

## Tests

Follow `apps/editor/AGENTS.md` seams:

- Update existing string/accessible-name assertions across the unit/component, API-mode accessibility/panel and full-stack Playwright tests that assert the former `"Snapshots"` / `"All snapshots"` / `"Load older snapshots"` labels (no new E2E spec needed; this is a copy rename with unchanged behaviour).
- Run `catalogue.test.ts`, `pnpm editor:typecheck`, `pnpm editor:lint` and an observed case-insensitive grep (`rg -n -i 'snapshot|ciplun|giplun|chiplun|nghiplun' apps/editor/src/i18n/locales/{en,cy}.ts`) confirming every match is a key name or comment, with zero user-facing string values remaining (recorded in Delivery's Scenario evidence).

## Decisions

- **D1** (owner, 2026-12-19, snapshots vs history taxonomy review): Retire `snapshot` (`ciplun`) from editor UI copy — superseding `STY-188` D4 and D12's **Snapshots** / **All snapshots** labels — in favour of **History** (`Hanes`) on the trigger, **Version history** (`Hanes fersiynau`) on the panel title, **All versions** | **Published versions** (`Pob fersiwn` | `Fersiynau a gyhoeddwyd`) on the filter and **version** / **saved version** throughout, aligning with `"Note for version history (optional)"` and leaving clean room for `STY-192`'s change-summary history.
- **D2** (owner, 2026-12-19, snapshots vs history taxonomy review): Keep `snapshot` as the internal domain, API, code, catalogue-key and hash-route (`#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`) term, matching how `Scratch` is hidden behind **your private edits** in `docs/GLOSSARY.md`.
- **D3** (owner, 2026-12-19, delivery sequencing): Deliver `STY-251` as a standalone follow-on story after `STY-250` (`Depends on: STY-250 (hard)`) rather than widening `STY-250` mid-delivery.
- **D4** (agent, 2026-12-19): In Welsh `cy.ts`, use bare genitive `hanes fersiynau` without a leading definite article (`Doedd dim modd llwytho hanes fersiynau`) and unmutated singular `fersiwn` after numerals in `loadedOlder_one`–`loadedOlder_other` (`f` does not mutate in Welsh); Welsh copy remains machine-assisted until the pre-launch fluent-speaker review (`copywriter` skill).

## Starting point

Audited at `7fe800e6c`:

- Only 19 string values in `en.ts` (23 in `cy.ts`, counting the 6 Welsh `loadedOlder_*` plural forms) expose `snapshot` / `ciplun` to users: `roadmaps.snapshots.history.*` and `roadmaps.publishVersion.notice.unreadableBody`. All other snapshot strings already speak **version**, **saved version** or **version history**.
- `RoadmapsErrorState` maps `snapshotHistory` and `snapshotHistoryMore` directly to `roadmaps.snapshots.history.{loadFailed,refreshFailed,loadOlderFailed,expired}` without hard-coded strings, and `SnapshotsButton` defaults to `roadmaps.snapshots.history.trigger` (with `3R2` unreadable recovery explicitly overriding `children` to `roadmaps.snapshots.unreadable.chooseAnother`).
- After `STY-250` lands, `LatestDraftSnapshotBanner` is deleted so `FramedPaperSnapshot` is the sole read-only snapshot banner rendering `SnapshotsButton`.

## Out of scope

- Renaming internal domain/component identifiers, catalogue keys, API routes or the `#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId` hash route (D2; any URL shape revisit waits for [CHO-107](../chores/CHO-107-switch-editor-from-hash-to-path-routing.md)).
- Adding publish/unpublish activity rows, publication-period timelines or side-by-side diffs ([STY-192](STY-192-side-by-side-snapshot-comparison-and-change-summary-history.md)).
- Fixing [DEF-073](../defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md) (`roadmaps.publishSnapshot.coLeadDisclosure`, tracked separately as `Needs triage`).
- Read-only snapshot visual framing and pinned-header layout ([STY-250](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md)).
