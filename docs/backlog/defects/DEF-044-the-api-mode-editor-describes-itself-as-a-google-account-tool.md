# DEF-044: The API-mode editor describes itself as a Google-account tool

- **Status**: Needs grilling — owner sequenced in one API-mode copy pass with `DEF-046`
  after `STY-150` (D1); wording open questions remain
- **Severity**: Low — a wrong description in link previews of an editor not yet hosted
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (preferred order — single copy pass once parity editing lands, D1)
- **Binding ADRs**: none
- **Suggested model**: Haiku — one string in one file, once the wording is chosen
- **Delivered**: _(add on delivery)_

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

## Open questions _(while Needs grilling)_

- **Q1**: Should the description name no sign-in at all ("Manage your product roadmaps"),
  so one string serves both builds, or should each build say how it signs in?
- **Q2**: Is a description for search wanted at all, for an editor only DHCW staff use?

## Decisions

- **D1** (owner, 2026-12-05, Sheets-mode API parity planning): address this description
  together with
  [DEF-046](DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)
  in one API-mode copy pass at the end of Sheets-mode parity (`STY-150`).
