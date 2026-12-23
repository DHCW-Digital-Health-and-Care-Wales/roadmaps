"""Settings come from environment variables only and fail closed.

Each table holds one case per condition `roadmaps_api.settings` checks, not every
environment or Cloud Run marker it applies to: a marker is read once, as any of
`CLOUD_RUN_MARKERS`, and `test_local_db.py` tries each.
"""

from collections.abc import Callable
from dataclasses import fields
from pathlib import Path
from uuid import UUID

import pytest

from roadmaps_api.settings import (
    DatabaseMode,
    EditorSettings,
    Environment,
    PublicSettings,
    SettingsError,
    admits_database_url,
    admits_mock,
    cli_database_mode,
    load_settings,
    migration_url,
    mock_refusals,
    parse_loopback_ip_http_origin,
)
from tests.support import (
    CLOUD_SQL_URL,
    DEV_DATABASE_URL,
    HOSTED_DEV_ENVIRON,
    load_editor_settings,
)

URL = "postgresql+psycopg://roadmaps:SECRET-PASSWORD@db.example:5432/roadmaps"
DATABASE = "ROADMAPS_DATABASE_URL"
MOCK = "ROADMAPS_LOCAL_MOCK_OIDC_URL"
ORIGIN = "ROADMAPS_EDITOR_ORIGIN"
VALID = {
    "ROADMAPS_DATABASE_URL": URL,
    "ROADMAPS_ALLOWED_HOSTS": "api.example",
    "ROADMAPS_EDITOR_ORIGIN": "https://api.example",
    "ROADMAPS_GOOGLE_CLIENT_ID": "test-google-client-id",
    "ROADMAPS_GOOGLE_CLIENT_SECRET": "SECRET-PASSWORD-GOOGLE",
    "ROADMAPS_GOOGLE_ALLOWED_HD": "wales.nhs.uk",
}


def test_an_unset_environment_gets_production_rules() -> None:
    settings = load_editor_settings(VALID)

    assert settings.environment is Environment.PRODUCTION
    assert not settings.serves_live_openapi
    assert not settings.writes_messages
    assert settings.allowed_hosts == ("api.example",)
    assert settings.editor_origin == "https://api.example"
    assert settings.database_url == URL
    assert settings.otlp_endpoint is None
    assert settings.service_name == "roadmaps-api"
    assert settings.google_client_id == "test-google-client-id"
    assert settings.google_client_secret == "SECRET-PASSWORD-GOOGLE"  # noqa: S105 - synthetic test
    assert settings.google_allowed_hd == ("wales.nhs.uk",)
    assert settings.local_mock_oidc_url is None
    assert settings.cookie_secure


TRACING = {
    "an OTLP endpoint": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": " http://127.0.0.1:4318/ "},
        "http://127.0.0.1:4318",
        "roadmaps-api",
    ),
    "an empty OTLP endpoint, which OpenTelemetry reads as unset": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": ""},
        None,
        "roadmaps-api",
    ),
    "a worktree's service name": (
        {"ROADMAPS_SERVICE_NAME": "roadmaps-api-42"},
        None,
        "roadmaps-api-42",
    ),
}


@pytest.mark.parametrize(("changes", "endpoint", "service"), TRACING.values(), ids=TRACING)
def test_tracing_exports_to_the_otlp_endpoint_under_the_service_s_name(
    changes: dict[str, str], endpoint: str | None, service: str
) -> None:
    settings = load_editor_settings({**VALID, **changes})

    assert settings.otlp_endpoint == endpoint
    assert settings.service_name == service


def test_a_local_environment_serves_the_live_openapi_and_writes_messages() -> None:
    settings = load_editor_settings(
        {
            **VALID,
            "ROADMAPS_ENV": "local",
            "ROADMAPS_ALLOWED_HOSTS": "localhost, 127.0.0.1",
            "ROADMAPS_EDITOR_ORIGIN": "http://localhost:5173",
        }
    )

    assert settings.serves_live_openapi
    assert settings.writes_messages
    assert settings.allowed_hosts == ("localhost", "127.0.0.1")
    assert settings.editor_origin == "http://localhost:5173"


def test_local_allows_omitting_google_and_enabling_the_loopback_mock() -> None:
    base = {
        "ROADMAPS_ENV": "local",
        "ROADMAPS_DATABASE_URL": URL,
        "ROADMAPS_ALLOWED_HOSTS": "localhost,127.0.0.1",
        "ROADMAPS_EDITOR_ORIGIN": "http://localhost:21640",
    }
    without_providers = load_editor_settings(base)
    assert without_providers.google_client_id is None
    assert without_providers.google_client_secret is None
    assert without_providers.google_allowed_hd == ()
    assert without_providers.local_mock_oidc_url is None

    with_mock = load_editor_settings({**base, MOCK: "http://127.0.0.1:21646"})
    assert with_mock.local_mock_oidc_url == "http://127.0.0.1:21646"


