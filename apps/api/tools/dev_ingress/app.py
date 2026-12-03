"""Hosted `dev`'s ingress, the one container Cloud Run sends requests to (STY-124 D2).

IAP signs each developer in before a request reaches it, and adds that person's Google
identity to it: three headers, a caller's `Authorization` moved into
`x-serverless-authorization`, and the `GCP_IAP_UID` cookie. The app and the mock must
never see them (ADR-018 _EPC-023 amendments_), so the ingress drops those headers and
every cookie but the API's own auth cookies, an allow-list that holds whatever IAP adds.

It forwards `GET` and `POST /__dev-oidc/authorize`, the mock's sign-in page on the
editor's origin, to the mock's `/authorize`, answers `404` for anything else under
`/__dev-oidc` and for `/_test`, and forwards everything else to the app, both on the
instance's loopback. It streams bodies, drops hop-by-hop headers, follows no redirect
and keeps `Host`, `Origin` and `Sec-Fetch-Site`, which the app checks.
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
from roadmaps_api.settings import EditorSettings

# The app and the mock, beside the ingress on the instance's loopback (STY-124 D1).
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
# What IAP adds to name the person it signed in (STY-119 D11, archived).
IAP_IDENTITY_HEADERS: Final = frozenset(
    {
        "x-goog-authenticated-user-email",
        "x-goog-authenticated-user-id",
        "x-goog-iap-jwt-assertion",
        "x-serverless-authorization",
    }
)
COOKIE: Final = "cookie"
TIMEOUT: Final = httpx2.Timeout(60.0, connect=5.0)


@dataclass(frozen=True, kw_only=True)
class CookieAllowList:
    """The API's own auth cookies, the only ones forwarded."""

    session: str
    transaction_prefix: str

    @classmethod
    def from_settings(cls, settings: EditorSettings) -> CookieAllowList:
        return cls(
            session=settings.session_cookie_name,
            transaction_prefix=settings.transaction_cookie_prefix,
        )

    def keeps(self, name: str) -> bool:
        return name == self.session or name.startswith(self.transaction_prefix)

    def filter(self, headers: Iterable[str]) -> str | None:
        """One `Cookie` header holding only the allowed pairs, or `None` if none is."""
        kept = [
            pair.strip()
            for header in headers
            for pair in header.split(";")
            if self.keeps(pair.split("=", 1)[0].strip())
        ]
        return "; ".join(kept) or None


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
    received = request.headers.items()
    dropped = _hop_by_hop(received) | IAP_IDENTITY_HEADERS | {COOKIE}
    headers = [(name, value) for name, value in received if name.lower() not in dropped]
    cookie = cookies.filter(request.headers.getlist(COOKIE))
    if cookie is not None:
        headers.append((COOKIE, cookie))
    return headers


def _upstream_url(request: Request) -> str | None:
    """Where the request goes, or `None` when it must answer `404`."""
    path: str = request.url.path
    if path == DEV_OIDC_AUTHORIZE_PATH and request.method in SIGN_IN_METHODS:
        target = f"{MOCK_ORIGIN}{MOCK_AUTHORIZE_PATH}"
    elif _under(path, DEV_OIDC_PREFIX) or _under(path, TEST_HOOKS_PREFIX):
        return None
    else:
        # As the client sent it, still encoded, so the app routes what the browser asked.
        raw_path = request.scope.get("raw_path") or path.encode()
        target = f"{APP_ORIGIN}{raw_path.decode('latin-1')}"
    query = request.url.query
    return f"{target}?{query}" if query else target


def _under(path: str, prefix: str) -> bool:
    return path == prefix or path.startswith(f"{prefix}/")


def _has_body(request: Request) -> bool:
    return "content-length" in request.headers or "transfer-encoding" in request.headers


def create_ingress_app(
    *, cookies: CookieAllowList, transport: httpx2.AsyncBaseTransport | None = None
) -> Starlette:
    """The ingress ASGI app; `transport` stands in for the loopback upstreams in tests."""
    client = httpx2.AsyncClient(transport=transport, timeout=TIMEOUT, follow_redirects=False)

    @asynccontextmanager
    async def lifespan(_app: Starlette) -> AsyncGenerator[None]:
        async with client:
            yield

    async def forward(request: Request) -> Response:
        url = _upstream_url(request)
        if url is None:
            return PlainTextResponse("Not Found", status_code=404)
        upstream_request = client.build_request(
            request.method,
            url,
            headers=_request_headers(request, cookies),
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
