# STY-300: Keep publication status current without changing the version under review

- **Status**: Placeholder — shape the review paths and test competing changes.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard), STY-311 (preferred order), STY-308 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Know when a saved version is no longer current without losing the comparison, reading position or the version chosen for publication.

## Why this is a placeholder

Verify how the editor recognises review from a save banner, a first publication and an existing comparison. Cover multiple saves, a changed publication and unavailable author details.

## Rough shape of the work

_Not acceptance criteria._

- Replace manual checks in saved versions, comparisons, history, publication and unpublish flows. Preserve selected IDs, filters, loaded pages and review position.
- Reconcile live reference names, redaction, unavailable versions and access changes. Keep the existing publication preconditions and require a fresh decision if the intended action changes.
- Cover first publication from the full saved version as well as review from the comparison. Distinguish a change during review from deliberately opening history. Check the exact version again before acting.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q3, publication clarification):
  when the shared draft changes during publication review, show a warning
  banner and offer to load the latest changes. Keep the reviewed version
  and reading position until the person chooses to switch. This exception
  to quiet updates extends STY-293’s exact-version review. The choice is
  navigation to a different save. Checking for it is automatic.
- **D2** (owner, 2026-12-30, EPC-033 R2 Q1–Q2): use a dismissible pinned
  footer. **Review latest draft** starts at the top of the full comparison
  with the current publication, or the full draft before first publication.
  Dismissing the warning leaves the review unchanged.
- **D3** (owner, 2026-12-30, EPC-033 R2 Q3): a newer shared save alone
  must not interrupt publication of the exact save under review. Keep
  the confirmation open and the reviewed version publishable in place.
  Name the reviewed save clearly and explain that later work stays in
  the shared draft, excluded from this publication. Identify who saved
  the newer draft when known so the reviewer can contact them. Keep this
  distinction clear in confirmation even after footer dismissal.
- **D4** (agent, 2026-12-30, applying D3): extend STY-293 S3 and S5 for an
  established review. No detour through History or extra confirmation
  just because a newer save exists. Preserve the checked public version,
  current permissions and redaction rules. If the reviewed save is already
  public, say so. If another version went public or publication ended,
  explain the change and require fresh review. Keep arbitrary comparisons
  read-only and retain the intentional earlier-version route.
- **D5** (owner, 2026-12-30, EPC-033 R3 Q1): dismiss the newer-draft
  footer for the rest of this review, including further saves and changes
  of view. Keep a quiet link to the latest draft and update confirmation.
  Dismissal never hides changed publication, access loss or redaction.
- **D6** (owner, 2026-12-30, EPC-033 R3 Q2): name the latest saver and
  provide access to every save since the reviewed version and its author
  where known. Describe saved work only. Do not infer live activity.
- **D7** (owner, 2026-12-30, EPC-033 R3 Q3): if the final check first
  discovers a newer draft, carry out the explicitly dated publication
  without another prompt, provided the reviewed content, public version
  and other safeguards still hold. Say before confirmation that later
  edits stay in the shared draft.
- **D8** (agent, 2026-12-30, applying D3 and STY-311 D1): opening review
  from the confirmed save banner counts even if another save arrived before
  the click. Show the footer from the start in that case. Check the chosen
  save and current publication. A copied link to that same older pair
  stays read-only. Keep the briefing and named removals tied to the reviewed pair.
- **D9** (agent, 2026-12-30, applying D2 and D3): build on the
  [review layout](../../analysis/review-changes-header-ux-analysis.md#settled-design).
  The dismissible warning is an exception to STY-308 S5 at the foot of the
  page. Keep the two-row limit at the top. In short windows put the warning
  in the page near the action. STY-303 D5 leaves a newer save to this story.
  Keep **Latest draft** for a current save. Decide the tab wording for a
  superseded save when shaping this story so readers can identify it even
  after dismissing the warning.
- **D10** (agent, 2027-01-02, following STY-311 D3): the save banner
  entry point named in D8 is labelled **Review the version you saved**
  (`Adolygu'r fersiwn a gadwoch chi`). Carry banner-origin intent in
  router history state rather than the URL so a copied link stays
  read-only.
- **D11** (agent, 2027-01-02, from STY-296 D4, D6, D8): reuse the
  editor-wide **Update automatically** setting, paused status line,
  **Check now** and **Turn on**; while automatic updates are off, a newer
  shared draft is discovered on arrival, return, reconnect, **Check now** or
  the final pre-publication check rather than on a timer.
- **D12** (agent, 2027-01-02, from STY-297 D5): once this story opts saved
  versions into automatic checks, retire `AssignedLeads`’s data-only
  **Retry** button on `SnapshotPaper` alongside the rest of snapshot read
  recovery.
