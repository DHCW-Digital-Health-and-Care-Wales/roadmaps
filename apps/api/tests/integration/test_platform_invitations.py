"""STY-263: `roadmaps-invite-admin` and `roadmaps-revoke-invitation` against PostgreSQL.

They run hosted as the platform login. Redeeming what `invite-admin` issues is
`test_invitation_redemption.py`'s (STY-262).
"""

import json
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import psycopg
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.models import (
    ChangeSet,
    ChangeSummary,
    Invitation,
    PlatformAuditLog,
)
from roadmaps_api.platform import invite_admin, revoke_invitation
from roadmaps_api.services.invitations import PENDING_LIMIT, hash_invitation_token
from tests import harness, seeding
from tests.platform.hosted import Hosted
from tests.platform.support import EXECUTION
from tests.support import PLANTED, Lines, until_a_lock_waits
from tools.bootstrap_database import libpq_url

EMAIL = "locked.out@dhcw.example"
ISSUING = ["--tenant-slug", "dhcw", "--email", EMAIL, "--provider", "google"]
REVOKING = ["--tenant-slug", "dhcw", "--email", EMAIL]
AN_EARLIER_JOB = "roadmaps-create-tenant-first"


@dataclass(frozen=True)
class Offers:
    """The tenant `dhcw`, whose Admin and co-Admin may invite, and who may seed its rows."""

    database: str
    tenant: UUID
    roles: dict[ShippedRoleKey, UUID]
    admin: UUID
    co_admin: UUID

    def seed(self, email: str = EMAIL, **state: Any) -> UUID:  # noqa: ANN401 - `seeding`'s
        """A Viewer's invitation by the co-Admin, or as `state` says."""
        by = {} if "platform_execution_id" in state else {"invited_by": self.co_admin}
        with harness.admin_session(self.database) as session:
            with seeding.access_change_set(session, self.tenant, f"offer-{uuid4()}"):
                offer = self.add(session, email, **by, **state)
            session.commit()
            return offer

    def add(self, session: Session, email: str, **state: Any) -> UUID:  # noqa: ANN401 - as above
        role = self.roles[ShippedRoleKey.VIEWER]
        return seeding.invitation(session, self.tenant, role, email, **state).id

    def set_co_admin(self, role: ShippedRoleKey) -> None:
        seeding.commit_membership_change(
            self.database, self.tenant, self.co_admin, role_id=self.roles[role]
        )


