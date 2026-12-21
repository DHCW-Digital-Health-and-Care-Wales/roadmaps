"""The mock OIDC provider: one code flow, and every control hosted `dev` serves it under.

Where the mock may run at all is `mock_refusals`' rule, held in `test_settings.py`.
"""

import base64
import hashlib
import re
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from httpx2 import Response
from joserfc import jwt
from joserfc.jwk import KeySet

import tools.mock_oidc.server as mock_server
from roadmaps_api.identity.providers import (
    LOCAL_MOCK_CLIENT_ID,
    LOCAL_MOCK_CLIENT_SECRET,
    LOCAL_MOCK_ISSUER,
)
from roadmaps_api.models import DISPLAY_NAME_MAX_LENGTH
from roadmaps_api.settings import ENV, SettingsError
from tests.support import DEV_EDITOR_ORIGIN, DEV_OIDC_ENVIRON
from tools.hosted_dev import hosted_editor_origin
from tools.mock_oidc.accounts import invited_persona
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


def _exchange(
    client: TestClient, code: str, redirect_uri: str, verifier: str = VERIFIER
) -> Response:
    return client.post(
        "/token",
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "code_verifier": verifier,
            "client_id": LOCAL_MOCK_CLIENT_ID,
            "client_secret": LOCAL_MOCK_CLIENT_SECRET,
        },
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

        code = query["code"][0]
        wrong_verifier = _exchange(client, code, redirect_uri, "wrong-verifier").status_code
        exchanged = _exchange(client, code, redirect_uri).status_code
        replayed = _exchange(client, code, redirect_uri).status_code

    assert discovery["issuer"] == LOCAL_MOCK_ISSUER
    assert discovery["token_endpoint"] == "http://127.0.0.1:21646/token"  # noqa: S105 - a URL
    assert chosen.status_code == 302
    assert query["state"] == ["st-1"]
    assert (wrong_verifier, exchanged, replayed) == (400, 200, 400)


def _identity(client: TestClient, location: str) -> dict[str, object]:
    query = parse_qs(urlsplit(location).query)
    response = _exchange(client, query["code"][0], DEV_CALLBACK)
    keys = KeySet.import_key_set(client.get("/jwks").json())
    return jwt.decode(response.json()["id_token"], keys, algorithms=["RS256"]).claims


@pytest.mark.parametrize(
    "email",
    [
        "a@care.test",
        "a@notexample",
        "a@example",
        "a@.example",
        "a@care.example.test",
        "care.example",
        "@care.example",
        "a@real.test@care.example",
        "a b@care.example",
        "a..b@care.example",
        "a@care..example",
        "a@-care.example",
        "a@care.example\n",
        "\N{KELVIN SIGN}@care.example",
        f"{'a' * 65}@care.example",
        f"a@{'care.' * 50}example",
    ],
)
def test_invited_persona_refuses_malformed_or_non_test_addresses(email: str) -> None:
    assert invited_persona(email) is None


@pytest.mark.parametrize("extra", ["", "more"])
def test_invited_persona_bounds_the_name_even_without_the_browser_limit(extra: str) -> None:
    name = "a" * DISPLAY_NAME_MAX_LENGTH
    persona = invited_persona("alex@team.example", name + extra)
    assert persona is not None
    assert persona.display_name == name


def test_invited_form_and_local_shortcut_resolve_the_same_test_identity() -> None:
    email = "new+test@team.care.example"
    params = _auth_params()
    with _hosted_client() as hosted:
        chosen = hosted.post(
            "/authorize",
            data={**params, "email": email.upper(), "display_name": "Alys & Siân"},
            follow_redirects=False,
        )
        assert chosen.status_code == 302
        assert chosen.headers["location"].startswith(f"{DEV_CALLBACK}?code=")
        invited = _identity(hosted, chosen.headers["location"])
    assert invited["email"] == email
    assert invited["email_verified"] is True
    assert invited["name"] == "Alys & Siân"
    assert invited["sub"] == f"local-invited-{hashlib.sha256(email.encode()).hexdigest()}"

    with TestClient(create_mock_oidc_app(base_url="http://127.0.0.1:8001")) as local:
        shortcut = local.get(
            "/authorize", params={**params, "email": email}, follow_redirects=False
        )
        assert shortcut.status_code == 302
        assert _identity(local, shortcut.headers["location"])["sub"] == invited["sub"]
        refused = local.get(
            "/authorize", params={**params, "email": "a@bad.test"}, follow_redirects=False
        )
        assert refused.status_code == 400


def test_invited_form_uses_the_seeded_identity_including_its_name() -> None:
    seeded = NAMED_PERSONAS[0]
    with _hosted_client() as client:
        chosen = client.post(
            "/authorize",
            data={**_auth_params(), "email": seeded.email.upper(), "display_name": "Other"},
            follow_redirects=False,
        )
        assert chosen.status_code == 302
        identity = _identity(client, chosen.headers["location"])

    assert identity["sub"] == seeded.subject
    assert identity["name"] == seeded.display_name
    assert identity["email"] == seeded.email


