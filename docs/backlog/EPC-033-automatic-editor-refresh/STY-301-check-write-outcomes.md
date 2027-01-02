# STY-301: Check what happened after a write without asking staff to refresh

- **Status**: Placeholder — shape recovery when a write cannot be verified.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard), STY-311 (preferred order)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019

## Summary

When an answer goes missing or a follow-up read fails, the editor checks again on its own. Staff can tell when it is safe to continue without risking a duplicate change.

## Why this is a placeholder

Decide what help to offer when automatic checks cannot establish the outcome.

## Rough shape of the work

_Not acceptance criteria._

- Automate the write hold’s scoped reads, including later writes joining a hold, lost connectivity, expiry and tenant removal. Distinguish confirmed success from an unknown outcome.
- Keep operation-specific settlement and idempotency rules. Do not resend a write just to update the screen or clear a hold using an older response.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q6): keep the existing restrictions
  on writes while investigating automatically. Replace the blocking Refresh
  dialog. Allow reading wherever safe, explain blocked actions and restore
  them automatically once safe. Keep known success distinct from an
  uncertain result. Private sync recovery follows STY-299 D2.
- **D2** (agent, 2027-01-02, from STY-296 D4, D7): automatic read-back
  checks for write holds and uncertain writes ignore **Update
  automatically** being turned off.
