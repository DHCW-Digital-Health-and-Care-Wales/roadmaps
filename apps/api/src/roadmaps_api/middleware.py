"""The API's own ASGI middleware, outermost in `create_app`, for ADR-020's response rules.

`RequestContext` starts each request's trace, whose ID is its request ID (`tracing`),
sets the headers on every response (the tier its endpoint earns, ADR-020 _STY-118
amendments_), writes the access line (named as `access_log` names
it), names and ends the request's span, and answers an unexpected error itself, so
nothing reaches Starlette's or uvicorn's own error handling, which would log the
exception's message. Inside it, Starlette's own middleware holds the `Host`
allow-list and the body limit (`create_app`), so their refusals carry the headers too.
"""

import logging
import time
from collections.abc import Mapping, Sequence
from http import HTTPStatus
from typing import Final

from opentelemetry import trace
from opentelemetry.trace import Tracer
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from roadmaps_api.access_log import UNMATCHED, method_name, route_template
from roadmaps_api.errors import ErrorCode, error_response
from roadmaps_api.licence import LICENCE_LINK
from roadmaps_api.tracing import end_server_span, record_exception, start_server_span

logger = logging.getLogger(__name__)

REQUEST_ID_HEADER: Final = "X-Request-ID"

type Headers = Mapping[str, str]

# ADR-020 and its _STY-118 amendments_: every response carries these; no CORS header is
# sent but public mode's own (below).
SHARED_HEADERS: Final[Headers] = {
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
}
# Beside them wherever `Settings.sends_hsts`: no `includeSubDomains` or `preload` until
# the custom domain's DNS boundary is confirmed (STY-120).
HSTS_HEADERS: Final[Headers] = {"Strict-Transport-Security": "max-age=31536000"}
# The API's own answers, and every answer that is not an endpoint tier's 200 or 304 (a
# static file's or the public read's): never cached.
API_HEADERS: Final[Headers] = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
}


def document_headers(boot_script_hash: str | None = None) -> Headers:
    """The editor document's header tier, optionally pinning one inline boot script hash.

    Baseline (`boot_script_hash=None`): `script-src 'self'`. With SvelteKit's single
    inline boot script hashed at startup (`editor_files.py`, ADR-020 _ADR-022 amendments_):
    `script-src 'self' 'sha256-…'`.
    """
    script_src = f"'self' {boot_script_hash}" if boot_script_hash else "'self'"
    return {
        "Cache-Control": "no-store",
        "Content-Security-Policy": (
            f"default-src 'none'; script-src {script_src}; style-src 'self'; img-src 'self'; "
            "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; "
            "object-src 'none'; frame-ancestors 'none'"
        ),
        "Content-Security-Policy-Report-Only": "require-trusted-types-for 'script'",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    }


# The content-hashed files under `/assets`: public code, never changed under its name.
ASSET_HEADERS: Final[Headers] = {
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Security-Policy": "default-src 'none'",
}
# The un-hashed root files (`/favicon.svg`, `/theme-init.js`): public, revalidated.
ROOT_FILE_HEADERS: Final[Headers] = {
    "Cache-Control": "public, no-cache",
    "Content-Security-Policy": "default-src 'none'",
}
# The public read's 200 (ADR-020 _STY-157 amendments_): cached publicly for five minutes,
# readable and embeddable from any origin, without credentials, and licensed.
PUBLIC_READ_HEADERS: Final[Headers] = {
    "Cache-Control": "public, max-age=300",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Link": LICENCE_LINK,
}
# Public mode's 404s and 5xxs, whatever answered: the API's own, and readable from any
# origin, so a cross-origin caller reads the envelope; never cached.
PUBLIC_REFUSAL_HEADERS: Final[Headers] = {**API_HEADERS, "Access-Control-Allow-Origin": "*"}
# Only these answers of an endpoint with its own tier get it: a 206 range, a 404 or a 405
# falls back to the API's or the mode's refusal headers.
ENDPOINT_TIER_STATUSES: Final = frozenset({HTTPStatus.OK, HTTPStatus.NOT_MODIFIED})

# An endpoint with its own tier (a route's endpoint callable or the mounted static app)
# and that tier.
type EndpointHeaders = Sequence[tuple[object, Headers]]

# Platform probes: a success writes no access line and exports no span (a failure does).
PROBE_PATHS: Final = frozenset({"/health", "/ready"})
SUCCESS: Final = range(HTTPStatus.OK, HTTPStatus.MULTIPLE_CHOICES)


class RequestContext:
    def __init__(
        self,
        app: ASGIApp,
        tracer: Tracer,
        *,
        sends_hsts: bool,
        endpoint_headers: EndpointHeaders = (),
        refusal_headers: Headers = API_HEADERS,
    ) -> None:
        self.app = app
        self.tracer = tracer
        self.shared_headers: Headers = {**SHARED_HEADERS, **(HSTS_HEADERS if sends_hsts else {})}
        self.endpoint_headers = endpoint_headers
        self.refusal_headers = refusal_headers

    def tier(self, scope: Scope, status: int) -> Headers:
        """The headers of the endpoint that answered, by identity, else the API's.

        Read from `scope["endpoint"]`, which Starlette's routing sets for a `Route` and a
        `Mount` alike (FastAPI sets `scope["route"]` only for its own routes); never from
        the path, so no prefix can earn a static file's or the public read's headers. A
        404 or a 5xx takes the mode's refusal headers, public mode's readable from any
        origin (ADR-020 _STY-157 amendments_).
        """
        if status in ENDPOINT_TIER_STATUSES:
            endpoint = scope.get("endpoint")
            for candidate, headers in self.endpoint_headers:
                if endpoint is candidate:
                    return headers
        if status == HTTPStatus.NOT_FOUND or status >= HTTPStatus.INTERNAL_SERVER_ERROR:
            return self.refusal_headers
        return API_HEADERS

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        entry = dict(scope)
        method = method_name(scope)
        # Its trace's ID, generated here, never taken from the caller's headers.
        span, request_id = start_server_span(self.tracer, method)
        started = time.perf_counter()
        status = 0
        completed = False

        async def send_with_headers(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                for name, value in {**self.shared_headers, **self.tier(scope, status)}.items():
                    headers[name] = value
                headers[REQUEST_ID_HEADER] = request_id
            await send(message)

        # Current while the request is served, so its log lines and database spans are in
        # its trace; the span is ended here, after the access line.
        with trace.use_span(
            span, end_on_exit=False, record_exception=False, set_status_on_exception=False
        ):
            try:
                await self.app(scope, receive, send_with_headers)
                completed = True
            except Exception as exc:
                # The one place an unexpected error ends: its type and frames are logged.
                logger.exception("request.failed")
                record_exception(span, exc)
                if status == 0:
                    await error_response(ErrorCode.INTERNAL_ERROR)(
                        scope, receive, send_with_headers
                    )
            finally:
                route = route_template(entry, scope)
                # A probe is the root's own path and route both, so no other route's
                # template can silence a line or drop a span; one whose app raised or was
                # cancelled after its response started did not succeed.
                probe_succeeded = (
                    route in PROBE_PATHS
                    and entry["path"] == route
                    and status in SUCCESS
                    and completed
                )
                if not probe_succeeded:
                    logger.info(
                        "request",
                        extra={
                            "method": method,
                            "route": route,
                            "status": status,
                            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                        },
                    )
                end_server_span(
                    span,
                    method=method,
                    route=None if route == UNMATCHED else route,
                    status=status,
                    probe_succeeded=probe_succeeded,
                )
