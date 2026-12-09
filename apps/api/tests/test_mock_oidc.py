"""The mock OIDC provider: one code flow, and every control hosted `dev` serves it under.

Where the mock may run at all is `mock_refusals`' rule, held in `test_settings.py`.
"""

import base64
import hashlib
import re
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

import tools.mock_oidc.server as mock_server
from roadmaps_api.identity.providers import (
    LOCAL_MOCK_CLIENT_ID,
    LOCAL_MOCK_CLIENT_SECRET,
    LOCAL_MOCK_ISSUER,
)
from roadmaps_api.settings import ENV, SettingsError
from tests.support import DEV_EDITOR_ORIGIN, DEV_OIDC_ENVIRON
from tools.hosted_dev import hosted_editor_origin
from tools.mock_oidc.app import create_mock_oidc_app
from tools.mock_oidc.picker import CANCEL_PERSONA_KEY
from tools.seed.personas import NAMED_PERSONAS

VERIFIER = "v" * 43
DEV_CALLBACK = f"{DEV_EDITOR_ORIGIN}/api/v1/auth/callback/local_mock"
HOSTED_COMMON_HEADERS = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
}
HOSTED_HEADERS = {
    **HOSTED_COMMON_HEADERS,
    "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
}
# A state a caller chose, which the picker carries in a hidden field.
HOSTILE_STATE = 'st-"><script>alert(1)</script>'


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def _auth_params(redirect_uri: str = DEV_CALLBACK, state: str = "st-dev") -> dict[str, str]:
    return {
        "client_id": LOCAL_MOCK_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": "no-dev",
        "code_challenge": _pkce_challenge(VERIFIER),
        "code_challenge_method": "S256",
    }


def _hosted_client() -> TestClient:
    return TestClient(
        create_mock_oidc_app(
            base_url="http://127.0.0.1:8001", hosted=True, editor_origin=DEV_EDITOR_ORIGIN
        )
    )


def test_the_mock_issues_a_single_use_code_for_its_pkce_verifier() -> None:
    redirect_uri = "http://localhost:21640/api/v1/auth/callback/local_mock"
    params = _auth_params(redirect_uri, state="st-1")
    with TestClient(create_mock_oidc_app(base_url="http://127.0.0.1:21646")) as client:
        discovery = client.get("/.well-known/openid-configuration").json()
        chosen = client.post(
            "/authorize",
            data={**params, "persona": NAMED_PERSONAS[0].key},
            follow_redirects=False,
        )
        query = parse_qs(urlsplit(chosen.headers["location"]).query)

        def exchange(verifier: str) -> int:
            return client.post(
                "/token",
                data={
                    "grant_type": "authorization_code",
                    "code": query["code"][0],
                    "redirect_uri": redirect_uri,
                    "code_verifier": verifier,
                    "client_id": LOCAL_MOCK_CLIENT_ID,
                    "client_secret": LOCAL_MOCK_CLIENT_SECRET,
                },
            ).status_code

        wrong_verifier = exchange("wrong-verifier")
        exchanged = exchange(VERIFIER)
        replayed = exchange(VERIFIER)

    assert discovery["issuer"] == LOCAL_MOCK_ISSUER
    assert discovery["token_endpoint"] == "http://127.0.0.1:21646/token"  # noqa: S105 - a URL
    assert chosen.status_code == 302
    assert query["state"] == ["st-1"]
    assert (wrong_verifier, exchanged, replayed) == (400, 200, 400)


def test_the_mock_server_runs_on_loopback_locally_and_refuses_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[str, int, str]] = []

    def run(app: object, *, host: str, port: int, **_kw: object) -> None:
        with TestClient(app) as client:  # ty: ignore[invalid-argument-type]
            discovery = client.get("/.well-known/openid-configuration").json()
        calls.append((host, port, discovery["token_endpoint"]))

    monkeypatch.setattr(mock_server.uvicorn, "run", run)

    assert mock_server.main(["--port", "21646"], environ={ENV: "local"}) == 0
    # The containerised full-stack suite's mock alone, published on 127.0.0.1 (CHO-097).
    assert mock_server.main(["--port", "21646", "--all-interfaces"], environ={ENV: "test"}) == 0
    assert mock_server.main([], environ={ENV: "production"}) == 1
    # Either way it advertises its endpoints on loopback, where the app reaches it.
    assert calls == [
        ("127.0.0.1", 21646, "http://127.0.0.1:21646/token"),
        ("0.0.0.0", 21646, "http://127.0.0.1:21646/token"),  # noqa: S104
    ]


