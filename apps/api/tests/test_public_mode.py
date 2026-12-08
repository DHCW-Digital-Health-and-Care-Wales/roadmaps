"""Public mode serves the probes and the public read alone (STY-118 S2, STY-161 S3, S4).

The public read's host runs the same image as its own Cloud Run service in public mode
(ADR-020 _STY-118 amendments_), so nothing a session or the editor needs is there to
reach: every such path answers `404` with the API's own headers and sets no cookie.
Public mode's `404`s and `5xx`s are readable cross-origin and never cached (ADR-020
_STY-157 amendments_); its `OPTIONS` is no preflight. The public read's `200` headers
need a database (`tests/integration/test_public_read.py`).
"""

from collections.abc import Iterable, Iterator
from pathlib import Path

import pytest
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_JSON_HEADERS,
    make_public_settings,
    serving,
    write_editor_files,
)

PUBLIC_READ = "/api/v1/public/{tenantSlug}/roadmaps"
# A public-mode refusal: the API's own headers, readable cross-origin.
REFUSAL_HEADERS = {**RESPONSE_HEADERS, "access-control-allow-origin": "*"}


def assert_no_other_cors_header(headers: Iterable[str]) -> None:
    names = {name.lower() for name in headers}
    assert {name for name in names if name.startswith("access-control-")} <= {
        "access-control-allow-origin"
    }
    assert "vary" not in names


@pytest.fixture
def public() -> Iterator[TestClient]:
    with TestClient(create_app(make_public_settings())) as client:
        client.cookies.set("__Host-session", "a-session")
        yield client


REFUSED = {
    "the editor's document": ("GET", "/"),
    "the favicon": ("GET", "/favicon.svg"),
    "the theme script": ("GET", "/theme-init.js"),
    "an editor asset": ("GET", "/assets/index-abc123.js"),
    "the sign-in providers": ("GET", "/api/v1/auth/providers"),
    "starting a sign-in": ("POST", "/api/v1/auth/sign-in"),
    "the sign-in callback": ("GET", "/api/v1/auth/callback/google?code=x&state=y"),
    "signing out": ("POST", "/api/v1/auth/sign-out"),
    "the signed-in person": ("GET", "/api/v1/me"),
    "a tenant's roadmaps": ("GET", "/api/v1/tenants/acme/roadmaps"),
    "the live OpenAPI document": ("GET", "/api/v1/openapi.json"),
}


@pytest.mark.parametrize(("method", "path"), REFUSED.values(), ids=REFUSED)
def test_every_editor_and_session_path_is_not_found(
    public: TestClient, method: str, path: str
) -> None:
    response = public.request(
        method,
        path,
        headers=SAME_ORIGIN_JSON_HEADERS,
        follow_redirects=False,
    )

    assert response.status_code == 404
    assert response.json()["code"] == "request.not_found"
    assert "set-cookie" not in response.headers
    for name, value in REFUSAL_HEADERS.items():
        assert response.headers.get(name) == value
    assert_no_other_cors_header(response.headers)


def test_the_probes_answer(public: TestClient) -> None:
    health = public.get("/health")
    assert health.status_code == 200
    assert "access-control-allow-origin" not in health.headers
    ready = public.get("/ready")
    assert ready.status_code == 503
    assert ready.headers["access-control-allow-origin"] == "*"


REFUSALS = {
    "a malformed slug": ("/api/v1/public/INVALID_SLUG!/roadmaps", 404, "request.not_found"),
    "a path under the public read": ("/api/v1/public/alpha/roadmaps/x", 404, "request.not_found"),
    # Not redirected: a redirect would be unreadable cross-origin.
    "a trailing slash": ("/api/v1/public/alpha/roadmaps/", 404, "request.not_found"),
    # No database answers.
    "the public read unavailable": ("/api/v1/public/alpha/roadmaps", 503, "service.unavailable"),
    "an unexpected error": ("/test/boom", 500, "server.internal_error"),
}


@pytest.mark.parametrize(("path", "status", "code"), REFUSALS.values(), ids=REFUSALS)
def test_a_refusal_is_readable_cross_origin_and_never_cached(
    path: str, status: int, code: str
) -> None:
    with serving(make_public_settings()) as client:
        response = client.get(path, headers={"Origin": "https://elsewhere.example"})

    assert (response.status_code, response.json()["code"]) == (status, code)
    for name, value in REFUSAL_HEADERS.items():
        assert response.headers.get(name) == value
    assert_no_other_cors_header(response.headers)
    assert "set-cookie" not in response.headers


def test_options_on_the_public_read_is_no_preflight(public: TestClient) -> None:
    response = public.options(
        "/api/v1/public/alpha/roadmaps",
        headers={"Origin": "https://elsewhere.example", "Access-Control-Request-Method": "GET"},
    )

    assert (response.status_code, response.json()["code"]) == (405, "request.method_not_allowed")
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert not [name for name in response.headers if name.startswith("access-control-")]


def test_public_mode_holds_no_route_but_the_probes_and_the_public_read() -> None:
    app = create_app(make_public_settings())

    paths = {context.path_format for context in iter_route_contexts(app.routes)}
    assert paths == {"/health", "/ready", PUBLIC_READ}


def test_public_mode_takes_no_static_directory(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="editor mode"):
        create_app(make_public_settings(), static_dir=write_editor_files(tmp_path))
