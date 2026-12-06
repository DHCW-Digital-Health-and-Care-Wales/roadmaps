"""HTTP checks of hosted `dev`'s stack, run inside its containers by verify-dev-stack.sh.

Run as `docker exec -i <container> python - <check> < dev_stack_checks.py`, with the
`dev` tools image's own Python and standard library, reaching the containers on the
loopback they share, as Cloud Run's containers of one instance do (STY-124 S2).

Checks:
  health    the mock answers 200 on 127.0.0.1:8001/health, once `tools.dev_start` has
            seeded the database and exec'd it
  ready     the app answers 200 on 127.0.0.1:8000/ready, as its startup probe asks
  ingress   through the ingress on 127.0.0.1:8080: /ready; a sign-in start redirects to
            the editor's `/__dev-oidc/authorize`, which answers 200 with the hosted
            mock's headers; every other mock path and `/_test/*` answer 404
  echo      serves, in place of the app (8000) and the mock (8001), each request's
            method, path and headers back as JSON (the `stripping` check's upstreams)
  stripping through the ingress, in front of `echo`: IAP's identity headers reach
            neither the app nor the mock, the app gets only the API's own auth cookies,
            and the mock none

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
MOCK = 8001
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

    for method, path in BLOCKED:
        status, _, _ = request(INGRESS, path, method=method)
        check(status == 404, f"{method} {path} answered {status}")
        print(f"ok: {method} {path} answers 404")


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
    servers = [ThreadingHTTPServer(("127.0.0.1", port), Echo) for port in (APP, MOCK)]
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    servers[0].serve_forever()


def stripping() -> None:
    sent = {**IAP_HEADERS, "Cookie": COOKIES, "Origin": ORIGIN, "Sec-Fetch-Site": "same-origin"}
    for method, path, port, upstream_path, expected_cookies in (
        ("GET", "/api/v1/me?x=1", APP, "/api/v1/me?x=1", [AUTH_COOKIES]),
        ("POST", "/__dev-oidc/authorize", MOCK, "/authorize", []),
    ):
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


CHECKS = {
    "health": lambda: wait_for(MOCK, "/health", 120),
    "ready": lambda: wait_for(APP, "/ready", 60),
    "ingress": ingress,
    "echo": echo,
    "stripping": stripping,
}

if __name__ == "__main__":
    try:
        CHECKS[sys.argv[1]]()
    except CheckError as failed:
        print(f"FAILED: {failed}", file=sys.stderr)
        sys.exit(1)
