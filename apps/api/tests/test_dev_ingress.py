"""STY-124 S1, D2: hosted `dev`'s ingress strips IAP's identity and serves only the sign-in page.

The ingress is driven through Starlette's `TestClient`, its upstreams through an
`httpx2.MockTransport` that records what reaches the app and the mock.
"""

from collections.abc import AsyncIterator, Generator
from contextlib import contextmanager
from dataclasses import dataclass, field

import httpx2
import pytest
from fastapi.testclient import TestClient

import tools.dev_ingress.server as ingress_server
from roadmaps_api.settings import ENV, SettingsError
from tools.dev_ingress.app import (
    APP_ORIGIN,
    MOCK_ORIGIN,
    CookieAllowList,
    create_ingress_app,
)

COOKIES = CookieAllowList(session="__Host-session", transaction_prefix="__Host-tx-")
SESSION = "__Host-session=s3ss10n"
TRANSACTION = "__Host-tx-0195abcd=tx-value"
IAP_HEADERS = {
    "X-Goog-Authenticated-User-Email": "accounts.google.com:dev@wales.nhs.uk",
    "X-Goog-Authenticated-User-Id": "accounts.google.com:1234567890",
    "x-goog-iap-jwt-assertion": "eyJ.iap.assertion",
    "x-serverless-authorization": "Bearer caller-token",
}


async def _chunks(*chunks: bytes) -> AsyncIterator[bytes]:
    for chunk in chunks:
        yield chunk


def streamed(
    status: int, headers: list[tuple[str, str]] | None = None, *chunks: bytes
) -> httpx2.Response:
    """A response whose body streams, as a real upstream's does."""
    return httpx2.Response(status, headers=headers, content=_chunks(*chunks))


@dataclass
class Upstreams:
    """What reached the app and the mock, and what each answers."""

    seen: list[httpx2.Request] = field(default_factory=list)
    bodies: list[bytes] = field(default_factory=list)
    answer: httpx2.Response | None = None

    async def handle(self, request: httpx2.Request) -> httpx2.Response:
        self.seen.append(request)
        self.bodies.append(await request.aread())
        return self.answer or streamed(200, None, b"upstream")


@contextmanager
def ingress(upstreams: Upstreams) -> Generator[TestClient]:
    app = create_ingress_app(cookies=COOKIES, transport=httpx2.MockTransport(upstreams.handle))
    with TestClient(app, base_url="https://dev.example") as client:
        yield client


def test_a_request_reaches_the_app_without_iap_s_identity_or_other_cookies() -> None:
    upstreams = Upstreams()
    with ingress(upstreams) as client:
        response = client.post(
            "/api/v1/auth/sign-in?provider=local_mock",
            headers={
                **IAP_HEADERS,
                "Origin": "https://dev.example",
                "Sec-Fetch-Site": "same-origin",
                "Cookie": f"GCP_IAP_UID=1234567890; {SESSION}; other=1; {TRANSACTION}",
            },
            content=b"{}",
        )

    assert response.status_code == 200
    [request] = upstreams.seen
    assert str(request.url) == f"{APP_ORIGIN}/api/v1/auth/sign-in?provider=local_mock"
    assert request.method == "POST"
    assert request.headers["host"] == "dev.example"
    assert request.headers["origin"] == "https://dev.example"
    assert request.headers["sec-fetch-site"] == "same-origin"
    assert request.headers.get_list("cookie") == [f"{SESSION}; {TRANSACTION}"]
    assert not {name.lower() for name in IAP_HEADERS} & set(request.headers.keys())
    assert upstreams.bodies == [b"{}"]


def test_only_iap_s_cookies_and_others_leave_no_cookie_header() -> None:
    upstreams = Upstreams()
    with ingress(upstreams) as client:
        client.get("/", headers={"Cookie": "GCP_IAP_UID=1; __Host-sessionx=1; roadmaps-session=1"})
    [request] = upstreams.seen
    assert "cookie" not in request.headers


def test_hop_by_hop_headers_are_dropped_both_ways() -> None:
    upstreams = Upstreams(
        answer=streamed(
            200,
            [
                ("Connection", "close, X-Drop-Me"),
                ("Keep-Alive", "timeout=5"),
                ("X-Drop-Me", "1"),
                ("Set-Cookie", "__Host-session=a; Path=/"),
                ("Set-Cookie", "__Host-tx-1=; Max-Age=0"),
            ],
        )
    )
    with ingress(upstreams) as client:
        response = client.get(
            "/ready", headers={"Connection": "X-Hop", "X-Hop": "1", "TE": "trailers"}
        )

    [request] = upstreams.seen
    assert not {"x-hop", "te"} & set(request.headers.keys())
    # The loopback hop's own, which the client sets for its connection to the upstream.
    assert request.headers.get_list("connection") == ["keep-alive"]
    assert "keep-alive" not in response.headers
    assert "x-drop-me" not in response.headers
    assert response.headers.get_list("set-cookie") == [
        "__Host-session=a; Path=/",
        "__Host-tx-1=; Max-Age=0",
    ]