def test_the_picker_refuses_a_persona_and_an_email_together() -> None:
    with _hosted_client() as client:
        response = client.post(
            "/authorize",
            data={**_auth_params(), "persona": NAMED_PERSONAS[0].key, "email": "a@care.example"},
            follow_redirects=False,
        )
    assert response.status_code == 400
    assert "location" not in response.headers


def test_hosted_picker_escapes_the_invited_account_fields_on_refusal() -> None:
    with _hosted_client() as client:
        refused = client.post(
            "/authorize",
            data={
                **_auth_params(),
                "email": 'a"><script>@bad.test',
                "display_name": 'Name"><script>',
            },
            follow_redirects=False,
        )

    assert refused.status_code == 400
    assert "location" not in refused.headers
    assert "<script" not in refused.text.lower()
    assert "Name&quot;&gt;&lt;script&gt;" in refused.text
    assert "a&quot;&gt;&lt;script&gt;@bad.test" in refused.text
    assert "style-src 'sha256-" in refused.headers["content-security-policy"]


def test_the_picker_opens_the_invited_form_only_after_a_refused_address() -> None:
    params = _auth_params()
    with _hosted_client() as client:
        initial = client.get("/authorize", params=params)
        refused = client.post(
            "/authorize",
            data={**params, "email": "alex@real.test"},
            follow_redirects=False,
        )

    initial_details = re.search(r"<details\b[^>]*>", initial.text)
    refused_details = re.search(r"<details\b[^>]*>", refused.text)
    assert initial.status_code == 200
    assert initial_details is not None
    assert not re.search(r"\sopen(?=\s|>)", initial_details.group(0))
    assert refused.status_code == 400
    assert refused_details is not None
    assert re.search(r"\sopen(?=\s|>)", refused_details.group(0))


def test_the_mock_server_runs_on_loopback_locally_and_refuses_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[str, int]] = []
    monkeypatch.setattr(
        mock_server.uvicorn,
        "run",
        lambda _app, *, host, port, **_kw: calls.append((host, port)),
    )

    assert mock_server.main(["--port", "21646"], environ={ENV: "local"}) == 0
    # The containerised full-stack suite's mock alone, published on 127.0.0.1 (CHO-097).
    assert mock_server.main(["--port", "21646", "--all-interfaces"], environ={ENV: "test"}) == 0
    assert mock_server.main([], environ={ENV: "production"}) == 1
    assert calls == [("127.0.0.1", 21646), ("0.0.0.0", 21646)]  # noqa: S104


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
    assert "Invited test account" in picker.text
    assert 'name="email"' in picker.text
    assert 'name="display_name"' in picker.text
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


def test_picker_groups_all_three_tenants_and_marks_ended_multi_tenant_roles() -> None:
    with _hosted_client() as client:
        html = client.get("/authorize", params=_auth_params()).text

    dhcw_pos = html.index("Digital Health and Care Wales")
    cwm_aur_pos = html.index("Cwm Aur Health Board")
    glan_mor_pos = html.index("Glan Môr Specialist Care Trust")
    multi_pos = html.index("Multiple tenants")
    assert dhcw_pos < cwm_aur_pos < glan_mor_pos < multi_pos

    # Ieuan (`cross_trust_lead`) is active in Glan Môr and DHCW but ended in Cwm Aur, so his
    # button is not muted as a locked-out edge case and marks only the ended tenant.
    match = re.search(
        r'<button[^>]*value="cross_trust_lead"[^>]*>.*?</button>', html, flags=re.DOTALL
    )
    assert match is not None
    button_html = match.group(0)
    assert 'class="persona-btn"' in button_html
    assert '<span class="badge">glan-mor: product_lead</span>' in button_html
    assert '<span class="badge">dhcw: product_lead</span>' in button_html
    assert '<span class="badge badge-warn">cwm-aur: viewer (ended)</span>' in button_html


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
        invited = client.post(
            "/authorize",
            data={**params, "email": "a@care.example"},
            follow_redirects=False,
        )
        cancelled = client.post(
            "/authorize",
            data={**params, "persona": CANCEL_PERSONA_KEY},
            follow_redirects=False,
        )

    for response in (shown, chosen, invited, cancelled):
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
        email_shortcut = client.get(
            "/authorize",
            params={**params, "email": "invited@care.example"},
            follow_redirects=False,
        )
        test_routes = [
            client.post(path, json={})
            for path in ("/_test/rotate-key", "/_test/fault", "/_test/reset")
        ]

    assert shortcut.status_code == 200
    assert "location" not in shortcut.headers
    assert email_shortcut.status_code == 200
    assert "location" not in email_shortcut.headers
    assert "invited@care.example" not in email_shortcut.text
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
