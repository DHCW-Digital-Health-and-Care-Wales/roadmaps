"""HTTP checks of a running production container, run inside it by verify-image.sh.

Run as `docker exec -i <container> python - <check> < http_checks.py`, with the image's
own Python and standard library alone, so the proof needs nothing on the host but
Docker and reaches the server on the container's loopback whatever the network.

Checks:
  editor   the default command in editor mode on 0.0.0.0:8080: each editor file, its
           MIME type and header tier, `/index.html` 404, the probes, the `Host`
           allow-list, the editor's root files, and a request uvicorn cannot parse
  public   public mode on 0.0.0.0:8080: every editor and session path 404, the probes
  sidecar  the STY-125 sidecar override on 127.0.0.1:8000 alone
"""

import http.client
import json
import os
import socket
import sys
import time

EDITOR_DIR = "/srv/roadmaps/editor"
EDITOR_HOST = "editor.example"
PUBLIC_HOST = "public.example"
PLANTED = "PLANTED-VALUE-7f3a"
API_HEADERS = {
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
}
SHARED_HEADERS = {
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000",
}
DOCUMENT_HEADERS = {
    "cache-control": "no-store",
    "content-security-policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
        "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; "
        "object-src 'none'; frame-ancestors 'none'"
    ),
    "content-security-policy-report-only": "require-trusted-types-for 'script'",
    "cross-origin-opener-policy": "same-origin",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
}
ROOT_FILE_HEADERS = {
    "cache-control": "public, no-cache",
    "content-security-policy": "default-src 'none'",
}
ASSET_HEADERS = {
    "cache-control": "public, max-age=31536000, immutable",
    "content-security-policy": "default-src 'none'",
}
ASSET_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
}
# The editor's root files the API serves (`roadmaps_api.editor_files`), beside `assets/`.
ROOT_FILES = {"index.html", "favicon.svg", "theme-init.js"}


class CheckError(Exception):
    pass


def check(condition: bool, what: str) -> None:  # noqa: FBT001 - a check's condition
    if not condition:
        raise CheckError(what)


def request(
    port: int, path: str, host: str, method: str = "GET"
) -> tuple[int, dict[str, str], bytes]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        connection.request(method, path, headers={"Host": host})
        response = connection.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
    finally:
        connection.close()


def wait_until_serving(port: int, host: str) -> None:
    deadline = time.monotonic() + 30
    while True:
        try:
            if request(port, "/health", host)[0] == 200:
                return
        except OSError:
            pass
        if time.monotonic() > deadline:
            raise CheckError(f"/health never answered 200 on port {port}")
        time.sleep(0.2)


def expect(
    port: int,
    path: str,
    host: str,
    *,
    status: int,
    headers: dict[str, str],
    media_type: str | None = None,
    method: str = "GET",
) -> dict[str, str]:
    got_status, got, _body = request(port, path, host, method)
    check(got_status == status, f"{method} {path}: status {got_status}, expected {status}")
    for name, value in {**SHARED_HEADERS, **headers}.items():
        check(got.get(name) == value, f"{method} {path}: {name} {got.get(name)!r}")
    check(
        not [name for name in got if name.startswith("access-control-")],
        f"{method} {path}: a CORS header",
    )
    if media_type is not None:
        check(
            got.get("content-type") == media_type,
            f"{method} {path}: content-type {got.get('content-type')!r}",
        )
    print(f"ok: {method} {path} {status}")
    return got


def listeners() -> set[tuple[str, int]]:
    """The IPv4 addresses and ports listening for TCP in the container."""
    found = set()
    with open("/proc/net/tcp") as table:  # noqa: PTH123 - the kernel's table
        for line in table.readlines()[1:]:
            fields = line.split()
            address, port = fields[1].split(":")
            listening = fields[3] == "0A"
            if listening:
                octets = [str(int(address[i : i + 2], 16)) for i in range(6, -2, -2)]
                found.add((".".join(octets), int(port, 16)))
    return found


