"""The API's settings, read from environment variables only and failing closed.

No `.env` file is read, so no file in a checkout can switch an environment to local
(ADR-017 _Operation_). An unset `ROADMAPS_ENV` gets production's rules. Beside the
`ROADMAPS_*` variables, OpenTelemetry's own `OTEL_EXPORTER_OTLP_ENDPOINT` names where
traces go: unset, they go nowhere, in every environment (STY-100 D11). It is the one
OpenTelemetry variable that decides whether spans are exported (`tracing`).
"""

import ipaddress
import logging
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Final, NamedTuple, NoReturn, TypedDict, override
from urllib.parse import parse_qsl, urlsplit
from uuid import UUID

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

from roadmaps_api.environment import CLOUD_RUN_MARKERS, ENV, Environment, is_on_cloud_run

logger = logging.getLogger(__name__)

# What the process serves: `editor` (the editor's files and the session routes) or
# `public` (the public read's host); unset is `editor` (STY-118 D3).
SERVE_MODE: Final = "ROADMAPS_SERVE_MODE"
DATABASE_URL: Final = "ROADMAPS_DATABASE_URL"
ALLOWED_HOSTS: Final = "ROADMAPS_ALLOWED_HOSTS"
EDITOR_ORIGIN: Final = "ROADMAPS_EDITOR_ORIGIN"
# Only the migration tooling reads it (`migration_url`), and, until `EPC-028` item 4
# retires it, the Sheets import (`roadmaps-import-sheets`): an API process that holds it
# refuses to start, in every environment, so no server holds the migration login
# (STY-091 D31).
MIGRATION_DATABASE_URL: Final = "ROADMAPS_MIGRATION_DATABASE_URL"
# Only the retention purge CLIs read it (`purge.runner`): an API process that holds it
# refuses to start, in every environment (STY-106 D15).
PURGE_DATABASE_URL: Final = "ROADMAPS_PURGE_DATABASE_URL"
# Only a platform operator command run off Cloud Run reads it (`platform.config`): an API
# process that holds it refuses to start, in every environment (STY-104 D8).
PLATFORM_DATABASE_URL: Final = "ROADMAPS_PLATFORM_DATABASE_URL"
# Google Workspace OIDC settings: required wherever production's rules hold but hosted
# `dev`, which refuses them, and all-or-nothing optional in local and test (STY-106 D8).
GOOGLE_CLIENT_ID: Final = "ROADMAPS_GOOGLE_CLIENT_ID"
GOOGLE_CLIENT_SECRET: Final = "ROADMAPS_GOOGLE_CLIENT_SECRET"  # noqa: S105 - env var name
GOOGLE_ALLOWED_HD: Final = "ROADMAPS_GOOGLE_ALLOWED_HD"
# Local loopback mock OIDC provider URL: admitted only where `admits_mock` holds, a
# developer's machine or hosted `dev` (ADR-018, STY-106 S4, D5, D8; STY-124 D3).
LOCAL_MOCK_OIDC_URL: Final = "ROADMAPS_LOCAL_MOCK_OIDC_URL"
# Every sign-in client setting's prefix: hosted `dev` refuses any of them, so a real
# provider's client never reaches it, today's Google settings or a later Entra one's
# (ADR-018 _EPC-023 amendments_).
SIGN_IN_CLIENT_PREFIXES: Final = ("ROADMAPS_GOOGLE_", "ROADMAPS_ENTRA_")
# libpq's variables that give a connection another address than its URL's host: refused
# wherever the mode holds the database to its URL's (`load_database_url`, STY-124 S1,
# STY-254 S2).
LIBPQ_ADDRESS_OVERRIDES: Final = ("PGHOSTADDR", "PGSERVICE")
# The base URL of an OTLP/HTTP receiver, Jaeger's locally (`pnpm api:dev`).
OTLP_ENDPOINT: Final = "OTEL_EXPORTER_OTLP_ENDPOINT"
# The service its traces are filed under: `roadmaps-api-<slot>` in a worktree.
SERVICE_NAME: Final = "ROADMAPS_SERVICE_NAME"
DEFAULT_SERVICE_NAME: Final = "roadmaps-api"
_SERVICE_NAME_FORM = re.compile(r"[a-z0-9-]{1,63}")
DOMAIN_FORM = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)
_DEFAULT_PORTS: Final = {"http": 80, "https": 443}
_ASCII_SPACE: Final = 0x20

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
# The same for an origin, where one label is enough (`localhost`).
_ORIGIN_HOST = re.compile(r"(?:[a-z0-9-]+\.)*[a-z][a-z0-9-]*")
# Never a connection string, which libpq can expand a database's name from.
_DATABASE_NAME = re.compile(r"[A-Za-z0-9_-]+")
# ADR-020's request body limit, one value for every route.
MAX_BODY_BYTES: Final = 1024 * 1024


