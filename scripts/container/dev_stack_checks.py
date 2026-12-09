"""HTTP checks of hosted `dev`'s stacks, run inside their containers by verify-dev-stack.sh.

Run as `docker exec -i <container> python - <check> < dev_stack_checks.py`, with the
`dev` tools image's own Python and standard library, reaching the containers on the
loopback they share, as Cloud Run's containers of one instance do (STY-124 S2).

Checks, of the editor's service (`dev-oidc`) and the public read's (`dev-seed`, STY-163):
  health    the mock answers 200 on 127.0.0.1:8001/health, once `tools.dev_start` has
            seeded the database and exec'd it
  seed      `dev-seed`, run in it: `tools.dev_health` is its process, without the admin
            URL, and answers 200 on 127.0.0.1:8001/health once seeded, 405 to another
            method and 404 on any other path, the mock's included
  ready     the app answers 200 on 127.0.0.1:8000/ready, as its startup probe asks
  ingress   through the ingress on 127.0.0.1:8080: /ready; a sign-in start redirects to
            the editor's `/__dev-oidc/authorize`, which answers 200 with the hosted
            mock's headers
  public    through the public read's ingress: /ready; the public read of the seeded
            `dhcw` answers 200 with public mode's headers, its licence's link, no
            cookie and a trace's ID;
            another host is refused
  echo      serves, in place of the app (8000) and the sidecar (8001), each request's
            method, path and headers back as JSON (the stripping checks' upstreams)
  stripping through the ingress, in front of `echo`: IAP's identity headers reach
            neither the app nor the mock, the app gets only the API's own auth cookies,
            and the mock none; every other mock path and `/_test/*`, dot segments
            included, reach neither
  public-stripping
            through the public read's ingress, in front of `echo`: the app gets neither
            IAP's identity headers nor any cookie; every mock path, the sign-in page's
            included, and `/_test/*`, dot segments included, reach neither port

Its helpers mirror http_checks.py's rather than import them: each file reaches its
container on stdin alone.
"""

import base64
import hashlib
import http.client
import json
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

HOST = "dev.example"
ORIGIN = f"https://{HOST}"
INGRESS = 8080
APP = 8000
# The sidecar: `dev-oidc`'s mock or `dev-seed`'s `/health`.
SIDECAR = 8001
PUBLIC_READ = "/api/v1/public/dhcw/roadmaps"
# The public read's licence, by RFC 8288's link (roadmaps_api.licence, ADR-017).
LICENCE_LINK = (
    '<https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>; rel="license"'
)
ADMIN_DATABASE_URL = "ROADMAPS_ADMIN_DATABASE_URL"
TRACE_ID = re.compile(r"[0-9a-f]{32}")
HOSTED_HEADERS = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
}
IAP_HEADERS = {
    "X-Goog-Authenticated-User-Email": "accounts.google.com:dev@example.com",
    "X-Goog-Authenticated-User-Id": "accounts.google.com:1234567890",
    "X-Goog-IAP-JWT-Assertion": "eyJ.iap.assertion",
    "X-Serverless-Authorization": "Bearer iap-token",
    "Authorization": "Bearer caller-token",
}
AUTH_COOKIES = "__Host-session=s3ss10n; __Host-tx-0195abcd=tx"
COOKIES = "GCP_IAP_UID=1234567890; __Host-session=s3ss10n; other=1; __Host-tx-0195abcd=tx"
BLOCKED = (
    ("GET", "/__dev-oidc/.well-known/openid-configuration"),
    ("POST", "/__dev-oidc/token"),
    ("GET", "/__dev-oidc/jwks"),
    ("POST", "/__dev-oidc/_test/reset"),
    ("POST", "/__dev-oidc/_test/fault"),
    ("POST", "/_test/reset"),
    ("POST", "/_test/rotate-key"),
    # A request-target that is not a path must not name the upstream's host.
    ("GET", "%2F@127.0.0.1:8001/token"),
)
# The public read's service has no mock beside it: its sign-in page is blocked too.
SIGN_IN_PAGE = (("GET", "/__dev-oidc/authorize"), ("POST", "/__dev-oidc/authorize"))
PUBLIC_BLOCKED = (*SIGN_IN_PAGE, *BLOCKED)
# Targets that resolve to `/__dev-oidc/authorize` and `/_test/reset`, plain or encoded.
DOT_SEGMENTS = (
    ("GET", "/x/../__dev-oidc/authorize"),
    ("POST", "/x/../_test/reset"),
    ("POST", "/x/%2e%2e/_test/reset"),
)


