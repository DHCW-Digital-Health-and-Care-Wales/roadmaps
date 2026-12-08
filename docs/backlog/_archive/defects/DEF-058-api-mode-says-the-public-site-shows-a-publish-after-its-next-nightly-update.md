# DEF-058: API mode says the public site shows a publish after its next nightly update

- **Status**: Done
- **Severity**: Low — wrong timing promise in API-mode notices of an editor not yet hosted
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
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

## Delivery

### Departures

- **Catalogue key prefix drift** (agent): Cause listed five keys under `roadmaps.state.*`,
  whereas the catalogues hold them under `roadmaps.publishRoadmap.*`
  (`roadmaps.publishRoadmap.confirm.note.{publish,unpublish}`,
  `roadmaps.publishRoadmap.notice.{published,savedAndPublished,unpublished}`). All eleven
  keys are branched under their live catalogue paths.
- **Natural phrasing in full sentences** (agent): Eight of the eleven English sentences
  name "the public site" as the subject or unambiguous antecedent, so their API variants
  use _"after its next update."_ (matching Reproduce's Expected wording without repeating
  _"the public site"_ twice). The three sentences whose subject is _"It"_ (the roadmap:
  `publishRoadmap.confirm.note.{publish,unpublish}` and
  `publishRoadmap.notice.unpublished`) use _"after the site's next update."_ so _"its"_
  cannot read as the roadmap's own update. Welsh drops _"dros nos"_ to read
  _"ar ôl ei diweddariad nesaf."_ (where unmutated feminine `ei` refers unambiguously to
  `y wefan gyhoeddus`).
- **Centralised selector** (agent): All eleven `*Api` sibling keys are selected through one
  typed helper and hook, `publishTimingKey` / `usePublishTimingKey` in
  `apps/editor/src/features/roadmaps/publish-timing-key.ts`, keeping `useAuth().mode`
  branching in one place for both `t()` and `<Trans>`.
- **Factual correction to `copywriter` pattern example** (agent):
  `.agents/skills/copywriter/references/patterns.md` described the publish check as showing
  "the nightly note"; updated to "when the public site shows them" as a factual correction
  changing no rule (`copywriter/SKILL.md`, _Shapes to copy_).
- **Local E2E deferred to CI** (owner override, 2026-12-08): Full local Playwright E2E and
  full-stack container runs were skipped locally by owner instruction in favour of CI; both
  named full-stack E2E specs (`editing-roadmap.spec.ts` and
  `saving-and-publishing-roadmap.spec.ts`) were updated to assert the neutral API-mode
  wording.

### Contract for dependents

- Any new publish, unpublish, family-change or list-match confirmation or notice that
  mentions when the public site updates selects its key through `usePublishTimingKey()`
  (`apps/editor/src/features/roadmaps/publish-timing-key.ts`); `publish-timing-key.test.ts`
  fails if any catalogue string promises a nightly update without being registered there.
- `EPC-028`, retiring Google Sheets: replace each of the eleven base keys in `en.ts` and
  `cy.ts` with its `*Api` string, delete the eleven `*Api` keys and `publish-timing-key.ts`,
  and unwrap `timingKey(...)` calls in the seven components.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/features/roadmaps/publish-timing-key.test.ts` (`uses neutral timing copy in API mode for all eleven keys, never promising a nightly update (S1)`, `covers every catalogue string that promises a nightly update`, en and cy, and `names the site rather than ambiguous 'its' when 'It' is the roadmap in English`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-editing.test.tsx` (`uses neutral timing copy in API mode's publish dialog and confirmation notice (DEF-058 S1)`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-publishing-roadmap.test.tsx` (`uses neutral timing copy for publishing a roadmap in API mode`); `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-matching.test.tsx` (`uses neutral timing copy for a published roadmap in API mode (DEF-058 S1)`); `apps/editor/src/features/roadmaps/pages/families-page.test.tsx` (`uses neutral timing copy when changing a family with published roadmaps in API mode`); `apps/editor/src/features/roadmaps/families/family-outcome-notice.test.tsx` (Welsh `<WrittenText>` marking on `changedPublic` in `api` mode). Every regression failed red before the fix. Full-stack E2E specs `apps/editor/tests/e2e/full-stack/editing-roadmap.spec.ts` and `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` updated (deferred to CI per owner override). |
| S2       | `apps/editor/src/features/roadmaps/publish-timing-key.test.ts` (`keeps Google Sheets mode's nightly-update wording unchanged for all eleven keys (S2)`, en and cy); `apps/editor/src/i18n/catalogue.test.ts` (key parity across `en` and `cy`); existing Sheets-mode page tests in `roadmap-detail-page-editing.test.tsx`, `roadmap-detail-page-publishing-roadmap.test.tsx`, `roadmap-detail-page-matching.test.tsx` and `families-page.test.tsx` all stay green unchanged (`family-outcome-notice.test.tsx` was updated to wrap `AuthProvider`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
