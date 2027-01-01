"""Compresses one endpoint's answers and nothing else the API sends (ADR-020 _STY-318 amendments_).

The size of a compressed answer can leak text someone may not read to anyone who can put
text of their own beside it, so compression is never the API's default: an endpoint is
named here only when whoever can write into its answer may read all of it (STY-318 D7).
"""

import re
from http import HTTPStatus
from typing import Final

from starlette.datastructures import Headers
from starlette.middleware.gzip import GZipResponder, IdentityResponder
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# A weight of nought, which refuses the coding it follows (RFC 9110, 12.4.2).
_REFUSED: Final = re.compile(r"q=0(\.0*)?")


def _accepts_gzip(scope: Scope) -> bool:
    """Whether the caller names gzip among the codings it accepts.

    Starlette's own middleware looks only for the letters, so it would send gzip to a caller
    that refuses it. A caller that sends `*` alone is answered uncompressed, as it may be.
    """
    accepted = ",".join(Headers(scope=scope).getlist("Accept-Encoding")).lower()
    for coding in accepted.split(","):
        name, _, weight = "".join(coding.split()).partition(";")
        if name == "gzip":
            return _REFUSED.fullmatch(weight) is None
    return False


class EndpointGZip:
    """Compresses `endpoint`'s 200s, of any size, for a caller that accepts gzip.

    Told by the identity of the endpoint that answered, as `RequestContext` tells a
    response's headers, never by the path. Every other answer, that endpoint's refusals
    included, passes through as it was sent.
    """

    def __init__(self, app: ASGIApp, *, endpoint: object) -> None:
        self.app = app
        self.endpoint = endpoint

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        forward = send

        async def send_compressed(message: Message) -> None:
            nonlocal forward
            if (
                message["type"] == "http.response.start"
                and message["status"] == HTTPStatus.OK
                and scope.get("endpoint") is self.endpoint
            ):
                # Starlette's own, which set `Vary`, `Content-Encoding` and the new length,
                # taken up here because what answered is known only as the answer starts.
                responder = (
                    GZipResponder(self.app, minimum_size=0)
                    if _accepts_gzip(scope)
                    else IdentityResponder(self.app, minimum_size=0)
                )
                responder.send = send
                forward = responder.send_with_compression
            await forward(message)

        await self.app(scope, receive, send_compressed)
