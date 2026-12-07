# DEF-046: The API-mode editor names Google and the spreadsheet in its roadmap messages

- **Status**: Proposed — grilled with owner (2026-12-06, R1 Q11a, with Opus); sequenced with `DEF-044` after `STY-150` (D1)
- **Severity**: Low — wrong advice in messages of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (Done; preferred order — single copy pass once parity editing lands, D1)
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — copy in both catalogues, with the copywriter skill, and
  a choice of string per data source where one sentence can't serve both
- **Delivered**: _(add on delivery)_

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