@pytest.fixture
def offers(database_url: str, worker_database: str) -> Offers:  # noqa: ARG001 - teardown
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "dhcw").id
        admin, co_admin = (seeding.person(session, name)[0].id for name in ("Admin", "Co Admin"))
        with seeding.access_change_set(session, tenant, "members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, tenant).items()}
            for person in (admin, co_admin):
                seeding.membership(session, tenant, person, roles[ShippedRoleKey.ADMIN])
        session.commit()
    return Offers(worker_database, tenant, roles, admin, co_admin)


def _revoker(database: str, invitation_id: UUID) -> tuple[str | None, str | None]:
    """The job that revoked it, or nothing."""
    with harness.admin_session(database) as session:
        invitation = session.get_one(Invitation, invitation_id)
        assert (invitation.revoked_at is None) == (invitation.revoked_by_kind is None)
        return invitation.revoked_by_kind, invitation.revoked_by_platform_execution_id


BY_THIS_JOB = ("platform_job", EXECUTION)
NOT_REVOKED = (None, None)


def _codes(lines: Lines) -> list[object]:
    return [line.get("code") for line in lines.read()]


def test_a_job_invites_an_admin_past_the_tenant_s_pending_limit(
    hosted: Hosted, offers: Offers, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    """S2, D13."""
    with harness.admin_session(offers.database) as session:
        with seeding.access_change_set(session, offers.tenant, "fill"):
            for n in range(PENDING_LIMIT):
                offers.add(session, f"cap-{n}@dhcw.example", invited_by=offers.admin)
        session.commit()
    argv = [*ISSUING, "--reason", "OPS-1"]
    argv[3] = f" {EMAIL.upper()} "

    assert hosted.run(invite_admin.main, argv) == 0

    [output] = hosted.delivered()
    assert (output["execution_id"], output["command"]) == (EXECUTION, "invite-admin")
    [token] = hosted.tokens()
    with harness.admin_session(offers.database) as session:
        invitation = session.scalars(select(Invitation).where(Invitation.email == EMAIL)).one()
        assert (invitation.tenant_id, invitation.provider) == (offers.tenant, "google")
        assert invitation.role_id == offers.roles[ShippedRoleKey.ADMIN]
        assert invitation.token_hash == hash_invitation_token(token)
        assert invitation.expires_at - invitation.created_at == timedelta(days=7)
        assert (invitation.invited_by_kind, invitation.issued_by_platform_execution_id) == (
            "platform_job",
            EXECUTION,
        )
        added_in = session.scalars(
            select(ChangeSet)
            .join(ChangeSummary, ChangeSummary.change_set_id == ChangeSet.id)
            .where(ChangeSummary.entity_id == invitation.id)
        ).one()
        assert (added_in.scope, added_in.actor_kind, added_in.actor_ref) == (
            "access",
            "platform_job",
            EXECUTION,
        )
        audit = session.scalars(select(PlatformAuditLog)).one()
        assert (audit.action, audit.actor_kind, audit.actor_ref) == (
            "invitation.issued",
            "platform_job",
            EXECUTION,
        )
        assert (audit.target_type, audit.target_id, audit.reason) == (
            "invitation",
            invitation.id,
            "OPS-1",
        )
        assert audit.details == {
            "tenant_id": str(offers.tenant),
            "tenant_slug": "dhcw",
            "invitation_id": str(invitation.id),
            "provider": "google",
        }
        [event] = lines.read()
        logged = ("message", "execution_id", "tenant_id", "invitation_id", "secret_version")
        assert [event[name] for name in logged] == [
            "platform.invitation_issued",
            EXECUTION,
            str(offers.tenant),
            str(invitation.id),
            "7",
        ]

    # Raw, across every table: the token is stored nowhere, and the email only on the
    # invitation, which is purged (STY-104 D12).
    rows = harness.stored_rows(worker_admin)
    assert [table for table, stored in rows.items() if token in stored] == []
    assert [table for table, stored in rows.items() if EMAIL in stored] == ["invitations"]


REFUSED = [*ISSUING[:3], f"{PLANTED}@elsewhere.example", *ISSUING[4:]]
# Each run's command, arguments, Secret Manager's status, exit code and links handed over.
RUNS = {
    "invited": (invite_admin.main, ISSUING, 200, 0, 1),
    "no delivery": (invite_admin.main, ISSUING, 500, 1, 1),
    "a refused argument": (invite_admin.main, REFUSED, 200, 2, 0),
    "revoked": (revoke_invitation.main, REVOKING, 200, 0, 0),
}


@pytest.mark.parametrize("run", RUNS.values(), ids=RUNS)
def test_a_job_writes_no_link_token_or_argument_to_its_output(
    hosted: Hosted,
    offers: Offers,
    worker_admin: psycopg.Connection,
    capfd: pytest.CaptureFixture[str],
    run: tuple[Callable[..., int], list[str], int, int, int],
) -> None:
    """STY-104 D1's and D9's standing test."""
    main, argv, status, code, links = run
    if main is revoke_invitation.main:
        offers.seed()
    before = harness.stored_rows(worker_admin)
    hosted.secrets.status = status

    assert hosted.run(main, argv) == code

    hosted.assert_only_an_event_printed(capfd, argv)
    assert len(hosted.tokens()) == links
    # Nothing commits whose link was not handed over.
    assert (harness.stored_rows(worker_admin) == before) == (code != 0)


@pytest.mark.parametrize("platform", [False, True], ids=["person", "platform"])
def test_an_email_with_a_valid_pending_invitation_is_refused_another(
    hosted: Hosted,
    offers: Offers,
    worker_admin: psycopg.Connection,
    lines: Lines,
    *,
    platform: bool,
) -> None:
    """D6, whoever issued it and however it was cased."""
    issuer = {"platform_execution_id": AN_EARLIER_JOB} if platform else {}
    offers.seed(EMAIL.title(), **issuer)
    before = harness.stored_rows(worker_admin)

    assert hosted.run(invite_admin.main, ISSUING) == 1

    assert _codes(lines) == ["invitation.already_pending"]
    assert harness.stored_rows(worker_admin) == before
    assert hosted.delivered() == []


def test_an_invitation_its_inviter_may_no_longer_make_is_revoked_and_never_revives(
    hosted: Hosted, offers: Offers, lines: Lines
) -> None:
    """D6: demote, `invite-admin`, restore."""
    first = offers.seed()
    # Neither is pending, so neither is touched.
    expired = offers.seed(issued_at=datetime.now(UTC) - timedelta(days=8))
    another = offers.seed("another@dhcw.example")
    offers.set_co_admin(ShippedRoleKey.VIEWER)

    assert hosted.run(invite_admin.main, ISSUING) == 0
    offers.set_co_admin(ShippedRoleKey.ADMIN)

    assert _revoker(offers.database, first) == BY_THIS_JOB
    assert _revoker(offers.database, expired) == NOT_REVOKED
    assert _revoker(offers.database, another) == NOT_REVOKED
    with harness.admin_session(offers.database) as session:
        issued = session.scalars(
            select(Invitation.id).where(Invitation.issued_by_platform_execution_id == EXECUTION)
        ).one()
        # One change set holds both.
        revoked_in, added_in = (
            session.scalars(
                select(ChangeSummary.change_set_id)
                .where(ChangeSummary.entity_id == entity, ChangeSummary.action == action)
                .distinct()
            ).one()
            for entity, action in ((first, "changed"), (issued, "added"))
        )
        audited = session.execute(select(PlatformAuditLog.action, PlatformAuditLog.target_id))
        assert {(action, target) for action, target in audited} == {
            ("invitation.revoked", first),
            ("invitation.issued", issued),
        }
    assert revoked_in == added_in
    [event] = lines.read()
    assert event["revoked_invitation_ids"] == [str(first)]


def test_a_job_applies_once_for_each_execution_and_only_to_a_known_tenant(
    hosted: Hosted, offers: Offers, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    """D15."""
    offers.seed("another@dhcw.example")
    revoking = [*REVOKING[:3], "another@dhcw.example"]
    assert hosted.run(invite_admin.main, ISSUING) == 0
    assert hosted.run(revoke_invitation.main, revoking) == 0
    before = harness.stored_rows(worker_admin)
    lines.read()

    for main, argv in ((invite_admin.main, ISSUING), (revoke_invitation.main, REVOKING)):
        assert hosted.run(main, argv) == 1
        assert hosted.run(main, ["--tenant-slug", "nowhere", *argv[2:]], execution="second") == 1

    assert _codes(lines) == ["execution.already_applied", "tenant.not_found"] * 2
    assert harness.stored_rows(worker_admin) == before
    assert len(hosted.delivered()) == 1


@pytest.mark.parametrize("by_email", [True, False], ids=["email", "id"])
def test_a_job_revokes_open_invitations_whoever_issued_them(
    hosted: Hosted, offers: Offers, lines: Lines, *, by_email: bool
) -> None:
    """S6, D11: the email may then be invited again."""
    open_offers = {offers.seed()}
    another = offers.seed("another@dhcw.example")
    if by_email:
        # Its inviter may no longer make the first, so a job could issue a second.
        offers.set_co_admin(ShippedRoleKey.VIEWER)
        open_offers.add(offers.seed(platform_execution_id=AN_EARLIER_JOB))
        chosen = ["--email", EMAIL.upper()]
    else:
        chosen = ["--invitation-id", *map(str, open_offers)]

    argv = ["--tenant-slug", "dhcw", *chosen, "--reason", "OPS-2"]
    assert hosted.run(revoke_invitation.main, argv) == 0

    assert {_revoker(offers.database, offer) for offer in open_offers} == {BY_THIS_JOB}
    assert _revoker(offers.database, another) == NOT_REVOKED
    with harness.admin_session(offers.database) as session:
        change_set = session.scalars(
            select(ChangeSet).where(ChangeSet.actor_ref == EXECUTION)
        ).one()
        assert (change_set.scope, change_set.actor_kind) == ("access", "platform_job")
        audits = session.scalars(select(PlatformAuditLog)).all()
        assert len(audits) == len(open_offers)
        assert {audit.target_id for audit in audits} == open_offers
        for audit in audits:
            assert (audit.action, audit.actor_ref, audit.reason) == (
                "invitation.revoked",
                EXECUTION,
                "OPS-2",
            )
            assert audit.details == {
                "tenant_id": str(offers.tenant),
                "tenant_slug": "dhcw",
                "invitation_id": str(audit.target_id),
                "provider": "local_mock",
            }
    [event] = lines.read()
    logged = ("message", "execution_id", "tenant_id")
    assert [event[name] for name in logged] == [
        "platform.invitations_revoked",
        EXECUTION,
        str(offers.tenant),
    ]
    assert sorted(event["revoked_invitation_ids"]) == sorted(map(str, open_offers))
    assert hosted.delivered() == []

    assert hosted.run(invite_admin.main, ISSUING) == 0


def test_a_job_revokes_no_invitation_that_is_not_open_in_the_tenant(
    hosted: Hosted, offers: Offers, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    closed = [
        offers.seed(issued_at=datetime.now(UTC) - timedelta(days=8)),
        offers.seed(revoked_by=offers.admin),
        offers.seed(redeemed_by=offers.admin),
    ]
    open_here = offers.seed("another@dhcw.example")
    with harness.admin_session(offers.database) as session:
        seeding.tenant(session, "elsewhere")
        session.commit()
    before = harness.stored_rows(worker_admin)

    refused = [["--tenant-slug", "dhcw", "--invitation-id", str(offer)] for offer in closed]
    refused += [REVOKING, ["--tenant-slug", "elsewhere", "--invitation-id", str(open_here)]]
    assert [hosted.run(revoke_invitation.main, argv) for argv in refused] == [1] * 5

    assert _codes(lines) == ["invitation.none_open"] * 5
    assert harness.stored_rows(worker_admin) == before


# The command, its arguments, exit code and refusal, and who then revoked the invitation.
QUEUED = {
    "invite": (invite_admin.main, ISSUING, 1, "invitation.already_pending", NOT_REVOKED),
    "revoke": (revoke_invitation.main, REVOKING, 0, None, BY_THIS_JOB),
}


@pytest.mark.parametrize("queued", QUEUED.values(), ids=QUEUED)
def test_a_job_queued_behind_an_admin_s_invitation_finds_it(
    hosted: Hosted,
    offers: Offers,
    lines: Lines,
    queued: tuple[Callable[..., int], list[str], int, str | None, tuple[str | None, str | None]],
) -> None:
    """The invitation is made after the job's transaction began, while the job waits."""
    main, argv, code, refusal, revoker = queued
    with ThreadPoolExecutor(max_workers=1) as pool:
        with harness.admin_session(offers.database) as session:
            with seeding.access_change_set(session, offers.tenant, "queued"):
                job: Future[object] = pool.submit(hosted.run, main, argv)
                until_a_lock_waits(offers.database, job, failure="the job took no access lock")
                offer = offers.add(session, EMAIL, invited_by=offers.admin)
            session.commit()
        assert job.result(timeout=20) == code
    assert _codes(lines) == [refusal]
    assert _revoker(offers.database, offer) == revoker
    assert hosted.delivered() == []


def test_a_developer_s_commands_print_only_the_invitation_s_link(
    offers: Offers, local_environ: dict[str, str], capfd: pytest.CaptureFixture[str]
) -> None:
    argv = [*ISSUING[:-1], "local_mock"]
    assert invite_admin.main(argv, local_environ) == 0
    assert revoke_invitation.main(REVOKING, local_environ) == 0

    issued, link, revoked = capfd.readouterr().out.splitlines()
    assert [json.loads(event)["message"] for event in (issued, revoked)] == [
        "platform.invitation_issued",
        "platform.invitations_revoked",
    ]
    token = link.removeprefix("http://localhost:5173/#/invitations/accept?token=")
    with harness.admin_session(offers.database) as session:
        assert session.scalars(select(Invitation.token_hash)).one() == hash_invitation_token(token)


def test_the_database_revokes_by_one_choice(worker_database: str) -> None:
    with psycopg.connect(libpq_url(harness.platform_url(worker_database))) as job:
        for invitation_id, email in ((None, None), (uuid4(), EMAIL)):
            with (
                job.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.InvalidParameterValue),
            ):
                job.execute(
                    "SELECT * FROM public.revoke_invitation('e', 'dhcw', %s, %s, sha256(''), NULL)",
                    (invitation_id, email),
                )
