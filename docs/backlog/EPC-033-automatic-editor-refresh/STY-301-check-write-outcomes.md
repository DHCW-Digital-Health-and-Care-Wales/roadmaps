# STY-301: Check what happened after a write without asking staff to refresh

- **Status**: Placeholder — agree how much work must pause.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019

## Summary

When an answer goes missing or a follow-up read fails, the editor checks again on its own. Staff can tell when it is safe to continue without risking a duplicate change.

## Why this is a placeholder

Decide when a delay warrants explanation, which actions remain safe and what to offer if the outcome cannot be established.

## Rough shape of the work

_Not acceptance criteria._

- Automate the write hold’s scoped reads, including later writes joining a hold, lost connectivity, expiry and tenant removal. Distinguish confirmed success from an unknown outcome.
- Keep operation-specific settlement and idempotency rules. Do not resend a write just to update the screen or clear a hold using an older response.
