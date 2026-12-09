"""STY-124 S1, D2; STY-163 S1: hosted `dev`'s ingress strips IAP's identity and every cookie.

In front of the editor's app it passes on the API's own auth cookies and serves the mock's
sign-in page alone; in front of the public read's, no cookie and nothing of the mock's.

The ingress is driven through Starlette's `TestClient`, its upstreams through an
`httpx2.MockTransport` that records what reaches the app and the mock.
"""

import asyncio
import logging
from collections.abc import AsyncIterator, Generator
from contextlib import contextmanager
from dataclasses import dataclass, field
from urllib.parse import unquote

import httpx2
import pytest
from fastapi.testclient import TestClient
from starlette.types import Message, Scope

import tools.dev_ingress.server as ingress_server
from roadmaps_api.settings import ENV, SERVE_MODE
from tests.support import DEV_DATABASE_URL, HOSTED_DEV_ENVIRON, Lines
from tools.dev_ingress.app import (
    APP_ORIGIN,
    MOCK_ORIGIN,
    NO_COOKIES,
    CookieAllowList,
    IngressRules,
    create_ingress_app,
)

EDITOR = IngressRules(
    cookies=CookieAllowList(names=frozenset({"__Host-session"}), prefixes=("__Host-tx-",)),
    sign_in=True,
)
PUBLIC = IngressRules(cookies=NO_COOKIES, sign_in=False)
# The public read's service, as hosted `dev` sets it (STY-163).
HOSTED_PUBLIC_ENVIRON = {
    ENV: "dev",
    "K_SERVICE": "roadmaps-public",
    SERVE_MODE: "public",
    "ROADMAPS_DATABASE_URL": DEV_DATABASE_URL.replace(
        "roadmaps_app_login", "roadmaps_site_reader_login"
    ),
    "ROADMAPS_ALLOWED_HOSTS": "dev.example",
}
SESSION = "__Host-session=s3ss10n"
TRANSACTION = "__Host-tx-0195abcd=tx-value"
IAP_HEADERS = {
    "X-Goog-Authenticated-User-Email": "accounts.google.com:dev@example.com",
    "X-Goog-Authenticated-User-Id": "accounts.google.com:1234567890",
    "x-goog-iap-jwt-assertion": "eyJ.iap.assertion",
    "x-serverless-authorization": "Bearer caller-token",
    # A header IAP might add later under one of its prefixes, and a caller's credential.
    "X-Goog-Authenticated-User-Groups": "developers",
    "X-Goog-IAP-Something-New": "1",
    "X-Goog-Authenticated-Something-Else": "1",
    "Authorization": "Bearer caller-token",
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
def ingress(upstreams: Upstreams, rules: IngressRules = EDITOR) -> Generator[TestClient]:
    app = create_ingress_app(rules=rules, transport=httpx2.MockTransport(upstreams.handle))
    with TestClient(app, base_url="https://dev.example") as client:
        yield client


@pytest.mark.parametrize(
    ("rules", "cookies"),
    [(EDITOR, [f"{SESSION}; {TRANSACTION}"]), (PUBLIC, [])],
    ids=["editor", "public"],
)
def test_a_request_reaches_the_app_without_iap_s_identity_or_other_cookies(
    rules: IngressRules, cookies: list[str]
) -> None:
    upstreams = Upstreams()
    with ingress(upstreams, rules) as client:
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
    assert request.headers.get_list("cookie") == cookies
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
    # The mock reads no cookie, so it gets none, the API's own included.
    assert "cookie" not in request.headers
    assert not {name.lower() for name in IAP_HEADERS} & set(request.headers.keys())


BLOCKED = [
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
]
# The public read's service has no mock beside it: its sign-in page is blocked too. The
# rest of `BLOCKED` takes the same branch in either mode.
PUBLIC_BLOCKED = [
    ("GET", "/__dev-oidc/authorize?client_id=c&state=s"),
    ("POST", "/__dev-oidc/authorize"),
    ("GET", "/__dev-oidc/%61uthorize"),
    ("POST", "/_test/reset"),
]


@pytest.mark.parametrize(
    ("rules", "method", "path"),
    [(EDITOR, *blocked) for blocked in BLOCKED]
    + [(PUBLIC, *blocked) for blocked in PUBLIC_BLOCKED],
)
def test_every_other_mock_path_and_any_test_hook_answers_404(
    rules: IngressRules, method: str, path: str
) -> None:
    upstreams = Upstreams()
    with ingress(upstreams, rules) as client:
        response = client.request(method, path)
    assert response.status_code == 404
    assert upstreams.seen == []


def test_an_unreachable_upstream_answers_502() -> None:
    def refuse(request: httpx2.Request) -> httpx2.Response:
        msg = "refused"
        raise httpx2.ConnectError(msg, request=request)

    app = create_ingress_app(rules=EDITOR, transport=httpx2.MockTransport(refuse))
    with TestClient(app) as client:
        assert client.get("/ready").status_code == 502


GOOGLE = {
    "ROADMAPS_GOOGLE_CLIENT_ID": "x",
    "ROADMAPS_GOOGLE_CLIENT_SECRET": "y",
    "ROADMAPS_GOOGLE_ALLOWED_HD": "example.com",
}
REFUSED_RUNS = {
    "dev off Cloud Run": (
        {**HOSTED_DEV_ENVIRON, **GOOGLE, "K_SERVICE": None},
        ["ROADMAPS_LOCAL_MOCK_OIDC_URL"],
    ),
    "a developer's machine": (
        {
            **HOSTED_DEV_ENVIRON,
            ENV: "local",
            "K_SERVICE": None,
            "ROADMAPS_ALLOWED_HOSTS": "localhost",
            "ROADMAPS_EDITOR_ORIGIN": "http://localhost:5173",
        },
        [ENV],
    ),
    "public mode off Cloud Run": ({**HOSTED_PUBLIC_ENVIRON, "K_SERVICE": None}, [ENV]),
    "public mode with an editor setting": (
        {**HOSTED_PUBLIC_ENVIRON, "ROADMAPS_EDITOR_ORIGIN": "https://dev.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    **{
        f"PORT {value}": ({**HOSTED_DEV_ENVIRON, "PORT": value}, ["PORT"])
        for value in ("SECRET-80", "0", "65536", "²")
    },
}


@pytest.mark.parametrize(("environ", "named"), REFUSED_RUNS.values(), ids=REFUSED_RUNS)
def test_the_ingress_refuses_to_run_but_in_hosted_dev_on_a_port(
    lines: Lines, environ: dict[str, str | None], named: list[str]
) -> None:
    present = {key: value for key, value in environ.items() if value is not None}
    assert ingress_server.main(environ=present) == 1
    [line] = lines.read()
    assert line["invalid_settings"] == named
    assert "SECRET" not in str(line)


def test_the_ingress_server_serves_its_mode_s_rules_on_cloud_run_s_port(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, str, int, object]] = []
    # The app stands for the rules it was made with.
    monkeypatch.setattr(ingress_server, "create_ingress_app", lambda *, rules: rules)
    monkeypatch.setattr(
        ingress_server.uvicorn,
        "run",
        lambda app, *, host, port, **kw: calls.append((app, host, port, kw["access_log"])),
    )
    assert ingress_server.main(environ={**HOSTED_DEV_ENVIRON, "PORT": "9090"}) == 0
    assert ingress_server.main(environ=HOSTED_PUBLIC_ENVIRON) == 0
    assert calls == [
        (EDITOR, "0.0.0.0", 9090, False),  # noqa: S104
        (PUBLIC, "0.0.0.0", 8080, False),  # noqa: S104
    ]
    # httpx2's per-request line would hold only a time and a logger.
    assert logging.getLogger("httpx2").level == logging.WARNING


async def _send_raw(raw_path: bytes, upstreams: Upstreams, rules: IngressRules = EDITOR) -> int:
    """Sends one request straight to the ingress's ASGI app; returns the answer's status.

    As uvicorn passes on a request-target `TestClient` cannot write.
    """
    app = create_ingress_app(rules=rules, transport=httpx2.MockTransport(upstreams.handle))
    scope: Scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        # As uvicorn decodes it.
        "path": unquote(raw_path.decode("latin-1")),
        "raw_path": raw_path,
        "query_string": b"",
        "root_path": "",
        "headers": [(b"host", b"dev.example")],
        "client": ("127.0.0.1", 1),
        "server": ("127.0.0.1", 8080),
    }
    messages: list[Message] = []
    requested = False
    answered = asyncio.Event()

    async def receive() -> Message:
        nonlocal requested
        if not requested:
            requested = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await answered.wait()
        return {"type": "http.disconnect"}

    async def send(message: Message) -> None:
        messages.append(message)
        if message["type"] == "http.response.body" and not message.get("more_body"):
            answered.set()

    await app(scope, receive, send)
    [start] = [message for message in messages if message["type"] == "http.response.start"]
    status = start["status"]
    assert isinstance(status, int)
    return status