# (environment, on Cloud Run, editor origin) -> (cookie_secure, session name, tx prefix).
# Only local, off Cloud Run, over plain HTTP to a loopback host drops `Secure` and
# `__Host-` (CHO-067 D1); every other mode fails closed with both.
COOKIE_MODES = {
    "local http localhost": (
        (Environment.LOCAL, False, "http://localhost:5173"),
        (False, "roadmaps-5173-session", "roadmaps-5173-tx-"),
    ),
    "local http IPv4 loopback": (
        (Environment.LOCAL, False, "http://127.0.0.1:5173"),
        (False, "roadmaps-5173-session", "roadmaps-5173-tx-"),
    ),
    "local http IPv6 loopback": (
        (Environment.LOCAL, False, "http://[::1]:5173"),
        (False, "roadmaps-5173-session", "roadmaps-5173-tx-"),
    ),
    "local http localhost subdomain": (
        (Environment.LOCAL, False, "http://app.localhost:5173"),
        (False, "roadmaps-5173-session", "roadmaps-5173-tx-"),
    ),
    "local https localhost": (
        (Environment.LOCAL, False, "https://localhost:5173"),
        (True, "__Host-5173-session", "__Host-5173-tx-"),
    ),
    "local https non-loopback on the default port": (
        (Environment.LOCAL, False, "https://api.example"),
        (True, "__Host-443-session", "__Host-443-tx-"),
    ),
    "local http non-loopback": (
        (Environment.LOCAL, False, "http://dev.example:5173"),
        (True, "__Host-5173-session", "__Host-5173-tx-"),
    ),
    "local http localhost on Cloud Run": (
        (Environment.LOCAL, True, "http://localhost:5173"),
        (True, "__Host-session", "__Host-tx-"),
    ),
    "test http localhost": (
        (Environment.TEST, False, "http://localhost:5173"),
        (True, "__Host-session", "__Host-tx-"),
    ),
}


@pytest.mark.parametrize(("mode", "expected"), COOKIE_MODES.values(), ids=COOKIE_MODES)
def test_auth_cookies_drop_secure_and_host_prefix_only_on_local_http_loopback(
    mode: tuple[Environment, bool, str], expected: tuple[bool, str, str]
) -> None:
    environment, on_cloud_run, editor_origin = mode
    secure, session_name, tx_prefix = expected
    settings = EditorSettings(
        environment=environment,
        database_url=URL,
        allowed_hosts=("api.example",),
        editor_origin=editor_origin,
        on_cloud_run=on_cloud_run,
    )

    tx_id = UUID("01950000-0000-7000-8000-000000000001")
    # HSTS is left out exactly where `Secure` is: on local plain-HTTP loopback (STY-118 D8).
    assert settings.sends_hsts == secure
    assert (
        settings.cookie_secure,
        settings.session_cookie_name,
        settings.transaction_cookie_prefix,
        settings.transaction_cookie_name(tx_id),
    ) == (secure, session_name, tx_prefix, f"{tx_prefix}{tx_id.hex}")


def test_cookie_secure_cannot_be_set_apart_from_the_mode() -> None:
    assert "cookie_secure" not in {f.name for f in fields(EditorSettings) if f.init}


EDITOR_ORIGINS = {
    "uppercase scheme and host canonicalised": (
        {ORIGIN: "HTTPS://API.EXAMPLE"},
        "https://api.example",
    ),
    "default https port 443 stripped": (
        {ORIGIN: "https://api.example:443"},
        "https://api.example",
    ),
    "port 443 preserved on http in test": (
        {"ROADMAPS_ENV": "test", ORIGIN: "http://localhost:443"},
        "http://localhost:443",
    ),
    "IPv6 literal with default https port stripped when listed": (
        {"ROADMAPS_ALLOWED_HOSTS": "[::1]", ORIGIN: "https://[::1]:443"},
        "https://[::1]",
    ),
}


@pytest.mark.parametrize(("changes", "expected"), EDITOR_ORIGINS.values(), ids=EDITOR_ORIGINS)
def test_editor_origin_is_canonicalised(changes: dict[str, str], expected: str) -> None:
    settings = load_editor_settings({**VALID, **changes})

    assert settings.editor_origin == expected


