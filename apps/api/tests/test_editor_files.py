"""The editor's built files on the API's origin, and the header tier each answer gets.

In editor mode with a static directory, the API serves `/`, `/favicon.svg`,
`/theme-init.js` and the content-hashed `/assets/*` files (ADR-019 and ADR-020
_STY-118 amendments_). Each response's headers are chosen by the endpoint that
answered, on a `200` or `304` alone; everything else gets the API's own.
"""

import base64
import hashlib
import json
import os
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from httpx2 import Response

from roadmaps_api import app as app_module
from roadmaps_api.app import create_app, factory
from roadmaps_api.editor_files import extract_boot_script_hash
from roadmaps_api.middleware import document_headers
from roadmaps_api.settings import Environment
from tests.support import (
    PLANTED,
    RESPONSE_HEADERS,
    SERVER_ENVIRONMENT,
    Lines,
    make_settings,
    write_editor_files,
)

# ADR-020 _STY-118 amendments_: the strict document headers `/` carries (D6, D8, D9).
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
ASSET_HEADERS = {
    "cache-control": "public, max-age=31536000, immutable",
    "content-security-policy": "default-src 'none'",
}
ROOT_FILE_HEADERS = {
    "cache-control": "public, no-cache",
    "content-security-policy": "default-src 'none'",
}
# Every response's, whatever answered it.
SHARED_HEADERS = {
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000",
}
DOCUMENT_ONLY = ("content-security-policy-report-only", "cross-origin-opener-policy")


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    directory = write_editor_files(tmp_path / "editor")
    # A link out of `assets/`, which the mount never follows.
    (directory / "assets" / "outside.html").symlink_to(directory / "index.html")
    return directory


@pytest.fixture
def editor(static_dir: Path) -> Iterator[TestClient]:
    with TestClient(create_app(make_settings(), static_dir=static_dir)) as client:
        yield client


def assert_headers(response: Response, expected: dict[str, str]) -> None:
    for name, value in {**SHARED_HEADERS, **expected}.items():
        assert response.headers.get(name) == value, name
    assert not [name for name in response.headers if name.startswith("access-control-")]


SERVED = {
    "the document": ("/", "text/html; charset=utf-8", DOCUMENT_HEADERS),
    "the favicon": ("/favicon.svg", "image/svg+xml", ROOT_FILE_HEADERS),
    "the theme script": ("/theme-init.js", "text/javascript; charset=utf-8", ROOT_FILE_HEADERS),
    "a hashed script": ("/assets/index-abc123.js", "text/javascript; charset=utf-8", ASSET_HEADERS),
    "a hashed stylesheet": ("/assets/index-abc123.css", "text/css; charset=utf-8", ASSET_HEADERS),
}


@pytest.mark.parametrize(("path", "media_type", "headers"), SERVED.values(), ids=SERVED)
@pytest.mark.parametrize("method", ["GET", "HEAD"])
def test_each_editor_file_is_served_with_its_tier_s_headers(
    editor: TestClient, method: str, path: str, media_type: str, headers: dict[str, str]
) -> None:
    response = editor.request(method, path)

    assert response.status_code == 200
    assert response.headers["content-type"] == media_type
    assert_headers(response, headers)
    if headers is not DOCUMENT_HEADERS:
        assert not [name for name in DOCUMENT_ONLY if name in response.headers]


def test_an_unchanged_asset_answers_304_with_the_asset_tier(editor: TestClient) -> None:
    first = editor.get("/assets/index-abc123.js")

    again = editor.get("/assets/index-abc123.js", headers={"If-None-Match": first.headers["etag"]})

    assert again.status_code == 304
    assert_headers(again, ASSET_HEADERS)


# Anything but a 200 or 304 from a static endpoint gets the API's own headers: a miss, a
# method the route does not take, a range, and every API route (D8).
FALLBACKS: dict[str, Callable[[TestClient], Response]] = {
    "/index.html, which only / serves": lambda c: c.get("/index.html"),
    "a missing asset": lambda c: c.get("/assets/missing.js"),
    "the assets directory itself": lambda c: c.get("/assets/"),
    # Encoded, so the client sends the dots as they are rather than resolving them.
    "a path out of the assets directory": lambda c: c.get("/assets/%2e%2e/index.html"),
    "a symlink out of the assets directory": lambda c: c.get("/assets/outside.html"),
    "a POST to the document": lambda c: c.post("/"),
    "a range of an asset": lambda c: c.get(
        "/assets/index-abc123.js", headers={"Range": "bytes=0-3"}
    ),
    "an API route": lambda c: c.get("/api/v1/auth/providers"),
    "a probe": lambda c: c.get("/health"),
    "an unknown API path": lambda c: c.get("/api/v1/nothing"),
    "a refused Host": lambda c: c.get("/", headers={"Host": "elsewhere.example"}),
}


@pytest.mark.parametrize("send", FALLBACKS.values(), ids=FALLBACKS)
def test_every_other_answer_gets_the_api_s_own_headers(
    editor: TestClient, send: Callable[[TestClient], Response]
) -> None:
    response = send(editor)

    assert_headers(response, RESPONSE_HEADERS)
    assert not [name for name in DOCUMENT_ONLY if name in response.headers]


