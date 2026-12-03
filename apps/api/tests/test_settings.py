"""Settings come from environment variables only and fail closed."""

from dataclasses import fields
from pathlib import Path
from uuid import UUID

import pytest

from roadmaps_api.settings import (
    CLOUD_RUN_MARKERS,
    EditorSettings,
    Environment,
    PublicSettings,
    SettingsError,
    admits_mock,
    load_settings,
    mock_refusals,
    parse_loopback_ip_http_origin,
)
from tests.support import load_editor_settings

URL = "postgresql+psycopg://roadmaps:SECRET-PASSWORD@db.example:5432/roadmaps"
DATABASE = "ROADMAPS_DATABASE_URL"
MOCK = "ROADMAPS_LOCAL_MOCK_OIDC_URL"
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
    assert settings.session_cookie_name == "__Host-session"
    assert settings.transaction_cookie_prefix == "__Host-tx-"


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


def test_a_local_environment_serves_the_live_openapi() -> None:
    settings = load_editor_settings(
        {
            **VALID,
            "ROADMAPS_ENV": "local",
            "ROADMAPS_ALLOWED_HOSTS": "localhost, 127.0.0.1",
            "ROADMAPS_EDITOR_ORIGIN": "http://localhost:5173",
        }
    )

    assert settings.serves_live_openapi
    assert settings.allowed_hosts == ("localhost", "127.0.0.1")
    assert settings.editor_origin == "http://localhost:5173"
    assert not settings.cookie_secure
    assert settings.session_cookie_name == "roadmaps-5173-session"
    tx_id = UUID("01950000-0000-7000-8000-000000000001")
    assert settings.transaction_cookie_name(tx_id) == f"roadmaps-5173-tx-{tx_id.hex}"


def test_local_and_test_allow_omitting_google_and_enabling_loopback_mock() -> None:
    base = {
        "ROADMAPS_DATABASE_URL": URL,
        "ROADMAPS_ALLOWED_HOSTS": "localhost,127.0.0.1",
        "ROADMAPS_EDITOR_ORIGIN": "http://localhost:21640",
    }
    for env in ("local", "test"):
        without_providers = load_editor_settings({**base, "ROADMAPS_ENV": env})
        assert without_providers.google_client_id is None
        assert without_providers.google_client_secret is None
        assert without_providers.google_allowed_hd == ()
        assert without_providers.local_mock_oidc_url is None

        with_mock = load_editor_settings(
            {
                **base,
                "ROADMAPS_ENV": env,
                "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:21646",
            }
        )
        assert with_mock.local_mock_oidc_url == "http://127.0.0.1:21646"

    # Cloud Run never prefixes cookies with a local port even if ROADMAPS_ENV=local.
    for marker in CLOUD_RUN_MARKERS:
        cloud_run_local = load_editor_settings(
            {**VALID, "ROADMAPS_ENV": "local", marker: "roadmaps-api"}
        )
        assert cloud_run_local.cookie_secure
        assert cloud_run_local.session_cookie_name == "__Host-session"
        assert cloud_run_local.transaction_cookie_prefix == "__Host-tx-"


