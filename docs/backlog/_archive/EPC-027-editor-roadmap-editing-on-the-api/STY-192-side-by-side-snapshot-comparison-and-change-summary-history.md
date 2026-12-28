# STY-192: Side-by-side snapshot comparison and change-summary history

- **Status**: Superseded — `STY-278` to `STY-284` in `EPC-032` hold the rest, and cite the
  decisions below (D18, D19)
- **Type**: Feature
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-184 (hard), STY-188 (hard), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard, Done — moved tag history to `change_summaries`)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §History, §Publication, §STY-147
  amendments, §CHO-134 amendments; ADR-019 §What members and assigned leads may do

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
(with dedicated `ux-prototypes-slim` and split into `EPC-026` API + `EPC-027` Editor stories)
once `STY-188` has landed. The comparison half's design is settled (D6–D13;
[Comparing two versions](../../../analysis/compare-versions-ux-analysis.md#settled-design)).

## Rough shape of the work

_Not acceptance criteria._

- **API (`EPC-026`)**: expose change-set history with `change_summaries` per roadmap
  (and per item, named by `(roadmap_id, item_id)` per `ADR-015` _STY-147 amendments_),
  `'publish'`/`'unpublish'` change-set notes (`STY-185` D4) and soft-ended
  `publications` history (`STY-184` D8), plus historical list-name resolution against
  `snapshot.lists_revision` (`CHO-134` D4–D5): reading `families`, `categories` and
  `organisations` from `schema_version = 4` `'lists'` snapshots only (taking the latest
  snapshot with `cs.revision <= lists_revision`, resolving reference lists as empty if
  none exists at `<= lists_revision`, with no pre-v4 legacy reader because no production
  data exists before v4) and replaying referenced `tags` from `change_summaries` joined to
  `change_sets` (`cs.scope = 'lists'`, `cs.revision <= lists_revision` using the produced
  revision, `sm.entity_type = 'tag'`, ordered by `(cs.revision ASC, sm.id ASC)` from the
  latest `'added'` row through `'changed'` rows field by field, parsing `retired_at` as a
  `timestamptz` instant and treating `'removed'` as absent), rendering any unresolvable
  historical entry as a safe placeholder rather than falling back to live lists or failing
  `409` (`ADR-015` _Publication_ Option 2).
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
- **D5** (owner, 2026-12-20, `CHO-134` grilling R1 #4a & R2 #2a, with Opus): Historical
  list-name resolution at `lists_revision = R` reads `schema_version = 4` `'lists'`
  snapshots only (latest `cs.revision <= R`, empty reference lists if none exists at
  `<= R`, with no pre-v4 legacy reader because no production data exists before v4) and
  replays referenced `tags` from `change_summaries` joined to `change_sets`
  (`cs.scope = 'lists'`, `cs.revision <= R`, `sm.entity_type = 'tag'`, ordered by
  `(cs.revision ASC, sm.id ASC)` via PG 18's per-backend monotonic `uuidv7()`
  implementation behaviour held by a database test, latest `'added'` → `'changed'` field
  by field, parsing `retired_at` as a `timestamptz` instant, `'removed'` meaning absent),
  rendering any unresolvable historical entry as a safe placeholder rather than falling
  back to live lists or failing `409`.
- **D6** (owner, 2026-12-27, comparison UX Q1 #a, with changes): compare two versions with
  **30 · The three together**: a briefing, then the roadmap marked up with what is the
  same folded away, and a switch to before and after. The count of changes has ordinary
  text weight. The whole briefing is folded away, showing its first line, with an action
  to show it in full. Previous and next change buttons jump to the start of that change
  and stay in the sticky header when scrolled down.
- **D7** (owner, 2026-12-27, comparison UX Q2 #a): choose the two versions with **Compare
  with…** on any saved version's page (27).
- **D8** (owner, 2026-12-27, comparison UX Q3 #a): the comparison can ship before D5's
  historical names, using today's tag and organisation names. The page doesn't say so
  (owner, 2026-12-28, replacing "and say so on the page").
- **D9** (owner, 2026-12-27, comparison UX Q4 #a): keep **One item's story** (24) for the
  "who changed what" half, which needs its own API read. It is part of the agreed design,
  opened by **History** on an item in a comparison and on a saved version's page; its
  stories are added once the final design is agreed (owner, 2026-12-28).
- **D10** (owner, 2026-12-28, comparison UX round 2): the briefing is a cover note clipped
  across the page, with three headed groups inside and more space below it. What is the
  same collapses to a strip without side notches, its arrow the size of the one on a
  card, worded **Show** and **Hide** as elsewhere in the app.
- **D11** (owner, 2026-12-28, comparison UX round 3 Q1–Q4, Q7 and Q8, all #a): a comparison
  says only what differs between the two versions, never why, or whether it is early, late
  or good. Every move, whatever its direction, is "moved from Next to Now", including one
  to Recently delivered or Not doing. The briefing's groups are **Moved**, **Added or
  removed** and **Edited**; an item both moved and edited is in both. Cards carry **Moved
  from Next** (one colour, a sideways arrow), **Added**, **Removed** and **Edited**. What
  didn't change is "the same in both versions", under **Show what's the same**.
- **D12** (owner, 2026-12-28, comparison UX round 3 Q5 #b): the briefing's first line counts
  each item once, names the moves and additions that cross into or out of the delivered and
  Not doing sections, and ends with how many moved items were also edited: "6 items moved
  (1 to Recently delivered, 1 to Not doing), 1 added, 1 removed and the product details
  edited. 5 of the moved items were also edited."
- **D13** (owner, 2026-12-28, comparison UX round 3 Q6 #a and Q9 #a): a changed order is one
  change for each horizon or section, at its heading, tagged **Order changed**, and never
  credited to an item. Product name, family, category and Welsh text count too, a
  Welsh-only edit as "description (Welsh)". **Last updated** doesn't count, unless it is
  the only difference, when the page says so.
- **D14** (owner, 2026-12-28, comparison UX round 4 Q1 #a and Q2): the full briefing gives
  each change a bullet, the item's name first. The comparison's header pins as soon as its
  slim form fits, sooner than a saved version's. In **Before and after**, the older side
  shows a moved item's older wording where it landed, marked "Was in Next".
- **D15** (owner, 2026-12-28, comparison UX round 5): where two cards don't fit side by side,
  as on a phone, **Before and after** shows one card for each item, which turns over to the
  older version by its button or a tap anywhere on it. Both views use the same collapsed
  panels for what is the same, which say only how much ("2 items the same"). An opened
  panel is visibly joined to its items, which are styled as the same. Panels are quiet:
  no dark lines, and an edge that stays whole when open or hovered.
- **D16** (owner, 2026-12-28, comparison UX round 6): **Marked up** is one column, no line
  over 80 characters, with each field's name beside its words where there is room.
  **History** sits in the top-right corner of a card.
- **D17** (owner, 2026-12-28, comparison UX round 7 Q1 #a and Q2): a card starts with its
  title, with its labels directly below. A panel for what is the same opens and closes by
  its whole row, with a chevron and no **Show** or **Hide** link (replacing D10's wording).
  A panel of whole items has the same bar under it as a card; the cards inside it have none.
- **D18** (owner, 2026-12-28, comparison UX round 8): the design is final, and its stories
  go under a new epic, `EPC-032`. The agent's split, for the owner to confirm there:
  `STY-278` (compare two versions), `STY-279` (the briefing and the steps between changes),
  `STY-280` (**Before and after**), `STY-281` and `STY-282` (an item's history, in the API
  and the editor), `STY-283` (D5's names) and `STY-284` (D2–D4's publication periods and
  notes).
- **D19** (owner, 2026-12-28, `EPC-032` grilling Q1 and Q4): the split stands, with item
  history before **Before and after**. "What changed in this save" is answered by comparing a
  version with the one before it, so no list of every save's changes follows. The stories
  hold the other answers, some of which change the mock-up.