BAD = {
    "an unknown environment": ({"ROADMAPS_ENV": "staging"}, ["ROADMAPS_ENV"]),
    "an unknown serve mode": ({"ROADMAPS_SERVE_MODE": "staging"}, ["ROADMAPS_SERVE_MODE"]),
    "an unset database URL": ({DATABASE: None}, [DATABASE]),
    "a database URL SQLAlchemy cannot parse": (
        {DATABASE: "postgresql+psycopg://u:p@s:SECRET-PASSWORD@db/x"},
        [DATABASE],
    ),
    "a database URL whose port is not a number": (
        {DATABASE: "postgresql+psycopg://u:p@db:SECRET-PASSWORD/x"},
        [DATABASE],
    ),
    "a database URL whose query port is not a number": (
        {DATABASE: f"{URL}?port=SECRET-PASSWORD"},
        [DATABASE],
    ),
    "a database URL with more query ports than hosts": (
        {DATABASE: f"{URL}?port=1&port=2"},
        [DATABASE],
    ),
    "unset allowed hosts": ({"ROADMAPS_ALLOWED_HOSTS": None}, ["ROADMAPS_ALLOWED_HOSTS"]),
    "an empty entry among the hosts": (
        {"ROADMAPS_ALLOWED_HOSTS": "api.example,,b.example"},
        ["ROADMAPS_ALLOWED_HOSTS"],
    ),
    "a wildcard among the hosts, even in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_ALLOWED_HOSTS": "localhost,*.example"},
        ["ROADMAPS_ALLOWED_HOSTS"],
    ),
    # No API process holds the migration, purge or platform login, in any environment, even
    # empty (STY-091 S3, D31; STY-106 D15; STY-104 D8).
    "the migration login's URL, even in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_MIGRATION_DATABASE_URL": URL},
        ["ROADMAPS_MIGRATION_DATABASE_URL"],
    ),
    "an empty purge login's URL": (
        {"ROADMAPS_PURGE_DATABASE_URL": ""},
        ["ROADMAPS_PURGE_DATABASE_URL"],
    ),
    "the platform login's URL, even in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_PLATFORM_DATABASE_URL": URL},
        ["ROADMAPS_PLATFORM_DATABASE_URL"],
    ),
    # Google OIDC settings required wherever production's rules hold, and all or none in
    # local and test (D8).
    "missing Google client id in production": (
        {"ROADMAPS_GOOGLE_CLIENT_ID": None},
        ["ROADMAPS_GOOGLE_CLIENT_ID"],
    ),
    "missing Google client secret in production": (
        {"ROADMAPS_GOOGLE_CLIENT_SECRET": None},
        ["ROADMAPS_GOOGLE_CLIENT_SECRET"],
    ),
    "missing Google allowed hd in production": (
        {"ROADMAPS_GOOGLE_ALLOWED_HD": None},
        ["ROADMAPS_GOOGLE_ALLOWED_HD"],
    ),
    "wildcard Google allowed hd": (
        {"ROADMAPS_GOOGLE_ALLOWED_HD": "*.wales.nhs.uk"},
        ["ROADMAPS_GOOGLE_ALLOWED_HD"],
    ),
    "blank entry in Google allowed hd": (
        {"ROADMAPS_GOOGLE_ALLOWED_HD": "wales.nhs.uk,,dhcw.example"},
        ["ROADMAPS_GOOGLE_ALLOWED_HD"],
    ),
    "partial Google settings in local": (
        {
            "ROADMAPS_ENV": "local",
            "ROADMAPS_GOOGLE_CLIENT_SECRET": None,
            "ROADMAPS_GOOGLE_ALLOWED_HD": None,
        },
        ["ROADMAPS_GOOGLE_CLIENT_SECRET", "ROADMAPS_GOOGLE_ALLOWED_HD"],
    ),
    "missing Google settings in test on Cloud Run": (
        {
            "ROADMAPS_ENV": "test",
            "CLOUD_RUN_JOB": "1",
            DATABASE: CLOUD_SQL_URL,
            "ROADMAPS_GOOGLE_CLIENT_ID": None,
            "ROADMAPS_GOOGLE_CLIENT_SECRET": None,
            "ROADMAPS_GOOGLE_ALLOWED_HD": None,
        },
        [
            "ROADMAPS_GOOGLE_CLIENT_ID",
            "ROADMAPS_GOOGLE_CLIENT_SECRET",
            "ROADMAPS_GOOGLE_ALLOWED_HD",
        ],
    ),
    # The local mock provider refused where `admits_mock` does not hold (S4, D5, D8; STY-124),
    # and its URL a literal loopback IP where it does (STY-124 D3).
    "a mock URL with ROADMAPS_ENV unset": ({MOCK: "http://127.0.0.1:8001"}, [MOCK]),
    "a mock URL in local on Cloud Run": (
        {
            "ROADMAPS_ENV": "local",
            "K_SERVICE": "1",
            DATABASE: CLOUD_SQL_URL,
            MOCK: "http://127.0.0.1:8001",
        },
        [MOCK],
    ),
    "a non-loopback mock URL in local": (
        {"ROADMAPS_ENV": "local", MOCK: "http://evil.example:8001"},
        [MOCK],
    ),
    "an OTLP endpoint that is not an HTTP URL": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": "SECRET-PASSWORD"},
        ["OTEL_EXPORTER_OTLP_ENDPOINT"],
    ),
    "an OTLP endpoint with no host": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": "http:///SECRET-PASSWORD"},
        ["OTEL_EXPORTER_OTLP_ENDPOINT"],
    ),
    "an OTLP endpoint whose port is not a number": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": "http://collector:SECRET-PASSWORD"},
        ["OTEL_EXPORTER_OTLP_ENDPOINT"],
    ),
    "a service name with a character outside a-z, 0-9 and -": (
        {"ROADMAPS_SERVICE_NAME": "roadmaps api*"},
        ["ROADMAPS_SERVICE_NAME"],
    ),
    "several bad settings": (
        {"ROADMAPS_ENV": "prod", DATABASE: None, "ROADMAPS_ALLOWED_HOSTS": None},
        ["ROADMAPS_ENV", DATABASE, "ROADMAPS_ALLOWED_HOSTS"],
    ),
    # `parse_origin`: one case per condition it refuses (STY-105 D7).
    "an unset editor origin": ({ORIGIN: None}, [ORIGIN]),
    "an editor origin without scheme separator": ({ORIGIN: "https:api.example"}, [ORIGIN]),
    "an editor origin with an empty query mark": ({ORIGIN: "https://api.example?"}, [ORIGIN]),
    "an editor origin with an empty fragment mark": ({ORIGIN: "https://api.example#"}, [ORIGIN]),
    "an editor origin with internal whitespace": ({ORIGIN: "https://api .example"}, [ORIGIN]),
    "an editor origin with a non-http scheme": ({ORIGIN: "ftp://api.example"}, [ORIGIN]),
    "an editor origin with a trailing slash": ({ORIGIN: "https://api.example/"}, [ORIGIN]),
    "an editor origin with a backslash": ({ORIGIN: "https://api.example\\x"}, [ORIGIN]),
    "an editor origin with userinfo": (
        {ORIGIN: "https://user:SECRET-PASSWORD@api.example"},
        [ORIGIN],
    ),
    "an editor origin with a wildcard": ({ORIGIN: "https://*.example"}, [ORIGIN]),
    "an editor origin with non-numeric port": (
        {ORIGIN: "https://api.example:SECRET-PASSWORD"},
        [ORIGIN],
    ),
    "an editor origin with no host": ({ORIGIN: "https://:443"}, [ORIGIN]),
    "an editor origin with leading-zero port": ({ORIGIN: "https://api.example:0443"}, [ORIGIN]),
    "an editor origin with port zero": ({ORIGIN: "https://api.example:0"}, [ORIGIN]),
    # Production's rules: HTTPS, on an allowed host.
    "an http editor origin with ROADMAPS_ENV unset": ({ORIGIN: "http://api.example"}, [ORIGIN]),
    "an http editor origin with invalid ROADMAPS_ENV": (
        {"ROADMAPS_ENV": "staging", ORIGIN: "http://api.example"},
        ["ROADMAPS_ENV", ORIGIN],
    ),
    "an http editor origin in local on Cloud Run": (
        {
            "ROADMAPS_ENV": "local",
            "CLOUD_RUN_WORKER_POOL": "1",
            DATABASE: CLOUD_SQL_URL,
            ORIGIN: "http://api.example",
        },
        [ORIGIN],
    ),
    "an editor origin whose host is not in allowed hosts when ROADMAPS_ENV unset": (
        {ORIGIN: "https://other.example"},
        [ORIGIN],
    ),
}