class CheckError(Exception):
    pass


def check(condition: bool, what: str) -> None:  # noqa: FBT001 - a check's condition
    if not condition:
        raise CheckError(what)


def request(
    port: int,
    path: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
) -> tuple[int, dict[str, str], bytes]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        connection.request(method, path, body=body, headers={"Host": HOST, **(headers or {})})
        response = connection.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
    finally:
        connection.close()


def wait_for(port: int, path: str, seconds: float) -> None:
    deadline = time.monotonic() + seconds
    while True:
        try:
            status, _, _ = request(port, path)
        except OSError:
            status = None
        if status == 200:
            print(f"ok: {path} on {port} answered 200")
            return
        if time.monotonic() > deadline:
            raise CheckError(f"{path} on {port} never answered 200 (last: {status})")
        time.sleep(1)


def ingress() -> None:
    status, _, _ = request(INGRESS, "/ready")
    check(status == 200, f"/ready through the ingress answered {status}")
    print("ok: /ready through the ingress answers 200")

    status, headers, body = request(
        INGRESS,
        "/api/v1/auth/sign-in",
        method="POST",
        headers={
            "Origin": ORIGIN,
            "Sec-Fetch-Site": "same-origin",
            "Content-Type": "application/json",
        },
        body=json.dumps({"provider": "local_mock"}).encode(),
    )
    check(status == 200, f"the sign-in start answered {status}: {body[:200]!r}")
    check("__Host-tx-" in headers.get("set-cookie", ""), "no __Host-tx- cookie was set")
    url = urlsplit(json.loads(body)["authorizationUrl"])
    check(
        f"{url.scheme}://{url.netloc}{url.path}" == f"{ORIGIN}/__dev-oidc/authorize",
        f"the sign-in start sent the browser to {url.scheme}://{url.netloc}{url.path}",
    )
    print("ok: a sign-in start sends the browser to the editor's /__dev-oidc/authorize")

    status, headers, body = request(INGRESS, f"{url.path}?{url.query}")
    check(status == 200, f"the sign-in page answered {status}: {body[:200]!r}")
    check(HOSTED_HEADERS.items() <= headers.items(), f"the sign-in page's headers: {headers}")
    style_match = re.search(rb"<style>(.*?)</style>", body, re.DOTALL)
    if style_match is None:
        raise CheckError("the sign-in page has no inline stylesheet")
    style_digest = base64.b64encode(hashlib.sha256(style_match.group(1)).digest()).decode("ascii")
    expected_csp = (
        f"default-src 'none'; style-src 'sha256-{style_digest}'; "
        "form-action 'self'; frame-ancestors 'none'"
    )
    check(
        headers.get("content-security-policy") == expected_csp,
        f"the sign-in page's CSP: {headers.get('content-security-policy')!r}",
    )
    check(b'action="/__dev-oidc/authorize"' in body, "the picker posts elsewhere")
    print("ok: the sign-in page answers 200 with the hosted mock's headers")


def seed() -> None:
    wait_for(SIDECAR, "/health", 120)
    with open("/proc/1/cmdline", "rb") as cmdline:
        command = cmdline.read().split(b"\0")[1:-1]
    check(
        command == [b"-m", b"tools.dev_health", b"--port", b"8001"],
        f"dev-seed runs {command}",
    )
    with open("/proc/1/environ", "rb") as environ:
        names = {entry.split(b"=", 1)[0] for entry in environ.read().split(b"\0")}
    check(ADMIN_DATABASE_URL.encode() not in names, f"dev-seed holds {ADMIN_DATABASE_URL}")
    print(f"ok: dev-seed runs tools.dev_health without {ADMIN_DATABASE_URL}")
    for method, path, expected in (
        ("POST", "/health", 405),
        ("GET", "/authorize", 404),
        ("GET", "/.well-known/openid-configuration", 404),
        ("GET", "/ready", 404),
    ):
        status, _, _ = request(SIDECAR, path, method=method)
        check(status == expected, f"dev-seed answered {method} {path} with {status}")
        print(f"ok: dev-seed answers {method} {path} with {expected}")