class ServeMode(StrEnum):
    EDITOR = "editor"
    PUBLIC = "public"


class DatabaseMode(StrEnum):
    """How a process reaches its database, and so which URLs it takes (STY-254 S1, S2).

    Derived from the Cloud Run markers and `ROADMAPS_ENV`, never set (`database_mode`).
    """

    # Off Cloud Run: the URL's own login and password.
    PASSWORD = "password"  # noqa: S105 - a mode's name
    # Hosted `dev`: the sidecar on loopback, by the URL's own password.
    LOOPBACK = "loopback"
    # Hosted anywhere else: Cloud SQL over verified TLS, by a metadata server token.
    CLOUD_SQL_IAM = "cloud_sql_iam"


class ParsedOrigin(NamedTuple):
    """Canonicalised bare origin (`scheme://host[:port]`) split for policy checks."""

    scheme: str
    host: str
    canonical: str
    effective_port: int


def is_local_machine(environment: Environment, *, on_cloud_run: bool) -> bool:
    """Whether the API runs on a developer's own machine (local mode and off Cloud Run)."""
    return environment is Environment.LOCAL and not on_cloud_run


def admits_mock(environment: Environment, *, on_cloud_run: bool) -> bool:
    """Whether the loopback mock provider, the seeder and the bootstrap tool may run.

    Only on a developer's machine (`local` or `test`, off Cloud Run) or in hosted `dev`
    (`dev` on Cloud Run), the one rule each of them asks (STY-124 D3, ADR-018 _EPC-023
    amendments_).
    """
    if on_cloud_run:
        return environment is Environment.DEV
    return environment in {Environment.LOCAL, Environment.TEST}


def mock_refusals(environ: Mapping[str, str]) -> list[str]:
    """The settings to name when `admits_mock` refuses `environ`, none when it admits it.

    For the mock, the seeder and the bootstrap tool, which read no other setting of the
    API's: `ROADMAPS_ENV` when it is not one they run in, and each Cloud Run marker when
    it is `local` or `test` there.
    """
    markers = [marker for marker in CLOUD_RUN_MARKERS if marker in environ]
    try:
        environment = Environment(environ.get(ENV, ""))
    except ValueError:
        return [ENV, *markers]
    if admits_mock(environment, on_cloud_run=bool(markers)):
        return []
    if environment in {Environment.LOCAL, Environment.TEST}:
        return markers
    return [ENV, *markers]


def takes_production_rules(environment: Environment, *, on_cloud_run: bool) -> bool:
    """Whether production's rules hold: everywhere but `local` or `test` off Cloud Run."""
    return on_cloud_run or environment in {Environment.PRODUCTION, Environment.DEV}


def is_hosted_dev(environment: Environment, *, on_cloud_run: bool) -> bool:
    """Hosted `dev`: production's rules, with the loopback mock as its only provider."""
    return environment is Environment.DEV and on_cloud_run


def database_mode(environment: Environment, *, on_cloud_run: bool) -> DatabaseMode:
    """How a process in this environment reaches its database."""
    if not on_cloud_run:
        return DatabaseMode.PASSWORD
    if is_hosted_dev(environment, on_cloud_run=on_cloud_run):
        return DatabaseMode.LOOPBACK
    return DatabaseMode.CLOUD_SQL_IAM