@pytest.mark.parametrize(("changes", "named"), BAD.values(), ids=BAD)
def test_start_up_stops_naming_each_bad_setting_never_its_value(
    changes: dict[str, str | None], named: list[str]
) -> None:
    environ = {**VALID, **changes}
    environ = {name: value for name, value in environ.items() if value is not None}

    with pytest.raises(SettingsError) as raised:
        load_settings(environ)

    assert raised.value.invalid == named
    for name in named:
        assert name in str(raised.value)
    assert "SECRET-PASSWORD" not in str(raised.value)
    assert "staging" not in str(raised.value)
    assert "*" not in str(raised.value)


def test_settings_come_from_the_environment_never_a_dotenv_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / ".env").write_text("ROADMAPS_ENV=local\n")
    monkeypatch.chdir(tmp_path)
    for name, value in VALID.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("ROADMAPS_ENV", raising=False)

    assert load_editor_settings().environment is Environment.PRODUCTION


def test_the_settings_repr_leaves_out_the_database_url_and_the_otlp_endpoint() -> None:
    settings = load_editor_settings(
        {
            **VALID,
            "OTEL_EXPORTER_OTLP_ENDPOINT": "https://u:SECRET-PASSWORD@collector.example",
            "ROADMAPS_GOOGLE_CLIENT_SECRET": "TOP-SECRET-OIDC-VALUE",
        }
    )

    rendered = repr(settings)
    assert "SECRET-PASSWORD" not in rendered
    assert "TOP-SECRET-OIDC-VALUE" not in rendered


