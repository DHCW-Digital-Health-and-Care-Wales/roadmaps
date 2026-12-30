# STY-295: Keep automatic checks from keeping an idle session alive

- **Status**: Placeholder — define how activity carries across tabs and expiry warnings.
- **Type**: Feature
- **Area**: Infrastructure + API
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Someone who leaves the editor open and walks away still gets the normal session timeout. Someone using it gets the right warning and can stay signed in.

## Why this is a placeholder

The new activity rule needs an ADR-018 amendment and a way to recognise interaction even when no data request is needed.

## Rough shape of the work

_Not acceptance criteria._

- Keep the API and editor clocks consistent, including checks on return, retries, multiple tabs and the absolute limit.
- Bind automatic reads to the expected person even when a second tab changes the shared session between checks.
- Prove expiry with uninterrupted automatic checks, a real user action and a sign-in by someone else.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q2): count deliberate interaction,
  including typing, navigating, clicking, touch and scrolling. Background
  checks, their retries and follow-up reads, pointer movement and simply
  returning to a tab do not extend the session. Keep **Stay signed in**, the
  60-minute idle limit and the 10-hour absolute limit. Amend ADR-018’s
  request-based rule before enabling this behaviour.
