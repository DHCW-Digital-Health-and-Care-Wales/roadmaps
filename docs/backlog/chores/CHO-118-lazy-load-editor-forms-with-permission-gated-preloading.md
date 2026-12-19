# CHO-118: Lazy-load editor forms with permission-gated preloading and bundle-budget checks

- **Status**: Placeholder — review once hosted production is live and `EPC-027` drafting stories settle
- **Type**: Chore + Refactor
- **Area**: Features/UI + E2E
- **Epic**: standalone
- **Depends on**: `EPC-028` (hosted production live before review), `CHO-120` (preferred order)
- **Binding ADRs**: ADR-005, ADR-007, ADR-016
- **Suggested model**: Sonnet — reassess observed production usage before designing lazy boundaries and E2E bundle budgets
- **Delivered**: _(PR link in merge history)_

## Summary

Every roadmap route visit currently loads all roadmap editing forms and workflow
dialogs alongside the page, even for read-only Viewers or staff inspecting a
roadmap. Deferring heavy forms with permission-gated preloading (respecting
Save-Data and slow links) could shrink read-only visits without slowing edits,
backed by bundle-budget checks. Because this adds async Suspense loading,
chunk-failure recovery and focus edge cases while drafting work is still
changing the UI, it is parked as a backlog idea to review once hosted production
is live.

## Why this is a placeholder

Parked at the owner's direction (2026-12-18) to review once hosted production
(`EPC-028`) is live and active `EPC-027` drafting and publishing UI work settles.
Whether permission-gated preloading pays off depends on observed production
usage — how often Viewers and Product Leads open roadmaps without editing, and
whether NHS network timings justify adding `React.lazy`/Suspense fallbacks,
retryable chunk-load errors and focus-preservation logic. Setting strict E2E
bundle-budget caps before `EPC-027` settles would also create churn on active
feature PRs. Measurement and acceptance criteria will be written if promoted.

## Rough shape of the work

_Not acceptance criteria._

- Re-measure editor chunk sizes and review real production read-only versus
  editing usage once `EPC-028` is live (at commit `24b713db`,
  `roadmap-detail-page` emits 170.64 kB raw / 58.23 kB gzip, and candidate
  dialogs and forms include `conflict-review-dialog.tsx` at 630 lines,
  `edit-form.tsx` at 476 lines, `assigned-leads-panel.tsx` at 428 lines,
  `item-form.tsx` at 261 lines, `add-roadmap-form.tsx` at 234 lines and
  `publish-dialog.tsx` at 113 lines).
- Decide which forms and dialogs move behind `React.lazy()` with Suspense
  fallbacks and retryable chunk-load error recovery (clearing cached rejected
  promises so a failed fetch can retry cleanly).
- Preload the editing form chunk once edit permission is confirmed (gating
  speculative preloads on `navigator.connection?.saveData` and `2g`/`slow-2g`),
  and verify keyboard focus when a user activates a form before the chunk
  resolves or while `SessionWarning` opens.
- Add Playwright E2E assertions covering read-only chunk isolation and bundle
  size budgets once `EPC-027`'s feature set is stable.

## Decisions

- **D1** (owner, 2026-12-18, React vs SvelteKit comparison review): park
  permission-gated lazy form loading and bundle-budget checks as a `Placeholder`
  backlog idea to review once hosted production is live, keeping it separate
  from `CHO-120` (gate/workspace split) and `CHO-117` (lazy `i18next`
  catalogues).
