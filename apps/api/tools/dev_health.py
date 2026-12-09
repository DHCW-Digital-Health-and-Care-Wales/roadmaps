"""The public `dev` service's `dev-seed` sidecar, once its database is ready (STY-163 D2).

`python -m tools.dev_health --port 8001`, which `tools.dev_start --seed-only` execs once it
has bootstrapped, migrated and seeded the PostgreSQL sidecar: it keeps the container
alive, so Cloud Run's ordered start (`depends_on`) and the startup probe hold, and serves
`GET /health` (`200`) alone, its leading slashes collapsed as `http.server` does: `404`
for any other path, `405` for RFC 9110's other
methods and `PATCH`, `501` for any other. It imports the standard library alone, never
the mock or the API, and holds no database URL. It listens on the instance's interfaces,
where Cloud Run's startup probe connects (DEF-048); Cloud Run sends no request there. It
writes no line: a request's path is not one to write (ADR-018 _Records and retention_).
`SIGTERM`, Cloud Run's stop, ends it at once, as `PID 1` too.
"""

import argparse
import signal
import sys
from collections.abc import Sequence
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import FrameType
from typing import Final, override

# Every interface of the instance, where Cloud Run's startup probe connects (DEF-048).
INSTANCE_HOST: Final = "0.0.0.0"  # noqa: S104
HEALTH_PATH: Final = "/health"


class HealthHandler(BaseHTTPRequestHandler):
    # Its `Server` header says nothing of the Python inside.
    server_version = "dev-seed"
    sys_version = ""

    def _answer(self, status: HTTPStatus, *, allow: str | None = None) -> None:
        body = b"ok" if status is HTTPStatus.OK else status.phrase.encode("ascii")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if allow is not None:
            self.send_header("Allow", allow)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self) -> None:
        # Its path, without parsing a target that may not be one (`http://[x]/health`).
        found = self.path.partition("?")[0] == HEALTH_PATH
        self._answer(HTTPStatus.OK if found else HTTPStatus.NOT_FOUND)

    def _not_allowed(self) -> None:
        self._answer(HTTPStatus.METHOD_NOT_ALLOWED, allow="GET")

    do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = _not_allowed  # noqa: N815
    do_OPTIONS = do_TRACE = do_CONNECT = _not_allowed  # noqa: N815

    @override
    def log_message(self, format: str, *args: object) -> None:
        """Writes nothing: neither an access line nor an error's request line."""


class HealthServer(ThreadingHTTPServer):
    @override
    def handle_error(self, request: object, client_address: object) -> None:
        """Writes nothing for any error: one can hold a caller's value, or be a client gone."""


def serve(port: int) -> None:
    """Serves `/health` on `port` until `SIGTERM` or `SIGINT`."""
    with HealthServer((INSTANCE_HOST, port), HealthHandler) as server:

        def stop(_signum: int, _frame: FrameType | None) -> None:
            raise SystemExit(0)

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        server.serve_forever()


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="dev_health")
    parser.add_argument("--port", type=int, required=True)
    serve(parser.parse_args(argv).port)
    return 0


if __name__ == "__main__":
    sys.exit(main())
