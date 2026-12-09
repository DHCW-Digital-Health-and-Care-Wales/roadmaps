# STY-163: Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof

- **Status**: Done — both `dev` stacks proven in Docker by `verify-dev-stack.sh`
- **Type**: Feature
- **Area**: API + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-124](STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md)
  (hard),
  [STY-161](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)
  (hard)
- **Binding ADRs**: ADR-021 §STY-159 amendments, ADR-020 §STY-118 & §STY-157 amendments, ADR-019
  §STY-157 amendments, ADR-018 §EPC-023 amendments, ADR-017 §The public read & §STY-157
  amendments, ADR-015 §STY-157 amendments
- **Suggested model**: Opus — cookie-stripping public `dev_ingress` trust boundary, seed-only
  `dev-seed` sidecar and Docker public stack verification
- **Delivered**: _(PR link in merge history)_

## Summary

Extends the `dev` tools image and local Docker stack proof to support `ROADMAPS_SERVE_MODE=public`
ahead of provisioning `roadmaps-public` in `dev` (`STY-159`): adds `dev-seed`
(`python -m tools.dev_start --seed-only`) with a minimal stdlib `/health` server that never
imports `tools.mock_oidc`, extends `dev_ingress` for `PublicSettings` under `is_hosted_dev` with
an empty `CookieAllowList` and zero `/__dev-oidc/*` or `/_test/*` routes, and proves both editor
and public `dev` stacks locally and in CI via `scripts/container/verify-dev-stack.sh` with zero
GCP dependencies.

## Scope

- `dev` tools image (`apps/api/tools/dev_start.py`, `apps/api/tools/dev_ingress/`): seed-only
  start mode (`dev-seed`, never importing `mock_oidc`, serving minimal stdlib `/health` on port 8001) and public-mode `dev_ingress` with an empty `CookieAllowList` and zero `/__dev-oidc/*` or
  `/_test/*` routes.
- Local Docker & CI stack proof (`scripts/container/verify-dev-stack.sh`,
  `scripts/container/dev_stack_checks.py`): proves both editor and public `dev` stacks end to end
  in Docker.

## Acceptance criteria

### S1: Seed-only sidecar (`dev-seed`) and public-mode `dev_ingress` proven in Docker

**Given** the production image and `dev` tools image
**When** `scripts/container/verify-dev-stack.sh` runs the public `dev` stack (`postgres` +
`dev-seed` + `app` in `ROADMAPS_SERVE_MODE=public` + `ingress`)
**Then** `dev-seed` (`python -m tools.dev_start --seed-only`) bootstraps (including
`roadmaps_site_reader_login`), migrates and deterministically seeds the loopback PostgreSQL
sidecar, strips `ROADMAPS_ADMIN_DATABASE_URL`, never imports `tools.mock_oidc`, and stays alive
serving only `GET /health` (`200`) on port `8001` so Cloud Run's `depends_on` startup sequence
holds
**And** `app` connects as `roadmaps_site_reader_login` with `ROADMAPS_SERVE_MODE=public` and
`ROADMAPS_ENV=dev`, answering `200` on `/ready` and `GET /api/v1/public/dhcw/roadmaps` with Open
Telemetry tracing active (exporting only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set)
**And** `dev_ingress` accepts `PublicSettings` under `is_hosted_dev`, strips all IAP identity
headers and **every** `Cookie` header (empty `CookieAllowList`), forwards no `/__dev-oidc/*` or
`/_test/*` paths (`404`), and preserves `Host` for `TrustedHostMiddleware`.

## Tests

- `apps/api/tests/`: unit tests for `dev_start --seed-only` (proving `mock_oidc` is never
  imported, `ROADMAPS_ADMIN_DATABASE_URL` is stripped and `/health` answers `200`) and public-mode
  `dev_ingress` (empty cookie allow-list, IAP header stripping, `/__dev-oidc/*` and `/_test/*`
  `404`, `Host` preservation).
- `scripts/container/verify-dev-stack.sh`: local and CI Docker proof of both editor and public
  `dev` stacks.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q2 → 2a; originally `STY-159` D1): `dev` public
  hosting runs its own seeded in-memory PostgreSQL sidecar beside the production image in
  `ROADMAPS_SERVE_MODE=public`.