# (environment, on Cloud Run, editor origin) -> (cookie_secure, session name, tx prefix).
# Only local, off Cloud Run, over plain HTTP to a loopback host drops `Secure` and
# `__Host-` (CHO-067 D1); every other mode fails closed with both.
COOKIE_MODES = {
    "local http localhost": (
        (Environment.LOCAL, False, "http://localhost:5173"),
        (False, "roadmaps-5173-session", "roadmaps-5173-tx-"),
    ),
    "local http localhost on the default port": (
        (Environment.LOCAL, False, "http://localhost"),
        (False, "roadmaps-80-session", "roadmaps-80-tx-"),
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
    "local https non-loopback": (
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
    "production http localhost": (
        (Environment.PRODUCTION, False, "http://localhost:5173"),
        (True, "__Host-session", "__Host-tx-"),
    ),
    "production https": (
        (Environment.PRODUCTION, False, "https://api.example"),
        (True, "__Host-session", "__Host-tx-"),
    ),
    "dev http localhost": (
        (Environment.DEV, False, "http://localhost:5173"),
        (True, "__Host-session", "__Host-tx-"),
    ),
    "dev https on Cloud Run": (
        (Environment.DEV, True, "https://api.example"),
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
        {"ROADMAPS_EDITOR_ORIGIN": "HTTPS://API.EXAMPLE"},
        "https://api.example",
    ),
    "default https port 443 stripped": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:443"},
        "https://api.example",
    ),
    "non-default https port preserved": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:8443"},
        "https://api.example:8443",
    ),
    "default http port 80 stripped in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_EDITOR_ORIGIN": "http://localhost:80"},
        "http://localhost",
    ),
    "non-default http port preserved in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_EDITOR_ORIGIN": "http://localhost:21640"},
        "http://localhost:21640",
    ),
    "port 443 preserved on http in test": (
        {"ROADMAPS_ENV": "test", "ROADMAPS_EDITOR_ORIGIN": "http://localhost:443"},
        "http://localhost:443",
    ),
    "port 80 preserved on https": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:80"},
        "https://api.example:80",
    ),
    "IPv6 literal with port in local": (
        {"ROADMAPS_ENV": "local", "ROADMAPS_EDITOR_ORIGIN": "http://[::1]:5173"},
        "http://[::1]:5173",
    ),
    "IPv6 literal with default https port stripped when listed": (
        {
            "ROADMAPS_ALLOWED_HOSTS": "[::1]",
            "ROADMAPS_EDITOR_ORIGIN": "https://[::1]:443",
        },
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
    "an empty serve mode": ({"ROADMAPS_SERVE_MODE": ""}, ["ROADMAPS_SERVE_MODE"]),
    "an empty environment": ({"ROADMAPS_ENV": ""}, ["ROADMAPS_ENV"]),
    "an unset database URL": ({"ROADMAPS_DATABASE_URL": None}, ["ROADMAPS_DATABASE_URL"]),
    "an empty database URL": ({"ROADMAPS_DATABASE_URL": " "}, ["ROADMAPS_DATABASE_URL"]),
    "a database URL for another driver": (
        {"ROADMAPS_DATABASE_URL": "postgresql://u:SECRET-PASSWORD@db/x"},
        ["ROADMAPS_DATABASE_URL"],
    ),
    "a database URL SQLAlchemy cannot parse": (
        {"ROADMAPS_DATABASE_URL": "postgresql+psycopg://u:p@s:SECRET-PASSWORD@db/x"},
        ["ROADMAPS_DATABASE_URL"],
    ),
    "a database URL whose port is not a number": (
        {"ROADMAPS_DATABASE_URL": "postgresql+psycopg://u:p@db:SECRET-PASSWORD/x"},
        ["ROADMAPS_DATABASE_URL"],
    ),
    "unset allowed hosts": ({"ROADMAPS_ALLOWED_HOSTS": None}, ["ROADMAPS_ALLOWED_HOSTS"]),
    "empty allowed hosts": ({"ROADMAPS_ALLOWED_HOSTS": ""}, ["ROADMAPS_ALLOWED_HOSTS"]),
    "an empty entry among the hosts": (
        {"ROADMAPS_ALLOWED_HOSTS": "api.example,,b.example"},
        ["ROADMAPS_ALLOWED_HOSTS"],
    ),
    **{
        f"{pattern} among the hosts with ROADMAPS_ENV {environment or 'unset'}": (
            {"ROADMAPS_ENV": environment, "ROADMAPS_ALLOWED_HOSTS": f"localhost,{pattern}"},
            ["ROADMAPS_ALLOWED_HOSTS"],
        )
        for pattern in ("*", "*.example")
        for environment in ("local", "test", "production", None)
    },
    # No API process holds the migration login, in any environment (STY-091 S3, D31).
    **{
        f"the migration login's URL with ROADMAPS_ENV {environment or 'unset'}": (
            {"ROADMAPS_ENV": environment, "ROADMAPS_MIGRATION_DATABASE_URL": URL},
            ["ROADMAPS_MIGRATION_DATABASE_URL"],
        )
        for environment in ("local", "test", "production", None)
    },
    "an empty migration login's URL": (
        {"ROADMAPS_MIGRATION_DATABASE_URL": ""},
        ["ROADMAPS_MIGRATION_DATABASE_URL"],
    ),
    # No API process holds the purge login, in any environment (STY-106 D15).
    **{
        f"the purge login's URL with ROADMAPS_ENV {environment or 'unset'}": (
            {"ROADMAPS_ENV": environment, "ROADMAPS_PURGE_DATABASE_URL": URL},
            ["ROADMAPS_PURGE_DATABASE_URL"],
        )
        for environment in ("local", "test", "production", None)
    },
    "an empty purge login's URL": (
        {"ROADMAPS_PURGE_DATABASE_URL": ""},
        ["ROADMAPS_PURGE_DATABASE_URL"],
    ),
    # Google OIDC settings required in production / unset / invalid / Cloud Run (D8).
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
    **{
        f"missing Google settings in {env} with {marker} set": (
            {
                "ROADMAPS_ENV": env,
                marker: "1",
                "ROADMAPS_GOOGLE_CLIENT_ID": None,
                "ROADMAPS_GOOGLE_CLIENT_SECRET": None,
                "ROADMAPS_GOOGLE_ALLOWED_HD": None,
            },
            [
                "ROADMAPS_GOOGLE_CLIENT_ID",
                "ROADMAPS_GOOGLE_CLIENT_SECRET",
                "ROADMAPS_GOOGLE_ALLOWED_HD",
            ],
        )
        for env in ("local", "test")
        for marker in CLOUD_RUN_MARKERS
    },
    # The mock's URL names a literal loopback IP, where its endpoints are pinned (STY-124 D3).
    "a mock URL named localhost in local": (
        {
            "ROADMAPS_ENV": "local",
            "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://localhost:8001",
        },
        ["ROADMAPS_LOCAL_MOCK_OIDC_URL"],
    ),
    # The local mock provider refused where `admits_mock` does not hold (S4, D5, D8; STY-124).
    **{
        f"local mock OIDC URL with ROADMAPS_ENV {environment or 'unset'}": (
            {
                "ROADMAPS_ENV": environment,
                "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
            },
            ["ROADMAPS_LOCAL_MOCK_OIDC_URL"]
            if environment != "staging"
            else ["ROADMAPS_ENV", "ROADMAPS_LOCAL_MOCK_OIDC_URL"],
        )
        for environment in ("production", None, "staging")
    },
    **{
        f"local mock OIDC URL in {env} with {marker} set": (
            {
                "ROADMAPS_ENV": env,
                marker: "1",
                "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
            },
            ["ROADMAPS_LOCAL_MOCK_OIDC_URL"],
        )
        for env in ("local", "test")
        for marker in CLOUD_RUN_MARKERS
    },
    "non-loopback local mock OIDC URL in local": (
        {
            "ROADMAPS_ENV": "local",
            "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://evil.example:8001",
        },
        ["ROADMAPS_LOCAL_MOCK_OIDC_URL"],
    ),
    "https local mock OIDC URL with path in local": (
        {
            "ROADMAPS_ENV": "local",
            "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001/extra",
        },
        ["ROADMAPS_LOCAL_MOCK_OIDC_URL"],
    ),
    "an OTLP endpoint that is not an HTTP URL": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": "SECRET-PASSWORD"},
        ["OTEL_EXPORTER_OTLP_ENDPOINT"],
    ),
    "an OTLP endpoint of a slash alone": (
        {"OTEL_EXPORTER_OTLP_ENDPOINT": "/"},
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
    "an empty service name": ({"ROADMAPS_SERVICE_NAME": ""}, ["ROADMAPS_SERVICE_NAME"]),
    "several bad settings": (
        {"ROADMAPS_ENV": "prod", "ROADMAPS_DATABASE_URL": None, "ROADMAPS_ALLOWED_HOSTS": None},
        ["ROADMAPS_ENV", "ROADMAPS_DATABASE_URL", "ROADMAPS_ALLOWED_HOSTS"],
    ),
    "an unset editor origin": ({"ROADMAPS_EDITOR_ORIGIN": None}, ["ROADMAPS_EDITOR_ORIGIN"]),
    "an empty editor origin": ({"ROADMAPS_EDITOR_ORIGIN": " "}, ["ROADMAPS_EDITOR_ORIGIN"]),
    "an editor origin with a trailing slash": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example/"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with a path": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example/app"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with a query": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example?a=1"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with an empty query mark": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example?"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with a fragment": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example#top"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with an empty fragment mark": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example#"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with userinfo": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://user:SECRET-PASSWORD@api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with empty userinfo": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://@api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with a wildcard": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://*.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with a non-http scheme": (
        {"ROADMAPS_EDITOR_ORIGIN": "ftp://api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin without scheme separator": (
        {"ROADMAPS_EDITOR_ORIGIN": "https:api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with no host": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://:443"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with empty port": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with port zero": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:0"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with port out of range": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:65536"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with non-numeric port": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:SECRET-PASSWORD"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with signed port": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:+443"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with leading-zero port": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api.example:0443"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin with internal whitespace": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://api .example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an http editor origin in production": (
        {"ROADMAPS_ENV": "production", "ROADMAPS_EDITOR_ORIGIN": "http://api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an http editor origin with ROADMAPS_ENV unset": (
        {"ROADMAPS_EDITOR_ORIGIN": "http://api.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an http editor origin with invalid ROADMAPS_ENV": (
        {"ROADMAPS_ENV": "staging", "ROADMAPS_EDITOR_ORIGIN": "http://api.example"},
        ["ROADMAPS_ENV", "ROADMAPS_EDITOR_ORIGIN"],
    ),
    **{
        f"an http editor origin in {env} with {marker} set": (
            {"ROADMAPS_ENV": env, marker: "1", "ROADMAPS_EDITOR_ORIGIN": "http://api.example"},
            ["ROADMAPS_EDITOR_ORIGIN"],
        )
        for env in ("local", "test")
        for marker in CLOUD_RUN_MARKERS
    },
    "an editor origin whose host is not in allowed hosts in production": (
        {"ROADMAPS_ENV": "production", "ROADMAPS_EDITOR_ORIGIN": "https://other.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin whose host is not in allowed hosts when ROADMAPS_ENV unset": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://other.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    **{
        f"an editor origin host outside allowed hosts in {env} with {marker} set": (
            {"ROADMAPS_ENV": env, marker: "1", "ROADMAPS_EDITOR_ORIGIN": "https://other.example"},
            ["ROADMAPS_EDITOR_ORIGIN"],
        )
        for env in ("local", "test")
        for marker in CLOUD_RUN_MARKERS
    },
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
        ("http://localhost:8001", None),
        ("http://[::1]:8001", "http://[::1]:8001"),
        ("http://0.0.0.0:8001", None),
        ("http://[::]:8001", None),
        ("http://[0:0:0:0:0:0:0:0]:8001", None),
        ("http://[::ffff:0.0.0.0]:8001", None),
        ("https://127.0.0.1:8001", None),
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
    "test on Cloud Run": ((Environment.TEST, True), False),
    "dev on Cloud Run": ((Environment.DEV, True), True),
    "production on Cloud Run": ((Environment.PRODUCTION, True), False),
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
    "test": ({"ROADMAPS_ENV": "test"}, []),
    "dev on Cloud Run": ({"ROADMAPS_ENV": "dev", "K_SERVICE": "x"}, []),
    "unset": ({}, ["ROADMAPS_ENV"]),
    "unknown": ({"ROADMAPS_ENV": "SECRET-PASSWORD"}, ["ROADMAPS_ENV"]),
    "production": ({"ROADMAPS_ENV": "production"}, ["ROADMAPS_ENV"]),
    "dev off Cloud Run": ({"ROADMAPS_ENV": "dev"}, ["ROADMAPS_ENV"]),
    "production on Cloud Run": (
        {"ROADMAPS_ENV": "production", "CLOUD_RUN_JOB": "SECRET-PASSWORD"},
        ["ROADMAPS_ENV", "CLOUD_RUN_JOB"],
    ),
    **{
        f"{environment} with {marker}": (
            {"ROADMAPS_ENV": environment, marker: value},
            [marker],
        )
        for environment in ("local", "test")
        for marker in CLOUD_RUN_MARKERS
        for value in ("SECRET-PASSWORD", "")
    },
}


@pytest.mark.parametrize(("environ", "named"), MOCK_REFUSALS.values(), ids=MOCK_REFUSALS)
def test_the_mock_s_tools_name_what_refuses_them(environ: dict[str, str], named: list[str]) -> None:
    assert mock_refusals(environ) == named


# Hosted `dev` as its Cloud Run service sets it: the loopback database and mock beside
# the app, the editor's own HTTPS origin, and no Google setting (STY-124 S1).
DEV_URL = "postgresql+psycopg://roadmaps_app_login:SECRET-PASSWORD@127.0.0.1:5432/roadmaps"
DEV_HOSTED = {
    "ROADMAPS_ENV": "dev",
    "K_SERVICE": "roadmaps-dev",
    "ROADMAPS_DATABASE_URL": DEV_URL,
    "ROADMAPS_ALLOWED_HOSTS": "dev.example",
    "ROADMAPS_EDITOR_ORIGIN": "https://dev.example",
    "ROADMAPS_LOCAL_MOCK_OIDC_URL": "http://127.0.0.1:8001",
}


def test_hosted_dev_admits_the_loopback_mock_and_keeps_every_production_rule() -> None:
    settings = load_editor_settings(DEV_HOSTED)

    assert settings.environment is Environment.DEV
    assert settings.admits_mock
    assert settings.local_mock_oidc_url == "http://127.0.0.1:8001"
    assert settings.google_client_id is None
    assert not settings.writes_messages
    assert not settings.serves_live_openapi
    assert settings.cookie_secure
    assert settings.sends_hsts
    assert settings.session_cookie_name == "__Host-session"
    assert settings.transaction_cookie_prefix == "__Host-tx-"


def test_dev_off_cloud_run_takes_production_s_rules() -> None:
    settings = load_editor_settings({**VALID, "ROADMAPS_ENV": "dev"})

    assert settings.environment is Environment.DEV
    assert not settings.admits_mock
    assert settings.google_client_id == "test-google-client-id"
    assert not settings.writes_messages
    assert not settings.serves_live_openapi
    assert settings.cookie_secure
    assert settings.sends_hsts


DEV_BAD = {
    **{
        f"{name} in hosted dev": ({name: value}, [name])
        for name, value in {
            "ROADMAPS_GOOGLE_CLIENT_ID": "SECRET-PASSWORD",
            "ROADMAPS_GOOGLE_CLIENT_SECRET": "SECRET-PASSWORD",
            "ROADMAPS_GOOGLE_ALLOWED_HD": "wales.nhs.uk",
            # No Entra setting exists yet; any the API gains is refused in `dev` too.
            "ROADMAPS_ENTRA_CLIENT_ID": "SECRET-PASSWORD",
        }.items()
    },
    "every Google setting in hosted dev": (
        {key: value for key, value in VALID.items() if key.startswith("ROADMAPS_GOOGLE_")},
        [
            "ROADMAPS_GOOGLE_ALLOWED_HD",
            "ROADMAPS_GOOGLE_CLIENT_ID",
            "ROADMAPS_GOOGLE_CLIENT_SECRET",
        ],
    ),
    "an empty Google setting in hosted dev": (
        {"ROADMAPS_GOOGLE_CLIENT_ID": ""},
        ["ROADMAPS_GOOGLE_CLIENT_ID"],
    ),
    **{
        f"a database {what} in hosted dev": ({"ROADMAPS_DATABASE_URL": url}, [DATABASE])
        for what, url in {
            "on another host": URL,
            "named localhost": DEV_URL.replace("127.0.0.1", "localhost"),
            "with a query": f"{DEV_URL}?host=db.example",
        }.items()
    },
    **{
        f"a mock URL {what} in hosted dev": ({"ROADMAPS_LOCAL_MOCK_OIDC_URL": url}, [MOCK])
        for what, url in {
            "unset": None,
            "empty": " ",
            "named localhost": "http://localhost:8001",
            "over HTTPS": "https://127.0.0.1:8001",
            "on another host": "http://mock.example:8001",
            "with a path": "http://127.0.0.1:8001/SECRET-PASSWORD",
        }.items()
    },
    # libpq would take another address from its environment than the URL's (STY-124 S1).
    **{
        f"{name} in hosted dev": ({name: "SECRET-PASSWORD"}, [name])
        for name in ("PGHOSTADDR", "PGSERVICE")
    },
    "an http editor origin in hosted dev": (
        {"ROADMAPS_EDITOR_ORIGIN": "http://dev.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
    "an editor origin outside the allowed hosts in hosted dev": (
        {"ROADMAPS_EDITOR_ORIGIN": "https://other.example"},
        ["ROADMAPS_EDITOR_ORIGIN"],
    ),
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
    environ = {**DEV_HOSTED, **changes}
    environ = {name: value for name, value in environ.items() if value is not None}

    with pytest.raises(SettingsError) as raised:
        load_settings(environ)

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
PUBLIC_REFUSED = [
    "ROADMAPS_EDITOR_ORIGIN",
    "ROADMAPS_GOOGLE_CLIENT_ID",
    "ROADMAPS_GOOGLE_CLIENT_SECRET",
    "ROADMAPS_GOOGLE_ALLOWED_HD",
    "ROADMAPS_LOCAL_MOCK_OIDC_URL",
    "ROADMAPS_ENTRA_CLIENT_SECRET",
]


@pytest.mark.parametrize("name", PUBLIC_REFUSED)
@pytest.mark.parametrize("value", ["SECRET-PASSWORD", ""])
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
    "local on Cloud Run": ({"ROADMAPS_ENV": "local", "K_SERVICE": "public"}, True),
    "test": ({"ROADMAPS_ENV": "test"}, True),
    "dev on Cloud Run": (
        {"ROADMAPS_ENV": "dev", "K_SERVICE": "public", "ROADMAPS_DATABASE_URL": DEV_URL},
        True,
    ),
    "production": ({}, True),
}


@pytest.mark.parametrize("case", PUBLIC_HSTS.values(), ids=PUBLIC_HSTS)
def test_public_mode_sends_hsts_everywhere_but_a_developer_s_machine(
    case: tuple[dict[str, str], bool],
) -> None:
    changes, expected = case
    assert load_settings({**PUBLIC, **changes}).sends_hsts is expected
