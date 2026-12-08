# DEF-058: API mode says the public site shows a publish after its next nightly update

- **Status**: Proposed — triaged and grilled in rounds 1–2 with Opus (owner, 2026-12-07, D1);
  standalone PR ready to select
- **Severity**: Low — wrong timing promise in API-mode notices of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — copy in both catalogues (`en.ts`, `cy.ts`), `mode === "api"`
  branching and E2E notice update
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, publishing a roadmap's changes, publishing or unpublishing the roadmap, changing a
family its published roadmaps show, and making a roadmap match its family and category each say
the public site shows it "after its next nightly update". That promise belongs to the Google
Sheets deploy schedule, whereas API mode's rebuild cadence is owned by the public site's deploy
and should not be hard-coded in the editor. Branching the eleven API-mode confirmations and
notices in English and Welsh to neutral wording (_"after the public site's next update"_) keeps
Sheets mode unchanged while making API mode accurate regardless of rebuild schedule.

## Reproduce

At commit `39908f0a` on the default branch:

1. Build the editor in API mode and sign in as a Product Lead assigned to a roadmap
   (FakeApi).
2. Change an item and choose "Publish changes", then confirm.

**Expected**: a confirmation stating neutrally that the public site shows the change after its
next update (not promising a fixed nightly schedule).
**Actual**: "Changes published. The public site shows them after its next nightly
update." (`apps/editor/tests/e2e/api/editing-roadmap.spec.ts`, `PUBLISHED_NOTICE`).

## Cause

_Verified._ One string per notice, written for Google Sheets mode; API mode's publish
notices choose no other.

- `rg -n 'nightly update' apps/editor/src/i18n/locales/en.ts` — 11 string keys (plus 1 comment
  at line 1032): `roadmaps.lists.match.confirm.description`,
  `roadmaps.lists.match.notice.matchedPublic`, `roadmaps.state.confirm.note.publish`,
  `roadmaps.state.confirm.note.unpublish`, `roadmaps.state.notice.published`,
  `roadmaps.state.notice.savedAndPublished`, `roadmaps.state.notice.unpublished`,
  `roadmaps.publish.dialog.note.publish`, `roadmaps.publish.notice.published`,
  `roadmaps.families.confirm.public`, `roadmaps.families.notice.changedPublic`.

## Acceptance criteria

### S1: API-mode publish, unpublish, family and match confirmations and notices use neutral timing copy

**Given** the editor running in API mode (`useAuth().mode === "api"`) in English or Welsh
**When** a user opens the confirmation dialog or completes any of: publishing pending edits,
publishing a roadmap, saving and publishing a roadmap, unpublishing a roadmap, changing a family
that published roadmaps use, or making a published roadmap match its family and category
**Then** each of the eleven confirmations and notices uses neutral timing copy (_"after the public
site's next update"_ in English and natural Welsh written via the `copywriter` skill in `cy.ts`),
never promising a _"nightly update"_
**And** the API-mode full-stack E2E specs
(`apps/editor/tests/e2e/full-stack/editing-roadmap.spec.ts` and
`apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts`) assert the updated
wording.

### S2: Google Sheets mode copy stays unchanged

**Given** the editor running in Google Sheets mode (`useAuth().mode !== "api"`) in English or
Welsh
**When** a user views any of those eleven confirmations or notices
**Then** the existing _"after its next nightly update"_ English and Welsh strings remain unchanged.

## Decisions

- **D1** (owner, 2026-12-07, grilling R1 #6a & R2 #16a, after consulting Opus): fix as a
  standalone PR outside `STY-157`–`STY-160`, branching all eleven API-mode confirmations and
  notices in `en.ts` and `cy.ts` to neutral timing wording (_"after the public site's next
  update"_) while leaving Google Sheets mode's _"after its next nightly update"_ copy intact.