@pytest.mark.parametrize(
    ("raw_origin", "expected"),
    [
        ("http://127.0.0.1:8001", "http://127.0.0.1:8001"),
        ("http://[::1]:8001", "http://[::1]:8001"),
        ("http://localhost:8001", None),
        ("http://0.0.0.0:8001", None),
        ("http://[::ffff:0.0.0.0]:8001", None),
        ("https://127.0.0.1:8001", None),
        ("http://127.0.0.1:8001/extra", None),
    ],
)
def test_the_mock_s_origin_is_a_literal_loopback_ip_never_a_name_or_unspecified(
    raw_origin: str, expected: str | None
) -> None:
    assert parse_loopback_ip_http_origin(raw_origin) == expected


def test_blank_local_mock_oidc_url_is_treated_as_unset() -> None:
    local_empty_mock = load_editor_settings(
        {
            "ROADMAPS_ENV": "local",
            "ROADMAPS_DATABASE_URL": VALID["ROADMAPS_DATABASE_URL"],
            "ROADMAPS_ALLOWED_HOSTS": "localhost",
            "ROADMAPS_EDITOR_ORIGIN": "http://localhost:5173",
            "ROADMAPS_LOCAL_MOCK_OIDC_URL": "   ",
        }
    )
    assert local_empty_mock.local_mock_oidc_url is None


def test_direct_settings_construction_refuses_invalid_editor_origin() -> None:
    with pytest.raises(SettingsError) as raised:
        EditorSettings(
            environment=Environment.TEST,
            database_url=URL,
            allowed_hosts=("api.example",),
            editor_origin="not-an-origin",
        )
    assert raised.value.invalid == ["ROADMAPS_EDITOR_ORIGIN"]


# (environment, on Cloud Run) -> whether the loopback mock provider, the seeder and the
# bootstrap tool are admitted: a developer's machine, or hosted `dev` (STY-124 D3).
ADMITS_MOCK = {
    "local": ((Environment.LOCAL, False), True),
    "test": ((Environment.TEST, False), True),
    "dev": ((Environment.DEV, False), False),
    "production": ((Environment.PRODUCTION, False), False),
    "local on Cloud Run": ((Environment.LOCAL, True), False),
    "dev on Cloud Run": ((Environment.DEV, True), True),
}


@pytest.mark.parametrize(("mode", "expected"), ADMITS_MOCK.values(), ids=ADMITS_MOCK)
def test_only_a_developer_s_machine_or_hosted_dev_admits_the_mock(
    mode: tuple[Environment, bool], *, expected: bool
) -> None:
    environment, on_cloud_run = mode
    assert admits_mock(environment, on_cloud_run=on_cloud_run) is expected
    settings = EditorSettings(
        environment=environment,
        database_url=URL,
        allowed_hosts=("api.example",),
        editor_origin="https://api.example",
        on_cloud_run=on_cloud_run,
    )
    assert settings.admits_mock is expected


# An environment's variables -> the settings named when the mock, the seeder or the
# bootstrap tool refuses to run there; none where `admits_mock` holds (STY-124 S1).
MOCK_REFUSALS = {
    "local": ({"ROADMAPS_ENV": "local"}, []),
    "dev on Cloud Run": ({"ROADMAPS_ENV": "dev", "K_SERVICE": "x"}, []),
    "unset": ({}, ["ROADMAPS_ENV"]),
    "dev off Cloud Run": ({"ROADMAPS_ENV": "dev"}, ["ROADMAPS_ENV"]),
    "production on Cloud Run": (
        {"ROADMAPS_ENV": "production", "CLOUD_RUN_JOB": "SECRET-PASSWORD"},
        ["ROADMAPS_ENV", "CLOUD_RUN_JOB"],
    ),
    "local with a Cloud Run marker": (
        {"ROADMAPS_ENV": "local", "K_SERVICE": "SECRET-PASSWORD"},
        ["K_SERVICE"],
    ),
    "test with an empty Cloud Run marker": (
        {"ROADMAPS_ENV": "test", "CLOUD_RUN_WORKER_POOL": ""},
        ["CLOUD_RUN_WORKER_POOL"],
    ),
}


