# CHO-155: Retire the combined save and publish API

- **Status**: Placeholder — remove the route once the save-only editor is deployed and older clients can no longer use the shortcut.
- **Type**: Chore + Refactor
- **Area**: API + Infrastructure + E2E
- **Epic**: [EPC-033-automatic-editor-refresh](../EPC-033-automatic-editor-refresh/README.md)
- **Depends on**: STY-311 (hard), CHO-111 (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-019, ADR-020

## Summary

At `1982140f`, one API route requests `PublishMode.ALWAYS`. Retire it once the editor saves and publishes separately. Keep saving to the shared draft safe to retry, and keep publication of a chosen version separate.

## Why this is a placeholder

STY-311 removes the editor shortcut. Plan for old tabs and outstanding requests before withdrawing support. CHO-111 removes the other way of publishing during a save and keeps the combined route until this follow-up.

## Rough shape of the work

_Not acceptance criteria._

- Remove `POST …/save-and-publish`, its generated contract and the remaining publication branches in the save service. Never reinterpret a combined request as an ordinary save. Preserve replay compatibility for draft saves.
- Update the API decisions, permission matrix, OpenAPI, generated types and tests together. Prove ordinary saves leave publication unchanged and standalone publication still checks rights and the expected public version.
- Plan a non-destructive retirement for older open tabs before deleting the route: a missing route returns FastAPI's `404 request.not_found`, which pre-STY-311 tabs read as "roadmap gone" and discard edits, and the 10-hour session limit does not retire open tabs because staff sign in again in a new tab. Consider a transitional `403` stub (which older tabs handle while keeping edits) or an explicit client-retirement gate.

## Decisions

- **D1** (agent, 2026-12-30, following STY-311 D1): retire the API path after its editor caller. This completes the change to STY-148’s combined publication modes without changing the public read format.