def public() -> None:
    status, _, _ = request(INGRESS, "/ready")
    check(status == 200, f"/ready through the ingress answered {status}")
    print("ok: /ready through the ingress answers 200")

    sent = {**IAP_HEADERS, "Cookie": COOKIES, "Origin": "https://elsewhere.example"}
    status, headers, body = request(INGRESS, PUBLIC_READ, headers=sent)
    check(status == 200, f"the public read answered {status}: {body[:200]!r}")
    check(json.loads(body)["roadmaps"], "the public read holds no roadmap")
    check(headers.get("access-control-allow-origin") == "*", f"the public read's {headers}")
    check(headers.get("cache-control") == "public, max-age=300", f"the public read's {headers}")
    check(headers.get("link") == LICENCE_LINK, f"the public read's {headers}")
    check("set-cookie" not in headers, "the public read set a cookie")
    request_id = headers.get("x-request-id", "")
    check(TRACE_ID.fullmatch(request_id) is not None, f"the request ID {request_id!r}")
    print(f"ok: {PUBLIC_READ} answers 200 with public mode's headers, its licence and a trace's ID")

    status, _, _ = request(INGRESS, PUBLIC_READ, headers={"Host": "elsewhere.example"})
    check(status == 400, f"another host answered {status}")
    print("ok: the app refuses another host, the one the ingress kept")


class Echo(BaseHTTPRequestHandler):
    def _echo(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        body = json.dumps(
            {
                "port": self.server.server_address[1],
                "method": self.command,
                "path": self.path,
                "headers": [[name.lower(), value] for name, value in self.headers.items()],
            }
        ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = _echo  # noqa: N815 - http.server's names

    def log_message(self, *_args: object) -> None:
        pass


def echo() -> None:
    servers = [ThreadingHTTPServer(("127.0.0.1", port), Echo) for port in (APP, SIDECAR)]
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    servers[0].serve_forever()


def stripping(
    cases: tuple[tuple[str, str, int, str, list[str]], ...],
    blocked: tuple[tuple[str, str], ...] = (),
) -> None:
    sent = {**IAP_HEADERS, "Cookie": COOKIES, "Origin": ORIGIN, "Sec-Fetch-Site": "same-origin"}
    for method, path, port, upstream_path, expected_cookies in cases:
        status, _, body = request(INGRESS, path, method=method, headers=sent, body=b"")
        check(status == 200, f"{method} {path} through the ingress answered {status}")
        seen = json.loads(body)
        names = {name for name, _ in seen["headers"]}
        check(seen["port"] == port, f"{path} reached port {seen['port']}")
        check(seen["path"] == upstream_path, f"{path} reached {seen['path']}")
        leaked = names & {name.lower() for name in IAP_HEADERS}
        check(not leaked, f"{path} passed on IAP's {sorted(leaked)}")
        cookies = [value for name, value in seen["headers"] if name == "cookie"]
        check(cookies == expected_cookies, f"{path} passed on the cookies {cookies}")
        kept = dict(seen["headers"])
        check(kept.get("host") == HOST, f"{path} passed on Host {kept.get('host')}")
        check(kept.get("origin") == ORIGIN, f"{path} passed on Origin {kept.get('origin')}")
        check(kept.get("sec-fetch-site") == "same-origin", f"{path} lost Sec-Fetch-Site")
        print(f"ok: {method} {path} reaches port {port} with the cookies {expected_cookies}")
    # The echo answers 200 on every path of either port: a 404 is the ingress's own.
    for method, path in blocked:
        status, _, _ = request(INGRESS, path, method=method, headers=sent, body=b"")
        check(status == 404, f"{method} {path} through the ingress answered {status}")
        print(f"ok: {method} {path} reaches nothing")


EDITOR_STRIPPING = (
    ("GET", "/api/v1/me?x=1", APP, "/api/v1/me?x=1", [AUTH_COOKIES]),
    ("POST", "/__dev-oidc/authorize", SIDECAR, "/authorize", []),
)
PUBLIC_STRIPPING = (("GET", f"{PUBLIC_READ}?x=1", APP, f"{PUBLIC_READ}?x=1", []),)


CHECKS = {
    "health": lambda: wait_for(SIDECAR, "/health", 120),
    "seed": seed,
    "ready": lambda: wait_for(APP, "/ready", 60),
    "ingress": ingress,
    "public": public,
    "echo": echo,
    "stripping": lambda: stripping(EDITOR_STRIPPING, (*BLOCKED, *DOT_SEGMENTS)),
    "public-stripping": lambda: stripping(PUBLIC_STRIPPING, (*PUBLIC_BLOCKED, *DOT_SEGMENTS)),
}

if __name__ == "__main__":
    try:
        CHECKS[sys.argv[1]]()
    except CheckError as failed:
        print(f"FAILED: {failed}", file=sys.stderr)
        sys.exit(1)
