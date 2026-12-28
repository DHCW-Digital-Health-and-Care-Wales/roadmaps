# STY-288: Read the history of product details from the API

- **Status**: Proposed — what the history holds is agreed
- **Type**: Feature
- **Area**: API + Docs
- **Epic**: [EPC-032-comparing-versions-and-item-history](README.md)
- **Depends on**: STY-281 (hard)
- **Binding ADRs**: ADR-015 §History, §STY-147 amendments, §CHO-134 amendments; ADR-017;
  ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

Everyone in the organisation can read the saves that changed a roadmap's product details,
starting with the newest. Readers can trace the details back to creation without having to
skip saves that only refreshed **Last updated**.

## Scope

Apply S3 and S4 to product details. S1 in S5 refers to STY-281's saved version metadata,
older and newer values, creation values and Welsh context. STY-289 shows this history.

## Acceptance criteria

### S3: A long history comes a page at a time

**Given** an item changed in more saves than one page holds
**When** a member reads page after page, each older than the last
**Then** each save is returned once, with nothing lost or repeated, even if someone saves in
between.

### S4: Only the organisation's members can read it

**Given** every kind of caller in the authorisation matrix
**When** each reads the history of an item, or of the product details (S5)
**Then** any active member can, whatever their role; a member of another organisation and a
former member get `404`, and someone signed out `401`
**And** a retired roadmap answers `404` to anyone who may not edit it, before the item is
looked up
**And** the response never holds an email address or an internal reference to a job.

### S5: The product details have a history too (grilling Q9)

**Given** a roadmap whose vision, family and product lead changed in three saves, and whose
**Last updated** date alone changed in a fourth
**When** a member reads the history of its product details
**Then** the API returns the three, and the save that created the roadmap with the details as
they were then, as S1 returns an item's, in S3's pages
**And** it covers every field a comparison counts as product details: name, status, product
lead, vision, service description, family and category, in both languages but for the product
lead, who has one name
**And** a change to a text's English says whether that text had Welsh, as in S1
**And** a family or category has the name its list holds today
**And** it never lists **Last updated**, or anything else a comparison leaves out, such as the
short name or retiring the roadmap, and leaves out a save that changed nothing else.

## Decisions

- **D1** (owner, 2026-12-28, EPC-032 sizing): take S5 from `STY-281` with
  its D1–D4 and D6, sharing S3 and S4 so both reads protect authors and page by save.

## Starting point

_Audited at `e7dd73190`._

- For an English edit, check the Welsh field's change in the same save for both values.
  If it didn't change, use its nearest earlier change or, failing that, the value at
  creation. The English row alone can't tell the editor whether to say “(Saesneg)”.
- Product details are `entity_type = 'roadmap'`. Its rows also cover `slug`, `short_name`,
  `last_updated` and `retired_at`, and `published` before migration `0011`, which S5 leaves
  out.
