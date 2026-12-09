"""Hosted `dev`'s ingress, the one container Cloud Run sends requests to (STY-124 D2, STY-163).

IAP signs each developer in before a request reaches it, and adds that person's Google
identity to it: the `X-Goog-Authenticated-*` and `X-Goog-IAP-*` headers, its own token
to Cloud Run in `X-Serverless-Authorization`, any `Authorization` a caller sent, and the
`GCP_IAP_UID` cookie. The app and the mock must never see them (ADR-018 _EPC-023
amendments_), so the ingress drops those headers by name or prefix, and every cookie but
those its `CookieAllowList` holds, an allow-list that holds whatever IAP adds: the API's
own auth cookies for the editor's app, none for the public read's (STY-163 D2), and none
for the mock, which reads no cookie.

In front of the editor's app, it forwards `GET` and `POST /__dev-oidc/authorize`, the
mock's sign-in page on the editor's origin, to the mock's `/authorize`; in front of the
public read's, which has no mock beside it, it forwards nothing to 8001. It answers `404`
for anything else under `/__dev-oidc` or `/_test`, for a path holding a dot segment
(`.` or `..`, encoded or not), which a client resolves before sending, and for a
request-target that is not a path or that httpx2 cannot send (one holding `#`), and
forwards everything else to the app, both on the instance's loopback, whose host and port
the request cannot change. It streams bodies, drops hop-by-hop headers, follows no
redirect and keeps `Host`, `Origin` and `Sec-Fetch-Site`, which the app checks.
"""

from collections.abc import AsyncGenerator, Iterable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Final

import httpx2
from starlette.applications import Starlette
from starlette.background import BackgroundTask
from starlette.requests import Request
from starlette.responses import PlainTextResponse, Response, StreamingResponse
from starlette.routing import Route

from roadmaps_api.identity.providers import DEV_OIDC_AUTHORIZE_PATH, DEV_OIDC_PREFIX
from roadmaps_api.settings import EditorSettings, PublicSettings

# The app and the mock, beside the ingress, reached on the instance's loopback (STY-124 D1).
APP_ORIGIN: Final = "http://127.0.0.1:8000"
MOCK_ORIGIN: Final = "http://127.0.0.1:8001"
MOCK_AUTHORIZE_PATH: Final = "/authorize"
SIGN_IN_METHODS: Final = frozenset({"GET", "POST"})
# What the ingress forwards; Starlette answers `405` for any other.
METHODS: Final = ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
# The mock's test hooks, which no hosted request may reach at the root either.
TEST_HOOKS_PREFIX: Final = "/_test"

# RFC 9110 7.6.1's, plus `Proxy-Connection`; any header `Connection` names joins them.
HOP_BY_HOP: Final = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "proxy-connection",
        "te",
        "trailer",
        "transfer-encoding",
        "upgrade",
    }
)
# What IAP adds to name the person it signed in, and the credentials it passes on
# (STY-119 D11, archived): dropped by name, or by prefix, so a header IAP adds later under
# one of them is dropped too.
IAP_IDENTITY_HEADERS: Final = frozenset({"authorization", "x-serverless-authorization"})
IAP_IDENTITY_PREFIXES: Final = ("x-goog-authenticated-", "x-goog-iap-")
# What httpx2 sends of its own unless told otherwise; the ingress passes on only what the
# caller sent, so an upstream never answers in an encoding the caller did not accept.
CLIENT_DEFAULT_HEADERS: Final = ("accept", "accept-encoding", "user-agent")
COOKIE: Final = "cookie"
DOT_SEGMENTS: Final = frozenset({".", ".."})
TIMEOUT: Final = httpx2.Timeout(60.0, connect=5.0)


@dataclass(frozen=True, kw_only=True)
class CookieAllowList:
    """The cookies forwarded, by name or prefix; empty, it forwards none."""

    names: frozenset[str] = frozenset()
    prefixes: tuple[str, ...] = ()

    @classmethod
    def from_settings(cls, settings: EditorSettings) -> CookieAllowList:
        """The API's own auth cookies, the editor's app's alone."""
        return cls(
            names=frozenset({settings.session_cookie_name}),
            prefixes=(settings.transaction_cookie_prefix,),
        )

    def keeps(self, name: str) -> bool:
        return name in self.names or name.startswith(self.prefixes)

    def filter(self, headers: Iterable[str]) -> str | None:
        """One `Cookie` header holding only the allowed pairs, or `None` if none is."""
        kept = [
            pair.strip()
            for header in headers
            for pair in header.split(";")
            if self.keeps(pair.split("=", 1)[0].strip())
        ]
        return "; ".join(kept) or None


# For the mock and the public read's app, neither of which reads a cookie.
NO_COOKIES: Final = CookieAllowList()