@pytest.mark.parametrize(("environ", "named"), MOCK_REFUSALS.values(), ids=MOCK_REFUSALS)
def test_the_mock_s_tools_name_what_refuses_them(environ: dict[str, str], named: list[str]) -> None:
    assert mock_refusals(environ) == named


def test_hosted_dev_admits_the_loopback_mock_and_keeps_production_s_rules() -> None:
    settings = load_editor_settings(HOSTED_DEV_ENVIRON)

    assert settings.environment is Environment.DEV
    assert settings.local_mock_oidc_url == "http://127.0.0.1:8001"
    assert settings.google_client_id is None
    assert not settings.writes_messages
    assert not settings.serves_live_openapi
    assert settings.cookie_secure


# Hosted `dev`: production's rules, the loopback mock its only sign-in provider, and its
# database the sidecar's on loopback.
DEV_BAD = {
    # Every sign-in client setting, today's Google ones or a later Entra one's.
    "every Google setting in hosted dev": (
        {key: value for key, value in VALID.items() if key.startswith("ROADMAPS_GOOGLE_")},
        [
            "ROADMAPS_GOOGLE_ALLOWED_HD",
            "ROADMAPS_GOOGLE_CLIENT_ID",
            "ROADMAPS_GOOGLE_CLIENT_SECRET",
        ],
    ),
    "an Entra setting in hosted dev": (
        {"ROADMAPS_ENTRA_CLIENT_ID": "SECRET-PASSWORD"},
        ["ROADMAPS_ENTRA_CLIENT_ID"],
    ),
    "a database named localhost in hosted dev": (
        {DATABASE: DEV_DATABASE_URL.replace("127.0.0.1", "localhost")},
        [DATABASE],
    ),
    "a remote database in hosted dev": ({DATABASE: CLOUD_SQL_URL}, [DATABASE]),
    "a bracketed name for a database in hosted dev": (
        {DATABASE: DEV_DATABASE_URL.replace("127.0.0.1", "127.0.0.1]")},
        [DATABASE],
    ),
    "a second host in hosted dev's IPv6 scope ID": (
        {DATABASE: DEV_DATABASE_URL.replace("127.0.0.1", "[::1%lo,192.0.2.1]")},
        [DATABASE],
    ),
    "a database URL with a query in hosted dev": (
        {DATABASE: f"{DEV_DATABASE_URL}?host=db.example"},
        [DATABASE],
    ),
    # libpq would take another address from its environment than the URL's (STY-124 S1).
    "libpq's PGHOSTADDR in hosted dev": ({"PGHOSTADDR": "SECRET-PASSWORD"}, ["PGHOSTADDR"]),
    "an unset mock URL in hosted dev": ({MOCK: None}, [MOCK]),
    # Off Cloud Run, `dev` is production: no mock, and every Google setting required.
    "dev off Cloud Run": (
        {"K_SERVICE": None},
        [
            "ROADMAPS_GOOGLE_CLIENT_ID",
            "ROADMAPS_GOOGLE_CLIENT_SECRET",
            "ROADMAPS_GOOGLE_ALLOWED_HD",
            MOCK,
        ],
    ),
}


@pytest.mark.parametrize(("changes", "named"), DEV_BAD.values(), ids=DEV_BAD)
def test_dev_refuses_naming_each_bad_setting_never_its_value(
    changes: dict[str, str | None], named: list[str]
) -> None:
    environ = {**HOSTED_DEV_ENVIRON, **changes}
    environ = {name: value for name, value in environ.items() if value is not None}

    with pytest.raises(SettingsError) as raised:
        load_settings(environ)

    assert raised.value.invalid == named
    assert "SECRET-PASSWORD" not in str(raised.value)


# An environment's variables -> how its process reaches the database (STY-254 S1).
DATABASE_MODES = {
    "local": ({"ROADMAPS_ENV": "local"}, DatabaseMode.PASSWORD),
    "production off Cloud Run": ({"ROADMAPS_ENV": "production"}, DatabaseMode.PASSWORD),
    "hosted dev": ({"ROADMAPS_ENV": "dev", "K_SERVICE": "x"}, DatabaseMode.LOOPBACK),
    "a Cloud Run job, unset": ({"CLOUD_RUN_JOB": "x"}, DatabaseMode.CLOUD_SQL_IAM),
    "local on Cloud Run": (
        {"ROADMAPS_ENV": "local", "CLOUD_RUN_WORKER_POOL": ""},
        DatabaseMode.CLOUD_SQL_IAM,
    ),
    "an invalid environment on Cloud Run": (
        {"ROADMAPS_ENV": "Dev", "K_SERVICE": "x"},
        DatabaseMode.CLOUD_SQL_IAM,
    ),
}


