"""What hosted `dev`'s sidecars share: their port and the editor's origin (STY-124, STY-163).

Kept apart from `tools.mock_oidc`, so `tools.dev_start --seed-only`, the public service's
sidecar, never imports the mock (STY-163 D2).
"""

from collections.abc import Mapping
from typing import Final

from roadmaps_api.settings import EDITOR_ORIGIN, ENV, Environment, parse_origin, refuse

# The sidecar beside the app: `dev-oidc`'s mock or `dev-seed`'s `/health`, reached at
# `127.0.0.1:8001`, where its startup probe reads `/health`.
SIDECAR_PORT: Final = 8001


def hosted_editor_origin(environ: Mapping[str, str]) -> str | None:
    """Hosted `dev`'s HTTPS editor origin, the hosted mock's sign-in page's; `None` locally.

    Refuses, naming `ROADMAPS_EDITOR_ORIGIN`, a missing or non-HTTPS one in `dev`.
    """
    if environ.get(ENV) != Environment.DEV:
        return None
    origin = parse_origin(environ.get(EDITOR_ORIGIN, "").strip())
    if origin is None or origin.scheme != "https":
        refuse([EDITOR_ORIGIN])
    return origin.canonical