def test_a_redirect_passes_through_unfollowed() -> None:
    location = "https://dev.example/__dev-oidc/authorize?state=s"
    upstreams = Upstreams(answer=streamed(303, [("Location", location)]))
    with ingress(upstreams) as client:
        response = client.get("/api/v1/auth/sign-in", follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"] == location
    assert len(upstreams.seen) == 1


def test_bodies_stream_both_ways() -> None:
    chunks = [b"one,", b"two,", b"three"]
    upstreams = Upstreams(answer=streamed(200, None, *chunks))
    with ingress(upstreams) as client:
        response = client.put("/api/v1/x", content=iter(chunks))
    assert upstreams.bodies == [b"one,two,three"]
    assert response.content == b"one,two,three"


@pytest.mark.parametrize("method", ["GET", "POST"])
def test_the_sign_in_page_alone_reaches_the_mock(method: str) -> None:
    upstreams = Upstreams()
    with ingress(upstreams) as client:
        response = client.request(
            method,
            "/__dev-oidc/authorize?client_id=c&state=s",
            headers={**IAP_HEADERS, "Cookie": f"GCP_IAP_UID=1; {SESSION}"},
        )
    assert response.status_code == 200
    [request] = upstreams.seen
    assert str(request.url) == f"{MOCK_ORIGIN}/authorize?client_id=c&state=s"
    assert request.headers.get_list("cookie") == [SESSION]
    assert not {name.lower() for name in IAP_HEADERS} & set(request.headers.keys())


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/__dev-oidc/.well-known/openid-configuration"),
        ("POST", "/__dev-oidc/token"),
        ("GET", "/__dev-oidc/jwks"),
        ("POST", "/__dev-oidc/_test/reset"),
        ("GET", "/__dev-oidc"),
        ("GET", "/__dev-oidc/"),
        ("GET", "/__dev-oidc/authorize/"),
        ("PUT", "/__dev-oidc/authorize"),
        ("GET", "/__dev-oidc/%61uthorize/../token"),
        ("GET", "/%5F_dev-oidc/token"),
        ("POST", "/_test/reset"),
        ("POST", "/_test/fault"),
        ("GET", "/_test"),
        ("GET", "/_%74est/rotate-key"),
    ],
)
def test_every_other_mock_path_and_any_test_hook_answers_404(method: str, path: str) -> None:
    upstreams = Upstreams()
    with ingress(upstreams) as client:
        response = client.request(method, path)
    assert response.status_code == 404
    assert upstreams.seen == []


def test_an_unreachable_upstream_answers_502() -> None:
    def refuse(request: httpx2.Request) -> httpx2.Response:
        msg = "refused"
        raise httpx2.ConnectError(msg, request=request)

    app = create_ingress_app(cookies=COOKIES, transport=httpx2.MockTransport(refuse))
    with TestClient(app) as client:
        assert client.get("/ready").status_code == 502


def test_the_cookie_allow_list_is_the_api_s_own() -> None:
    environ = {
        ENV: "dev",
        "K_SERVICE": "roadmaps-dev",
        "ROADMAPS_DATABASE_URL": "postgresql+psycopg://a:b@127.0.0.1:5432/roadmaps",
        "ROADMAPS_ALLOWED_HOSTS": "dev.example",
        "ROADMAPS_EDITOR_ORIGIN": "https://dev.example",
        "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
    }
    assert ingress_server.hosted_dev_cookies(environ) == COOKIES


@pytest.mark.parametrize(
    ("changes", "named"),
    [
        ({"K_SERVICE": None}, ["ROADMAPS_LOCAL_MOCK_OIDC_URL"]),
        ({ENV: "local", "K_SERVICE": None}, [ENV]),
    ],
    ids=["dev off Cloud Run", "a developer's machine"],
)
@pytest.mark.usefixtures("json_logging")
def test_the_ingress_runs_only_in_hosted_dev(
    changes: dict[str, str | None], named: list[str]
) -> None:
    environ = {
        ENV: "dev",
        "K_SERVICE": "roadmaps-dev",
        "ROADMAPS_DATABASE_URL": "postgresql+psycopg://a:b@127.0.0.1:5432/roadmaps",
        "ROADMAPS_ALLOWED_HOSTS": "dev.example",
        "ROADMAPS_EDITOR_ORIGIN": "https://dev.example",
        "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
        "ROADMAPS_GOOGLE_CLIENT_ID": "x",
        "ROADMAPS_GOOGLE_CLIENT_SECRET": "y",
        "ROADMAPS_GOOGLE_ALLOWED_HD": "wales.nhs.uk",
    }
    environ = {key: value for key, value in {**environ, **changes}.items() if value is not None}
    if environ[ENV] == "local":
        environ["ROADMAPS_EDITOR_ORIGIN"] = "http://localhost:5173"
        environ["ROADMAPS_ALLOWED_HOSTS"] = "localhost"
    with pytest.raises(SettingsError) as raised:
        ingress_server.hosted_dev_cookies(environ)
    assert raised.value.invalid == named
    assert ingress_server.main([], environ=environ) == 1


def test_the_ingress_server_serves_on_cloud_run_s_port(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, int, object]] = []
    monkeypatch.setattr(
        ingress_server.uvicorn,
        "run",
        lambda _app, *, host, port, **kw: calls.append((host, port, kw["access_log"])),
    )
    environ = {
        ENV: "dev",
        "K_SERVICE": "roadmaps-dev",
        "PORT": "8080",
        "ROADMAPS_DATABASE_URL": "postgresql+psycopg://a:b@127.0.0.1:5432/roadmaps",
        "ROADMAPS_ALLOWED_HOSTS": "dev.example",
        "ROADMAPS_EDITOR_ORIGIN": "https://dev.example",
        "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
    }
    assert ingress_server.main([], environ=environ) == 0
    assert calls == [("0.0.0.0", 8080, False)]  # noqa: S104 - Cloud Run's ingress port
