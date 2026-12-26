# DEF-056: The editing forms say a length bound only once it is passed

- **Status**: Needs grilling — owner, 2026-12-08 (D1); product choice on which bounded
  fields show limits and how
- **Severity**: Low — a Product Lead learns a field's limit only when Done or Add
  refuses it; nothing is lost, and the error names the limit
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) (hard), which adds the bounds
- **Binding ADRs**: ADR-008
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-155` holds the roadmap dialog, the item dialog (title, description, expected
outcome, phase, tags, details) and quick add to the API's length bounds: a value over
one is refused with "Use 2,000 characters or fewer" at the field. Nothing says the
bound before that, so someone writing a long vision finds the limit only after writing
past it. Whether fields should show their limit before refusal, and how (a hint, or a
counter near the bound), is a design choice for triage (the former full copywriter guide
rule was removed; see D2).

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

- **Q1**: Which bounded fields should show their character limit before submission? A
  Product Lead editing a roadmap or item currently sees no limit on any field until Done
  or Add refuses an over-long value (short fields: 100–300 chars; long fields:
  2,000–8,000 chars).
  - (a) All bounded text fields, including short ones (recommended if paired with a
    near-limit counter) — keeps behaviour uniform across roadmap, item, tag and quick-add
    fields while staying invisible during ordinary edits.
  - (b) Long multiline fields only (`vision`, `serviceDescription`, `description`,
    `expectedOutcome`, `details`) — avoids adding visual noise to short single-line
    fields; leaves short fields to refusal-time errors.
- **Q2**: How should a bounded field show its limit before refusal? Today the forms show
  no hint or counter for `maxLength` (the former full copywriter skill's rule asking for
  enforced limits to be shown was deleted with that skill; see D2).
  - (a) A live count that appears once the value nears the limit, e.g. at 80% of
    `maxLength` (recommended) — keeps forms uncluttered while warning before refusal;
    adds reactive count state and en/cy copy.
  - (b) A static hint under the field's label naming the maximum — simplest to build and
    always discoverable, at the cost of extra hint text on every covered field.
  - (c) Keep the current refusal-only behaviour and close as Won't fix — no code or
    guide changes needed.

## Decisions

- **D1** (owner, 2026-12-08, defect triage): moved to `Needs grilling` — settle Q1
  (which bounded fields show their limit) and Q2 (hint vs near-limit counter) before
  implementation.
- **D2** (agent, 2026-12-26, full-skill cleanup): removed the full `copywriter` skill
  that held the enforced-limit rule; updated Q2 and option (c) so grilling reflects that
  no copywriter rule remains to remove.
