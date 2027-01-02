# DEF-094: Welsh earlier-version label misses soft mutation on `fersiwn`

- **Status**: Done — fixed alongside STY-311 grilling (D1); archived
- **Severity**: Low — a Welsh reader sees unmutated `Fersiwn cynharach` instead of feminine `Fersiwn gynharach` on earlier saved versions and comparisons
- **Area**: i18n (en + cy)
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-008
- **Delivered**: _(PR link in merge history)_

## Summary

In Welsh (`cy`), the saved-version kind label for an earlier version reads
`Fersiwn cynharach`, missing soft mutation after the feminine noun `fersiwn`.
Other Welsh strings in the same catalogue use feminine agreement (`Cyhoeddi
fersiwn gynharach?`, `Agor y drafft a adolygwyd fel fersiwn gynharach`,
`Fersiwn fwy newydd`). Readers using the Welsh editor see it on any earlier
saved version page, on comparison badges naming an earlier version, and on
comparison failure cards for an earlier version.

## Reproduce

At commit `386ae6e1` on `main`:

1. Switch the editor language to Welsh (`Cymraeg`) in API mode.
2. Open an earlier saved version of a roadmap (neither the active publication
   nor the latest draft), or open a comparison including an earlier version.

**Expected**: The version heading and badge read `Fersiwn gynharach`.
**Actual**: The version heading and badge read `Fersiwn cynharach`.

## Cause

Verified at `386ae6e1`:

- `grep -rn -i "cynharach" apps/editor/src/ apps/editor/tests/ apps/public-site/src/`
  — 1 catalogue site with `fersiwn`: `apps/editor/src/i18n/locales/cy.ts:1149`
  (`roadmaps.snapshots.kind.earlier: "Fersiwn cynharach"`), plus 1 E2E test
  assertion at `apps/editor/tests/e2e/api/accessibility.spec.ts:2180`. (The
  remaining three hits — `un cynharach` for `dyddiad` in `cy.ts:2003` and
  `roadmap-detail-page-last-updated.test.tsx:381`, plus `cadwad cynharach` in
  `cy.ts:2379` — follow masculine nouns and are correct.)
- `grep -rn "snapshots\.kind" apps/editor/src/` — 3 user-facing sites consume
  `roadmaps.snapshots.kind.earlier`:
  `apps/editor/src/features/roadmaps/components/framed-paper-snapshot.tsx:190`,
  `apps/editor/src/features/roadmaps/comparison/version-kind-badge.tsx:18`, and
  `apps/editor/src/features/roadmaps/pages/roadmap-comparison/comparison-failure.tsx:232`.

## Acceptance criteria

### S1: Earlier saved versions use feminine Welsh soft mutation for `fersiwn`

**Given** the editor is in Welsh (`cy`)
**When** a member views an earlier saved version (or a comparison naming one)
**Then** the version heading and badge read `Fersiwn gynharach`
**And** the Welsh catalogue parity checks and 320 px Welsh comparison accessibility
spec pass.

## Decisions

- **D1** (owner, 2027-01-02, STY-311 grilling wrap-up): file this defect and
  fix it in the same PR as the STY-311 grilling record updates.

## Delivery

### Departures

None.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.test.tsx` (`renders feminine soft mutation for an earlier saved version in Welsh (DEF-094 S1)`); `apps/editor/src/i18n/catalogue.test.ts`; `apps/editor/tests/e2e/api/accessibility.spec.ts` (`on a 320px screen in Welsh, two saved versions are chosen by keyboard, from the menu and from Version history (STY-286 S9)`) |