@dataclass(frozen=True, kw_only=True)
class Settings:
    """What every serving mode shares; a process holds `EditorSettings` or `PublicSettings`."""

    environment: Environment
    # Out of the repr, so it never reaches an error's text.
    database_url: str = field(repr=False)
    # Host names without a port, never a wildcard.
    allowed_hosts: tuple[str, ...]
    max_body_bytes: int = MAX_BODY_BYTES
    # Whether log lines carry an exception's and a third party's message: only a
    # developer's own machine, never test, production or Cloud Run (ADR-018).
    writes_messages: bool = False
    # Where traces are exported, if anywhere; out of the repr, since a URL can hold a
    # credential.
    otlp_endpoint: str | None = field(default=None, repr=False)
    service_name: str = DEFAULT_SERVICE_NAME
    on_cloud_run: bool = False

    @property
    def _is_local_machine(self) -> bool:
        return is_local_machine(self.environment, on_cloud_run=self.on_cloud_run)

    @property
    def admits_mock(self) -> bool:
        """Whether the loopback mock provider may run beside this API (`admits_mock`)."""
        return admits_mock(self.environment, on_cloud_run=self.on_cloud_run)

    @property
    def takes_production_rules(self) -> bool:
        """Whether production's rules hold (`takes_production_rules`)."""
        return takes_production_rules(self.environment, on_cloud_run=self.on_cloud_run)

    @property
    def is_hosted_dev(self) -> bool:
        """Whether this is hosted `dev` (`is_hosted_dev`)."""
        return is_hosted_dev(self.environment, on_cloud_run=self.on_cloud_run)

    @property
    def database_mode(self) -> DatabaseMode:
        """How the API reaches its database (`database_mode`)."""
        return database_mode(self.environment, on_cloud_run=self.on_cloud_run)

    @property
    def sends_hsts(self) -> bool:
        """Whether every response carries `Strict-Transport-Security` (ADR-020 _STY-118_).

        Public mode has no origin of its own to read the scheme from, so only a
        developer's own machine, served over plain HTTP, leaves it out.
        """
        return not self._is_local_machine


@dataclass(frozen=True, kw_only=True)
class PublicSettings(Settings):
    """The public read's host: no editor origin, session or sign-in setting (STY-118 D3)."""


@dataclass(frozen=True, kw_only=True)
class EditorSettings(Settings):
    """The editor's host: its files, the session routes and the sign-in providers."""

    # Canonical `scheme://host[:port]` origin of the editor, for same-origin checks (ADR-020).
    editor_origin: str
    # Google Workspace OIDC configuration (D8).
    google_client_id: str | None = None
    google_client_secret: str | None = field(default=None, repr=False)
    google_allowed_hd: tuple[str, ...] = ()
    # The loopback mock OIDC provider's base URL (D5): only where `admits_mock` holds, and
    # always in hosted `dev`.
    local_mock_oidc_url: str | None = None
    _editor_origin_port: int = field(init=False, repr=False, compare=False)
    _editor_origin_is_http_loopback: bool = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        parsed = parse_origin(self.editor_origin)
        if parsed is None:
            refuse([EDITOR_ORIGIN])
        object.__setattr__(self, "_editor_origin_port", parsed.effective_port)
        object.__setattr__(
            self,
            "_editor_origin_is_http_loopback",
            parsed.scheme == "http" and is_loopback_host(parsed.host),
        )

    @property
    def serves_live_openapi(self) -> bool:
        """Only a local API serves its live OpenAPI JSON; none serves a docs page."""
        return self.environment is Environment.LOCAL

    @property
    def cookie_secure(self) -> bool:
        """Whether auth cookies carry `Secure` and the `__Host-` prefix (ADR-018, CHO-067).

        Derived, never set: only local, off Cloud Run, with a plain `http://` loopback
        editor origin drops both, since Safari refuses a `Secure` cookie over HTTP even on
        `localhost`. Every other mode fails closed with both.
        """
        return not (self._is_local_machine and self._editor_origin_is_http_loopback)

    @property
    @override
    def sends_hsts(self) -> bool:
        """Left out exactly where `cookie_secure` is: local plain-HTTP loopback (STY-118 D8)."""
        return self.cookie_secure

    @property
    def _cookie_name_prefix(self) -> str:
        # `__Host-` requires `Secure`, so the two are decided together.
        base_prefix = "__Host-" if self.cookie_secure else "roadmaps-"
        if not self._is_local_machine:
            return base_prefix
        # Cookies ignore ports and parallel worktrees share `localhost` (S1, D6).
        return f"{base_prefix}{self._editor_origin_port}-"

    @property
    def session_cookie_name(self) -> str:
        """The session cookie's name: `__Host-` unless `cookie_secure` is off (CHO-067)."""
        return f"{self._cookie_name_prefix}session"

    @property
    def transaction_cookie_prefix(self) -> str:
        """Prefix for per-transaction cookies, carrying the local port in local mode."""
        return f"{self._cookie_name_prefix}tx-"

    def transaction_cookie_name(self, transaction_id: UUID) -> str:
        """Per-transaction cookie name so parallel tabs never collide (ADR-018)."""
        return f"{self.transaction_cookie_prefix}{transaction_id.hex}"


