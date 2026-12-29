# DEF-073: Welsh publish disclosure uses masculine demonstrative for `fersiwn`

- **Status**: Needs triage — found during STY-229 delivery
- **Severity**: Low — a Welsh reader sees inconsistent grammatical gender for `fersiwn` in the original standalone publish dialog
- **Area**: Editor (i18n)
- **Epic**: [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-008
- **Delivered**: _(PR link in merge history)_

## Summary

STY-294 removed the standalone dialog and its disclosure. The original steps
below apply to the cited revision. The owner can now close this defect at triage.

In the original Welsh catalogue, `roadmaps.publishSnapshot.coLeadDisclosure` writes
`y fersiwn hwn a gadwyd` (masculine demonstrative), while the surrounding draft-status and
snapshot strings treat `fersiwn` as feminine (`y fersiwn hon a gadwyd`,
`y fersiwn sydd wedi'i chyhoeddi`).

## Reproduce

At commit `803f2b719549e810fc86190047d89291e7c080ad` on `main`:

1. Open `apps/editor/src/i18n/locales/cy.ts` and switch the editor UI to Welsh (`Cymraeg`).
2. Open the standalone **Cyhoeddi'r map trywydd** (`PublishSnapshotDialog`) dialog on an
   API-mode roadmap.

**Expected** — The disclosure uses feminine agreement consistent with the rest of the
Welsh catalogue (`y fersiwn hon a gadwyd`).

**Actual** — The disclosure says `y fersiwn hwn a gadwyd`.

## Cause

Verified at the revision above with `git grep -n "fersiwn hwn" apps/editor/src/i18n/locales/cy.ts`:
`roadmaps.publishSnapshot.coLeadDisclosure` (added in STY-187) uses `hwn` instead of `hon`.

## Acceptance criteria

### S1: Publish disclosure uses feminine Welsh agreement for `fersiwn`

**Given** the editor is in Welsh (`cy`)
**When** a Product Lead or Tenant Admin opens the standalone publish dialog
**Then** the co-lead disclosure reads `y fersiwn hon a gadwyd`
**And** `catalogue.test.ts` passes.

## Decisions
