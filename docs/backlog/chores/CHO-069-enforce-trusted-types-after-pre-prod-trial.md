# CHO-069: Enforce Trusted Types on the editor document once signed-in trials run clean

- **Status**: Proposed — exit condition for STY-118's report-only Trusted Types trial (D9)
- **Type**: Chore
- **Area**: API + E2E
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: STY-118 (hard), STY-126 (hard — `dev` mock sign-in live and available),
  STY-328 (hard — `pre-prod`'s lasting tenant, with Google Workspace sign-in),
  CHO-070 (hard — provides the containerised `ROADMAPS_ENV=test` full-stack Playwright
  harness and CSP/Trusted Types listener)
- **Binding ADRs**: ADR-020 §Decision & §STY-118 amendments

## Summary

`STY-118` ships `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`
on the editor's `/` document so Trusted Types can be trialled against real browsers without
blocking staff if a dependency writes an unsafe DOM sink (ADR-020, `STY-118` D9). Because
`STY-118`'s container Playwright check covers only the signed-out sign-in page, this chore
runs signed-in browser trial passes with a `securitypolicyviolation` listener on `dev`
(`STY-126`) and `pre-prod` (`STY-328`), then moves `require-trusted-types-for 'script'`
into the enforced `Content-Security-Policy` header and drops the report-only header.

## Measurement

At commit `b37a4611` (before `STY-118` delivery): `apps/editor/src/` has zero runtime
`innerHTML`, `outerHTML` or `dangerouslySetInnerHTML` writes (only test assertions in
Vitest specs). As the first step of delivering this chore, run signed-in browser passes on
`dev` and `pre-prod` (covering the sign-in page, roadmaps list, account page, and every
other API-mode editor screen landed by then, in light and dark mode) observing the browser
console / `securitypolicyviolation` listener and confirming zero Trusted Types violations.

## Acceptance criteria

### S1: Editor HTML document enforces Trusted Types with no report-only header

**Given** the built production image serves `/` in `editor` mode
**When** Playwright runs against the built container (under `ROADMAPS_ENV=test`, off Cloud Run, against the checkout's `tools.mock_oidc` outside the image — leaving `STY-118` S4 and strict mode untouched) and exercises the sign-in page plus available signed-in API-mode routes (roadmaps list, account page and any further API-mode screens present) in light and dark mode
**Then** the enforced `Content-Security-Policy` header includes `require-trusted-types-for 'script'` and `Content-Security-Policy-Report-Only` is no longer sent
**And** the Playwright check (`page.addInitScript` `securitypolicyviolation` listener) passes across those signed-out and signed-in routes with zero violations.

## Decisions

- **D1** (owner, 2026-12-02, `STY-118` D9): exit condition for `STY-118`'s report-only
  Trusted Types trial — enforce `require-trusted-types-for 'script'` once signed-in editor
  journeys run clean on `dev` and `pre-prod` without adding an unauthenticated public CSP
  report-ingestion endpoint.
- **D2** (owner, 2026-12-03, `CHO-070` D1–D2, Opus consulted): reuse `CHO-070`'s
  containerised `ROADMAPS_ENV=test` full-stack Playwright harness and cross-navigation
  `securitypolicyviolation` fixture instead of building a parallel container harness here;
  this chore shrinks to the signed-in `dev`/`pre-prod` trial passes, moving
  `require-trusted-types-for 'script'` into the enforced `Content-Security-Policy` header
  (removing `Content-Security-Policy-Report-Only`) and updating the header assertions.
- **D3** (agent, 2026-12-23): the first `pre-prod` Google sign-in is now proven in
  `STY-269`, on a temporary tenant that is wiped when testing ends. The `pre-prod` pass here
  still waits for `STY-122`, whose `dhcw` tenant lasts.
- **D4** (agent, 2027-01-01): `STY-328` now creates that tenant (`STY-328` D1), so this
  chore waits for it, not for `STY-122`.