def test_the_document_s_body_is_the_built_index(editor: TestClient, static_dir: Path) -> None:
    assert editor.get("/").text == (static_dir / "index.html").read_text()


def test_without_a_static_directory_no_editor_file_is_served() -> None:
    with TestClient(create_app(make_settings())) as client:
        for path in ("/", "/favicon.svg", "/theme-init.js", "/assets/index-abc123.js"):
            response = client.get(path)
            assert response.status_code == 404
            assert_headers(response, RESPONSE_HEADERS)


def test_local_plain_http_loopback_leaves_out_hsts(static_dir: Path) -> None:
    settings = make_settings(
        environment=Environment.LOCAL, hosts=("localhost",), editor_origin="http://localhost:5173"
    )
    with TestClient(
        create_app(settings, static_dir=static_dir), base_url="http://localhost"
    ) as client:
        for path in ("/", "/health"):
            assert "strict-transport-security" not in client.get(path).headers


ACCESS_ROUTES = {
    "the document": ("/", "/"),
    "the favicon": ("/favicon.svg", "/favicon.svg"),
    "the theme script": ("/theme-init.js", "/theme-init.js"),
    "an asset": (f"/assets/{PLANTED}.js", "/assets/{path:path}"),
    "/index.html": ("/index.html", "unmatched"),
}
# Refused before routing: no route answered, whatever the path would have matched.
REFUSED_HOST = {"Host": "elsewhere.example"}


@pytest.mark.parametrize("path", ["/", "/favicon.svg", "/assets/index-abc123.js"])
def test_a_request_refused_before_routing_is_unmatched(
    editor: TestClient, lines: Lines, path: str
) -> None:
    assert editor.get(path, headers=REFUSED_HOST).status_code == 400

    [access] = [line for line in lines.read() if line.get("message") == "request"]
    assert access["route"] == "unmatched"


@pytest.mark.parametrize(("path", "route"), ACCESS_ROUTES.values(), ids=ACCESS_ROUTES)
def test_the_access_line_names_each_editor_file_by_its_template(
    editor: TestClient, lines: Lines, path: str, route: str
) -> None:
    editor.get(path)

    [access] = [line for line in lines.read() if line.get("message") == "request"]
    assert access["route"] == route


