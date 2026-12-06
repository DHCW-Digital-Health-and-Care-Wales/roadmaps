"""D3, D5 & S4: local loopback mock OIDC provider and `/_test/*` control endpoints."""

import base64
import hashlib
import re
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

import tools.mock_oidc.server as mock_server
from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.identity.providers import (
    LOCAL_MOCK_CLIENT_ID,
    LOCAL_MOCK_CLIENT_SECRET,
    LOCAL_MOCK_ISSUER,
)
from roadmaps_api.settings import CLOUD_RUN_MARKERS, ENV, SettingsError
from tests.support import DEV_EDITOR_ORIGIN, DEV_OIDC_ENVIRON
from tools.mock_oidc.app import create_mock_oidc_app
from tools.mock_oidc.picker import HOSTED_PICKER_CSP, group_personas, render_picker_html
from tools.mock_oidc.server import hosted_editor_origin, validate_mock_environment
from tools.seed.personas import (
    CWM_AUR_SLUG,
    DHCW_SLUG,
    NAMED_PERSONAS,
    TENANT_SPECS,
    UNINVITED_PERSONA,
    PersonaSpec,
    TenantSpec,
)


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def test_mock_oidc_serves_discovery_jwks_picker_and_single_use_pkce_code() -> None:
    app = create_mock_oidc_app(base_url="http://127.0.0.1:21646")
    with TestClient(app) as client:
        disc = client.get("/.well-known/openid-configuration")
        assert disc.status_code == 200
        body = disc.json()
        base = "http://127.0.0.1:21646"
        assert body["issuer"] == LOCAL_MOCK_ISSUER
        assert body["authorization_endpoint"] == f"{base}/authorize"
        assert body["token_endpoint"] == f"{base}/token"
        assert body["jwks_uri"] == f"{base}/jwks"

        jwks = client.get("/jwks")
        assert jwks.status_code == 200
        assert len(jwks.json()["keys"]) == 1

        verifier = "test-pkce-verifier-" + "x" * 30
        challenge = _pkce_challenge(verifier)
        auth_params = {
            "client_id": LOCAL_MOCK_CLIENT_ID,
            "redirect_uri": "http://localhost:21640/api/v1/auth/callback/local_mock",
            "response_type": "code",
            "scope": "openid email profile",
            "state": "st-1",
            "nonce": "no-1",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        picker = client.get("/authorize", params=auth_params)
        assert picker.status_code == 200
        for persona in (*NAMED_PERSONAS, UNINVITED_PERSONA):
            assert persona.display_name in picker.text
            assert persona.email in picker.text

        # Submit picker for primary admin.
        chosen = client.post(
            "/authorize",
            data={**auth_params, "persona": NAMED_PERSONAS[0].key},
            follow_redirects=False,
        )
        assert chosen.status_code == 302
        redirect = urlsplit(chosen.headers["location"])
        query = parse_qs(redirect.query)
        assert query["state"] == ["st-1"]
        code = query["code"][0]

        # Wrong PKCE verifier is refused.
        bad_pkce = client.post(
            "/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": auth_params["redirect_uri"],
                "code_verifier": "wrong-verifier",
                "client_id": LOCAL_MOCK_CLIENT_ID,
                "client_secret": LOCAL_MOCK_CLIENT_SECRET,
            },
        )
        assert bad_pkce.status_code == 400

        # Correct PKCE verifier succeeds and consumes the code.
        ok = client.post(
            "/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": auth_params["redirect_uri"],
                "code_verifier": verifier,
                "client_id": LOCAL_MOCK_CLIENT_ID,
                "client_secret": LOCAL_MOCK_CLIENT_SECRET,
            },
        )
        assert ok.status_code == 200
        assert "id_token" in ok.json()

        # Reusing the same code fails.
        replay = client.post(
            "/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": auth_params["redirect_uri"],
                "code_verifier": verifier,
                "client_id": LOCAL_MOCK_CLIENT_ID,
                "client_secret": LOCAL_MOCK_CLIENT_SECRET,
            },
        )
        assert replay.status_code == 400

        # Cancel flow returns error=access_denied.
        cancelled = client.post(
            "/authorize",
            data={**auth_params, "persona": "__cancel__"},
            follow_redirects=False,
        )
        assert cancelled.status_code == 302
        cancel_q = parse_qs(urlsplit(cancelled.headers["location"]).query)
        assert cancel_q["error"] == ["access_denied"]
        assert cancel_q["state"] == ["st-1"]

        # /_test/rotate-key adds a new signing key; /_test/reset restores initial state.
        rotated = client.post("/_test/rotate-key", json={})
        assert rotated.status_code == 200
        assert rotated.json()["keyCount"] == 2
        assert client.post("/_test/reset").status_code == 200


