"""STY-104 S1, S4: `roadmaps-create-tenant` against PostgreSQL, as the platform login.

A hosted run meets stubs of the metadata server and Secret Manager, and its Cloud SQL
connection is answered by the test's own server.
"""

import base64
import json
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import psycopg
import pytest
from sqlalchemy import select
from sqlalchemy.engine import make_url

from roadmaps_api import google_metadata
from roadmaps_api.authz import SHIPPED_ROLE_NAMES, SHIPPED_ROLES
from roadmaps_api.models import (
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Invitation,
    PlatformAuditLog,
    Role,
    RolePermission,
    Tenant,
    TenantScope,
)
from roadmaps_api.platform import delivery, launch
from roadmaps_api.platform.create_tenant import main
from roadmaps_api.services.invitations import hash_invitation_token
from roadmaps_api.settings import ENV, GOOGLE_ALLOWED_HD, PLATFORM_DATABASE_URL
from tests import harness
from tests.google_stub import StubServer, serving_stub
from tests.platform.support import EXECUTION, JOB_ENVIRON, LOCAL_ENVIRON, MOUNTED, PROJECT
from tests.support import CLOUD_SQL_URL, PLANTED, Lines
from tools.bootstrap_database import libpq_url

EMAIL = "first.admin@dhcw.example"
CLOUD_SQL_HOST = make_url(CLOUD_SQL_URL).host
ACCEPT = "https://roadmaps.example/#/invitations/accept?token="


def _argv(**changes: str | None) -> list[str]:
    options = {
        "tenant_slug": "dhcw",
        "name_en": "Digital Health and Care Wales",
        "name_cy": "Iechyd a Gofal Digidol Cymru",
        "email": EMAIL,
        "provider": "google",
        "reason": "OPS-1",
    } | changes
    return [
        part
        for name, value in options.items()
        if value is not None
        for part in (f"--{name.replace('_', '-')}", value)
    ]


@pytest.fixture
def local_environ(database_url: str, worker_database: str) -> dict[str, str]:  # noqa: ARG001 - empties the tables
    return {**LOCAL_ENVIRON, PLATFORM_DATABASE_URL: harness.platform_url(worker_database)}


@dataclass(frozen=True)
class Hosted:
    secrets: StubServer

    def run(self, argv: list[str] | None = None, *, execution: str = EXECUTION) -> int:
        return main(
            _argv() if argv is None else argv, {**JOB_ENVIRON, "CLOUD_RUN_EXECUTION": execution}
        )

    def delivered(self) -> list[dict[str, str]]:
        return [
            json.loads(base64.b64decode(json.loads(sent.body)["payload"]["data"]))
            for sent in self.secrets.requests
        ]


@pytest.fixture
def hosted(
    database_url: str,  # noqa: ARG001 - empties the tables
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,  # noqa: ANN401 - pytest's own
) -> Iterator[Hosted]:
    mounted = tmp_path / "platform.json"
    mounted.write_text(json.dumps(MOUNTED), encoding="utf-8")
    monkeypatch.setattr(launch, "CONFIG_FILE", mounted)
    monkeypatch.setattr(launch, "is_isolated", lambda: True)

    real = psycopg.connect

    def connect(*args: Any, **params: Any) -> Any:  # noqa: ANN401 - libpq's
        # The harness's own connections go where they say.
        if params.get("host") != CLOUD_SQL_HOST:
            return real(*args, **params)
        return real(libpq_url(harness.platform_url(worker_database)), context=params["context"])

    monkeypatch.setattr(psycopg, "connect", connect)
    token = StubServer(json.dumps({"access_token": "a-token"}).encode())
    project = StubServer(PROJECT.encode())
    secrets = StubServer(
        json.dumps({"name": "projects/1/secrets/platform-operator-output/versions/7"}).encode()
    )
    with (
        serving_stub(token) as token_url,
        serving_stub(project) as project_url,
        serving_stub(secrets) as secrets_url,
    ):
        monkeypatch.setattr(google_metadata, "TOKEN_URL", token_url)
        monkeypatch.setattr(google_metadata, "PROJECT_ID_URL", project_url)
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", secrets_url)
        yield Hosted(secrets)


def _tenants(database: str) -> list[str]:
    with harness.admin_session(database) as session:
        return list(session.scalars(select(Tenant.slug)))