@pytest.mark.parametrize(
    "raw_path",
    [
        b"%2F@evil.example/x",
        b"%2f@127.0.0.1:8001/token",
        b"%2F@metadata.google.internal/computeMetadata/v1/",
    ],
)
def test_a_request_target_cannot_change_the_upstream_host(raw_path: bytes) -> None:
    upstreams = Upstreams()
    status = asyncio.run(_send_raw(raw_path, upstreams))
    assert status == 404
    assert upstreams.seen == []


@pytest.mark.parametrize(
    ("raw_path", "upstream"),
    [
        (b"/ready", "http://127.0.0.1:8000/ready"),
        (b"/%2F@evil.example/x", "http://127.0.0.1:8000/%2F@evil.example/x"),
        (b"//evil.example/x", "http://127.0.0.1:8000//evil.example/x"),
    ],
)
def test_every_other_request_target_stays_on_the_app(raw_path: bytes, upstream: str) -> None:
    upstreams = Upstreams()
    status = asyncio.run(_send_raw(raw_path, upstreams))
    assert status == 200
    [request] = upstreams.seen
    assert request.url.host == "127.0.0.1"
    assert request.url.port == 8000
    assert str(request.url) == upstream


@pytest.mark.parametrize(
    ("rules", "raw_path"),
    [
        (EDITOR, b"/x/../__dev-oidc/authorize"),
        (EDITOR, b"/x/./../__dev-oidc/token"),
        (EDITOR, b"/x/y/../../_test"),
        (EDITOR, b"/x/%2e%2e/_test/reset"),
        (EDITOR, b"/x/.%2E/__dev-oidc/token"),
        (EDITOR, b"/x/..%2f_test/reset"),
        (EDITOR, b"/x/../ready"),
        (PUBLIC, b"/x/../_test/reset"),
    ],
)
def test_a_dot_segment_answers_404(rules: IngressRules, raw_path: bytes) -> None:
    # Whether the app or httpx2 would resolve it, the ingress forwards none.
    upstreams = Upstreams()
    status = asyncio.run(_send_raw(raw_path, upstreams, rules))
    assert status == 404
    assert upstreams.seen == []


def test_a_target_httpx2_cannot_send_answers_404() -> None:
    upstreams = Upstreams()
    # httpx2 refuses a fragment in a path: a 404, not an error.
    status = asyncio.run(_send_raw(b"/x#y", upstreams))
    assert status == 404
    assert upstreams.seen == []


def test_the_ingress_sends_only_the_caller_s_headers_and_its_own_connection() -> None:
    upstreams = Upstreams()
    asyncio.run(_send_raw(b"/ready", upstreams))
    [request] = upstreams.seen
    # Its own `Connection` aside, for its hop to the upstream.
    assert set(request.headers.keys()) == {"host", "connection"}
