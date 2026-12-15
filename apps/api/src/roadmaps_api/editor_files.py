"""The editor's built files, served on the API's own origin in editor mode (ADR-020).

The editor uses hash history (ADR-004), so it needs only its document at `/`, its two
un-hashed root files and the content-hashed files under `/assets`: exact Starlette
routes for the first three and one reviewed `StaticFiles` mount for the last, which
`authz.routing.verify_app_routes` admits and nothing else (ADR-019 _STY-118
amendments_). `/index.html` is not one of them, so it answers `404`.

At startup, `editor_files` parses `index.html` with Python's `html.parser.HTMLParser` to
pin the SHA-256 CSP hash of SvelteKit's single untouched inline boot `<script>` while
failing closed on any `<style>` element, foreign-content/rawtext wrapper, NUL byte,
empty or unclosed `<script>`/`<style>` tag, or additional inline `<script>` (ADR-020
_ADR-022 amendments_, ADR-022).
"""

import base64
import hashlib
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Final, Literal

from starlette.requests import Request
from starlette.responses import FileResponse
from starlette.routing import BaseRoute, Mount, Route
from starlette.staticfiles import StaticFiles

# Each static path, and the file of the built editor it serves.
DOCUMENT_PATH: Final = "/"
ROOT_FILES: Final = {"/favicon.svg": "favicon.svg", "/theme-init.js": "theme-init.js"}
ASSETS_PATH: Final = "/assets"
DOCUMENT_FILE: Final = "index.html"
# Foreign-content roots and legacy rawtext elements where HTMLParser's CDATA rules diverge
# from HTML5 (e.g. `<svg><xmp><style>`). None belong in the editor's static HTML shell.
_FORBIDDEN_ELEMENTS: Final = frozenset(
    {"style", "svg", "math", "xmp", "iframe", "noembed", "noframes", "plaintext"}
)
_UNCLOSED_SCRIPT_MSG: Final = "Editor index.html contains an unclosed <script> tag"


type Endpoint = Callable[[Request], Awaitable[FileResponse]]


@dataclass(frozen=True)
class EditorFiles:
    """The routes serving the editor, its pinned boot-script CSP hash and its header endpoints.

    Endpoints are compared by identity: the one the router matched is in the request's
    scope as `scope["endpoint"]` (`middleware.RequestContext`).
    """

    routes: tuple[BaseRoute, ...]
    document: Endpoint
    root_files: tuple[Endpoint, ...]
    assets: StaticFiles
    boot_script_hash: str | None


def _csp_sha256(script_body: str) -> str:
    digest = base64.b64encode(hashlib.sha256(script_body.encode("utf-8")).digest()).decode("ascii")
    return f"'sha256-{digest}'"


class _DocumentScriptParser(HTMLParser):
    """Collects inline `<script>` bodies from `index.html`, failing closed on policy violations.

    `HTMLParser` enters non-escapable CDATA mode for `<script>` (`CDATA_CONTENT_ELEMENTS`),
    so `handle_data` receives the script's exact raw text without decoding HTML character
    references (`&amp;`, `&lt;`, quotes and newlines stay verbatim, matching browser CSP).
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._in_script: Literal["external", "inline"] | None = None
        self._chunks: list[str] = []
        self.inline_scripts: list[str] = []

    def _reject_forbidden(self, tag: str) -> None:
        if tag in _FORBIDDEN_ELEMENTS:
            msg = f"Editor index.html must not contain a <{tag}> element"
            raise ValueError(msg)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._reject_forbidden(tag)
        if tag != "script":
            return
        src = next((value for name, value in attrs if name == "src"), None)
        if src:
            self._in_script = "external"
        else:
            self._in_script = "inline"
            self._chunks = []

    def handle_startendtag(
        self,
        tag: str,
        attrs: list[tuple[str, str | None]],  # noqa: ARG002 - HTMLParser override signature
    ) -> None:
        self._reject_forbidden(tag)
        if tag == "script":
            # HTML5 `<script>` is not a void element, so `<script/>` is unclosed.
            raise ValueError(_UNCLOSED_SCRIPT_MSG)

    def handle_data(self, data: str) -> None:
        if self._in_script == "inline":
            self._chunks.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "style":
            msg = "Editor index.html contains a stray </style> tag"
            raise ValueError(msg)
        if tag != "script":
            return
        if self._in_script is None:
            msg = "Editor index.html contains a stray </script> tag"
            raise ValueError(msg)
        kind = self._in_script
        self._in_script = None
        if kind == "inline":
            body = "".join(self._chunks)
            self._chunks = []
            if not body.strip():
                msg = "Editor index.html contains an empty inline <script> tag"
                raise ValueError(msg)
            self.inline_scripts.append(body)

    def validate_closed(self) -> None:
        self.close()
        if self._in_script is not None:
            raise ValueError(_UNCLOSED_SCRIPT_MSG)


def extract_boot_script_hash(html: str) -> str | None:
    """Parses `html` and returns the CSP `'sha256-…'` token for its single inline `<script>`.

    Returns `None` when `html` has no inline `<script>` (only external `<script src="…">`
    tags, if any). Raises `ValueError` on NUL bytes, any `<style>` or unsupported
    foreign-content/rawtext element, unclosed or stray `<script>`/`<style>` tags, an
    empty/whitespace-only inline `<script>`, or more than one inline `<script>`.
    """
    if "\x00" in html:
        msg = "Editor index.html must not contain NUL bytes"
        raise ValueError(msg)
    # WHATWG HTML5 §13.2.3.5 normalises CRLF and bare CR to LF before tokenisation.
    normalised = html.replace("\r\n", "\n").replace("\r", "\n")
    parser = _DocumentScriptParser()
    parser.feed(normalised)
    parser.validate_closed()
    if len(parser.inline_scripts) > 1:
        msg = (
            f"Editor index.html contains {len(parser.inline_scripts)} inline <script> tags; "
            "at most 1 is allowed"
        )
        raise ValueError(msg)
    if not parser.inline_scripts:
        return None
    return _csp_sha256(parser.inline_scripts[0])


def _file_endpoint(path: Path) -> Endpoint:
    async def serve(_request: Request) -> FileResponse:
        return FileResponse(path)

    return serve


def editor_files(static_dir: Path) -> EditorFiles:
    """The editor's routes over `static_dir`, a built editor holding `index.html`."""
    document_path = static_dir / DOCUMENT_FILE
    script_hash = extract_boot_script_hash(document_path.read_text(encoding="utf-8"))
    document = _file_endpoint(document_path)
    root_files = {path: _file_endpoint(static_dir / name) for path, name in ROOT_FILES.items()}
    # No index page, no symlink followed out of the directory, and no package's files.
    assets = StaticFiles(directory=static_dir / "assets", html=False, follow_symlink=False)
    # GET alone: Starlette adds HEAD to a route that takes GET.
    routes: list[BaseRoute] = [Route(DOCUMENT_PATH, document, methods=["GET"])]
    routes.extend(Route(path, endpoint, methods=["GET"]) for path, endpoint in root_files.items())
    routes.append(Mount(ASSETS_PATH, assets))
    return EditorFiles(
        routes=tuple(routes),
        document=document,
        root_files=tuple(root_files.values()),
        assets=assets,
        boot_script_hash=script_hash,
    )
