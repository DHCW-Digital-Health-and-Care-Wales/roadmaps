# CHO-067: Omit `Secure` and `__Host-` from auth cookies only on local HTTP loopback

- **Status**: Done
- **Type**: Chore
- **Area**: API + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-018 (_The API runs the sign-in_, _The sign-in transaction_, _Sessions_), ADR-020
- **Suggested model**: Opus — security-sensitive cookie-attribute boundary that must fail closed outside local HTTP loopback
- **Delivered**: _(add on delivery)_

## Summary

Safari / WebKit strictly rejects `Secure` cookies — and therefore `__Host-`-prefixed cookies, which RFC 6265bis requires to carry `Secure` — over plain `http://`, even on `localhost` (whereas Chromium and Firefox treat `http://localhost` as a secure context for cookies). Because `apps/api/src/roadmaps_api/routes/auth.py` hardcodes `secure=True` and `apps/api/src/roadmaps_api/settings.py` always prefixes auth cookies with `__Host-`, signing in to the local API-mode editor at `http://localhost:5173` in Safari silently drops the transaction cookie (`auth.sign_in_refused` with `reason="invalid_transaction"` on callback, followed by `401` on `GET /api/v1/me`) and would drop the session cookie too.

Done looks like: strictly when `ROADMAPS_ENV=local`, no Cloud Run marker (`K_SERVICE`, `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`) is set, and `ROADMAPS_EDITOR_ORIGIN` is a loopback `http://` origin, the API omits `Secure` and the `__Host-` prefix from its transaction and session cookies while keeping `HttpOnly`, `Path=/`, `SameSite=Lax`/`Strict` and the local port segment. Every other mode (`production`, unset/invalid `ROADMAPS_ENV`, `test`, any Cloud Run marker, any `https://` origin, or any non-loopback `http://` origin) keeps `Secure` and `__Host-` unchanged.

## Measurement

At commit `a0291271` (`rg -n 'session_cookie_name|transaction_cookie_prefix|transaction_cookie_name|_write_host_cookie|__Host-' apps/ docs/adr/ADR-018*`):

| Area                                          | Measurement                                                                                                                                                      | Verdict                                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/roadmaps_api/settings.py`       | `Settings` derives `session_cookie_name` (`__Host-<port>-session`) and `transaction_cookie_prefix` (`__Host-<port>-tx-`); `is_loopback_host` already exists here | Derive `cookie_secure` (fail-closed) and non-`__Host-` port-scoped names strictly for local off-Cloud-Run `http://` loopback origins          |
| `apps/api/src/roadmaps_api/app.py`            | Wires `session_cookie_name`, `transaction_cookie_prefix`, `format_transaction_cookie_name` onto `app.state` (lines 85–87)                                        | Wire `cookie_secure` onto `app.state` alongside them                                                                                          |
| `apps/api/src/roadmaps_api/routes/auth.py`    | `_write_host_cookie` hardcodes `secure=True` (line 109) across all 5 cookie set/clear call sites                                                                 | Pass `secure=request.app.state.cookie_secure` through one helper (and rename the helper so it does not claim `__Host-` when unprefixed)       |
| `apps/api/src/roadmaps_api/authz/policies.py` | Reads `request.app.state.session_cookie_name` (line 123); no hardcoded prefix                                                                                    | No runtime change needed; update docstring if it claims `__Host-` unconditionally                                                             |
| `apps/api/tests/`                             | `test_settings.py` (lines 88–90, 118–125) and `integration/test_auth.py` (lines 470–484) assert `__Host-<port>-*` for local `http://localhost`                   | Update local-HTTP-loopback assertions and add fail-closed matrix tests for `production`, `test`, Cloud Run, local `https://` and non-loopback |
| `apps/editor/`                                | Zero references to `__Host-` or auth cookie names; full-stack E2E uses the browser cookie jar                                                                    | No code change needed; verify `pnpm editor:test:e2e:full-stack` passes                                                                        |
| `docs/adr/ADR-018-*.md`                       | States `__Host-` and `Secure` unconditionally in _The sign-in transaction_ and _Sessions_                                                                        | Add `### CHO-067 amendments` recording the local-HTTP-loopback-only exception                                                                 |