@pytest.mark.parametrize(
    "bad_env",
    [
        {},
        {ENV: "production"},
        {ENV: "staging"},
        *({ENV: "local", marker: "1"} for marker in CLOUD_RUN_MARKERS),
        *({ENV: "test", marker: "1"} for marker in CLOUD_RUN_MARKERS),
        {ENV: "dev"},
    ],
)
def test_mock_oidc_server_refuses_outside_local_test_or_hosted_dev(
    bad_env: dict[str, str],
) -> None:
    with pytest.raises(SettingsError):
        validate_mock_environment(bad_env)


def test_mock_oidc_fault_presets_and_server_entrypoint(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_mock_oidc_app(base_url="http://127.0.0.1:21646")
    verifier = "test-pkce-verifier-" + "y" * 30
    challenge = _pkce_challenge(verifier)
    auth_params = {
        "client_id": LOCAL_MOCK_CLIENT_ID,
        "redirect_uri": "http://localhost:21640/api/v1/auth/callback/local_mock",
        "response_type": "code",
        "scope": "openid email profile",
        "state": "st-2",
        "nonce": "no-2",
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }

    with TestClient(app) as client:
        # Rotate key dropping previous.
        rot = client.post("/_test/rotate-key", json={"dropPrevious": True})
        assert rot.json()["keyCount"] == 1

        # JWKS and token HTTP fault presets.
        client.post("/_test/fault", json={"jwksStatus": 503})
        assert client.get("/jwks").status_code == 503
        client.post("/_test/fault", json={"tokenStatus": 502})
        assert client.post("/token", data={}).status_code == 502

        # Claim overrides (set + remove), header overrides, and HS256 signing preset.
        for fault_body in (
            {
                "claimOverrides": {"email": None, "hd": "other.example"},
                "headerOverrides": {"kid": "override-kid"},
            },
            {"signWithHs256": True},
        ):
            client.post("/_test/fault", json=fault_body)
            res = client.get(
                "/authorize",
                params={**auth_params, "persona": NAMED_PERSONAS[0].key},
                follow_redirects=False,
            )
            code = parse_qs(urlsplit(res.headers["location"]).query)["code"][0]
            tok = client.post(
                "/token",
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": auth_params["redirect_uri"],
                    "code_verifier": verifier,
                    "client_id": LOCAL_MOCK_CLIENT_ID,
                    "client_secret": LOCAL_MOCK_CLIENT_SECRET,
                },
            )
            assert tok.status_code == 200
            assert "id_token" in tok.json()

    # server.main runs uvicorn in local env and exits 1 in production env.
    calls: list[tuple[str, int]] = []
    monkeypatch.setattr(
        mock_server.uvicorn,
        "run",
        lambda _app, *, host, port, **_kw: calls.append((host, port)),
    )
    assert mock_server.main(["--port", "21646"], environ={ENV: "local"}) == 0
    assert calls == [("127.0.0.1", 21646)]
    assert mock_server.main([], environ={ENV: "production"}) == 1


DEV_CALLBACK = f"{DEV_EDITOR_ORIGIN}/api/v1/auth/callback/local_mock"
HOSTED_HEADERS = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
}
HOSTED_PICKER_HEADERS = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": HOSTED_PICKER_CSP,
}


def _hosted_client() -> TestClient:
    return TestClient(
        create_mock_oidc_app(
            base_url="http://127.0.0.1:8001", hosted=True, editor_origin=DEV_EDITOR_ORIGIN
        )
    )


def _auth_params(redirect_uri: str = DEV_CALLBACK) -> dict[str, str]:
    return {
        "client_id": LOCAL_MOCK_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": "st-dev",
        "nonce": "no-dev",
        "code_challenge": _pkce_challenge("v" * 43),
        "code_challenge_method": "S256",
    }


