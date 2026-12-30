"""Google's servers as a hosted process meets them, each one URL on loopback."""

from collections.abc import Callable, Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from typing import NamedTuple, override


class Received(NamedTuple):
    path: str
    headers: dict[str, str]
    body: bytes
    method: str = "GET"


type Responder = Callable[[Received], tuple[int, dict[str, str], bytes]]


class StubServer:
    """What the stub answers to any request, and each one it was sent."""

    def __init__(self, body: bytes = b"", *, responder: Responder | None = None) -> None:
        self.status = 200
        self.headers: dict[str, str] = {}
        self.body = body
        self.responder = responder
        self.requests: list[Received] = []


@contextmanager
def serving_stub(stub: StubServer) -> Generator[str]:
    """Serves the stub, answering its bare origin."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            received = Received(
                self.path, dict(self.headers.items()), self.rfile.read(length), self.command
            )
            stub.requests.append(received)
            if stub.responder is not None:
                status, headers, body = stub.responder(received)
            else:
                status, headers, body = stub.status, stub.headers, stub.body
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        do_POST = do_GET  # noqa: N815 - the base class's name

        @override
        def log_message(self, format: str, *args: object) -> None:
            pass

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()
