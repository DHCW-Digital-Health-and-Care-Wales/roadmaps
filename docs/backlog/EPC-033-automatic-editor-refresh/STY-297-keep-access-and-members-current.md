# STY-297: Keep Members, Account and assignments in step with access

- **Status**: Placeholder — agree how to handle open management forms.
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018, ADR-019

## Summary

See membership and assignment changes automatically. An administrator should never need to reload to finish a role change or to find out whether they still have access.

## Why this is a placeholder

Decide what to show if the target, available roles or the administrator’s rights change during a task.

## Rough shape of the work

_Not acceptance criteria._

- Cover directory, invitations, role choices, member roadmaps, lead controls, Account and the signed-in person’s memberships.
- Replace manual checks and page-reload instructions, including after self-removal or demotion. Redact restricted data even if the session recheck fails. Preserve one-time invitation hand-offs where authorised.
