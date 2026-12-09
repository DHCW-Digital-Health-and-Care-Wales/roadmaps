"""Runs hosted `dev`'s ingress under uvicorn: `python -m tools.dev_ingress` (STY-124 D2).

It reads the API's own settings, as the app beside it does, for its serving mode and, in
front of the editor's app, the API's auth cookies' names (`IngressRules`, STY-163). It
runs only in hosted `dev` (`ROADMAPS_ENV=dev` on Cloud Run), refusing any settings the app
would, on `0.0.0.0` and Cloud Run's `PORT`, else 8080. It writes no access line: a
request's query string is not one to write (ADR-018 _Records and retention_).
"""

import logging.config
import os
from collections.abc import Mapping
from typing import Final

import uvicorn

from roadmaps_api.logs import log_config
from roadmaps_api.settings import (
    ENV,
    EditorSettings,
    PublicSettings,
    SettingsError,
    load_settings,
    refuse,
)
from tools.dev_ingress.app import IngressRules, create_ingress_app

# Cloud Run's ingress port: every interface of the instance, as its own container's.
INGRESS_HOST: Final = "0.0.0.0"  # noqa: S104
PORT: Final = "PORT"
DEFAULT_PORT: Final = "8080"
HIGHEST_PORT: Final = 65535


def hosted_dev_settings(environ: Mapping[str, str]) -> EditorSettings | PublicSettings:
    """The app's settings, in either serving mode, refused unless they are hosted `dev`'s."""
    settings = load_settings(environ)
    if not settings.is_hosted_dev:
        refuse([ENV])
    return settings


def port(environ: Mapping[str, str]) -> int:
    """Cloud Run's `PORT`, else 8080, or refused by name."""
    raw = environ.get(PORT, DEFAULT_PORT)
    if not (raw.isascii() and raw.isdigit()) or not 0 < int(raw) <= HIGHEST_PORT:
        refuse([PORT])
    return int(raw)


def main(environ: Mapping[str, str] | None = None) -> int:
    logging.config.dictConfig(log_config())
    # httpx2's line for each request it sends would hold only a time and a logger here.
    logging.getLogger("httpx2").setLevel(logging.WARNING)
    env = os.environ if environ is None else environ
    try:
        settings = hosted_dev_settings(env)
        listen_on = port(env)
    except SettingsError:
        # The settings' names are logged.
        return 1
    uvicorn.run(
        create_ingress_app(rules=IngressRules.from_settings(settings)),
        host=INGRESS_HOST,
        port=listen_on,
        http="h11",
        ws="none",
        log_config=log_config(settings),
        access_log=False,
        proxy_headers=False,
        server_header=False,
    )
    return 0