## Acceptance criteria

### S1: `Settings` omits `__Host-` and `Secure` strictly on local HTTP loopback, failing closed everywhere else

**Given** `Settings` constructed directly or via `load_settings` across `ROADMAPS_ENV` (`local`, `test`, `production`, unset), Cloud Run markers (`K_SERVICE`, `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`), and `ROADMAPS_EDITOR_ORIGIN` scheme/host combinations (`http://localhost:5173`, `http://localhost`, `http://127.0.0.1:5173`, `http://[::1]:5173`, `http://app.localhost:5173`, `https://localhost:5173`, `http://dev.example:5173`, `https://api.example`)
**When** `settings.cookie_secure`, `settings.session_cookie_name`, `settings.transaction_cookie_prefix` and `settings.transaction_cookie_name(tx_id)` are inspected
**Then** `cookie_secure` is `False` and the `__Host-` prefix is omitted (using port-scoped names `roadmaps-<port>-session` and `roadmaps-<port>-tx-<hex>`) **only** when all four conditions hold: `environment is Environment.LOCAL`, `not on_cloud_run`, `editor_origin` scheme is `http`, and `is_loopback_host(editor_origin host)` is true
**And** every other combination (`production`, unset/invalid `ROADMAPS_ENV`, `test`, any Cloud Run marker even with `ROADMAPS_ENV=local`, any `https://` origin including `https://localhost:5173`, and any non-loopback `http://` origin) keeps `cookie_secure is True` and the `__Host-` prefix (`__Host-session` / `__Host-tx-<hex>`, or `__Host-<port>-session` / `__Host-<port>-tx-<hex>` when local off Cloud Run)
**And** `cookie_secure` and the cookie names are derived from the same invariant inside `Settings` so `__Host-` can never be paired with `secure=False` and `secure=False` can never be forced independently.

### S2: Auth routes set and clear cookies with the resolved `Secure` attribute and name

**Given** the API running in `ROADMAPS_ENV=local` (off Cloud Run) with `ROADMAPS_EDITOR_ORIGIN=http://localhost:<port>`
**When** a caller runs `POST /api/v1/auth/sign-in`, `GET /api/v1/auth/callback/local_mock`, `GET /api/v1/me`, `POST /api/v1/auth/sign-out` and `POST /api/v1/auth/sign-out-all`
**Then** every `Set-Cookie` header (both setting and clearing transaction and session cookies) uses the non-`__Host-` port-scoped name (`roadmaps-<port>-tx-<hex>` / `roadmaps-<port>-session`), omits `Secure`, and preserves `HttpOnly`, `Path=/`, `SameSite=lax` (transaction) or `SameSite=strict` (session), no `Max-Age`/`Expires` on the session cookie when set, and `Max-Age=0` when cleared
**And** in `test`, `production`, Cloud Run, and local `https://` modes, every auth `Set-Cookie` header continues to carry both the `__Host-` prefix and `Secure`.

### S3: `ADR-018` is amended and live docs stay accurate

**Given** `docs/adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md` and the live `docs/` tree
**When** `ADR-018` is amended with a `### CHO-067 amendments` subsection (updating its `Status` and `Date` lines) and the `docs/AGENTS.md` sweep is run
**Then** `ADR-018` documents the local-HTTP-loopback-only cookie exception and confirms `__Host-` + `Secure` remain binding everywhere else, any live doc claim made false is updated, and `pnpm format:check && pnpm test:docs` pass.

### S4: API and full-stack verification stay green

**Given** the implementation on a branch off `main`
**When** `pnpm api:lint && pnpm api:typecheck && pnpm api:openapi:check && pnpm api:test` (holding the 100% branch coverage floor) and `pnpm editor:test:e2e:full-stack` run
**Then** all checks pass with zero regressions and zero weakened assertions.

