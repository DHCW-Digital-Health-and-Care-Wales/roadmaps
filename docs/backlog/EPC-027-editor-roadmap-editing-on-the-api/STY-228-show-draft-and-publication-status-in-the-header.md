# STY-228: See draft and publication status in the roadmap header

- **Status**: Proposed — split from STY-217 on 2026-12-16.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-187 (hard), [Pass 1 design](../../analysis/scratch-and-draft-save-ux-analysis.md#settled-design) (settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §History, §Publication; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — role-aware status across sticky and responsive header states
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can distinguish an unpublished roadmap, a publication
matching the shared draft and a draft with unpublished changes. Reserve space
for version links and publication review without adding those actions yet.

## Acceptance criteria

### S2: `RoadmapDetailPage` shows a calm, unmistakable draft-vs-published status cue for all roles (split from `STY-187` S4, owner 2026-12-16, grilling R1 #8a)

**Given** a roadmap in API mode that is unpublished, published and up to date with its
shared draft, or published with unpublished shared-draft changes ahead of the published
version
**When** an assigned Product Lead, Tenant Admin, unassigned Product Lead or Viewer opens
`RoadmapDetailPage`
**Then** the header shows calmly and unambiguously whether they are reading an unpublished
roadmap, a published roadmap matching the published version, or a shared draft ahead of
the published version (`viewer.md` V3), with no disabled edit clutter for read-only roles
**And** after a Product Lead saves to the shared draft on a published roadmap, the status
cue updates immediately to reflect unpublished draft changes waiting to be published

### S3: Reusable `SplitButton`, two-row phone foot bar, Welsh, contrast and Sheets-mode isolation hold (owner 2026-12-16, `STY-187` grilling R1 #7a, #8a; R2 #1a)

**Given** desktop (1280 px) and phone (375 px) viewports, light and dark themes, English
(`en`) and Welsh (`cy`) locales, and Google Sheets mode
**When** the API-mode foot bar (`SplitButton`), `2A2` dialog and `3A` header status cue
are rendered and exercised in component, contrast and full-stack E2E tests
**Then** `SplitButton` renders an unbroken bottom bar, divider and keyboard focus on both
halves (collapsing to a plain `Button` without `role="group"` when `menu` is omitted),
the API-mode phone bar stacks cleanly with Welsh `"Cadw i'r drafft a rennir"` + `▾` +
`"Gwaredu"`, `3A1`/`3A2` pass WCAG 2.2 AA contrast in both themes with zero axe
violations, and Google Sheets mode stays completely unchanged

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S2 verbatim from [STY-217](STY-217-editor-secondary-save-and-publish-and-draft-status-cue.md)
  (originally STY-187 S4). Apply STY-217 D5–D6 to the `3A` header, including
  sticky behaviour, a `contrast.test.ts` pair and no duplicate announcements.
- **D2** (owner, 2026-12-16, sizing approval): S3 applies to the header here;
  STY-217 covers the split button, phone bar, dialog and combined checks.
  STY-229 adds View published version, STY-188 adds Snapshots and STY-218
  adds Publish latest.