- **D2** (owner, 2026-12-07, grilling R2 #15a, after consulting Opus; originally `STY-159` D4):
  run `dev-seed` as a minimal stdlib `/health` sidecar (never importing `mock_oidc`) with
  cookie-stripping public `dev_ingress`.
- **D3** (owner, 2026-12-08, refine-sizing `1a`): split `STY-159` S1 verbatim into `STY-163` so
  the `dev` tools image changes and Docker public stack proof land and pass CI independently of
  `infra/envs/dev/` Terraform and Cloud Build `deploy-dev` (`STY-159`).

## Starting point

Audited at commit `1fe7ba89`:

- Public-mode OpenTelemetry tracing is already wired in `create_app` (`app.py`); hosted `dev`
  export stays off until `STY-122` configures `OTEL_EXPORTER_OTLP_ENDPOINT`.

## Out of scope

- Bootstrap GCS `policy_check.py`, multi-level IAP `allow_http_options` checks and 7th alert
  (`STY-162`).
- `infra/envs/dev/` `roadmaps-public` Cloud Run service, per-service `containers.json`, live
  two-service `policy-check` declaration and multi-service `deploy-dev` (`STY-159`).
- Hosting a built static `apps/public-site` bundle in `dev` (`STY-159` D2; proven in CI in
  `STY-158`).

## Delivery

### Departures

- **`dev-seed` execs `tools.dev_health`** (agent, path drift): `tools.dev_start --seed-only`
  readies the database as `dev-oidc` does, then replaces its process with
  `python -m tools.dev_health --port 8001`, a standard-library server, as the editor's execs
  the mock. Its environment, the admin URL removed, is the new process's from its start.
  `GET /health` answers `200`; any other path `404`, a target that is no path included, any
  other standard method `405`, an unknown method `501`; it writes no line, a client that
  leaves early included, and exits `0` on `SIGTERM`, also as `PID 1`.
- **`hosted_editor_origin` moved to `tools/hosted_dev.py`** (agent), beside `SIDECAR_PORT`
  (8001), out of `tools.mock_oidc.server`, so `tools.dev_start` no longer imports the mock in
  either mode.
- **`dev_ingress`'s modes are `IngressRules`** (agent): `IngressRules.from_settings` takes
  the app's `EditorSettings` or `PublicSettings`; in public mode it holds `NO_COOKIES` (the
  empty `CookieAllowList`) and no sign-in route, so every `/__dev-oidc/*` path, the sign-in
  page's included, answers `404`, as `/_test/*` does. In either mode a path holding a dot
  segment (`.` or `..`, plain or percent-encoded) answers `404` before anything is
  forwarded, `/x/../ready` included, since a browser resolves them before sending. Review
  found `/x/../_test/reset` forwarded to the app as `/_test/reset` (httpx2 removes plain dot
  segments), as it already was in editor mode, and encoded ones left for the app's server
  to resolve. `CookieAllowList` now holds names and prefixes; the mock's upstream takes `NO_COOKIES` too. The ingress refuses any settings the
  app would refuse, an editor or sign-in setting beside public mode included.
- **The public stack's commands live in `verify-dev-stack.sh`** (agent): `dev`'s
  `containers.json` holds only the editor's service until `STY-159` gives each service its
  own, so the proof starts `dev-seed` with `python -m tools.dev_start --seed-only` and the
  app with the editor's app command and public mode's settings.
- **Tests followed the code** (agent): the scenarios' tests were written after the
  implementation, not test-first; the review fixes (dot segments, `dev_health`'s malformed
  targets and early resets) were test-first, each test seen red before its fix. Each new condition was broken in turn (13 breaks: the mock
  imported, the admin URL kept, seed-only asking for an editor origin or execing the mock,
  `/health` logging, no `SIGTERM` handler, another method or path answering `200`, public
  mode keeping cookies or serving the sign-in page, an allow-list keeping every cookie, the
  ingress running off hosted `dev` or ignoring the mode) and each turned a test red.

### Contract for dependents

- `STY-159`: `roadmaps-public`'s containers are `postgres`, `dev-seed`
  (`["python", "-m", "tools.dev_start", "--seed-only"]` from the `dev` tools image, with
  `ROADMAPS_ENV=dev` and `ROADMAPS_ADMIN_DATABASE_URL` alone, startup probe on `/health` at
  8001), `app` (the editor's app command, with `ROADMAPS_SERVE_MODE=public`,
  `roadmaps_site_reader_login` on loopback and `ROADMAPS_ALLOWED_HOSTS`) and `ingress`
  (`python -m tools.dev_ingress` with the app's settings and `PORT`). Neither the app nor the
  ingress may hold `ROADMAPS_EDITOR_ORIGIN`, `ROADMAPS_LOCAL_MOCK_OIDC_URL` or any other
  editor setting: public mode refuses to start. Moving the public commands into its
  `containers.json` moves `verify-dev-stack.sh`'s too.
- `dev_stack_checks.py`'s `BLOCKED` stays the editor's list `deploy_dev.py` imports;
  `PUBLIC_BLOCKED` adds the sign-in page for a post-deploy check of `roadmaps-public`. Such
  a check cannot tell the ingress's `404` from the public app's or `dev-seed`'s, which serve
  none of those paths either: the ingress's own blocking is pinned by the echo stacks of
  `verify-dev-stack.sh` (`stripping`, `public-stripping`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_dev_start.py` (`test_dev_start_bootstraps_migrates_and_seeds_then_execs_without_the_admin_url[dev-seed]`, `test_dev_start_refuses_before_touching_the_database`, `test_seed_only_never_imports_the_mock`); `apps/api/tests/test_dev_health.py`; `apps/api/tests/test_dev_ingress.py` (`[public]` cases, `test_every_other_mock_path_and_any_test_hook_answers_404`, `test_a_dot_segment_answers_404`, `test_the_ingress_refuses_to_run_but_in_hosted_dev_on_a_port`, `test_the_ingress_server_serves_its_mode_s_rules_on_cloud_run_s_port`); observed run of `scripts/container/verify-dev-stack.sh` under Docker on 2026-12-09: both stacks passed every check, the public stack's `seed`, `public` and `public-stripping` checks included (`dev-seed`'s process `tools.dev_health` without the admin URL, `/ready` and the `dhcw` public read `200` through the ingress with public mode's headers and a 32-hex trace ID, another host `400`; through the echo stacks, no cookie but the API's own (none in public mode) and no IAP header reaching the app, and every blocked path, dot segments included, reaching neither port); CI's `Image: verify` job and Cloud Build's `build-dev-tools` run the same script |