@dataclass(frozen=True, kw_only=True)
class IngressRules:
    """What the ingress forwards, by the app's serving mode."""

    # The cookies the app is given.
    cookies: CookieAllowList
    # Whether `/__dev-oidc/authorize` reaches the mock: only beside the editor's app.
    sign_in: bool

    @classmethod
    def from_settings(cls, settings: EditorSettings | PublicSettings) -> IngressRules:
        if isinstance(settings, PublicSettings):
            return cls(cookies=NO_COOKIES, sign_in=False)
        return cls(cookies=CookieAllowList.from_settings(settings), sign_in=True)


def _hop_by_hop(headers: Iterable[tuple[str, str]]) -> frozenset[str]:
    """The hop-by-hop headers, those `Connection` names included."""
    named = {
        token.strip().lower()
        for name, value in headers
        if name.lower() == "connection"
        for token in value.split(",")
    }
    return HOP_BY_HOP | named


def _request_headers(request: Request, cookies: CookieAllowList) -> list[tuple[str, str]]:
    """The headers passed on: none of IAP's, and the allowed cookies, if any."""
    received = request.headers.items()
    dropped = _hop_by_hop(received) | IAP_IDENTITY_HEADERS | {COOKIE}
    headers = [
        (name, value)
        for name, value in received
        if name.lower() not in dropped and not name.lower().startswith(IAP_IDENTITY_PREFIXES)
    ]
    cookie = cookies.filter(request.headers.getlist(COOKIE))
    if cookie is not None:
        headers.append((COOKIE, cookie))
    return headers


@dataclass(frozen=True)
class _Upstream:
    url: httpx2.URL
    cookies: CookieAllowList


def _upstream(request: Request, rules: IngressRules) -> _Upstream | None:
    """Where the request goes, or `None` when it must answer `404`."""
    path: str = request.url.path
    # The target's path as the client sent it, still encoded.
    client_path: bytes = request.scope.get("raw_path") or path.encode()
    # Only a path: a request-target such as `%2F@host` must not become an authority. No dot
    # segment, encoded or not: httpx2 removes the plain ones, so `/x/../_test` would be sent
    # as `/_test`, and the app's server might resolve the encoded ones.
    if not client_path.startswith(b"/") or DOT_SEGMENTS & set(path.split("/")):
        return None
    if rules.sign_in and path == DEV_OIDC_AUTHORIZE_PATH and request.method in SIGN_IN_METHODS:
        origin, upstream_path, upstream_cookies = (
            MOCK_ORIGIN,
            MOCK_AUTHORIZE_PATH.encode(),
            NO_COOKIES,
        )
    elif _blocked(path):
        return None
    else:
        origin, upstream_path, upstream_cookies = APP_ORIGIN, client_path, rules.cookies
    query: bytes = request.scope.get("query_string", b"")
    target = upstream_path + b"?" + query if query else upstream_path
    try:
        # The origin's host and port, whatever the target holds.
        url = httpx2.URL(origin).copy_with(raw_path=target)
    except httpx2.InvalidURL:
        # A target httpx2 cannot send, such as one holding `#`.
        return None
    return _Upstream(url=url, cookies=upstream_cookies)


def _blocked(path: str) -> bool:
    return _under(path, DEV_OIDC_PREFIX) or _under(path, TEST_HOOKS_PREFIX)


def _under(path: str, prefix: str) -> bool:
    return path == prefix or path.startswith(f"{prefix}/")


def _has_body(request: Request) -> bool:
    return "content-length" in request.headers or "transfer-encoding" in request.headers


def create_ingress_app(
    *, rules: IngressRules, transport: httpx2.AsyncBaseTransport | None = None
) -> Starlette:
    """The ingress ASGI app; `transport` stands in for the loopback upstreams in tests."""
    client = httpx2.AsyncClient(transport=transport, timeout=TIMEOUT, follow_redirects=False)
    for name in CLIENT_DEFAULT_HEADERS:
        del client.headers[name]

    @asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncGenerator[None]:
        async with client:
            yield

    async def forward(request: Request) -> Response:
        target = _upstream(request, rules)
        if target is None:
            return PlainTextResponse("Not Found", status_code=404)
        upstream_request = client.build_request(
            request.method,
            target.url,
            headers=_request_headers(request, target.cookies),
            content=request.stream() if _has_body(request) else None,
        )
        try:
            upstream = await client.send(upstream_request, stream=True)
        except httpx2.TransportError:
            return PlainTextResponse("Bad Gateway", status_code=502)
        response = StreamingResponse(
            upstream.aiter_raw(),
            status_code=upstream.status_code,
            background=BackgroundTask(upstream.aclose),
        )
        dropped = _hop_by_hop(upstream.headers.multi_items())
        response.raw_headers = [
            (name.lower().encode("latin-1"), value.encode("latin-1"))
            for name, value in upstream.headers.multi_items()
            if name.lower() not in dropped
        ]
        return response

    return Starlette(routes=[Route("/{path:path}", forward, methods=METHODS)], lifespan=lifespan)
