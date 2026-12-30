# STY-311: Save to the shared draft before publishing in API mode

- **Status**: Placeholder — shape the save-only journey and its coverage across publication states.
- **Type**: Feature + Refactor
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-217 (hard), STY-294 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019

## Summary

In API mode, saving shares a draft with colleagues. It never changes what the public sees. A lead can follow **Review changes** in the save banner and publish the version they reviewed. Without a current publication, **Review draft** opens the full save.

## Why this is a placeholder

The owner chose the journey. Trace its effects on confirmation, conflict recovery, permission changes and older tabs before sizing delivery.

## Rough shape of the work

_Not acceptance criteria._

- Give everyone who can edit one **Save to shared draft** button. Remove the split menu, the prompt and second step in the save dialog, and every other route to combined publication. Preserve notes, date choice, conflict review and private edits.
- Preserve STY-294’s banner for a confirmed, eligible save. Its link follows that exact save, even after a co-lead saves again. Keep the separate roadmap status link to the latest draft. Never open review automatically or imply permission to publish.
- Retire combined-save handling in the editor, including recovery, keyboard paths, copy in both languages, mocks and tests. Prove saving leaves the public version unchanged and only a separate publication can change it. Keep Sheets behaviour intact.
- Keep **Return to draft to save** focused on the plain save button. If the duplicate button components have no callers left, remove them and revisit CHO-112.
- If a reply is uncertain or replayed, never guess which version was saved. Retain the roadmap’s ordinary review link for the latest draft when eligible.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R3 Q4, option C): retire **Save and publish** completely in API mode. This supersedes STY-217’s combined action and the part of STY-294 S4 and D2 retaining it. Review remains available from the banner after saving.
- **D2** (agent, 2026-12-30): remove editor use first. CHO-155 removes the combined API route after older editor clients have been accounted for. Keep standalone publication, unpublishing and deliberate rollback.