@pytest.mark.parametrize(("environ", "mode"), DATABASE_MODES.values(), ids=DATABASE_MODES)
def test_the_environment_decides_how_the_database_is_reached(
    environ: dict[str, str], mode: DatabaseMode
) -> None:
    assert cli_database_mode(environ) is mode


CLOUD_SQL = "postgresql+psycopg://editor%40example.iam@10.0.0.2/roadmaps"
CA = "sslrootcert=/run/cloud-sql/server-ca.pem"
VERIFIED = f"sslmode=verify-ca&{CA}"


def at_host(host: str) -> str:
    return f"{CLOUD_SQL.replace('10.0.0.2', host)}?{VERIFIED}"


# Whether a token may be sent to each URL (STY-254 S2).
CLOUD_SQL_URLS = {
    "an address": (at_host("10.0.0.2"), True),
    "a port": (at_host("10.0.0.2:5433"), True),
    "a DNS name, its host verified too": (
        at_host("db.example").replace("verify-ca", "verify-full"),
        True,
    ),
    "another scheme": (at_host("10.0.0.2").replace("+psycopg", ""), False),
    "a loopback address": (at_host("127.0.0.1"), False),
    "a loopback IPv6 address": (at_host("[::1]"), False),
    "a loopback address in shorthand": (at_host("127.1"), False),
    "a loopback name": (at_host("db.localhost"), False),
    "the unspecified address, which reaches loopback": (at_host("0.0.0.0"), False),  # noqa: S104
    "a socket's directory": (at_host("%2Fcloudsql%2Fdb"), False),
    "several hosts": (at_host("10.0.0.2,127.0.0.1"), False),
    "a second host in an IPv6 scope ID": (at_host("[fe80::1%eth0,127.0.0.1]"), False),
    "no host": (at_host(""), False),
    "a password": (at_host("10.0.0.2").replace("@", ":secret@"), False),
    "an empty password": (at_host("10.0.0.2").replace("@", ":@"), False),
    "no query": (CLOUD_SQL, False),
    "no sslmode": (f"{CLOUD_SQL}?{CA}", False),
    "an sslmode that verifies nothing": (f"{CLOUD_SQL}?sslmode=require&{CA}", False),
    "sslmode twice": (f"{CLOUD_SQL}?{VERIFIED}&sslmode=disable", False),
    "no sslrootcert": (f"{CLOUD_SQL}?sslmode=verify-ca", False),
    "every public authority": (f"{CLOUD_SQL}?sslmode=verify-full&sslrootcert=system", False),
    "the public authorities' file": (
        f"{CLOUD_SQL}?sslmode=verify-ca&sslrootcert=/etc/ssl/certs/ca-certificates.crt",
        False,
    ),
    "another libpq parameter": (f"{CLOUD_SQL}?{VERIFIED}&hostaddr=10.0.0.3", False),
    "another libpq parameter, empty": (f"{CLOUD_SQL}?{VERIFIED}&host=", False),
    "a login that ends the driver's parameters": (
        at_host("10.0.0.2").replace("@", "%00@"),
        False,
    ),
    "no login": (at_host("10.0.0.2").replace("editor%40example.iam@", ""), False),
    "no database": (at_host("10.0.0.2").replace("/roadmaps", ""), False),
    "a connection string for a database": (
        at_host("10.0.0.2").replace("/roadmaps", "/host=127.0.0.1 sslmode=disable"),
        False,
    ),
}


@pytest.mark.parametrize(("url", "admitted"), CLOUD_SQL_URLS.values(), ids=CLOUD_SQL_URLS)
def test_a_cloud_sql_url_names_one_remote_host_and_verifies_it(url: str, *, admitted: bool) -> None:
    assert admits_database_url(url, DatabaseMode.CLOUD_SQL_IAM) is admitted


MIGRATION = "ROADMAPS_MIGRATION_DATABASE_URL"
API_ON_CLOUD_RUN = {**VALID, "K_SERVICE": "roadmaps", DATABASE: CLOUD_SQL_URL}
MIGRATION_ON_CLOUD_RUN = {"CLOUD_RUN_JOB": "migrate", MIGRATION: CLOUD_SQL_URL}
LIBPQ_ADDRESSES = {"PGHOSTADDR": "SECRET-PASSWORD", "PGSERVICE": ""}
# What reads a database's URL on Cloud Run: (its loader, its environment, the settings named).
CLOUD_RUN_BAD: dict[str, tuple[Callable[[dict[str, str]], object], dict[str, str], list[str]]] = {
    "the API, a password's URL": (load_settings, {**API_ON_CLOUD_RUN, DATABASE: URL}, [DATABASE]),
    "the API, libpq's other addresses": (
        load_settings,
        {**API_ON_CLOUD_RUN, **LIBPQ_ADDRESSES},
        list(LIBPQ_ADDRESSES),
    ),
    "the migration, a password's URL": (
        migration_url,
        {**MIGRATION_ON_CLOUD_RUN, MIGRATION: URL},
        [MIGRATION],
    ),
    "the migration, libpq's other addresses": (
        migration_url,
        {**MIGRATION_ON_CLOUD_RUN, **LIBPQ_ADDRESSES},
        list(LIBPQ_ADDRESSES),
    ),
    "the migration, a remote database in hosted dev": (
        migration_url,
        {**MIGRATION_ON_CLOUD_RUN, "ROADMAPS_ENV": "dev"},
        [MIGRATION],
    ),
}


