# STY-299: Protect private edits when another tab changes them

- **Status**: Placeholder — work through changes that depend on missing items.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-186 (hard), STY-296 (hard), STY-311 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-018, ADR-019

## Summary

Keep unfinished wording safe when private edits change on another device or tab. Avoid a choice when there is nothing local to lose.

## Why this is a placeholder

An unsynced change can depend on a private addition that no longer exists. Cover dependent edits, moves and tags before enabling automatic reconciliation.

## Rough shape of the work

_Not acceptance criteria._

- Check private edits through the existing single writer with fresh roadmap and item data. Distinguish an open form, unsynced edits, an in-flight save and a clean tab.
- Handle newer, cleared and unreadable edits and access changes. Replace read-only recovery actions and refresh advice. Keep version checks and deliberate discard separate.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q5): combine provably independent
  private changes silently. Preserve local input and show both versions for
  a clash at **Done** or when sync detects it. Replace destructive **Load
  latest** recovery. Handle conflicts with a co-lead once, at shared save.
  Preserve edits to removed items under STY-191 D3.
- **D2** (owner, 2026-12-30, EPC-033 R1 Q7): indicate unsynced private work
  quietly and retry automatically when safe. Check the server copy first
  after an uncertain result. Warn before leaving would lose work. This
  changes STY-186’s manual recovery for private sync only. It grants no
  permission to repeat a discard, a shared save or a publication.
- **D3** (owner, 2026-12-30, EPC-033 R2 Q4): when a previously synced
  private copy disappears after a save or discard elsewhere, keep only
  work unique to this tab. Check the shared draft first. Explain once
  when local work is affected, without guessing which action occurred.
  Ask only if the remaining work cannot stand alone. Never recreate the
  entire cleared copy or silently drop an unresolved edit.
- **D4** (agent, 2027-01-02, from STY-296 D4, D7): private sync and its
  automatic retries ignore **Update automatically** being turned off.