class SettingsError(Exception):
    """Names each bad setting, never its value."""

    def __init__(self, invalid: list[str]) -> None:
        self.invalid = invalid
        super().__init__("Invalid settings: " + ", ".join(invalid))


def _load_google_oidc_settings(
    environ: Mapping[str, str], *, production_rules: bool, hosted_dev: bool, invalid: list[str]
) -> tuple[str | None, str | None, tuple[str, ...]]:
    if hosted_dev:
        # The mock is hosted `dev`'s only provider (ADR-018 _EPC-023 amendments_).
        invalid.extend(key for key in sorted(environ) if key.startswith(SIGN_IN_CLIENT_PREFIXES))
        return None, None, ()
    raw_id = environ.get(GOOGLE_CLIENT_ID, "").strip()
    raw_secret = environ.get(GOOGLE_CLIENT_SECRET, "").strip()
    raw_hd = environ.get(GOOGLE_ALLOWED_HD, "").strip()
    any_google_set = any(
        key in environ for key in (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ALLOWED_HD)
    )
    if not production_rules and not any_google_set:
        return None, None, ()

    if not raw_id:
        invalid.append(GOOGLE_CLIENT_ID)
    if not raw_secret:
        invalid.append(GOOGLE_CLIENT_SECRET)
    parsed_hd = parse_allowed_hd(raw_hd)
    if parsed_hd is None:
        invalid.append(GOOGLE_ALLOWED_HD)
    return raw_id or None, raw_secret or None, parsed_hd or ()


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


def _load_local_mock_url(
    environ: Mapping[str, str], *, admitted: bool, hosted_dev: bool, invalid: list[str]
) -> str | None:
    """The mock's origin, a literal loopback IP.

    Admitted where `admits_mock` holds, and required in hosted `dev`.
    """
    if LOCAL_MOCK_OIDC_URL not in environ and not hosted_dev:
        return None
    if not admitted:
        invalid.append(LOCAL_MOCK_OIDC_URL)
        return None
    raw_mock = environ.get(LOCAL_MOCK_OIDC_URL, "").strip()
    if not raw_mock and not hosted_dev:
        return None
    # A literal IP, as the mock advertises its endpoints on, where they are pinned.
    parsed_mock = parse_loopback_ip_http_origin(raw_mock)
    if parsed_mock is None:
        invalid.append(LOCAL_MOCK_OIDC_URL)
        return None
    return parsed_mock


def _load_environment(environ: Mapping[str, str], invalid: list[str]) -> Environment:
    raw_environment = environ.get(ENV)
    if raw_environment is None:
        return Environment.PRODUCTION
    try:
        return Environment(raw_environment)
    except ValueError:
        invalid.append(ENV)
        return Environment.PRODUCTION


def cli_database_mode(environ: Mapping[str, str]) -> DatabaseMode:
    """How a command-line job reaches its database, which reads no other API setting.

    An invalid `ROADMAPS_ENV` takes production's rules, as an unset one does.
    """
    return database_mode(
        _load_environment(environ, invalid=[]), on_cloud_run=is_on_cloud_run(environ)
    )


class _SharedFields(TypedDict):
    """The fields of `Settings`, which both modes' settings take."""

    environment: Environment
    database_url: str
    allowed_hosts: tuple[str, ...]
    writes_messages: bool
    otlp_endpoint: str | None
    service_name: str
    on_cloud_run: bool


def _load_serve_mode(environ: Mapping[str, str], invalid: list[str]) -> ServeMode:
    raw_mode = environ.get(SERVE_MODE)
    if raw_mode is None:
        return ServeMode.EDITOR
    try:
        return ServeMode(raw_mode)
    except ValueError:
        invalid.append(SERVE_MODE)
        return ServeMode.EDITOR


