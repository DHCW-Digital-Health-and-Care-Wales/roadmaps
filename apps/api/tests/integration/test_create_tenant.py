"""STY-104 S1, S4: `roadmaps-create-tenant` against PostgreSQL, as the platform login."""

import json
from datetime import timedelta
from typing import Any

import psycopg
import pytest
from sqlalchemy import select

from roadmaps_api.authz import SHIPPED_ROLE_NAMES, SHIPPED_ROLES
from roadmaps_api.models import (
    RESERVED_TENANT_SLUGS,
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
from roadmaps_api.platform.create_tenant import main
from roadmaps_api.services.invitations import hash_invitation_token
from roadmaps_api.settings import ENV, PLATFORM_DATABASE_URL
from tests import harness
from tests.platform.hosted import Hosted
from tests.platform.support import EXECUTION
from tests.support import PLANTED, Lines
from tools.bootstrap_database import libpq_url

EMAIL = "first.admin@dhcw.example"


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


def _tenants(database: str) -> list[str]:
    with harness.admin_session(database) as session:
        return list(session.scalars(select(Tenant.slug)))


def test_a_job_creates_a_tenant_with_its_shipped_roles_and_first_admin_invitation(
    hosted: Hosted, worker_database: str, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    assert hosted.run(main, _argv(email=f"  {EMAIL.upper()} ")) == 0

    [output] = hosted.delivered()
    assert (output["execution_id"], output["command"]) == (EXECUTION, "create-tenant")
    [token] = hosted.tokens()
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


# Each run's arguments, Secret Manager's status and the exit code.
RUNS = {
    "success": (_argv(), 200, 0),
    "no delivery": (_argv(), 500, 1),
    "a refused argument": (_argv(email=f"{PLANTED}@elsewhere.example"), 200, 2),
}


@pytest.mark.parametrize("run", RUNS.values(), ids=RUNS)
def test_a_job_writes_no_link_token_or_argument_to_its_output(
    hosted: Hosted,
    worker_admin: psycopg.Connection,
    capfd: pytest.CaptureFixture[str],
    run: tuple[list[str], int, int],
) -> None:
    """D1's standing test."""
    argv, status, code = run
    before = harness.stored_rows(worker_admin)
    hosted.secrets.status = status

    assert hosted.run(main, argv) == code

    hosted.assert_only_an_event_printed(capfd, argv)
    assert len(hosted.tokens()) == (0 if code == 2 else 1)
    # Nothing commits whose link was not handed over.
    assert (harness.stored_rows(worker_admin) == before) == (code != 0)


def test_a_job_applies_once_for_each_execution_and_slug(
    hosted: Hosted, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    assert hosted.run(main, _argv()) == 0
    before = harness.stored_rows(worker_admin)

    assert hosted.run(main, _argv(tenant_slug="another")) == 1
    assert hosted.run(main, _argv(), execution="roadmaps-create-tenant-second") == 1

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

    assert hosted.run(main, _argv()) == 1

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
        # The revision's list is the code's: the drift check compares no CHECK constraint.
        for slug in RESERVED_TENANT_SLUGS:
            with (
                connection.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.CheckViolation, match="slug_not_reserved"),
            ):
                create(slug, shipped)
        for roles in ({}, {"admin": role}, shipped | {"other": role}):
            with (
                connection.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.InvalidParameterValue),
            ):
                create("dhcw", roles)
    assert _tenants(worker_database) == []
