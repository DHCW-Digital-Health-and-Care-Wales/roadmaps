# DEF-044: The API-mode editor describes itself as a Google-account tool

- **Status**: Done
- **Severity**: Low — a wrong description in link previews of an editor not yet hosted
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (Done; preferred order — single copy pass once parity editing lands, D1)
- **Binding ADRs**: none
- **Suggested model**: Haiku — one string in one file, once the wording is chosen
- **Delivered**: _(PR link in merge history)_

## Summary

The editor's page description, which search results and link previews show, says it
browses roadmaps "from a connected Google account". The API-mode build that the
production image serves (STY-118) signs in through the API with no Google account
connected, so the description is wrong there. Nobody sees it yet: no API-mode editor is
hosted until EPC-023's `dev` environment.

## Reproduce

At commit `c27e8f00` on the default branch:

1. Build the editor in API mode (`VITE_DATA_SOURCE=api pnpm editor:build`).
2. Read the built `index.html`'s `<meta name="description">`.

**Expected**: a description true of the API-mode editor.
**Actual**: "Browse your product roadmaps from a connected Google account."

## Cause

_Verified._ `apps/editor/index.html` holds one static description for both data sources;
Vite writes it into every build unchanged.

- `rg -n 'connected Google account' apps/editor` — 1 site: `apps/editor/index.html:7`.

## Acceptance criteria

### S1: `apps/editor/index.html` carries a source-neutral page description (D2, R1 Q11a)

**Given** `apps/editor/index.html` built for either Sheets or API mode
**When** `<meta name="description">` is read in the built document
**Then**:

- The tag stays present (so link previews in chat tools show a tidy description)
- Its `content` is a single source-neutral description true for both builds (such as `"Manage your product roadmaps."`, following the `copywriter` skill) with no mention of Google or a spreadsheet

## Decisions

- **D1** (owner, 2026-12-05, Sheets-mode API parity planning): address this description
  together with
  [DEF-046](DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)
  in one API-mode copy pass at the end of Sheets-mode parity (`STY-150`).
- **D2** (owner, 2026-12-06, grilling R1 Q11a, with Opus; answers Q1 and Q2): keep `<meta name="description">` for internal chat link previews and replace its text with one source-neutral sentence true for both Sheets and API builds.

## Delivery

### Departures

None. The description reads "Manage your product roadmaps.", S1's example.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/src/app/index-html.test.ts` (`stays, for link previews`; `names neither Google nor a spreadsheet, true of either data source`, which failed before the fix) |
| S1       | observed run: the API-mode build's `index.html` (`VITE_DATA_SOURCE=api`) carries the same `<meta name="description">`, as Vite copies it unchanged                       |
