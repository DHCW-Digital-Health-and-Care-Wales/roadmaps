"""Access tokens from the metadata server Google Cloud gives each service and job.

The server is a fixed link-local address, reached directly whatever proxy the environment
names, and answers for the service account the process runs as (ADR-017 _STY-120
amendments_). It caches each token until shortly before it expires, so nothing here does.
"""

import json
import re
import urllib.error
import urllib.request
from http.client import HTTPException
from typing import Final
from urllib.parse import urlencode

TOKEN_URL: Final = (
    "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token"  # noqa: S105 - an address
)
TIMEOUT_SECONDS: Final = 2
# Printable ASCII with no space, as a bearer token is.
_TOKEN = re.compile(r"[!-~]+")


class MetadataTokenError(Exception):
    """The metadata server gave no token; its text never holds what the server sent."""


def access_token(scope: str) -> str:
    """A short-lived OAuth2 access token that carries `scope`.

    A server that does not narrow a token to the scope asked for answers with the
    account's default one, which carries it too.
    """
    request = urllib.request.Request(  # noqa: S310 - the fixed address above
        f"{TOKEN_URL}?{urlencode({'scopes': scope})}", headers={"Metadata-Flavor": "Google"}
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except (OSError, HTTPException) as error:
        if isinstance(error, urllib.error.HTTPError):
            error.close()
        msg = "The metadata server did not answer with a token."
        raise MetadataTokenError(msg) from error
    except ValueError:
        # The JSON error holds the answer, and so perhaps a token.
        answer = None
    token = answer.get("access_token") if isinstance(answer, dict) else None
    # The driver would raise an error of its own on a character it cannot send.
    if not isinstance(token, str) or _TOKEN.fullmatch(token) is None:
        msg = "The metadata server's answer holds no token."
        raise MetadataTokenError(msg)
    return token
