"""The editor's built files, served on the API's own origin in editor mode (ADR-020).

The editor uses hash history (ADR-004), so it needs only its document at `/`, its two
un-hashed root files and the content-hashed files under `/assets`: exact Starlette
routes for the first three and one reviewed `StaticFiles` mount for the last, which
`authz.routing.verify_app_routes` admits and nothing else (ADR-019 _STY-118
amendments_). `/index.html` is not one of them, so it answers `404`.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from starlette.requests import Request
from starlette.responses import FileResponse
from starlette.routing import BaseRoute, Mount, Route
from starlette.staticfiles import StaticFiles

# Each static path, and the file of the built editor it serves.
DOCUMENT_PATH: Final = "/"
ROOT_FILES: Final = {"/favicon.svg": "favicon.svg", "/theme-init.js": "theme-init.js"}
ASSETS_PATH: Final = "/assets"
DOCUMENT_FILE: Final = "index.html"


type Endpoint = Callable[[Request], Awaitable[FileResponse]]


@dataclass(frozen=True)
class EditorFiles:
    """The routes serving the editor, and the endpoints whose answers get its headers.

    Endpoints are compared by identity: the one the router matched is in the request's
    scope as `scope["endpoint"]` (`middleware.RequestContext`).
    """

    routes: tuple[BaseRoute, ...]
    document: Endpoint
    root_files: tuple[Endpoint, ...]
    assets: StaticFiles


def _file_endpoint(path: Path) -> Endpoint:
    async def serve(_request: Request) -> FileResponse:
        return FileResponse(path)

    return serve


def editor_files(static_dir: Path) -> EditorFiles:
    """The editor's routes over `static_dir`, a built editor holding `index.html`."""
    document = _file_endpoint(static_dir / DOCUMENT_FILE)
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
    )
