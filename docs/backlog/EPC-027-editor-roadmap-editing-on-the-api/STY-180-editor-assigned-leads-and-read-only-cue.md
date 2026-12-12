# STY-180: See assigned leads and read-only status on Roadmap detail

- **Status**: Proposed
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-139 (hard), STY-177 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015 §People, access and
  permissions, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — assignment permissions and pending edits
- **Delivered**: _(PR link in merge history)_

## Summary

Members can tell who edits a roadmap and distinguish assigned leads from the public
product lead text. Viewers and unassigned leads see why the roadmap is read-only.

## Scope

Introduce the Roadmap-typed read port, adapter, shared assignments query and keys,
tenant-safe refresh and post-create invalidation, stale-data recovery, detail row,
More display and cue. Include the public label rename in both modes, glossary,
snapshots and read-only fixtures. No management controls. Cover the new states in
English and Welsh, including keyboard, axe, phone reflow and session expiry. Keep
FakeApi read-only.

## Acceptance criteria

### S1: Every member sees assigned leads on Roadmap detail, distinct from public "Product lead"

**Given** a signed-in member (Admin, assigned Product Lead, unassigned Product Lead or
Viewer) opening a roadmap in API mode
**When** the page loads
**Then** the roadmap displays its assigned leads (from `STY-167`'s assignments read)
clearly separated from the public free-text "Product lead" product detail
**And** for a Viewer or unassigned Product Lead (`!canEdit`), the quiet read-only cue
identifies who leads the roadmap (or notes that an Admin can assign a lead when none is
assigned) without showing disabled edit controls or "access denied"
**And** Google Sheets mode renders unchanged with no assignment UI

### S5: Accessible English and Welsh states (owner sizing split)

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

### S6: Distinguish assigned leads from public text (STY-168 S4 and D14)

**Given** the two lead labels on Roadmap detail
**When** a reader checks `docs/GLOSSARY.md`
**Then** _Assigned lead_ appears beside _Assignment_ and _Product Lead_, distinct from
the free-text public product lead.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-168](STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions). Its
  D3–D5, D7, D9 and D11–D13 govern this scope.
  S1's `STY-167` read is now `STY-177`. Deliver the glossary here; `STY-168` S4
  checks it again with the completed page.