def test_hosted_mock_puts_its_sign_in_page_on_the_editor_s_origin() -> None:
    with _hosted_client() as client:
        discovery = client.get("/.well-known/openid-configuration").json()
        picker = client.get("/authorize", params=_auth_params())
        health = client.get("/health")

    assert discovery["authorization_endpoint"] == f"{DEV_EDITOR_ORIGIN}/__dev-oidc/authorize"
    assert discovery["token_endpoint"] == "http://127.0.0.1:8001/token"  # noqa: S105 - a URL
    assert discovery["jwks_uri"] == "http://127.0.0.1:8001/jwks"
    assert picker.status_code == 200
    assert '<form method="post" action="/__dev-oidc/authorize">' in picker.text
    assert health.status_code == 200
    assert HOSTED_PICKER_HEADERS.items() <= picker.headers.items()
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
    assert "'unsafe-inline'" not in picker.headers["content-security-policy"]
    assert "<script" not in picker.text.lower()


def test_the_local_mock_s_picker_posts_to_its_own_authorize() -> None:
    app = create_mock_oidc_app(base_url="http://127.0.0.1:21646")
    with TestClient(app) as client:
        picker = client.get("/authorize", params=_auth_params())
    assert '<form method="post" action="/authorize">' in picker.text
    assert "content-security-policy" not in picker.headers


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
            "/authorize", data={**params, "persona": "__cancel__"}, follow_redirects=False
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


@pytest.mark.parametrize(
    "editor_origin", [None, "", "http://dev.example", "https://dev.example/path"]
)
def test_the_hosted_mock_server_refuses_without_an_https_editor_origin(
    editor_origin: str | None,
) -> None:
    environ = {**DEV_OIDC_ENVIRON, "ROADMAPS_EDITOR_ORIGIN": editor_origin}
    environ = {name: value for name, value in environ.items() if value is not None}
    with pytest.raises(SettingsError) as raised:
        hosted_editor_origin(environ)
    assert raised.value.invalid == ["ROADMAPS_EDITOR_ORIGIN"]


def test_picker_groups_by_tenant_with_edge_cases_last_and_mobile_rules() -> None:
    all_personas = (*NAMED_PERSONAS, UNINVITED_PERSONA)
    groups = group_personas(TENANT_SPECS, all_personas)

    assert [(g.heading, g.slug) for g in groups] == [
        ("Digital Health and Care Wales", DHCW_SLUG),
        ("Cwm Aur Health Board", CWM_AUR_SLUG),
        ("Multiple tenants", None),
        ("No tenant", None),
    ]
    # Active DHCW personas come first; ended and disabled come at the end of the DHCW list.
    assert [p.key for p in groups[0].personas] == [
        "dhcw_admin_primary",
        "dhcw_admin_secondary",
        "dhcw_product_lead",
        "dhcw_viewer",
        "dhcw_ended_member",
        "dhcw_disabled_person",
    ]
    assert [p.key for p in groups[1].personas] == [
        "cwm_aur_admin",
        "cwm_aur_product_lead",
    ]
    assert [p.key for p in groups[2].personas] == ["multi_tenant_member"]
    assert [p.key for p in groups[3].personas] == ["uninvited_person"]

    rendered = render_picker_html(
        {"state": 'st-"<script>alert(1)</script>'},
        form_action="/authorize",
    )
    assert '<meta name="viewport" content="width=device-width, initial-scale=1">' in rendered
    assert "prefers-color-scheme: dark" in rendered
    assert "@media (max-width: 520px)" in rendered
    # Dynamic attributes are HTML-escaped and every persona button appears once.
    assert "<script>alert(1)</script>" not in rendered
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in rendered
    for persona in all_personas:
        assert rendered.count(f'value="{persona.key}"') == 1
    assert rendered.count('value="__cancel__"') == 1
    # DHCW active personas appear before DHCW edge cases in the HTML.
    assert rendered.index('value="dhcw_viewer"') < rendered.index('value="dhcw_ended_member"')
    assert rendered.index('value="dhcw_ended_member"') < rendered.index(
        'value="dhcw_disabled_person"'
    )


def test_group_personas_omits_empty_groups() -> None:
    empty_tenant = TenantSpec(slug="empty", name_en="Empty Board", name_cy="Bwrdd Gwag")
    sole = PersonaSpec(
        key="only_one",
        display_name="Sole User",
        email="sole@dhcw.example",
        issuer=LOCAL_MOCK_ISSUER,
        subject="local-sole",
        memberships=((DHCW_SLUG, ShippedRoleKey.ADMIN),),
    )
    groups = group_personas((TENANT_SPECS[0], empty_tenant), (sole,))
    assert [(g.heading, g.slug, [p.key for p in g.personas]) for g in groups] == [
        ("Digital Health and Care Wales", DHCW_SLUG, ["only_one"])
    ]
