# STY-192: Side-by-side snapshot comparison and change-summary history

- **Status**: Placeholder — follow-on history and diff capability after MVP snapshot
  listing and single-snapshot viewing (`STY-223`, `STY-184`, `STY-229`, `STY-188`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-184 (hard), STY-188 (hard), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard — moves tag history to `change_summaries`)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §History, §Publication, §STY-147
  amendments; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — structured bilingual diff across items/orders/sets,
  historical `lists_revision` name resolution and `change_summaries` query/UX design

## Summary

Lets Product Leads, Tenant Admins and Viewers compare two snapshots (or the shared draft
against the currently published version) side by side — highlighting added, removed,
moved, reordered and edited roadmap items and fields — and browse `change_summaries`
history to answer "who changed what", "what changed in this save" and "who last changed
this field" (`ADR-015` _History_).

## Why this is a placeholder

The owner deliberately deferred detailed side-by-side snapshot/change comparisons and
`change_summaries` drill-down from the initial API-mode drafting and publishing rollout
(owner, 2026-12-12, R1 #4a, #7a & R2 #5a) so MVP delivery lands the
core edit → scratch → shared draft → publish workflow first. Promote to `Needs grilling`
(with dedicated `ux-prototypes` and split into `EPC-026` API + `EPC-027` Editor stories)
once `STY-188` has landed.

## Rough shape of the work

_Not acceptance criteria._

- **API (`EPC-026`)**: expose change-set history with `change_summaries` per roadmap
  (and per item, named by `(roadmap_id, item_id)` per `ADR-015` _STY-147 amendments_),
  `'publish'`/`'unpublish'` change-set notes (`STY-185` D4) and soft-ended
  `publications` history (`STY-184` D8), plus historical list-name resolution against
  `snapshot.lists_revision` (reading `families`, `categories` and `organisations` from the
  latest `'lists'` snapshot at or below `lists_revision` across v1–v4 and resolving
  referenced `tags` from `change_summaries` at or below `lists_revision` per `CHO-134`,
  ignoring any legacy `tags` key in pre-v4 snapshots and rendering an unresolvable tag
  lacking any summary at or below `lists_revision` as a safe placeholder rather than
  failing or guessing; `ADR-015` _Publication_ Option 2).
- **Editor (`EPC-027`)**: side-by-side (and stacked phone) diff comparing shared draft vs
  published snapshot or any two chosen snapshots, plus an item/roadmap change-summary
  timeline readable by all tenant members (`ADR-019` Option 1), with complete English and
  Welsh copy.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #4a, #7a & R2 #5a):
  record side-by-side snapshot comparison and `change_summaries` history drill-down as a
  persistent `Placeholder` outside the initial MVP rollout.
- **D2** (owner, 2026-12-13, `STY-184` grilling R1 #7a, after consulting Opus): soft-ended
  `publications` history (which snapshots were live from when to when) and any
  `'publish'`/`'unpublish'` change-set notes (`STY-185` D4; those change sets store no
  snapshot) belong here rather than in `STY-184`'s `GET …/snapshots`.
- **D3** (owner, 2026-12-16, `STY-188` R1 #10a, #13a, R2 #15a–#17a): D2 retains
  each publication period and its notes, including the editor inputs deferred from
  `STY-218`. The distinct published versions filter and each snapshot's last
  publication time move into `STY-184` and `STY-188`.
- **D4** (owner, 2026-12-16, sizing approval): STY-223 supplies D3's list
  and filter, STY-184 the single read, STY-229 the saved page and STY-188
  the history panel. Publication periods and notes stay here.
