"""Runner for the mock OIDC provider (ADR-018, STY-106 S4, D5; STY-124 D3).

On a developer's machine it serves the E2E suites' mock on loopback alone. In hosted
`dev` it serves the hosted mock, whose sign-in page is on `ROADMAPS_EDITOR_ORIGIN`
(`tools.dev_ingress`), on the instance's interfaces, where Cloud Run's startup probe
connects; Cloud Run sends no request there, and the app and the ingress reach it on
loopback, its issuer's host (DEF-048).
"""

import argparse
import os
from collections.abc import Mapping, Sequence
from typing import Final

import uvicorn

from roadmaps_api.logs import log_config
from roadmaps_api.settings import (
    EDITOR_ORIGIN,
    ENV,
    Environment,
    SettingsError,
    mock_refusals,
    parse_origin,
    refuse,
)
from tools.mock_oidc.app import create_mock_oidc_app

LOOPBACK_HOST: Final = "127.0.0.1"
# Hosted `dev`: every interface of the instance, where Cloud Run's startup probe connects.
INSTANCE_HOST: Final = "0.0.0.0"  # noqa: S104
DEFAULT_OIDC_PORT: Final = 8001


def validate_mock_environment(environ: Mapping[str, str]) -> None:
    """Refuses to run where `admits_mock` does not hold, naming each refused setting."""
    invalid = mock_refusals(environ)
    if invalid:
        refuse(invalid)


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


def main(
    argv: Sequence[str] | None = None,
    environ: Mapping[str, str] | None = None,
) -> int:
    env = os.environ if environ is None else environ
    try:
        validate_mock_environment(env)
        editor_origin = hosted_editor_origin(env)
    except SettingsError:
        return 1
    parser = argparse.ArgumentParser(prog="mock_oidc")
    parser.add_argument("--port", type=int, default=DEFAULT_OIDC_PORT)
    args = parser.parse_args(argv)
    hosted = editor_origin is not None
    app = create_mock_oidc_app(
        base_url=f"http://{LOOPBACK_HOST}:{args.port}",
        hosted=hosted,
        editor_origin=editor_origin,
    )
    # JSON lines without a message, and no access line: a sign-in's query string is not
    # one to write (ADR-018 _Records and retention_).
    uvicorn.run(
        app,
        host=INSTANCE_HOST if hosted else LOOPBACK_HOST,
        port=args.port,
        log_config=log_config(),
        access_log=False,
        server_header=False,
    )
    return 0
