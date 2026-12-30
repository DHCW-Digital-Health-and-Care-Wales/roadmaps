# STY-295: Keep automatic checks from keeping an idle session alive

- **Status**: Placeholder — agree what counts as activity.
- **Type**: Feature
- **Area**: Infrastructure + API
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Someone who leaves the editor open and walks away still gets the normal session timeout. Someone using it gets the right warning and can stay signed in.

## Why this is a placeholder

ADR-018 counts API requests as activity. Settle the treatment of unattended checks, related reads and foreground actions before enabling background traffic.

## Rough shape of the work

_Not acceptance criteria._

- Keep the API and editor clocks consistent, including checks on return, retries, multiple tabs and the absolute limit.
- Bind automatic reads to the expected person even when a second tab changes the shared session between checks.
- Prove expiry with uninterrupted automatic checks, a real user action and a sign-in by someone else. Record any agreed ADR change.
