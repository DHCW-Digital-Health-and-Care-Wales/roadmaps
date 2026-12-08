# DEF-046: The API-mode editor names Google and the spreadsheet in its roadmap messages

- **Status**: Done
- **Severity**: Low — wrong advice in messages of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (Done; preferred order — single copy pass once parity editing lands, D1)
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — copy in both catalogues, with the copywriter skill, and
  a choice of string per data source where one sentence can't serve both
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, which signs in through the API and keeps roadmaps in its database, some
roadmap messages still speak of a connected spreadsheet and a Google account. A tenant
with no roadmaps says the connected spreadsheet lists none, and once a roadmap can be
added on the API (STY-129), a role refused the write is told its Google account isn't
allowed and to ask the spreadsheet owner for edit access. A Viewer or Product Lead is
sent to someone who doesn't exist. Nobody sees it yet: no API-mode editor is hosted.

## Reproduce

At commit `b563cfc2` on the default branch:

1. Build the editor in API mode and sign in as a member of a tenant with no roadmaps
   (FakeApi with `roadmaps.set("dhcw", [])`).
2. Open `/#/dhcw/`.

**Expected**: an empty list that names no spreadsheet.
**Actual**: "No roadmaps yet. The connected spreadsheet doesn't list any roadmaps yet."

Once STY-129 is on the default branch, also:

3. As a member whose role loses `roadmaps:create` after the page opened, open "Add a
   roadmap", fill it in and choose "Add roadmap" (the API refuses with
   `authz.forbidden`).

**Expected**: a refusal that says the role doesn't allow adding roadmaps.
**Actual**: "This Google account isn't allowed to add roadmaps. Ask the spreadsheet owner
for edit access."

## Cause

_Verified._ The catalogue has one string for each message, written for Sheets mode
(`docs/operations/replacing-google-sheets.md`, step 5, plans the rewording); the API
mode screens that reach them choose no other.

- `rg -n 'spreadsheet|Google' apps/editor/src/i18n/locales/en.ts` — 34 sites, of which
  API mode reaches `roadmaps.empty.description` (`RoadmapsEmptyState`),
  `roadmaps.items.invalidData`, `roadmaps.writeFailure.forbidden`, `.not-found`,
  `.invalid-data`, `roadmaps.writeFailure.publish["invalid-data"]`,
  `roadmaps.writeFailure.add["invalid-data"]`, `roadmaps.families.unavailable.description`,
  `roadmaps.waiting.description`, and `errors.forbidden`, `errors["not-found"]`,
  `errors["invalid-data"]`; the rest are Sheets mode's connection, protected-range and
  sync-check messages (plus existing `*Api` keys).

## Acceptance criteria

### S1: No API-mode roadmap or list screen names Google or a spreadsheet (D1, D2, R1 Q11a)

**Given** the editor built in API mode (`VITE_DATA_SOURCE=api`) in both English (`en`) and Welsh (`cy`)
**When** any reachable roadmap, item or list empty state, write refusal, load error or waiting notice renders
**Then**:

- Messages where neither data source needs naming (such as `roadmaps.empty.description`) use one source-neutral sentence for both builds (following the `copywriter` skill in `en.ts` and `cy.ts`)
- Messages where actionable recovery advice differs between data sources (such as `writeFailure.forbidden`, `errors.forbidden`, `writeFailure["not-found"]`, `errors["not-found"]`, and invalid-data / waiting messages) provide `*Api` variants naming permissions / asking an Admin (with zero mention of Google or a spreadsheet), selected in one data-source-aware place rather than scattered component ternaries
- Google Sheets mode keeps its existing accurate spreadsheet-owner advice unchanged until `EPC-028` removes Sheets

### S2: Regression tests hold API-mode and Sheets-mode copy in English and Welsh

**Given** the updated `en.ts` and `cy.ts` catalogues and data-source message selector
**When** unit and component tests run
**Then**:

- Empty-state and forbidden/not-found/invalid-data tests verify API mode renders no `"Google"` or `"spreadsheet"` (and Welsh equivalents) while Sheets mode keeps its spreadsheet wording, and both catalogues stay complete and key-aligned (`ADR-008`)

## Decisions

- **D1** (owner, 2026-12-05, Sheets-mode API parity planning; answers earlier Q2): fix all
  API-mode Google/spreadsheet strings in one pass alongside
  [DEF-044](DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md) at
  the end of Sheets-mode parity (`STY-150`), rather than message by message as each story
  makes them reachable.