# The API's own settings public mode reads: every other `ROADMAPS_` variable present, even
# empty, stops it, so no editor, session or sign-in setting, today's or a later one's,
# reaches the public host's service (STY-118 D3). A new setting both modes read joins it.
PUBLIC_SETTINGS: Final = frozenset({ENV, SERVE_MODE, DATABASE_URL, ALLOWED_HOSTS, SERVICE_NAME})
_ROADMAPS_PREFIX: Final = "ROADMAPS_"


def load_settings(environ: Mapping[str, str] | None = None) -> EditorSettings | PublicSettings:
    """Reads the settings, or logs and raises `SettingsError` naming each bad one."""
    environ = os.environ if environ is None else environ
    invalid: list[str] = []

    environment = _load_environment(environ, invalid)
    mode = _load_serve_mode(environ, invalid)

    on_cloud_run = is_on_cloud_run(environ)
    production_rules = takes_production_rules(environment, on_cloud_run=on_cloud_run)
    hosted_dev = is_hosted_dev(environment, on_cloud_run=on_cloud_run)

    database_url = load_database_url(
        environ,
        DATABASE_URL,
        database_mode(environment, on_cloud_run=on_cloud_run),
        invalid=invalid,
    )

    invalid.extend(
        key
        for key in (MIGRATION_DATABASE_URL, PURGE_DATABASE_URL, PLATFORM_DATABASE_URL)
        if key in environ
    )

    hosts = tuple(host.strip().lower() for host in environ.get(ALLOWED_HOSTS, "").split(","))
    hosts_valid = bool(all(hosts) and not any("*" in host for host in hosts))
    if not hosts_valid:
        invalid.append(ALLOWED_HOSTS)

    if mode is ServeMode.PUBLIC:
        invalid.extend(
            key
            for key in sorted(environ)
            if key.startswith(_ROADMAPS_PREFIX)
            and key not in PUBLIC_SETTINGS
            and key not in invalid
        )
        parsed_origin = None
        google_client_id = google_client_secret = local_mock_oidc_url = None
        google_allowed_hd: tuple[str, ...] = ()
    else:
        parsed_origin = parse_origin(environ.get(EDITOR_ORIGIN, "").strip())
        if parsed_origin is None or (
            production_rules
            and (
                parsed_origin.scheme != "https" or (hosts_valid and parsed_origin.host not in hosts)
            )
        ):
            invalid.append(EDITOR_ORIGIN)
        google_client_id, google_client_secret, google_allowed_hd = _load_google_oidc_settings(
            environ, production_rules=production_rules, hosted_dev=hosted_dev, invalid=invalid
        )
        local_mock_oidc_url = _load_local_mock_url(
            environ,
            admitted=admits_mock(environment, on_cloud_run=on_cloud_run),
            hosted_dev=hosted_dev,
            invalid=invalid,
        )

    # Empty is unset, as OpenTelemetry reads it; checked before its trailing slash goes.
    otlp_endpoint = environ.get(OTLP_ENDPOINT, "").strip() or None
    if otlp_endpoint is not None and not is_http_url(otlp_endpoint):
        invalid.append(OTLP_ENDPOINT)

    service_name = environ.get(SERVICE_NAME, DEFAULT_SERVICE_NAME)
    if not _SERVICE_NAME_FORM.fullmatch(service_name):
        invalid.append(SERVICE_NAME)

    if invalid:
        refuse(invalid)
    shared = _SharedFields(
        environment=environment,
        database_url=database_url,
        allowed_hosts=hosts,
        writes_messages=is_local_machine(environment, on_cloud_run=on_cloud_run),
        otlp_endpoint=otlp_endpoint.removesuffix("/") if otlp_endpoint else None,
        service_name=service_name,
        on_cloud_run=on_cloud_run,
    )
    if mode is ServeMode.PUBLIC:
        return PublicSettings(**shared)
    assert parsed_origin is not None  # noqa: S101 - guaranteed in editor mode when valid
    return EditorSettings(
        **shared,
        editor_origin=parsed_origin.canonical,
        google_client_id=google_client_id,
        google_client_secret=google_client_secret,
        google_allowed_hd=google_allowed_hd,
        local_mock_oidc_url=local_mock_oidc_url,
    )


def migration_url(environ: Mapping[str, str]) -> str:
    """The migration login's URL, for `roadmaps_api.migrate` and Alembic's command line."""
    invalid: list[str] = []
    url = load_database_url(
        environ, MIGRATION_DATABASE_URL, cli_database_mode(environ), invalid=invalid
    )
    if invalid:
        refuse(invalid)
    return url


