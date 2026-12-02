# CHO-069: Enforce Trusted Types on the editor document once pre-prod runs clean

- **Status**: Proposed — exit condition for STY-118's report-only Trusted Types trial (D9)
- **Type**: Chore
- **Area**: API + E2E
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: STY-118 (hard), STY-120 (hard — requires `pre-prod` browser trial)
- **Binding ADRs**: ADR-020 §Decision & §STY-118 amendments
- **Suggested model**: Sonnet — single header promotion and test update once the trial is clean

## Summary

`STY-118` ships `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`
on the editor's `/` document so Trusted Types can be trialled against real browsers without
blocking staff if a dependency writes an unsafe DOM sink (ADR-020, `STY-118` D9). Once
`pre-prod` (`STY-120`) has run through the editor's journeys with zero
`securitypolicyviolation` reports, this chore moves `require-trusted-types-for 'script'`
into the enforced `Content-Security-Policy` header and drops the report-only header.

## Measurement

At commit `b37a4611` (before `STY-118` delivery): `apps/editor/src/` has zero runtime
`innerHTML`, `outerHTML` or `dangerouslySetInnerHTML` writes (only test assertions in
Vitest specs). Before starting this chore, verify zero `securitypolicyviolation` events in
`container-verify`'s Playwright check and in a manual browser pass on `pre-prod`.

## Acceptance criteria

### S1: Editor HTML document enforces Trusted Types with no report-only header

**Given** the API serves `/` in `editor` mode
**When** a browser loads the editor
**Then** the enforced `Content-Security-Policy` header includes `require-trusted-types-for 'script'` and `Content-Security-Policy-Report-Only` is no longer sent
**And** the container Playwright check passes across editor routes in light and dark mode with zero `securitypolicyviolation` events.

## Decisions

- **D1** (owner, 2026-12-02, `STY-118` D9): exit condition for `STY-118`'s report-only
  Trusted Types trial — enforce `require-trusted-types-for 'script'` once `pre-prod` runs
  clean without adding an unauthenticated public CSP report-ingestion endpoint.