- **D2** (owner, 2026-12-06, grilling R1 Q11a, with Opus; answers Q1): use one source-neutral string where neither data source needs naming (`roadmaps.empty.description`), and add `*Api` variants selected in one data-source-aware place where recovery advice differs ("Ask an Admin…" vs "Ask the spreadsheet owner…"), keeping Sheets mode accurate until `EPC-028`.
- **D3** (agent, 2026-12-08, CHO-093): `families-page.test.tsx`'s "keeps %s's open form
  once a session check finds the role lost lists:edit…", S1's evidence, is now "keeps
  %s's open form, with what was typed, once a session check finds the role lost
  lists:edit, shows the families read-only, and says so once the write is refused", and
  holds the same assertions.

## Delivery

### Departures

- **What API mode reaches, at `39908f0a`** (agent): Cause lists `invalid-data` messages
  (`errors`, `roadmaps.items.invalidData`, `writeFailure` and its `publish` and `add`
  forms), `roadmaps.families.unavailable.description` and `roadmaps.waiting.description`
  as reached in API mode. None is: the API's adapter maps no answer to `invalid-data` or
  `protected` (`api-error.ts`), `ApiRoadmapRepository.listFamilies` never answers `null`,
  and the start page that holds the waiting notice shows only in Google Sheets mode
  (`home-page.tsx`). API mode reaches the empty list, `forbidden` and `not-found`. The
  selector still words all four kinds whose recourse is the data source's keeper
  (`forbidden`, `protected`, `not-found`, `invalid-data`) for API mode, so none names the
  spreadsheet should a later answer reach it. `families.unavailable` and `waiting` keep
  their one Google Sheets string.
- **Where the words are chosen** (agent): one hook, `useFailureMessages()` in
  `apps/editor/src/features/roadmaps/failure-messages.ts` (which replaces
  `write-failure-message.ts`), reads the tab's data source; its API words are two
  catalogue groups, `errorsApi` and `roadmaps.writeFailureApi`, typed by
  `SOURCE_WORDED_ERROR_KINDS` (`apps/editor/src/lib/errors.ts`), rather than one `*Api` key
  beside each.
- **No admin for a format fault** (agent): D2 sends API mode's reader to an admin. An
  admin can't fix data the API sent in the wrong shape, so API mode's `invalid-data`
  says to try again later.
- **"After its next nightly update" stays** (agent): STY-134 and STY-142 left this
  wording, in API mode's publish, family-change and "Make it match" notices, to DEF-046. This record's scope (S1, D2) is
  Google and the spreadsheet only, and when the public site shows an API-mode publish is
  the owner's to say, so it moves to
  [DEF-058](../../defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md)
  (Needs triage).
- **A pattern the copy made false** (agent): the copywriter skill's
  `references/patterns.md` quoted the old empty-list sentence; it quotes the new one, as
  that skill asks of a copy change.

### Contract for dependents

- A read or write failure's words come from `useFailureMessages()` (`write(subject,
kind)`, `load(subject, kind)`), never ``t(`errors.${kind}`)`` or
  `roadmaps.writeFailure.*` directly, so a surface can't show Google Sheets' recourse in
  API mode.
- `EPC-028`, retiring Google Sheets: drop the selector's Sheets branch, fold
  `errorsApi` and `roadmaps.writeFailureApi` into `errors` and `roadmaps.writeFailure`,
  and delete `SOURCE_WORDED_ERROR_KINDS`.
- `roadmaps.empty.description` names no data source, in either build.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/features/roadmaps/failure-messages.test.ts` (`send API mode to an admin, naming the role's permission`, `send Google Sheets mode to the spreadsheet's owner, as before`); `roadmaps-page.test.tsx` (`explains when there are no roadmaps, naming no data source`, en and cy); `roadmaps-page-adding.test.tsx` (`keeps an open form when a session check finds the role lost roadmaps:create…`); `families-page.test.tsx` (`keeps %s's open form once a session check finds the role lost lists:edit…`); `apps/editor/src/app/api-mode.test.tsx` (`API mode's roadmap messages, naming neither Google nor a spreadsheet`: the empty list and a refused list read, through the API adapter). Each page and app test failed before the fix, and the unit test had no module to call |
| S1       | `apps/editor/tests/e2e/structure.spec.ts-snapshots/main-empty.aria.yml` and `main-empty-cy.aria.yml`: Google Sheets mode's empty list, with the neutral sentence in en and cy; `apps/editor/tests/e2e/api/editing-roadmap.spec.ts` (`a roadmap the Product Lead may no longer edit refuses their changes…`): API mode's refused publish sends the Product Lead to an admin                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S2       | `failure-messages.test.ts` (`in API mode, in %s`: every write subject and load subject by every `AppErrorKind`, en and cy, matching no Google, Sheets, spreadsheet or _taenlen_; `keep naming the spreadsheet in Google Sheets mode where its owner can act`); `apps/editor/src/i18n/catalogue.test.ts` (same keys in `en` and `cy`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