## Decisions

- **D1** (owner, 2026-12-01, local testing session): Omit `__Host-` and `Secure` from auth cookies **only** in local development over plain HTTP loopback, rather than serving local Vite dev over HTTPS, so Safari on macOS can sign in against `http://localhost:<port>` while keeping `__Host-` + `Secure` strictly enforced in `test`, `production`, Cloud Run and HTTPS modes.

## Out of scope

- Serving local Vite dev over HTTPS / self-signed TLS certificates.
- Changing `HttpOnly`, `Path=/`, `SameSite`, session lifetimes, same-origin CSRF guards or any hosted cookie behaviour.
- Changing `apps/editor/` code (the editor does not read or hardcode auth cookie names).

## Delivery

### Departures

- **S2's helper takes no `samesite` argument** (agent, routine): `_write_host_cookie`
  became `_write_auth_cookie(request, response, *, name, value, max_age)`, reading
  `Secure` from `app.state.cookie_secure` and deriving `SameSite` from the name (the
  session cookie `Strict`, a transaction cookie `Lax`), which keeps it within ruff's
  five-argument limit without a suppression. The attributes S2 names are unchanged.
- **An invalid `ROADMAPS_ENV` fails closed by refusing to start** (S1): `load_settings`
  raises `SettingsError` for it, as before, so no cookie is ever written under it; the
  matrix holds production rules for the unset case.

### Contract for dependents

- `Settings.cookie_secure` is a derived property, not a constructor field (a test
  holds that), and `__Host-` appears in a cookie name exactly when it is `True`. Only
  local, off Cloud Run, with an `http://` loopback editor origin is it `False`.
- `create_app` puts it on `app.state.cookie_secure` beside `session_cookie_name` and
  `transaction_cookie_prefix`; any new auth cookie is written through
  `_write_auth_cookie` in `routes/auth.py`.
- Local HTTP loopback cookie names are `roadmaps-<port>-session` and
  `roadmaps-<port>-tx-<hex>`; `__Host-<port>-…` remains for local `https://` or
  non-loopback origins, and `__Host-session` / `__Host-tx-<hex>` in test, production and
  on Cloud Run. The full-stack E2E (`api.sh e2e`, `ROADMAPS_ENV=local`,
  `http://localhost:4176`) now signs in through the `roadmaps-` names in Chromium.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_settings.py` (`test_auth_cookies_drop_secure_and_host_prefix_only_on_local_http_loopback`, `test_cookie_secure_cannot_be_set_apart_from_the_mode`, `test_local_and_test_allow_omitting_google_and_enabling_loopback_mock`)                                                                                                                                        |
| S2       | `apps/api/tests/integration/test_auth.py` (`test_local_http_loopback_cookies_drop_secure_and_host_prefix_and_carry_the_port`, `test_full_sign_in_refreshes_identity_sets_strict_cookies_and_serves_me`, `test_sign_out_sign_out_all_and_person_disable_revoke_sessions`); local sign-in against `http://localhost:5173` confirmed working by the owner in Safari on macOS (2026-12-01) |
| S3       | ADR-018 _CHO-067 amendments_; `docs/analysis/identity-threat-model.md` TM-03 and TM-20; `pnpm format:check && pnpm test:docs`                                                                                                                                                                                                                                                          |
| S4       | observed run: `pnpm api:lint`, `api:typecheck`, `api:openapi:check`, `api:test` (824 passed, 100% branch coverage) and `pnpm editor:test:e2e:full-stack` (4 passed)                                                                                                                                                                                                                    |

Test-first: before any code change, the settings tests failed with
`AttributeError: 'Settings' object has no attribute 'cookie_secure'` across the matrix
and `'__Host-80-session' == 'roadmaps-80-session'`, and the local route test failed on
`'__Host-21640-tx-…'.startswith('roadmaps-21640-tx-')`; the hosted-mode route
assertions already passed.