def test_a_job_creates_a_tenant_with_its_shipped_roles_and_first_admin_invitation(
    hosted: Hosted, worker_database: str, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    assert hosted.run(_argv(email=f"  {EMAIL.upper()} ")) == 0

    [output] = hosted.delivered()
    assert (output["execution_id"], output["command"]) == (EXECUTION, "create-tenant")
    token = output["invitation_url"].removeprefix(ACCEPT)
    # 256 bits, as base64 without its padding.
    assert len(token) == 43

    with harness.admin_session(worker_database) as session:
        tenant = session.scalars(select(Tenant)).one()
        assert (tenant.slug, tenant.name_en, tenant.name_cy) == (
            "dhcw",
            "Digital Health and Care Wales",
            "Iechyd a Gofal Digidol Cymru",
        )
        assert set(session.scalars(select(TenantScope.scope))) == {"access", "lists"}
        roles = {role.system_key: role for role in session.scalars(select(Role))}
        assert {key: role.name for key, role in roles.items()} == dict(SHIPPED_ROLE_NAMES)
        assert {
            key: set(
                session.scalars(
                    select(RolePermission.permission).where(RolePermission.role_id == role.id)
                )
            )
            for key, role in roles.items()
        } == {key: set(permissions) for key, permissions in SHIPPED_ROLES.items()}

        invitation = session.scalars(select(Invitation)).one()
        assert (invitation.email, invitation.provider) == (EMAIL, "google")
        assert invitation.role_id == roles["admin"].id
        assert invitation.token_hash == hash_invitation_token(token)
        assert invitation.expires_at - invitation.created_at == timedelta(days=7)
        assert (invitation.invited_by_kind, invitation.issued_by_platform_execution_id) == (
            "platform_job",
            EXECUTION,
        )

        change_set = session.scalars(select(ChangeSet)).one()
        assert (change_set.scope, change_set.actor_kind, change_set.actor_ref) == (
            "access",
            "platform_job",
            EXECUTION,
        )
        assert session.scalars(select(ChangeSetSignoff.change_set_id)).one() == change_set.id
        assert session.scalars(select(ChangeSummary)).first() is not None

        audit = session.scalars(select(PlatformAuditLog)).one()
        assert (audit.action, audit.actor_kind, audit.actor_ref) == (
            "tenant.created",
            "platform_job",
            EXECUTION,
        )
        assert (audit.target_id, audit.reason) == (tenant.id, "OPS-1")
        assert audit.details == {
            "tenant_id": str(tenant.id),
            "tenant_slug": "dhcw",
            "invitation_id": str(invitation.id),
            "provider": "google",
        }

        [event] = lines.read()
        assert event["message"] == "platform.tenant_created"
        assert {
            name: event[name]
            for name in ("execution_id", "tenant_id", "invitation_id", "provider", "secret_version")
        } == {
            "execution_id": EXECUTION,
            "tenant_id": str(tenant.id),
            "invitation_id": str(invitation.id),
            "provider": "google",
            "secret_version": "7",
        }

    # Raw, across every table: the token is stored nowhere, and the email only on the
    # invitation, which is purged (D12).
    rows = harness.stored_rows(worker_admin)
    assert [table for table, stored in rows.items() if token in stored] == []
    assert [table for table, stored in rows.items() if EMAIL in stored] == ["invitations"]


RUNS = {
    "success": (_argv(), 200, 0),
    "no delivery": (_argv(), 500, 1),
    "a refused argument": (_argv(email=f"{PLANTED}@elsewhere.example"), 200, 2),
}


@pytest.mark.parametrize(("argv", "status", "code"), RUNS.values(), ids=RUNS)
def test_a_job_writes_no_link_token_or_argument_to_its_output(
    hosted: Hosted, capfd: pytest.CaptureFixture[str], argv: list[str], status: int, code: int
) -> None:
    """D1's standing test, on the process's own file descriptors."""
    hosted.secrets.status = status

    assert hosted.run(argv) == code

    out, err = capfd.readouterr()
    assert err == ""
    assert len(out.splitlines()) == 1
    links = [output["invitation_url"] for output in hosted.delivered()]
    assert len(links) == (0 if code == 2 else 1)
    tokens = [link.removeprefix(ACCEPT) for link in links]
    # The provider's name, which an event may hold, is the one value left out.
    given = {value for value in argv if not value.startswith("--")} - {"google"}
    assert [kept for kept in (*tokens, ACCEPT, *given) if kept in out] == []


def test_nothing_commits_whose_link_was_not_handed_over(
    hosted: Hosted, worker_admin: psycopg.Connection
) -> None:
    before = harness.stored_rows(worker_admin)
    hosted.secrets.status = 500

    assert hosted.run() == 1

    assert len(hosted.delivered()) == 1
    assert harness.stored_rows(worker_admin) == before


def test_a_job_applies_once_for_each_execution_and_slug(
    hosted: Hosted, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    assert hosted.run() == 0
    before = harness.stored_rows(worker_admin)

    assert hosted.run(_argv(tenant_slug="another")) == 1
    assert hosted.run(execution="roadmaps-create-tenant-second") == 1

    assert [line.get("code") for line in lines.read()] == [
        None,
        "execution.already_applied",
        "tenant.slug_taken",
    ]
    assert harness.stored_rows(worker_admin) == before
    # Neither handed over a link that opens nothing.
    assert len(hosted.delivered()) == 1


def test_a_job_whose_login_may_not_create_a_tenant_fails(
    hosted: Hosted, worker_database: str, monkeypatch: pytest.MonkeyPatch, lines: Lines
) -> None:
    monkeypatch.setattr(harness, "platform_url", harness.app_url)

    assert hosted.run() == 1

    [failed] = lines.read()
    assert (failed["message"], failed["sqlstate"]) == ("platform.failed", "42501")
    assert hosted.delivered() == []
    assert _tenants(worker_database) == []


def test_a_developer_s_command_prints_the_link_last(
    local_environ: dict[str, str], worker_database: str, capfd: pytest.CaptureFixture[str]
) -> None:
    assert main(_argv(provider="local_mock"), local_environ) == 0

    event, link = capfd.readouterr().out.splitlines()
    assert json.loads(event)["message"] == "platform.tenant_created"
    token = link.removeprefix("http://localhost:5173/#/invitations/accept?token=")
    with harness.admin_session(worker_database) as session:
        assert session.scalars(select(Invitation.token_hash)).one() == hash_invitation_token(token)

    # A test run hands its link to no one.
    argv = _argv(tenant_slug="another", name_cy=None, reason=None)
    assert main(argv, local_environ | {ENV: "test"}) == 0
    assert len(capfd.readouterr().out.splitlines()) == 1


BAD_ARGUMENTS = {
    "a slug out of form": ({"tenant_slug": "DHCW"}, "--tenant-slug"),
    "a reserved slug": ({"tenant_slug": "sign-in"}, "--tenant-slug"),
    "a blank name": ({"name_en": " "}, "--name-en"),
    "a name too long": ({"name_en": "a" * 301}, "--name-en"),
    "a name of two lines": ({"name_cy": "a\nb"}, "--name-cy"),
    "no address": ({"email": PLANTED}, "--email"),
    "an address outside ASCII": ({"email": "\u212aate@dhcw.example"}, "--email"),
    "the mock's address off its domains": (
        {"provider": "local_mock", "email": "a@nhs.wales"},
        "--email",
    ),
    "a Google address off its domains": ({"email": "a@sub.dhcw.example"}, "--email"),
    "Entra": ({"provider": "entra"}, "--provider"),
    "no provider there is": ({"provider": PLANTED}, "--provider"),
    "a blank reason": ({"reason": ""}, "--reason"),
    "a reason too long": ({"reason": "a" * 1001}, "--reason"),
    "a reason no column holds": ({"reason": "\udcff"}, "--reason"),
}


@pytest.mark.parametrize(("changes", "name"), BAD_ARGUMENTS.values(), ids=BAD_ARGUMENTS)
def test_an_argument_is_refused_by_name_before_the_database(
    changes: dict[str, str | None], name: str, lines: Lines
) -> None:
    environ = {**LOCAL_ENVIRON, GOOGLE_ALLOWED_HD: "dhcw.example"}

    assert main(_argv(**changes), environ) == 2

    [line] = lines.read()
    assert (line["message"], line["invalid_settings"]) == ("platform.invalid_arguments", [name])


def test_a_job_refuses_the_mock_provider(hosted: Hosted, lines: Lines) -> None:
    assert hosted.run(_argv(provider="local_mock")) == 2

    [line] = lines.read()
    assert "--provider" in line["invalid_settings"]


def test_the_database_holds_no_reserved_slug_and_every_shipped_role(
    local_environ: dict[str, str], worker_database: str
) -> None:
    with psycopg.connect(libpq_url(local_environ[PLATFORM_DATABASE_URL])) as connection:

        def create(slug: str, roles: dict[str, Any]) -> None:
            connection.execute(
                "SELECT * FROM public.create_tenant('execution', %s, 'Name', NULL, %s, %s,"
                " 'google', sha256('t'), sha256('r'), NULL)",
                (slug, json.dumps(roles), EMAIL),
            )

        role = {"name": "Role", "permissions": []}
        shipped = {str(key): role | {"name": key} for key in SHIPPED_ROLES}
        with connection.transaction(force_rollback=True):
            with pytest.raises(psycopg.errors.CheckViolation) as raised:
                create("sign-in", shipped)
            assert raised.value.diag.constraint_name == "ck_tenants_slug_not_reserved"
        for roles in ({}, {"admin": role}, shipped | {"other": role}):
            with (
                connection.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.InvalidParameterValue),
            ):
                create("dhcw", roles)
    assert _tenants(worker_database) == []