def one_asset_per_type() -> dict[str, str]:
    names = sorted(os.listdir(f"{EDITOR_DIR}/assets"))
    found = {}
    for extension in ASSET_TYPES:
        matching = [name for name in names if name.endswith(extension)]
        check(bool(matching), f"no {extension} file in the editor's assets")
        found[extension] = matching[0]
    return found


def check_editor() -> None:
    port, host = 8080, EDITOR_HOST
    wait_until_serving(port, host)
    check(("0.0.0.0", port) in listeners(), "not listening on 0.0.0.0:8080")  # noqa: S104
    root = set(os.listdir(EDITOR_DIR)) - {"assets"}
    check(root == ROOT_FILES, f"the editor's root files are {sorted(root)}")
    print("ok: the editor's root files are the ones the API serves")
    for method in ("GET", "HEAD"):
        expect(
            port,
            "/",
            host,
            status=200,
            headers=DOCUMENT_HEADERS,
            media_type="text/html; charset=utf-8",
            method=method,
        )
    expect(
        port,
        "/favicon.svg",
        host,
        status=200,
        headers=ROOT_FILE_HEADERS,
        media_type="image/svg+xml",
    )
    expect(
        port,
        "/theme-init.js",
        host,
        status=200,
        headers=ROOT_FILE_HEADERS,
        media_type="text/javascript; charset=utf-8",
    )
    for extension, name in one_asset_per_type().items():
        expect(
            port,
            f"/assets/{name}",
            host,
            status=200,
            headers=ASSET_HEADERS,
            media_type=ASSET_TYPES[extension],
        )
    expect(port, "/index.html", host, status=404, headers=API_HEADERS)
    expect(port, "/assets/missing.js", host, status=404, headers=API_HEADERS)
    expect(port, "/health", host, status=200, headers=API_HEADERS)
    # No database answers: the readiness probe says so, with the API's headers.
    expect(port, "/ready", host, status=503, headers=API_HEADERS)
    expect(port, "/api/v1/auth/providers", host, status=200, headers=API_HEADERS)
    expect(port, "/api/v1/me", host, status=401, headers=API_HEADERS)
    status = request(port, "/", "elsewhere.example")[0]
    check(status == 400, f"a Host outside the allow-list: status {status}")
    print("ok: a Host outside the allow-list is refused")
    # A request uvicorn cannot parse, holding a value no log line may carry.
    with socket.create_connection(("127.0.0.1", port), timeout=10) as raw:
        raw.sendall(f"GET /?{PLANTED} HTTP/1.1\r\nHost: {host}\r\n{PLANTED}\r\n\r\n".encode())
        raw.recv(1024)
    print("ok: sent a malformed request")


def check_public() -> None:
    port, host = 8080, PUBLIC_HOST
    wait_until_serving(port, host)
    asset = one_asset_per_type()[".js"]
    for path in (
        "/",
        "/favicon.svg",
        "/theme-init.js",
        f"/assets/{asset}",
        "/api/v1/auth/providers",
        "/api/v1/me",
    ):
        got = expect(port, path, host, status=404, headers=API_HEADERS)
        check("set-cookie" not in got, f"{path}: a cookie")
    expect(port, "/health", host, status=200, headers=API_HEADERS)


def check_sidecar() -> None:
    port = 8000
    wait_until_serving(port, EDITOR_HOST)
    check(listeners() == {("127.0.0.1", port)}, f"listening on {sorted(listeners())}")
    print("ok: listening on 127.0.0.1:8000 alone")


CHECKS = {"editor": check_editor, "public": check_public, "sidecar": check_sidecar}

if __name__ == "__main__":
    try:
        CHECKS[sys.argv[1]]()
    except CheckError as error:
        print(f"FAILED: {error}")
        sys.exit(1)
    print(json.dumps({"check": sys.argv[1], "result": "passed"}))
