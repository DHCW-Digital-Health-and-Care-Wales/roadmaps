# DEF-056: The editing forms say a length bound only once it is passed

- **Status**: Needs grilling — owner, 2026-12-08 (D1); product choice on which bounded
  fields show limits and how
- **Severity**: Low — a Product Lead learns a field's limit only when Done or Add
  refuses it; nothing is lost, and the error names the limit
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) (hard), which adds the bounds
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — a hint or counter on the long text fields, in English
  and Welsh, once the owner picks which
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-155` holds the roadmap dialog, the item dialog (title, description, expected
outcome, phase, tags, details) and quick add to the API's length bounds: a value over
one is refused with "Use 2,000 characters or fewer" at the field. Nothing says the
bound before that, so someone writing a long vision finds the limit only after writing
past it. The copywriter guide asks that a limit, once enforced, be shown and not only
enforced. Which fields show it, and how (a hint, or a counter near the bound), is a
design choice for triage.

## Reproduce

At the head of the `STY-155` PR (the bounds are not on the default branch until it
merges; rerun there once it has):

1. Open a roadmap's page and choose Edit product details.
2. Read the Vision field and its hint; type 2,001 characters into it; choose Done.

**Expected**: the field says its limit before it is reached.
**Actual**: nothing says it until Done shows "Error: Use 2,000 characters or fewer".

## Cause

Verified: the bounds reach only `fieldError`'s refusal (`edit-form.tsx`) and quick
add's (`quick-add.tsx`); no hint or counter reads `maxLength`.

- `rg -n 'maxLength' apps/editor/src/features/roadmaps` — the field definitions
  (`edit-form-fields.ts`, `item-form.tsx`, `edit-roadmap-form.tsx`) and
  `edit-form.tsx`'s check, and no display.

## Acceptance criteria

### S1: A bounded field says its limit before it is passed

**Given** a Product Lead editing a roadmap or an item, in English or Welsh
**When** they type into a field the API bounds
**Then** the field says its limit, as triage decides, before a value over it is
refused

## Open questions

- The right outcome is a product choice, not a fault against a written scenario: which
  bounded fields show their limit (the long ones only, or all), and as what (a hint
  under the label, or a count that shows near the limit).

## Decisions

- **D1** (owner, 2026-12-08, defect triage): moved to `Needs grilling` — settle which
  bounded fields show their length limit and whether as a hint or near-limit counter
  before implementation.
