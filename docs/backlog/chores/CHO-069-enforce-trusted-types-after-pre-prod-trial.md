# CHO-069: Enforce Trusted Types on the editor document once signed-in trials run clean

- **Status**: Proposed — exit condition for STY-118's report-only Trusted Types trial (D9)
- **Type**: Chore
- **Area**: API + E2E
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: STY-118 (hard), STY-119 (hard — signed-in `dev` trial), STY-122 (hard —
  first signed-in `pre-prod` pass)
- **Binding ADRs**: ADR-020 §Decision & §STY-118 amendments
- **Suggested model**: Sonnet — single header promotion and signed-in Playwright verification once the trial is clean

## Summary

`STY-118` ships `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`
on the editor's `/` document so Trusted Types can be trialled against real browsers without
blocking staff if a dependency writes an unsafe DOM sink (ADR-020, `STY-118` D9). Because
`STY-118`'s container Playwright check covers only the signed-out sign-in page, this chore
waits until signed-in editor journeys (roadmaps list, roadmap detail, editing/dialogs,
families and account) have run clean in both `dev` (`STY-119`) and `pre-prod` (`STY-122`)
with zero `securitypolicyviolation` reports, then moves `require-trusted-types-for 'script'`
into the enforced `Content-Security-Policy` header and drops the report-only header.

## Measurement

At commit `b37a4611` (before `STY-118` delivery): `apps/editor/src/` has zero runtime
`innerHTML`, `outerHTML` or `dangerouslySetInnerHTML` writes (only test assertions in
Vitest specs). Before starting this chore, verify zero `securitypolicyviolation` events
across signed-in journeys (roadmaps list, roadmap detail, item/roadmap edit dialogs,
families and account, in light and dark mode) in `dev` (`STY-119`) and in the first
signed-in browser pass on `pre-prod` (`STY-122`).

## Acceptance criteria

### S1: Editor HTML document enforces Trusted Types with no report-only header

**Given** the API serves `/` in `editor` mode
**When** a browser loads the editor and exercises both the sign-in page and signed-in routes (roadmaps list, roadmap detail, editing dialog, families and account) in light and dark mode
**Then** the enforced `Content-Security-Policy` header includes `require-trusted-types-for 'script'` and `Content-Security-Policy-Report-Only` is no longer sent
**And** the Playwright check passes across those signed-out and signed-in routes with zero `securitypolicyviolation` events.

## Decisions

- **D1** (owner, 2026-12-02, `STY-118` D9): exit condition for `STY-118`'s report-only
  Trusted Types trial — enforce `require-trusted-types-for 'script'` once signed-in editor
  journeys run clean in `dev` (`STY-119`) and `pre-prod` (`STY-122`) without adding an
  unauthenticated public CSP report-ingestion endpoint.
