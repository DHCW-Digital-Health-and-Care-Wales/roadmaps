# DEF-046: The API-mode editor names Google and the spreadsheet in its roadmap messages

- **Status**: Needs grilling — owner sequenced in one API-mode copy pass with `DEF-044`
  after `STY-150` (D1); Q1 wording choice remains open
- **Severity**: Low — wrong advice in messages of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (preferred order — single copy pass once parity editing lands, D1)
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
  API mode reaches `roadmaps.empty.description` (`RoadmapsEmptyState`) and
  `roadmaps.writeFailure.forbidden` and `.not-found`
  (`writeFailureMessage`, from the add-a-roadmap form's failure); the rest are Sheets
  mode's connection, list and publishing messages, which API mode does not reach until
  EPC-027 serves those writes.

## Open questions _(while Needs grilling)_

- **Q1**: Should the messages name no data source at all, so one string serves both
  builds, or should API mode have its own (a role, an Admin) beside Sheets mode's?

## Decisions

- **D1** (owner, 2026-12-05, Sheets-mode API parity planning; answers earlier Q2): fix all
  API-mode Google/spreadsheet strings in one pass alongside
  [DEF-044](DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md) at
  the end of Sheets-mode parity (`STY-150`), rather than message by message as each story
  makes them reachable.