@pytest.mark.parametrize(
    ("load", "environ", "named"), CLOUD_RUN_BAD.values(), ids=list(CLOUD_RUN_BAD)
)
def test_cloud_run_refuses_a_database_it_must_not_reach(
    load: Callable[[dict[str, str]], object], environ: dict[str, str], named: list[str]
) -> None:
    with pytest.raises(SettingsError) as raised:
        load(environ)

    assert raised.value.invalid == named
    assert "SECRET-PASSWORD" not in str(raised.value)


PUBLIC = {
    "ROADMAPS_SERVE_MODE": "public",
    "ROADMAPS_DATABASE_URL": URL,
    "ROADMAPS_ALLOWED_HOSTS": "public.example",
}


@pytest.mark.parametrize("mode", [None, "editor"])
def test_editor_is_the_default_serve_mode(mode: str | None) -> None:
    environ = VALID if mode is None else {**VALID, "ROADMAPS_SERVE_MODE": mode}

    assert isinstance(load_settings(environ), EditorSettings)


def test_public_mode_needs_neither_the_editor_s_origin_nor_a_sign_in_provider() -> None:
    settings = load_settings(PUBLIC)

    assert isinstance(settings, PublicSettings)
    assert settings.environment is Environment.PRODUCTION
    assert settings.allowed_hosts == ("public.example",)
    assert settings.database_url == URL
    assert settings.sends_hsts


# Public mode holds only the settings every mode shares, so no editor, session or sign-in
# setting, today's or a later one's, can reach the public host's service (STY-118 D3); it
# names each other `ROADMAPS_` one present, even empty, never its value.
PUBLIC_REFUSED = {
    "the editor's origin": ("ROADMAPS_EDITOR_ORIGIN", "SECRET-PASSWORD"),
    "a later sign-in setting, empty": ("ROADMAPS_ENTRA_CLIENT_SECRET", ""),
}


@pytest.mark.parametrize(("name", "value"), PUBLIC_REFUSED.values(), ids=PUBLIC_REFUSED)
def test_public_mode_refuses_every_setting_it_does_not_share(name: str, value: str) -> None:
    with pytest.raises(SettingsError) as raised:
        load_settings({**PUBLIC, name: value})

    assert raised.value.invalid == [name]
    assert "SECRET-PASSWORD" not in str(raised.value)


def test_public_mode_takes_every_setting_it_shares() -> None:
    settings = load_settings(
        {**PUBLIC, "ROADMAPS_ENV": "test", "ROADMAPS_SERVICE_NAME": "roadmaps-public"}
    )

    assert isinstance(settings, PublicSettings)
    assert settings.service_name == "roadmaps-public"


def test_public_mode_still_checks_the_settings_every_mode_shares() -> None:
    with pytest.raises(SettingsError) as raised:
        load_settings({**PUBLIC, "ROADMAPS_ALLOWED_HOSTS": "*", "ROADMAPS_DATABASE_URL": ""})

    assert raised.value.invalid == ["ROADMAPS_DATABASE_URL", "ROADMAPS_ALLOWED_HOSTS"]


# (environment, Cloud Run marker) -> whether public mode sends HSTS: it has no editor
# origin, so it leaves HSTS out only on a developer's own machine.
PUBLIC_HSTS = {
    "local": ({"ROADMAPS_ENV": "local"}, False),
    "local on Cloud Run": (
        {"ROADMAPS_ENV": "local", "K_SERVICE": "public", DATABASE: CLOUD_SQL_URL},
        True,
    ),
    "test": ({"ROADMAPS_ENV": "test"}, True),
}


@pytest.mark.parametrize("case", PUBLIC_HSTS.values(), ids=PUBLIC_HSTS)
def test_public_mode_sends_hsts_everywhere_but_a_developer_s_machine(
    case: tuple[dict[str, str], bool],
) -> None:
    changes, expected = case
    assert load_settings({**PUBLIC, **changes}).sends_hsts is expected
