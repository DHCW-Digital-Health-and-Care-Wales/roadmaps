"""Runs hosted `dev`'s ingress under uvicorn: `python -m tools.dev_ingress` (STY-124 D2).

It reads the API's own settings, as the app beside it does, for the API's auth cookies'
names, and runs only in hosted `dev` (`ROADMAPS_ENV=dev` on Cloud Run), on `0.0.0.0` and
Cloud Run's `PORT`, else 8080. It writes no access line: a request's query string is not
one to write (ADR-018 _Records and retention_).
"""

import argparse
import logging.config
import os
from collections.abc import Mapping, Sequence
from typing import Final

import uvicorn

from roadmaps_api.logs import log_config
from roadmaps_api.settings import ENV, EditorSettings, SettingsError, load_settings, refuse
from tools.dev_ingress.app import CookieAllowList, create_ingress_app

# Cloud Run's ingress port: every interface of the instance, as its own container's.
INGRESS_HOST: Final = "0.0.0.0"  # noqa: S104
DEFAULT_PORT: Final = "8080"


def hosted_dev_settings(environ: Mapping[str, str]) -> EditorSettings:
    """The app's settings, refused unless they are hosted `dev`'s editor ones."""
    settings = load_settings(environ)
    if not (isinstance(settings, EditorSettings) and settings.is_hosted_dev):
        refuse([ENV])
    return settings


def hosted_dev_cookies(environ: Mapping[str, str]) -> CookieAllowList:
    """The API's own auth cookies under hosted `dev`'s settings."""
    return CookieAllowList.from_settings(hosted_dev_settings(environ))


def main(argv: Sequence[str] | None = None, environ: Mapping[str, str] | None = None) -> int:
    logging.config.dictConfig(log_config())
    env = os.environ if environ is None else environ
    parser = argparse.ArgumentParser(prog="python -m tools.dev_ingress")
    parser.add_argument("--port", type=int, default=int(env.get("PORT", DEFAULT_PORT)))
    args = parser.parse_args(argv)
    try:
        settings = hosted_dev_settings(env)
    except SettingsError:
        # The settings' names are logged.
        return 1
    uvicorn.run(
        create_ingress_app(cookies=CookieAllowList.from_settings(settings)),
        host=INGRESS_HOST,
        port=args.port,
        http="h11",
        ws="none",
        log_config=log_config(settings),
        access_log=False,
        proxy_headers=False,
        server_header=False,
    )
    return 0
