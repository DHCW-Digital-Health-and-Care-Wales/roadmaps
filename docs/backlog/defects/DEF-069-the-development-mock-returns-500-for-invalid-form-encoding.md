# DEF-069: The development mock returns 500 for invalid form encoding

- **Status**: Needs triage — found during STY-171 delivery
- **Severity**: Low — a malformed test request looks like a server fault to a developer
- **Area**: API
- **Epic**: [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-018
- **Suggested model**: Sonnet — one form reader serves both routes
- **Delivered**: _(PR link in merge history)_

## Summary

A developer testing the mock provider with a script sees an internal server error
if the form body contains invalid UTF-8. Both mock form handlers do this. Using
the normal URL-encoded form submission avoids the error.

## Reproduce

At commit `cbf156f77c94551d256ed47561a04799a1e44850` on the default branch:

1. In the API test environment, start `create_mock_oidc_app` in a FastAPI
   `TestClient` with `raise_server_exceptions=False`. Repeat in local and hosted
   mode using a test editor origin.
2. Post a form with `application/x-www-form-urlencoded` and body `b"k=\xff"`
   to the mock's `/authorize` and `/token`. Repeat with an empty body and with
   `b"k=%FF"`.

**Expected** — The mock rejects the malformed form with a client error.

**Actual** — Both routes return 500 on the invalid encoding. With either control
body, the mock returns 400 on `/authorize` and 401 on `/token` in both modes.

## Cause

Verified with `rg -n '_parse_form_urlencoded' apps/api/tools/mock_oidc/app.py`.
The shared reader decodes the body as strict UTF-8 before parsing. Neither
caller handles a decoding error (lines 174–175, 332 and 359 at that commit).

## Acceptance criteria

### S1: Both mock form handlers report invalid encoding as a client error

**Given** a local or hosted development mock
**When** a test client posts a form body that cannot be decoded as UTF-8 to
`/authorize` or `/token`
**Then** the mock returns a 4xx response
**And** existing refusals for empty and URL-encoded requests are unchanged.

## Decisions