def test_hosted_mock_puts_its_sign_in_page_on_the_editor_s_origin() -> None:
    with _hosted_client() as client:
        discovery = client.get("/.well-known/openid-configuration").json()
        picker = client.get("/authorize", params=_auth_params(state=HOSTILE_STATE))
        health = client.get("/health")

    assert discovery["authorization_endpoint"] == f"{DEV_EDITOR_ORIGIN}/__dev-oidc/authorize"
    assert discovery["token_endpoint"] == "http://127.0.0.1:8001/token"  # noqa: S105 - a URL
    assert discovery["jwks_uri"] == "http://127.0.0.1:8001/jwks"
    assert picker.status_code == 200
    assert '<form method="post" action="/__dev-oidc/authorize">' in picker.text
    assert health.status_code == 200
    assert HOSTED_COMMON_HEADERS.items() <= picker.headers.items()
    assert HOSTED_HEADERS.items() <= health.headers.items()
    # The hosted picker's CSP hash matches the exact inline <style> block, with no unsafe-inline.
    style_match = re.search(r"<style>(.*?)</style>", picker.text, re.DOTALL)
    assert style_match is not None
    style_digest = base64.b64encode(
        hashlib.sha256(style_match.group(1).encode("utf-8")).digest()
    ).decode("ascii")
    assert picker.headers["content-security-policy"] == (
        f"default-src 'none'; style-src 'sha256-{style_digest}'; "
        "form-action 'self'; frame-ancestors 'none'"
    )
    # No script, not even the caller's state, which the page carries escaped.
    assert "<script" not in picker.text.lower()
    assert "st-&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;" in picker.text


@pytest.mark.parametrize(
    "redirect_uri",
    [
        "https://evil.example/api/v1/auth/callback/local_mock",
        f"{DEV_EDITOR_ORIGIN}/api/v1/auth/callback/google",
        f"{DEV_CALLBACK}?next=x",
        "",
    ],
)
def test_hosted_mock_redirects_only_to_the_editor_s_callback(redirect_uri: str) -> None:
    params = _auth_params(redirect_uri)
    with _hosted_client() as client:
        shown = client.get("/authorize", params=params)
        chosen = client.post(
            "/authorize",
            data={**params, "persona": NAMED_PERSONAS[0].key},
            follow_redirects=False,
        )
        cancelled = client.post(
            "/authorize",
            data={**params, "persona": CANCEL_PERSONA_KEY},
            follow_redirects=False,
        )

    for response in (shown, chosen, cancelled):
        assert response.status_code == 400
        assert response.json() == {"error": "invalid_request"}
        assert "location" not in response.headers


def test_hosted_mock_signs_in_through_its_picker_alone() -> None:
    params = _auth_params()
    with _hosted_client() as client:
        # The `?persona=` shortcut is not served: the picker is.
        shortcut = client.get(
            "/authorize",
            params={**params, "persona": NAMED_PERSONAS[0].key},
            follow_redirects=False,
        )
        chosen = client.post(
            "/authorize",
            data={**params, "persona": NAMED_PERSONAS[0].key},
            follow_redirects=False,
        )
        test_routes = [
            client.post(path, json={})
            for path in ("/_test/rotate-key", "/_test/fault", "/_test/reset")
        ]

    assert shortcut.status_code == 200
    assert "location" not in shortcut.headers
    assert chosen.status_code == 302
    assert chosen.headers["location"].startswith(f"{DEV_CALLBACK}?code=")
    assert [response.status_code for response in test_routes] == [404, 404, 404]


def test_a_hosted_mock_needs_the_editor_s_origin() -> None:
    with pytest.raises(ValueError, match="editor_origin"):
        create_mock_oidc_app(base_url="http://127.0.0.1:8001", hosted=True)


def test_the_mock_server_runs_hosted_in_dev(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, int, str, object]] = []

    def run(app: object, *, host: str, port: int, **kw: object) -> None:
        with TestClient(app) as client:  # ty: ignore[invalid-argument-type]
            discovery = client.get("/.well-known/openid-configuration").json()
        calls.append((host, port, discovery["authorization_endpoint"], kw["access_log"]))

    monkeypatch.setattr(mock_server.uvicorn, "run", run)

    assert mock_server.main([], environ=DEV_OIDC_ENVIRON) == 0
    # No access line: a sign-in's query string is not one to write (ADR-018).
    # On the instance's interfaces, where Cloud Run's startup probe reaches it; its
    # issuer stays on loopback, where the app and the ingress reach it (DEF-048).
    assert calls == [("0.0.0.0", 8001, "https://dev.example/__dev-oidc/authorize", False)]  # noqa: S104


@pytest.mark.parametrize("editor_origin", [None, "http://dev.example", "https://dev.example/path"])
def test_the_hosted_mock_server_refuses_without_an_https_editor_origin(
    editor_origin: str | None,
) -> None:
    environ = {**DEV_OIDC_ENVIRON, "ROADMAPS_EDITOR_ORIGIN": editor_origin}
    environ = {name: value for name, value in environ.items() if value is not None}
    with pytest.raises(SettingsError) as raised:
        hosted_editor_origin(environ)
    assert raised.value.invalid == ["ROADMAPS_EDITOR_ORIGIN"]
