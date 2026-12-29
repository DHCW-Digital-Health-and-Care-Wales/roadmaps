# STY-288: Read the history of product details from the API

- **Status**: Done
- **Type**: Feature
- **Area**: API + Docs
- **Epic**: [EPC-032-comparing-versions-and-item-history](../../EPC-032-comparing-versions-and-item-history/README.md)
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

## Delivery

No page uses this yet, and nothing the editor or the public site reads or writes has changed.
There is no migration.

### Observations

- **As quick as an item's history.** On a roadmap whose vision and title changed in 1,000 saves,
  a page of 100 takes 0.04 s, the newest or the oldest. So does the whole history of one whose
  1,000 saves nearly all changed **Last updated** alone. Either takes 0.4 s on tables PostgreSQL
  has not analysed yet.
- [experiment:timely-startup-checks] 2026-12-29 STY-288/five-launches counter | delivery agent, Claude Opus 5.6, high | 98ec6be2f | read each new worker's status three minutes after its launch | three had reported by then, and the other two were read at about three minutes, with fixes and focused tests run in between | none, every worker started | STY-288 Delivery

### Text saved in error

Members can now read each value a save gave the product details, so ADR-015 _STY-288
amendments_ add the roadmap's own rows to the manual fix that stands in for `content:redact`.

### Contract for dependents

`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/product-details/history`, for any active
member. The types are `ProductDetailsHistoryResponse` and those it names in
`@roadmaps/api-types`. Its pages, `limit`, `beforeRevision`, each save's `snapshot`, and
`hadWelsh` are an item's (`STY-281`, _Contract for dependents_). What differs for `STY-289`:

- **`change.kind`** is `created` or `edited`. The last page always ends with the `created` save,
  so there is always a history. It has the whole `details`: `title`, `family`, `category`,
  `statusLabel`, `productLead`, `vision` and `serviceDescription`, as a saved version's own
  `roadmap` gives them, `null` where there was none.
- **An `edited` change** has `texts`, `family`, `category` and `productLead`. At least one has
  something in it. `family`, `category` and `productLead` are `null` where the save left them
  alone; otherwise each has `before` and `after`, either of which may be `null` for none.
- **Each of `texts` is one language of one text**, as an item's, with `field` `title`,
  `statusLabel`, `vision` or `serviceDescription`. The product lead isn't among them, having no
  language.
- **What is never given**: **Last updated**, the short name, and retiring or publishing the
  roadmap. A save that changed nothing else isn't listed, so the newest save here may be older
  than the latest draft.
- **`404`** answers any roadmap the caller can't see.

### Scenario evidence

Tests are in `apps/api/tests/integration/`.

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S3 | `test_product_details_history.py` (`test_a_long_history_comes_a_page_at_a_time`) |
| S4 | `test_authorisation.py` (the route's `CALL_SPECS` entry, `test_a_product_details_history_is_isolated_across_tenants`); `test_product_details_history.py` (`test_a_retired_roadmap_hides_its_history_from_who_may_not_edit_it`, `test_a_history_lists_each_save_that_changed_the_product_details`) |
| S5 | `test_product_details_history.py` (`test_a_history_lists_each_save_that_changed_the_product_details`, `test_a_history_leaves_out_the_published_flag_kept_before_publications`, `test_a_changed_text_says_whether_it_had_welsh_before_or_after_the_save`) |