def refuse(invalid: list[str]) -> NoReturn:
    """Logs each bad setting's name, never its value, and raises `SettingsError`."""
    logger.error("settings.invalid", extra={"invalid_settings": invalid})
    raise SettingsError(invalid)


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


def is_http_url(url: str) -> bool:
    """An absolute HTTP or HTTPS URL with a host and, if any, a numeric port."""
    try:
        parts = urlsplit(url)
        _ = parts.port
    except ValueError:
        return False
    return parts.scheme in {"http", "https"} and bool(parts.hostname)


def is_loopback_host(hostname: str) -> bool:
    """Whether `hostname` is `localhost`, `*.localhost` or a loopback IP (never unspecified)."""
    lowered = hostname.strip("[]").rstrip(".").lower()
    if lowered == "localhost" or lowered.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(lowered)
    except ValueError:
        return False
    return ip.is_loopback


def is_loopback_ip(host: str) -> bool:
    """Whether `host` is a literal loopback IP (bracketed or not), never a name."""
    ip = _ip_address(host.strip("[]"))
    return ip is not None and ip.is_loopback


def _ip_address(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    """The literal IP `host` is, `None` for a name or an IP with a scope ID.

    Python takes any text as a scope ID, so `::1%lo,192.0.2.1` would be one address here
    and two hosts to libpq.
    """
    try:
        return None if "%" in host else ipaddress.ip_address(host)
    except ValueError:
        return None


def parse_loopback_ip_http_origin(raw: str) -> str | None:
    """Parses a bare `http://<literal loopback IP>[:port]` origin, the mock provider's."""
    parsed = parse_origin(raw)
    if parsed is None or parsed.scheme != "http" or not is_loopback_ip(parsed.host):
        return None
    return parsed.canonical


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
    ip = _ip_address(parsed.host)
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
    ip = _ip_address(host)
    if ip is None:
        return _NAMED_HOST.fullmatch(host) is not None and not is_loopback_host(host)
    return not (ip.is_loopback or ip.is_unspecified)


def parse_allowed_hd(raw: str) -> tuple[str, ...] | None:
    """Parses a comma-separated list of Workspace hosted domains (no wildcards or blanks)."""
    if not raw:
        return None
    domains = tuple(part.strip().lower() for part in raw.split(","))
    if not all(domains) or not all(DOMAIN_FORM.fullmatch(domain) for domain in domains):
        return None
    return domains


def has_space_or_control(raw: str) -> bool:
    """Whether `raw` contains any whitespace or ASCII control character."""
    return any(ch.isspace() or ord(ch) < _ASCII_SPACE for ch in raw)


def parse_origin(raw: str) -> ParsedOrigin | None:
    """Parses a bare `scheme://host[:port]` origin into `ParsedOrigin`.

    Refuses any path (including a trailing slash, or a backslash, which a browser reads as
    one), query, fragment, userinfo, whitespace, control character, malformed/zero port, or
    host that is neither an IP literal nor an ASCII DNS name. Lowercases scheme and host and
    strips default `:80`/`:443` ports for exact string matching (STY-105 D7).
    """
    if not raw or "://" not in raw or "?" in raw or "#" in raw or has_space_or_control(raw):
        return None
    raw_scheme, rest = raw.split("://", 1)
    scheme = raw_scheme.lower()
    if scheme not in _DEFAULT_PORTS or not rest or any(ch in rest for ch in "/\\@"):
        return None
    try:
        parts = urlsplit(f"{scheme}://{rest}")
        port = parts.port
    except ValueError:
        return None
    hostname = parts.hostname
    if not hostname or (_ip_address(hostname) is None and not _ORIGIN_HOST.fullmatch(hostname)):
        return None
    host_token = f"[{hostname}]" if ":" in hostname else hostname
    expected_netloc = host_token if port is None else f"{host_token}:{port}"
    if rest.lower() != expected_netloc or port == 0:
        return None
    effective_port = _DEFAULT_PORTS[scheme] if port is None else port
    if port == _DEFAULT_PORTS[scheme]:
        port = None
    canonical = f"{scheme}://{host_token}" if port is None else f"{scheme}://{host_token}:{port}"
    return ParsedOrigin(
        scheme=scheme, host=host_token, canonical=canonical, effective_port=effective_port
    )
