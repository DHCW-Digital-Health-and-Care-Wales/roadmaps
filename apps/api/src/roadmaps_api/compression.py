"""Compresses one endpoint's answers and nothing else the API sends (ADR-020 _STY-318 amendments_).

The size of a compressed answer can leak text someone may not read to anyone who can put
text of their own beside it, so compression is never the API's default: an endpoint is
named here only when whoever can write into its answer may read all of it (STY-318 D7).
"""

from http import HTTPStatus

from starlette.datastructures import Headers
from starlette.middleware.gzip import GZipResponder, IdentityResponder
from starlette.types import ASGIApp, Message, Receive, Scope, Send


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
                # Starlette's own, which set `Vary`, `Content-Encoding` and the new length.
                responder = (
                    GZipResponder(self.app, minimum_size=0)
                    if "gzip" in Headers(scope=scope).get("Accept-Encoding", "")
                    else IdentityResponder(self.app, minimum_size=0)
                )
                responder.send = send
                forward = responder.send_with_compression
            await forward(message)

        await self.app(scope, receive, send_compressed)
