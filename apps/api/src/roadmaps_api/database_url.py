"""Which database URL a process may connect to, by how it reaches its database (STY-254)."""

import re
from collections.abc import Mapping
from enum import StrEnum
from typing import Final
from urllib.parse import parse_qsl

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

from roadmaps_api.url_parts import has_space_or_control, is_loopback_host, literal_ip

# libpq's variables that give a connection another address than its URL's host: refused
# wherever the mode holds the database to its URL's (`load_database_url`, STY-124 S1,
# STY-254 S2).
LIBPQ_ADDRESS_OVERRIDES: Final = ("PGHOSTADDR", "PGSERVICE")

DATABASE_URL_SCHEME: Final = "postgresql+psycopg://"
# Where the instance's own certificate authority is mounted, and the two queries, in any
# order, a Cloud SQL IAM URL may have (STY-254 S2). The one path, since the image also
# holds the public authorities, and `verify-ca` takes any certificate its file vouches for.
CLOUD_SQL_CA_FILE: Final = "/run/cloud-sql/server-ca.pem"
CLOUD_SQL_QUERIES: Final = tuple(
    [("sslmode", mode), ("sslrootcert", CLOUD_SQL_CA_FILE)] for mode in ("verify-ca", "verify-full")
)
# A DNS name's last label starts with a letter; an address's shorthand (`127.1`) does not.
_NAMED_HOST = re.compile(r"(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*")
# Never a connection string, which libpq can expand a database's name from.
_DATABASE_NAME = re.compile(r"[A-Za-z0-9_-]+")


class DatabaseMode(StrEnum):
    """How a process reaches its database, and so which URLs it takes (STY-254 S1, S2).

    Derived from the Cloud Run markers and `ROADMAPS_ENV`, never set
    (`settings.database_mode`).
    """

    # Off Cloud Run: the URL's own login and password.
    PASSWORD = "password"  # noqa: S105 - a mode's name
    # Hosted `dev`: the sidecar on loopback, by the URL's own password.
    LOOPBACK = "loopback"
    # Hosted anywhere else: Cloud SQL over verified TLS, by a metadata server token.
    CLOUD_SQL_IAM = "cloud_sql_iam"


def load_database_url(
    environ: Mapping[str, str], name: str, mode: DatabaseMode, *, invalid: list[str]
) -> str:
    """The database URL `environ` gives as `name`, adding to `invalid` what `mode` refuses."""
    url = environ.get(name, "").strip()
    if not admits_database_url(url, mode):
        invalid.append(name)
    if mode is not DatabaseMode.PASSWORD:
        invalid.extend(libpq_address_overrides(environ))
    return url


def is_database_url(url: str) -> bool:
    """A psycopg URL an engine can be built from, connecting to nothing.

    SQLAlchemy and its dialect refuse others (a query's port that is not a number, say)
    with an exception that quotes the URL's text.
    """
    if not url.startswith(DATABASE_URL_SCHEME):
        return False
    try:
        create_engine(url).dispose()
    except ArgumentError, ValueError:
        return False
    return True


def libpq_address_overrides(environ: Mapping[str, str]) -> list[str]:
    """The libpq variables present that could take a connection off its URL's host."""
    return [name for name in LIBPQ_ADDRESS_OVERRIDES if name in environ]


def database_loopback_ip(url: str) -> str | None:
    """The literal loopback IP a query-free psycopg URL names as its host, else `None`.

    No query is allowed, since libpq could take another host, `hostaddr` or service from
    one.
    """
    if not is_database_url(url):
        return None
    parsed = make_url(url)
    if parsed.query or parsed.host is None:
        return None
    # SQLAlchemy has taken an address's brackets off: one left makes the host a name.
    ip = literal_ip(parsed.host)
    return parsed.host if ip is not None and ip.is_loopback else None


def admits_database_url(url: str, mode: DatabaseMode) -> bool:
    """Whether a process in `mode` may connect to `url`."""
    match mode:
        case DatabaseMode.PASSWORD:
            return is_database_url(url)
        case DatabaseMode.LOOPBACK:
            return database_loopback_ip(url) is not None
        case DatabaseMode.CLOUD_SQL_IAM:
            return _is_cloud_sql_iam_url(url)


def _is_cloud_sql_iam_url(url: str) -> bool:
    """Whether a token may be sent to `url`: one remote host, its certificate verified.

    It names its login and database, holds no password, and its query is one of
    `CLOUD_SQL_QUERIES`, so nothing in it takes the connection elsewhere or weakens its TLS.
    """
    if not is_database_url(url):
        return False
    parsed = make_url(url)
    # As written: SQLAlchemy's own reading leaves out a parameter with an empty value.
    query = sorted(parse_qsl(url.partition("?")[2], keep_blank_values=True))
    return (
        parsed.host is not None
        and _is_remote_host(parsed.host)
        and bool(parsed.username)
        # libpq would read the URL's parameters only as far as a NUL.
        and not has_space_or_control(parsed.username)
        and _DATABASE_NAME.fullmatch(parsed.database or "") is not None
        and parsed.password is None
        and query in CLOUD_SQL_QUERIES
    )


def _is_remote_host(host: str) -> bool:
    """One address or DNS name off this machine, never a socket's path or a list of hosts."""
    ip = literal_ip(host)
    if ip is None:
        return _NAMED_HOST.fullmatch(host) is not None and not is_loopback_host(host)
    return not (ip.is_loopback or ip.is_unspecified)
