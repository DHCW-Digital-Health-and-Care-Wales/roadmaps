# STY-152: Improve the mock OIDC persona picker UX

- **Status**: Done — delivered with self-contained DHCW-styled HTML/CSS picker, tenant grouping, mobile label stacking and hash-pinned hosted CSP
- **Type**: Feature
- **Area**: API + E2E
- **Epic**: EPC-024-tenancy-sign-in-and-optional-api-mode
- **Depends on**: STY-106 (hard, must be on the default branch), STY-124 (hard, must be on the default branch)
- **Binding ADRs**: ADR-018, ADR-020
- **Suggested model**: Sonnet — bounded HTML/CSS rendering, CSP hash pinning and test updates
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/460

## Summary

The mock OIDC provider used in local development, full-stack E2E and hosted `dev` currently serves an unstyled bulleted list with no viewport meta tag, leaving text tiny on phones and personas hard to scan. This story gives the picker a lightweight, self-contained HTML and CSS layout using copied DHCW light and dark colours, groups personas by tenant with each tenant's edge cases (`ended`, `disabled`) at the end of its list, stacks labels below the name on mobile screens, and separates **Cancel sign-in**. No JavaScript, external assets or new ingress routes are added, and hosted `dev` stays under a hash-pinned Content Security Policy.

## Scope

Pure HTML/CSS rendering and grouping helper inside `apps/api/tools/mock_oidc/` (dev/test only, excluded from production images), its hosted CSP header handling, API unit tests, the `dev` container stack check script, and the full-stack Playwright `signInAs` locator.

## Acceptance criteria

### S1: Responsive, zero-JS layout with copied DHCW light and dark colours

**Given** the mock OIDC provider serves `GET /authorize` for a valid PKCE sign-in request
**When** the browser renders the returned HTML page on desktop (1280 px) and phone (375 px) in light and dark colour schemes
**Then** the document includes `<meta name="viewport" content="width=device-width, initial-scale=1">` and a single inline `<style>` block using copied DHCW light/dark palette tokens (`prefers-color-scheme: dark`), with comfortable spacing, readable type, and distinct badge styles for roles and refusal states
**And** at narrow viewports (`max-width: 520px`) each persona button stacks its role and status labels beneath the user's name and email
**And** the page loads no JavaScript and no external stylesheets, fonts or images.

### S2: Personas grouped by tenant with edge cases at the end of each tenant list

**Given** the seeded tenants and personas in `tools.seed.personas` (`TENANT_SPECS`, `NAMED_PERSONAS`, `UNINVITED_PERSONA`)
**When** the picker HTML is rendered
**Then** single-tenant personas are grouped under their tenant's name and slug (in `TENANT_SPECS` order), with active personas listed first and that tenant's edge-case personas (`ended` or `disabled`) placed at the end of that tenant's list
**And** multi-tenant personas appear under a **Multiple tenants** section showing `<slug>: <role>` badges, and zero-membership personas appear under a **No tenant** section
**And** every persona appears once as a `<button type="submit" name="persona" value="<key>">`, and **Cancel sign-in** (`value="__cancel__"`) sits separated in a footer outside the persona lists.

### S3: Hosted `dev` CSP stays locked down with a hash-pinned inline stylesheet

**Given** the mock OIDC app runs in hosted `dev` mode (`hosted=True`)
**When** a browser requests `GET /authorize` and a probe requests `GET /health`
**Then** the `GET /authorize` HTML picker sends `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; style-src 'sha256-<digest>'; form-action 'self'; frame-ancestors 'none'` where `<digest>` is the base64 SHA-256 of the exact inline `<style>` body (no `'unsafe-inline'`, no `'self'`, no remote host), and Chromium reports zero CSP violations
**And** non-picker hosted responses (such as `GET /health`) keep `Content-Security-Policy: default-src 'none'; form-action 'self'; frame-ancestors 'none'`
**And** `tools.dev_ingress` remains unchanged (forwarding only `GET` and `POST /__dev-oidc/authorize`), and the local (`hosted=False`) mock continues to omit CSP headers.

### S4: Sign-in, cancel, escaping and full-stack E2E contracts hold

**Given** the redesigned picker HTML
**When** a user or test submits any persona button or **Cancel sign-in**, or passes query parameters containing HTML metacharacters
**Then** the `<form method="post" action="…">` posts all hidden OIDC/PKCE parameters plus `persona` to `/authorize` locally and `/__dev-oidc/authorize` when hosted, HTML-escaping all dynamic attribute and text content
**And** the full-stack Playwright suite (`signInAs`) signs in cleanly through the redesigned picker with zero CSP violations.

