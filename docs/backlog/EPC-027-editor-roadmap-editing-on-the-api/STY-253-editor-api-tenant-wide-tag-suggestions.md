# STY-253: Suggest organisation-wide tags when editing an item in API mode

- **Status**: Needs grilling — ranking of current-roadmap vs wider-organisation tags and suggestion-list cap await owner answers (Q1–Q2)
- **Type**: Feature + Copy
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-252](../EPC-026-roadmaps-lists-and-versioned-api/STY-252-tenant-tags-read-api.md) (hard), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017 §The contract with the editor, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, when a Product Lead opens Tags on an item, the editor suggests active tags
from across the whole organisation (via `STY-252`'s `GET /tags`) alongside tags already
used on the current roadmap — matching canonical spellings automatically so Leads across
30+ roadmaps reuse shared tags instead of creating near-duplicates and keeping tag
vocabularies clean for future organisation-wide tag search (`IDA-010`). Google Sheets mode
continues suggesting tags from the current roadmap alone. Tag management (`IDA-005`) and
cross-roadmap tag search (`IDA-010`) stay out of scope. Ranking and display bounds await
grilling (Q1–Q2).

## Scope

API-only tenant tags read port or read method (`domain/`, `infrastructure/roadmaps-api/`,
returning `null` / empty in Sheets mode so `GoogleSheetsRoadmapRepository` stays
untouched), auth- and tenant-scoped TanStack Query hook (`useRoadmapKeys()`, invalidated
after any committed Save or Save and publish that may change item tags, including saves
confirmed by reconciliation — never when `resolveTags` runs, per `STY-252` D2/D6), pure
suggestion merging and spelling-match helpers in
`features/roadmaps/editing/item-tags.ts`, `useItemDialog` / `TagsField` wiring in API mode,
any needed `copywriter`-reviewed English and Welsh labels/hints, and unit, component, MSW
and full-stack Playwright tests.

## Acceptance criteria

### S1: A Product Lead in API mode sees and reuses tags from across the organisation

**Given** a Product Lead (or Tenant Admin) editing or adding an item on a roadmap in API
mode, while other roadmaps in the same tenant already hold active tags not yet on this
roadmap
**When** they open the Tags field or type part of a tag's name
**Then**:

- The editor offers matching active tags from across the tenant alongside tags used on
  this roadmap (ordered and bounded as Q1–Q2 settle), without showing tags already on the
  item or tags from another tenant
- Picking a suggested tenant tag — or typing it in a different letter case — adopts its
  canonical organisation spelling (`addTags` / `renameTag`) and resolves to that existing
  tenant tag on Save without creating a duplicate tag
- If `GET /tags` fails or is still loading, editing stays unblocked and falls back
  gracefully to the current roadmap's tags (`tagsInUse`)
- Saving a roadmap that creates new tenant tags refreshes the tenant's tags query cache
  so subsequent edits immediately suggest the newly added tags

### S2: Google Sheets mode, tenant isolation, accessibility and Welsh copy hold

**Given** Google Sheets mode, multi-tenant navigation, sign-out / person switch, desktop
and phone viewports and English and Welsh locales
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- Google Sheets mode makes no `GET /tags` call and keeps its existing per-roadmap
  `tagsInUse` behaviour unchanged
- Cached tenant tags are isolated by auth and tenant key (`useRoadmapKeys()`) and dropped
  on sign-out, another person's session, or a tenant leaving the session, never leaking
  another tenant's tags
- Keyboard navigation and axe checks pass across desktop and 375 px phone viewports in
  both light and dark themes and both languages
- A parallel-safe full-stack Playwright spec in `cwm-aur` verifies that a tag created on
  one roadmap is suggested when editing an item on a second roadmap in the same tenant

## Tests

Follow `apps/editor/AGENTS.md` seams: pure unit tests in `item-tags.test.ts` for merging
roadmap and organisation tags, ranking, canonical spelling adoption and preserving the
spelling of an imported tag carrying uncollapsed internal whitespace (e.g.
`"Clinical  Safety"`), paired with a scratch-serialisation or `ScratchSyncController`
test proving that picking such a suggested tag places its existing UUID in `tagIds`
without triggering a new `POST /tags` resolution; stateless MSW tests for the API read
adapter; jsdom component/page tests for fallback-on-error, tenant-switch isolation and
Sheets-mode parity; and a parallel-safe full-stack Playwright test in `cwm-aur`.

## Open questions

- **Q1**: How should tags already used on **this roadmap** rank beside tags used only on
  **other roadmaps** in the organisation? _Example: a Lead on the NHS Wales App roadmap
  opens Tags; `"Notifications"` is on 8 items of this roadmap, while `"Pathology"` is used
  on another roadmap._
  - (a) Show this roadmap's tags first (most used on this roadmap first, with their item
    counts as today), followed by other organisation tags (in `STY-252`'s order, with no
    confusing local `0` count — or clearly separated under a subtle group label when
    filtering) (recommended) — keeps a roadmap's own conventions front and centre while
    making organisation-wide tags immediately discoverable.
  - (b) Merge all tags into one flat list ordered in `STY-252`'s roadmap-popularity order
    or alphabetically — treats every tag in the organisation equally, at the cost of
    pushing roadmap-specific tags down when a tenant has many roadmaps.
- **Q2**: When an organisation holds hundreds of tags, how should the Tags field keep the
  list scannable before the Lead types a filter query? _Example: a tenant has 600 active
  tags across 30 roadmaps; rendering 600 buttons inside the item side panel would push
  controls off screen._
  - (a) Show this roadmap's tags when the filter box is empty (or up to a small cap, e.g.
    10–15 suggestions) and search the full organisation tag list as the Lead types, capping
    visible matches (e.g. 20) with a quiet count hint when more match (recommended) — keeps
    the panel compact and fast on desktop and phone while searching every tenant tag
    instantly.
  - (b) Show every active organisation tag in a scrollable list even before typing — lets
    Leads browse the entire vocabulary visually, at the cost of a long list inside the
    item form.

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Deliver tenant-wide
  tag suggestions so Product Leads reuse shared tags across roadmaps, cutting tag churn
  and preparing clean vocabularies for future organisation-wide tag search (`IDA-010`).
- **D2** (agent, 2026-12-21, aligned with `STY-252` D2, D3 and D6): `GET /tags` returns
  `{ id, name }` for active tags on non-retired shared drafts ordered by distinct roadmap
  count descending then name. Invalidate the tenant tags cache after any committed Save
  or Save and publish that may change item tags (including reconciled saves), never on
  `resolveTags` (which runs before Save commits). Client-side `spelt()` covers visible
  tags (hidden orphan tags with normalised names still match server-side on Save via
  `POST /tags`), and picking an imported suggested tag with uncollapsed internal
  whitespace (e.g. `"Clinical  Safety"`, preserved by `sheets_import/cells.py`) must
  preserve its existing UUID in scratch `tagIds` on Save rather than collapsing it into a
  duplicate `POST /tags` creation. Changes: S1.

## Out of scope

- Tag rename, retire and reinstate UI ([IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the organisation ([IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
- Unified one-click removal of refused tags on Save ([IDA-009](../../ideas/IDA-009-one-click-removal-of-tags-a-save-cannot-keep.md)).