@pytest.fixture
def image_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The image's fixed editor directory, here a test's own."""
    directory = tmp_path / "image-editor"
    monkeypatch.setattr(app_module, "EDITOR_STATIC_DIR", directory)
    return directory


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_the_factory_serves_the_image_s_editor_files(image_dir: Path) -> None:
    write_editor_files(image_dir)

    with TestClient(factory(), base_url="https://localhost") as client:
        assert client.get("/").status_code == 200


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_the_factory_serves_no_editor_files_where_the_image_has_none(image_dir: Path) -> None:
    assert not image_dir.exists()

    with TestClient(factory(), base_url="https://localhost") as client:
        assert client.get("/").status_code == 404


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_the_factory_refuses_to_start_on_cloud_run_without_the_editor_s_files(
    image_dir: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    (image_dir / "assets").mkdir(parents=True)
    monkeypatch.setenv("K_SERVICE", "roadmaps-editor")

    with pytest.raises(SystemExit) as exited:
        factory()

    assert exited.value.code == 1
    assert '"message": "app.no_editor_files"' in capsys.readouterr().out


@pytest.mark.usefixtures("json_logging")
def test_the_factory_serves_no_editor_files_in_public_mode(
    image_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    write_editor_files(image_dir)
    # Public mode refuses any `ROADMAPS_` setting it does not read, a test run's included.
    for name in [name for name in os.environ if name.startswith("ROADMAPS_")]:
        monkeypatch.delenv(name)
    monkeypatch.setenv("K_SERVICE", "roadmaps-public")
    monkeypatch.setenv("ROADMAPS_SERVE_MODE", "public")
    monkeypatch.setenv("ROADMAPS_DATABASE_URL", SERVER_ENVIRONMENT["ROADMAPS_DATABASE_URL"])
    monkeypatch.setenv("ROADMAPS_ALLOWED_HOSTS", "localhost")

    with TestClient(factory(), base_url="https://localhost") as client:
        assert client.get("/").status_code == 404
        assert client.get("/health").status_code == 200


# Precomputed independent SHA-256 of `boot()` so a shared helper bug cannot mask itself.
BOOT_CALL_SHA256 = "'sha256-MeZS89WlF0u+o0hCvHTBt4q1WHU+U+sJKgbdRUc36mY='"

ZERO_INLINE_SCRIPT_DOCUMENTS = {
    "no scripts": '<!doctype html><html lang="en"><head><meta charset="utf-8" /></head></html>',
    "external scripts only": (
        '<!doctype html><script src="/theme-init.js"></script>'
        '<script type="module" src="/assets/index-abc123.js"></script>'
    ),
    "external script with ignored body": '<script src="/theme-init.js">ignored()</script>',
    "commented out script and style": (
        "<!doctype html><!-- <script>alert(1)</script><style>body{}</style> -->"
    ),
    "script markup inside RCDATA title": "<title><script>notJs()</script></title>",
}


@pytest.mark.parametrize(
    "html", ZERO_INLINE_SCRIPT_DOCUMENTS.values(), ids=ZERO_INLINE_SCRIPT_DOCUMENTS
)
def test_extract_boot_script_hash_returns_none_when_no_inline_script_exists(html: str) -> None:
    assert extract_boot_script_hash(html) is None


def test_extract_boot_script_hash_matches_known_sha256_and_preserves_raw_bytes() -> None:
    assert extract_boot_script_hash("<script>boot()</script>") == BOOT_CALL_SHA256
    # Character references (`&amp;`, `&lt;`), `<`, quotes, newlines and UTF-8 stay verbatim.
    raw_body = (
        "\n"
        "  const check = a < b && c === \"&amp;\" && d === '&lt;cymraeg â&gt;';\n"
        '  import("/assets/start.js").then((kit) => kit.start(check));\n'
    )
    digest = base64.b64encode(hashlib.sha256(raw_body.encode("utf-8")).digest()).decode("ascii")
    html = (
        '<!doctype html><head><script src="/theme-init.js"></script></head>'
        f"<body><div id='root'><SCRIPT>{raw_body.replace('\n', '\r\n')}</SCRIPT ></div></body>"
    )

    assert extract_boot_script_hash(html) == f"'sha256-{digest}'"
    assert extract_boot_script_hash('<script src="">boot()</script>') == BOOT_CALL_SHA256
    assert extract_boot_script_hash("<script src>boot()</script>") == BOOT_CALL_SHA256


FORBIDDEN_DOCUMENTS = {
    "two inline scripts": ("<script>a()</script><script>b()</script>", "at most 1"),
    "style tag": ("<style>body { color: red; }</style>", "<style>"),
    "self-closing style tag": ("<style />", "<style>"),
    "stray closing style tag": ("</style>", "</style>"),
    "foreign svg rawtext hiding style": (
        "<svg><xmp><style>body{color:red}</style></xmp></svg><script>boot()</script>",
        "<svg>",
    ),
    "legacy xmp rawtext element": ("<xmp><script>a()</script></xmp>", "<xmp>"),
    "NUL byte in script": ("<script>boot(); // \x00\n</script>", "NUL"),
    "empty inline script": ("<script> \n\t </script>", "empty inline <script>"),
    "unclosed inline script": ("<script>boot()", "unclosed <script>"),
    "unclosed external script": ('<script src="/theme-init.js">', "unclosed <script>"),
    "self-closing script": ("<script />", "unclosed <script>"),
    "stray closing script tag": ("</script>", "stray </script>"),
}


@pytest.mark.parametrize(("html", "match"), FORBIDDEN_DOCUMENTS.values(), ids=FORBIDDEN_DOCUMENTS)
def test_extract_boot_script_hash_fails_closed(html: str, match: str) -> None:
    with pytest.raises(ValueError, match=match):
        extract_boot_script_hash(html)


def test_document_headers_extends_only_script_src() -> None:
    baseline = {k.lower(): v for k, v in document_headers().items()}
    assert baseline == DOCUMENT_HEADERS

    pinned = {k.lower(): v for k, v in document_headers(BOOT_CALL_SHA256).items()}
    expected = {
        **DOCUMENT_HEADERS,
        "content-security-policy": DOCUMENT_HEADERS["content-security-policy"].replace(
            "script-src 'self'", f"script-src 'self' {BOOT_CALL_SHA256}"
        ),
    }
    assert pinned == expected


@pytest.mark.parametrize("method", ["GET", "HEAD"])
def test_document_with_inline_boot_script_serves_pinned_sha256_csp(
    tmp_path: Path, method: str
) -> None:
    directory = write_editor_files(tmp_path / "editor")
    (directory / "index.html").write_text(
        '<!doctype html><script src="/theme-init.js"></script>'
        '<div id="root"><script>boot()</script></div>',
        encoding="utf-8",
    )
    expected_headers = {
        **DOCUMENT_HEADERS,
        "content-security-policy": DOCUMENT_HEADERS["content-security-policy"].replace(
            "script-src 'self'", f"script-src 'self' {BOOT_CALL_SHA256}"
        ),
    }

    with TestClient(create_app(make_settings(), static_dir=directory)) as client:
        document = client.request(method, "/")
        asset = client.get("/assets/index-abc123.js")
        theme = client.get("/theme-init.js")

    assert document.status_code == 200
    assert_headers(document, expected_headers)
    assert_headers(asset, ASSET_HEADERS)
    assert_headers(theme, ROOT_FILE_HEADERS)


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_the_factory_refuses_to_start_when_index_html_violates_csp_rules(
    image_dir: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_editor_files(image_dir)
    (image_dir / "index.html").write_text("<!doctype html><style>body{}</style>", encoding="utf-8")

    with pytest.raises(SystemExit) as exited:
        factory()

    assert exited.value.code == 1
    [line] = [json.loads(text) for text in capsys.readouterr().out.splitlines()]
    assert (line["message"], line["exception_type"]) == ("app.failed", "builtins.ValueError")
