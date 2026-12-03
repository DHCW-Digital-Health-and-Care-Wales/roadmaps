"""Public mode serves the probes alone: no editor file, sign-in or session route (S2).

The public read's host runs the same image as its own Cloud Run service in public mode
(ADR-020 _STY-118 amendments_), so nothing a session or the editor needs is there to
reach: every such path answers `404` with the API's own headers and sets no cookie.
"""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient

from roadmaps_api.app import create_app
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_JSON_HEADERS,
    make_public_settings,
    write_editor_files,
)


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
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value


def test_the_probes_answer(public: TestClient) -> None:
    assert public.get("/health").status_code == 200
    assert public.get("/ready").status_code == 503


def test_public_mode_holds_no_route_but_the_probes() -> None:
    app = create_app(make_public_settings())

    paths = {context.path_format for context in iter_route_contexts(app.routes)}
    assert paths == {"/health", "/ready"}


def test_public_mode_takes_no_static_directory(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="editor mode"):
        create_app(make_public_settings(), static_dir=write_editor_files(tmp_path))