## Decisions

- **D1** (owner, 2026-12-06, chat): Approach for improving the mock OIDC picker → self-contained single HTML response with inline `<style>` and a hash-pinned CSP (`style-src 'sha256-...'`), zero JavaScript, zero external dependencies and no extra `dev_ingress` routes.
- **D2** (owner, 2026-12-06, chat): Grouping and ordering of personas → group by tenant, with each tenant's edge cases (`ended`, `disabled`) placed at the end of that tenant's list; multi-tenant and zero-membership personas in their own groups so each persona button stays unique.
- **D3** (owner, 2026-12-06, chat): Mobile label placement → always place role/status labels below the user's name and email on mobile screens (`@media (max-width: 520px)`).
- **D4** (owner, 2026-12-06, chat): Brand styling → copy the DHCW light/dark colour values from `apps/editor/src/styles/globals.css` directly into the picker's inline CSS variables (zero runtime or build coupling to `apps/editor`).
- **D5** (agent, 2026-12-06): Put the picker rendering, grouping and stylesheet hash in `apps/api/tools/mock_oidc/picker.py` rather than growing `app.py` (which is omitted from coverage in `pyproject.toml`), so the grouping and escaping logic stays cleanly separated and covered at 100% branch coverage.

## Out of scope

- Interactive client-side search/filtering or Welsh localisation of the mock OIDC page (dev/test-only English tool with 10 seeded personas; keeps `script-src` completely disallowed).
- Sharing build-time CSS artifacts between `apps/editor` and `apps/api` (deliberately avoided so the mock stays dependency-free and decoupled from frontend builds).

## Delivery

### Departures

None.

### Contract for dependents

- `apps/api/tools/mock_oidc/picker.py` exports `CANCEL_PERSONA_KEY`, `PICKER_STYLE_SRC`, `PersonaGroup`, `group_personas` and `render_picker_html`. `apps/api/tools/mock_oidc/app.py` builds both `HOSTED_CSP` and `HOSTED_PICKER_CSP` from one helper.
- Each persona `<button type="submit" name="persona" value="<key>">` renders the display name followed by email and role/status badges (without parentheses around the email); full-stack Playwright `signInAs` (`apps/editor/tests/e2e/full-stack/fixtures/test.ts`) matches `new RegExp(\`^${person.displayName}\\b\`)`.
- Hosted `dev` sends `default-src 'none'; style-src 'sha256-<digest>'; form-action 'self'; frame-ancestors 'none'` on the `GET /authorize` HTML picker response alone, keeping `default-src 'none'; form-action 'self'; frame-ancestors 'none'` on all other hosted responses and omitting CSP locally.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_mock_oidc.py` (`test_render_picker_html_escapes_inputs_and_renders_grouped_personas_once`, `test_hosted_mock_puts_its_sign_in_page_on_the_editor_s_origin`), plus Chromium light/dark desktop (1280 px) and phone (375 px) screenshots                                                                                                                                                                |
| S2       | `apps/api/tests/test_mock_oidc.py` (`test_group_personas_groups_by_tenant_with_edge_cases_last`, `test_group_personas_omits_empty_groups`, `test_render_picker_html_escapes_inputs_and_renders_grouped_personas_once`)                                                                                                                                                                                                     |
| S3       | `apps/api/tests/test_mock_oidc.py` (`test_hosted_mock_puts_its_sign_in_page_on_the_editor_s_origin`, `test_the_local_mock_s_picker_posts_to_its_own_authorize`), `scripts/container/dev_stack_checks.py` (`ingress`), plus one-off Chromium hosted-mode capture observing zero `securitypolicyviolation` events                                                                                                            |
| S4       | `apps/api/tests/test_mock_oidc.py` (`test_mock_oidc_serves_discovery_jwks_picker_and_single_use_pkce_code`, `test_render_picker_html_escapes_inputs_and_renders_grouped_personas_once`) and `apps/editor/tests/e2e/full-stack/` (`sign-in.spec.ts`, `seeded-roadmaps.spec.ts`, `families.spec.ts`, `families-admin.spec.ts`, `adding-a-roadmap.spec.ts`; exercises sign-in against the local mock, which omits CSP per S3) |
