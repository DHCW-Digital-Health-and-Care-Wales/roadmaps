# DEF-058: API mode says the public site shows a publish after its next nightly update

- **Status**: Needs triage — found by the DEF-046 and DEF-044 delivery's review
- **Severity**: Low — a possibly wrong promise in notices of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — copy in both catalogues once the owner says when the
  public site shows an API-mode publish
- **Delivered**: _(add on delivery)_

## Summary

In API mode, publishing a roadmap's changes, publishing or unpublishing the roadmap,
changing a family its published roadmaps show, and making a roadmap match its family and
category each say the public site shows it "after its next nightly update". That is the Google Sheets
public site's sync. API mode's publishes land in the API's publications, which the public
site does not read until EPC-028, so when the public site shows them is not yet decided.
Two delivered stories (STY-134, STY-142) left this wording to DEF-046, whose scope, as the
owner grilled it, is Google and the spreadsheet only. Nobody sees it yet: no API-mode
editor is hosted.

## Reproduce

At commit `39908f0a` on the default branch:

1. Build the editor in API mode and sign in as a Product Lead assigned to a roadmap
   (FakeApi).
2. Change an item and choose "Publish changes", then confirm.

**Expected**: a confirmation true of when the public site shows an API-mode publish.
**Actual**: "Changes published. The public site shows them after its next nightly
update." (`apps/editor/tests/e2e/api/editing-roadmap.spec.ts`, `PUBLISHED_NOTICE`).

## Cause

_Verified._ One string per notice, written for Google Sheets mode; API mode's publish
notices choose no other.

- `rg -n 'nightly update' apps/editor/src/i18n/locales/en.ts` — 11 sites: the publish,
  save and publish, unpublish and published-state notices and confirmations, the family
  change's confirmation and notice (`roadmaps.families`), and "Make it match"'s
  (`roadmaps.lists.match`); line 1032 is a comment.

## Acceptance criteria

_Needs the owner's answer to the open question before scenarios are written._

## Open questions

- **Q1**: In API mode, when does the public site show a publish, and should the editor
  say so (a time, "soon", or nothing) until EPC-028 decides how the public site reads
  publications?

## Decisions
