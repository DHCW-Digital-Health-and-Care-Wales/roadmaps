"""STY-259: the four person commands against PostgreSQL, run hosted as the platform login.

What a disabled person's own requests then answer is `test_access_change_races.py`'s and
the sign-in tests'.
"""

import json
from collections.abc import Generator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final
from uuid import UUID, uuid4

import psycopg
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.identity import (
    GOOGLE_CANONICAL_ISSUER,
    LOCAL_MOCK_ISSUER,
    OidcProviderId,
    VerifiedIdentity,
)
from roadmaps_api.models import (
    AuthSession,
    Base,
    ChangeSet,
    Identity,
    Invitation,
    Membership,
    Person,
    PlatformAuditLog,
    SignInTransaction,
)
from roadmaps_api.platform.person_commands import (
    disable_person,
    enable_person,
    lookup_person,
    remove_identity,
)
from roadmaps_api.repositories.sessions import SessionRepository
from roadmaps_api.services.me import provider_for_issuer
from tests import harness, seeding
from tests.platform.hosted import Hosted, Main
from tests.platform.support import EXECUTION
from tests.support import PLANTED, Lines, iso_utc, until_a_lock_waits
from tools.bootstrap_database import libpq_url
from tools.seed.factories import (
    SessionInput,
    SignInTransactionInput,
    create_session,
    create_sign_in_transaction,
)

ENTRA_ISSUER: Final = f"https://login.microsoftonline.com/{UUID(int=1)}/v2.0"
SHARED_EMAIL: Final = "shared.mailbox@dhcw.example"
SUBJECT: Final = f"subject-{PLANTED}"
UNKNOWN: Final = "01950000-0000-7000-8000-0000000000ee"


@dataclass(frozen=True)
class People:
    """Gwen, an Admin of two tenants who has left a third, and who shares an email.

    Gwen signs in with Google and the local mock, and has a session with each. Huw is the
    other Admin of `alpha`.
    """

    database: str
    # By slug, as are the roles.
    tenants: dict[str, UUID]
    roles: dict[str, dict[ShippedRoleKey, UUID]]
    gwen: UUID
    huw: UUID
    google: UUID
    mock: UUID
    # Gwen's sessions, by the identity they started with.
    sessions: dict[UUID, UUID]

    @contextmanager
    def writing(self) -> Generator[Session]:
        with harness.admin_session(self.database) as session:
            yield session
            session.commit()

    def invite(self, slug: str, by: UUID, **state: Any) -> UUID:  # noqa: ANN401 - `seeding`'s
        """Someone's invitation to the tenant, by this person."""
        tenant, role = self.tenants[slug], self.roles[slug][ShippedRoleKey.VIEWER]
        email = f"{uuid4().hex}@dhcw.example"
        with (
            self.writing() as session,
            seeding.access_change_set(session, tenant, f"offer-{email}"),
        ):
            return seeding.invitation(session, tenant, role, email, invited_by=by, **state).id

    def read[Row: Base](self, model: type[Row], row_id: UUID) -> Row:
        with harness.admin_session(self.database) as session:
            return session.get_one(model, row_id)

    def audits(self) -> list[PlatformAuditLog]:
        with harness.admin_session(self.database) as session:
            order = PlatformAuditLog.occurred_at, PlatformAuditLog.id
            return list(session.scalars(select(PlatformAuditLog).order_by(*order)))


@pytest.fixture
def people(database_url: str, worker_database: str) -> People:  # noqa: ARG001 - teardown
    now = datetime.now(UTC)
    with harness.admin_session(worker_database) as session:
        tenants = {slug: seeding.tenant(session, slug).id for slug in ("alpha", "beta", "gamma")}
        gwen, mock = seeding.person(session, "Gwen")
        google = seeding.identity(
            session,
            gwen.id,
            issuer=GOOGLE_CANONICAL_ISSUER,
            subject=SUBJECT,
            email=SHARED_EMAIL.title(),
            last_sign_in_at=now,
        )
        huw = seeding.person(session, "Huw")[0]
        roles = {}
        for slug, tenant in tenants.items():
            with seeding.access_change_set(session, tenant, f"members-{slug}"):
                shipped = seeding.shipped_roles(session, tenant)
                roles[slug] = {key: role.id for key, role in shipped.items()}
                admin = roles[slug][ShippedRoleKey.ADMIN]
                ended = seeding.SEED_TIME + timedelta(days=1) if slug == "gamma" else None
                seeding.membership(session, tenant, gwen.id, admin, ended_at=ended)
                if slug == "alpha":
                    seeding.membership(session, tenant, huw.id, admin)
        sessions = {
            identity.id: create_session(
                session,
                SessionInput(
                    person_id=gwen.id,
                    identity_id=identity.id,
                    raw_token=f"session-{identity.id}",
                    signed_in_at=now,
                    provider=provider,
                ),
            ).id
            for identity, provider in ((google, "google"), (mock, "local_mock"))
        }
        session.commit()
        return People(
            worker_database, tenants, roles, gwen.id, huw.id, google.id, mock.id, sessions
        )


def _by_id(person_id: UUID | str, *more: str) -> list[str]:
    return ["--person-id", str(person_id), *more]


def _by_email(slug: str = "alpha", email: str = SHARED_EMAIL, *more: str) -> list[str]:
    return ["--tenant-slug", slug, "--email", email, *more]


def _audited(audit: PlatformAuditLog) -> tuple[object, ...]:
    assert (audit.actor_kind, audit.actor_ref) == ("platform_job", EXECUTION)
    return audit.action, audit.target_type, audit.target_id, audit.reason, audit.details


def _codes(lines: Lines) -> list[object]:
    return [line.get("code") for line in lines.read()]


# S1: lookup.


def test_a_lookup_hands_over_who_someone_is_in_every_tenant_and_never_their_subject(
    hosted: Hosted, people: People, lines: Lines, worker_admin: psycopg.Connection
) -> None:
    assert hosted.run(lookup_person, _by_id(people.gwen, "--reason", "OPS-1")) == 0

    [output] = hosted.delivered()
    signed_in = people.read(Identity, people.google).last_sign_in_at
    assert signed_in is not None
    [found] = output.pop("people")
    assert output == {"execution_id": EXECUTION, "command": "lookup-person"}
    membership = {"roleName": "Admin", "roleSystemKey": "admin", "endedAt": None}
    seeded = iso_utc(seeding.SEED_TIME)
    identities = sorted(found.pop("identities"), key=lambda each: each["provider"])
    assert _moments(identities) == [
        {
            "provider": "google",
            "email": SHARED_EMAIL.title(),
            "linkedAt": seeded,
            "lastSignInAt": iso_utc(signed_in),
        },
        {
            "provider": "local_mock",
            "email": "gwen@example.org",
            "linkedAt": seeded,
            "lastSignInAt": None,
        },
    ]
    ended = iso_utc(seeding.SEED_TIME + timedelta(days=1))
    assert _moments(found.pop("memberships")) == [
        {"tenantSlug": "alpha", "createdAt": seeded, **membership},
        {"tenantSlug": "beta", "createdAt": seeded, **membership},
        {"tenantSlug": "gamma", "createdAt": seeded, **membership, "endedAt": ended},
    ]
    assert found == {"personId": str(people.gwen), "displayName": "Gwen", "disabledAt": None}
    assert SUBJECT not in json.dumps(hosted.delivered())

    [audit] = people.audits()
    details = {"found": True, "matched_person_ids": [str(people.gwen)]}
    assert _audited(audit) == ("person.looked_up", "person", people.gwen, "OPS-1", details)
    [event] = lines.read()
    logged = {"message", "execution_id", "secret_version"}
    assert {name: event[name] for name in logged} == {
        "message": "platform.person_looked_up",
        "execution_id": EXECUTION,
        "secret_version": "7",
    }
    assert str(people.gwen) not in json.dumps(event)
    assert SHARED_EMAIL not in harness.stored_rows(worker_admin)["platform_audit_log"].lower()


def _moments(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The rows with each time as the API writes one."""
    return [
        {
            name: iso_utc(datetime.fromisoformat(value))
            if name.endswith("At") and value is not None
            else value
            for name, value in row.items()
        }
        for row in rows
    ]


def test_a_lookup_by_email_finds_everyone_who_is_or_was_a_member_with_it(
    hosted: Hosted, people: People, worker_admin: psycopg.Connection
) -> None:
    """However it is cased or spaced, and nobody who was never a member there."""
    with people.writing() as session:
        for person_id in (people.huw, seeding.person(session, "Elsewhere")[0].id):
            seeding.identity(
                session,
                person_id,
                issuer=ENTRA_ISSUER,
                subject=f"entra-{person_id}",
                email=SHARED_EMAIL,
            )
    # Gwen has left `gamma`.
    matched = {"alpha": sorted([people.gwen, people.huw]), "gamma": [people.gwen]}

    for slug in matched:
        argv = _by_email(slug, f" {SHARED_EMAIL.upper()} ")
        assert hosted.run(lookup_person, argv) == 0

    in_alpha, in_gamma = (output["people"] for output in hosted.delivered())
    assert [found["personId"] for found in in_alpha] == [str(each) for each in matched["alpha"]]
    assert [found["personId"] for found in in_gamma] == [str(people.gwen)]
    assert "entra" in {each["provider"] for found in in_alpha for each in found["identities"]}
    assert [(audit.target_type, audit.target_id, audit.details) for audit in people.audits()] == [
        (
            "tenant",
            people.tenants[slug],
            {
                "found": True,
                "matched_person_ids": [str(each) for each in found],
                "tenant_id": str(people.tenants[slug]),
                "tenant_slug": slug,
            },
        )
        for slug, found in matched.items()
    ]
    assert SHARED_EMAIL not in harness.stored_rows(worker_admin)["platform_audit_log"].lower()


def test_a_lookup_that_finds_nobody_fails_recorded_and_an_unknown_tenant_s_writes_nothing(
    hosted: Hosted, people: People, capfd: pytest.CaptureFixture[str]
) -> None:
    missed: dict[str, object] = {"found": False, "matched_person_ids": []}
    email = f"{PLANTED}@dhcw.example"
    here = {"tenant_id": str(people.tenants["alpha"]), "tenant_slug": "alpha"}
    refused = [
        (_by_id(UNKNOWN), "person.not_found"),
        (_by_email("alpha", email), "person.not_found"),
        (_by_email("nowhere", email), "tenant.not_found"),
    ]
    for argv, code in refused:
        assert hosted.run(lookup_person, argv) == 1
        out, err = capfd.readouterr()
        assert (json.loads(out)["code"], err) == (code, "")
        assert PLANTED not in out
        assert UNKNOWN not in out

    assert [_audited(audit) for audit in people.audits()] == [
        ("person.looked_up", "person", UUID(UNKNOWN), None, missed),
        ("person.looked_up", "tenant", people.tenants["alpha"], None, missed | here),
    ]
    assert hosted.delivered() == []


def test_a_lookup_whose_output_is_not_handed_over_fails_and_is_still_recorded(
    hosted: Hosted, people: People, capfd: pytest.CaptureFixture[str]
) -> None:
    """D5: the audit row is committed first."""
    hosted.secrets.status = 500

    argv = _by_id(people.gwen)
    assert hosted.run(lookup_person, argv) == 1

    hosted.assert_only_an_event_printed(capfd, argv)
    [audit] = people.audits()
    assert audit.details["matched_person_ids"] == [str(people.gwen)]


# S5: nothing but an event is printed.

RUNS: Final[dict[str, tuple[Main, list[str]]]] = {
    "lookup": (lookup_person, []),
    "disable": (disable_person, []),
    "enable": (enable_person, []),
    "remove": (remove_identity, ["--provider", "google"]),
}


def test_a_job_writes_nothing_it_was_given_or_found_to_its_output(
    hosted: Hosted, people: People, capfd: pytest.CaptureFixture[str]
) -> None:
    """STY-104 D1's and D9's standing test."""
    for main, more in RUNS.values():
        for slug, code in (("nowhere", 1), ("alpha", 0)):
            argv = _by_email(slug, SHARED_EMAIL, *more, "--reason", "OPS-secret")
            assert hosted.run(main, argv) == code
            hosted.assert_only_an_event_printed(capfd, argv)
            # A later command's event may name the person this lookup found.
            hosted.secrets.requests.clear()
    assert len(people.audits()) == len(RUNS)


# S2: disable.


def test_disabling_someone_ends_their_sessions_and_offers_in_every_tenant(
    hosted: Hosted, people: People, lines: Lines
) -> None:
    """Even `beta`'s only Admin; no membership ends and nobody else's offer is touched."""
    offers = sorted([people.invite(slug, people.gwen) for slug in ("alpha", "beta", "gamma")])
    expired = people.invite("alpha", people.gwen, issued_at=datetime.now(UTC) - timedelta(days=8))
    another = people.invite("alpha", people.huw)

    assert hosted.run(disable_person, _by_id(people.gwen, "--reason", "OPS-2")) == 0

    disabled_at = people.read(Person, people.gwen).disabled_at
    assert disabled_at is not None
    for session_id in people.sessions.values():
        assert people.read(AuthSession, session_id).revoked_at is not None
    for offer in offers:
        invitation = people.read(Invitation, offer)
        assert invitation.revoked_at is not None
        assert (invitation.revoked_by_kind, invitation.revoked_by_platform_execution_id) == (
            "platform_job",
            EXECUTION,
        )
    assert people.read(Invitation, expired).revoked_at is None
    assert people.read(Invitation, another).revoked_at is None
    with harness.admin_session(people.database) as session:
        assert set(
            session.scalars(
                select(Membership.tenant_id).where(
                    Membership.person_id == people.gwen, Membership.ended_at.is_(None)
                )
            )
        ) == {people.tenants["alpha"], people.tenants["beta"]}
        change_sets = session.scalars(select(ChangeSet).where(ChangeSet.actor_ref == EXECUTION))
        assert {(each.tenant_id, each.scope) for each in change_sets} == {
            (tenant, "access") for tenant in people.tenants.values()
        }
    audits = {audit.target_id: _audited(audit) for audit in people.audits()}
    assert len(people.audits()) == len(audits)
    *named, details = audits.pop(people.gwen)
    assert named == ["person.disabled", "person", people.gwen, "OPS-2"]
    assert isinstance(details, dict)
    assert sorted(details.pop("revoked_invitation_ids")) == [str(offer) for offer in offers]
    assert details == {"already_disabled": False, "revoked_session_count": 2}
    assert sorted(audits) == offers
    assert {(action, reason) for action, _type, _id, reason, _details in audits.values()} == {
        ("invitation.revoked", "OPS-2")
    }
    [event] = lines.read()
    assert event["message"] == "platform.person_disabled"
    assert (event["person_id"], event["revoked_count"]) == (str(people.gwen), 2)
    assert sorted(event["revoked_invitation_ids"]) == [str(offer) for offer in offers]


def test_disabling_again_keeps_the_first_time_and_ends_whatever_is_left(
    hosted: Hosted, people: People
) -> None:
    """Such as what a restored backup brought back."""
    with people.writing() as session:
        session.get_one(Person, people.gwen).disabled_at = seeding.SEED_TIME
    offer = people.invite("beta", people.gwen)

    assert hosted.run(disable_person, _by_email()) == 0

    assert people.read(Person, people.gwen).disabled_at == seeding.SEED_TIME
    assert people.read(AuthSession, people.sessions[people.mock]).revoked_at is not None
    assert people.read(Invitation, offer).revoked_at is not None
    [details] = [each.details for each in people.audits() if each.action == "person.disabled"]
    assert details == {
        "already_disabled": True,
        "revoked_session_count": 2,
        "revoked_invitation_ids": [str(offer)],
    }


def test_disabling_ends_an_offer_made_while_it_waited(hosted: Hosted, people: People) -> None:
    """Made after its transaction began: `now()` there precedes the offer's own times."""
    with ThreadPoolExecutor(max_workers=1) as pool:
        with people.writing() as session:
            tenant = people.tenants["beta"]
            with seeding.access_change_set(session, tenant, "queued"):
                job = _waiting(pool, hosted, people, disable_person, _by_id(people.gwen))
                role = people.roles["beta"][ShippedRoleKey.VIEWER]
                offer = seeding.invitation(
                    session, tenant, role, "queued@dhcw.example", invited_by=people.gwen
                ).id
        assert job.result(timeout=20) == 0

    assert people.read(Invitation, offer).revoked_at is not None


@pytest.mark.parametrize("command", ["disable", "remove"])
def test_a_session_started_while_a_command_waited_is_ended(
    hosted: Hosted, people: People, command: str
) -> None:
    """A sign-in holds the person's row until its session is committed."""
    main, more = RUNS[command]
    with ThreadPoolExecutor(max_workers=1) as pool:
        with people.writing() as session:
            session.scalars(select(Person).where(Person.id == people.gwen).with_for_update()).one()
            job = _waiting(pool, hosted, people, main, _by_id(people.gwen, *more))
            started = create_session(
                session, SessionInput(people.gwen, people.google, "queued", datetime.now(UTC))
            ).id
        assert job.result(timeout=20) == 0

    assert people.read(AuthSession, started).revoked_at is not None


def _waiting(
    pool: ThreadPoolExecutor, hosted: Hosted, people: People, main: Main, argv: list[str]
) -> Future[object]:
    """The command, seen to wait for a lock the test holds."""
    job: Future[object] = pool.submit(hosted.run, main, argv)
    until_a_lock_waits(people.database, job, failure="the command never waited")
    return job


def test_disabling_locks_each_tenants_access_in_one_order_and_the_person_last(
    hosted: Hosted, people: People
) -> None:
    """While it waits for the first, it holds neither the next nor the person (D2)."""
    first, second = sorted((people.tenants["alpha"], people.tenants["beta"]))
    lock_scope = "SELECT 1 FROM tenant_scopes WHERE scope = 'access' AND tenant_id = %s FOR UPDATE"
    with ThreadPoolExecutor(max_workers=1) as pool:
        with harness.admin(people.database) as admin, admin.transaction():
            admin.execute(lock_scope, (first,))
            job = _waiting(pool, hosted, people, disable_person, _by_id(people.gwen))
            admin.execute(f"{lock_scope} NOWAIT", (second,))
            admin.execute("SELECT 1 FROM people WHERE id = %s FOR UPDATE NOWAIT", (people.gwen,))
        assert job.result(timeout=20) == 0


def test_disabling_refuses_when_someone_redeems_an_invitation_while_it_waits(
    hosted: Hosted, people: People, sessions: sessionmaker[Session], lines: Lines
) -> None:
    """It holds no lock on that tenant's access, and taking it now could deadlock.

    No display name is given: updating it would also lock the person, and so hide a missing
    lock in `create_session`.
    """
    redemption = _redemption(people, "gamma")
    with ThreadPoolExecutor(max_workers=1) as pool:
        with sessions() as session:
            joined = SessionRepository(session).redeem(
                transaction_id=redemption,
                verified=VerifiedIdentity(
                    provider=OidcProviderId.GOOGLE,
                    canonical_issuer=GOOGLE_CANONICAL_ISSUER,
                    subject=SUBJECT,
                    email=SHARED_EMAIL,
                    display_name=None,
                ),
                token_hash=bytes(32),
            )
            job = _waiting(pool, hosted, people, disable_person, _by_id(people.gwen))
            session.commit()
        assert job.result(timeout=20) == 1

    assert joined.session.person_id == people.gwen
    assert _codes(lines) == ["person.access_changed"]
    assert people.audits() == []
    assert people.read(Person, people.gwen).disabled_at is None
    assert people.read(AuthSession, joined.session.session_id).revoked_at is None
    assert hosted.run(disable_person, _by_id(people.gwen)) == 0


def _redemption(people: People, slug: str) -> UUID:
    """Gwen's Google sign-in, returned from Google, to redeem an invitation to the tenant."""
    now = datetime.now(UTC)
    tenant, role = people.tenants[slug], people.roles[slug][ShippedRoleKey.ADMIN]
    with people.writing() as session:
        with seeding.access_change_set(session, tenant, "invited"):
            invitation = seeding.invitation(
                session,
                tenant,
                role,
                SHARED_EMAIL,
                platform_execution_id="invited",
                provider="google",
            ).id
        return create_sign_in_transaction(
            session,
            SignInTransactionInput(
                raw_state="redeem",
                raw_cookie_token="redeem",  # noqa: S106 - a test's own
                nonce="nonce",
                code_verifier="verifier",
                provider="google",
                issuer=GOOGLE_CANONICAL_ISSUER,
                purpose="redeem",
                invitation_id=invitation,
                created_at=now,
                expires_at=now + timedelta(minutes=5),
                consumed_at=now,
            ),
        ).id


# S3: enable.


def test_enabling_someone_restores_no_session_or_offer(
    hosted: Hosted, people: People, lines: Lines
) -> None:
    offer = people.invite("alpha", people.gwen)
    assert hosted.run(disable_person, _by_id(people.gwen), execution="disable") == 0
    ended = (Invitation, offer), (AuthSession, people.sessions[people.google])
    before = [people.read(model, row_id).revoked_at for model, row_id in ended]
    lines.read()

    argv = _by_id(people.gwen, "--reason", "OPS-3")
    assert hosted.run(enable_person, argv) == 0
    assert hosted.run(enable_person, argv, execution="again") == 0

    assert people.read(Person, people.gwen).disabled_at is None
    assert None not in before
    assert [people.read(model, row_id).revoked_at for model, row_id in ended] == before
    enabled = {
        audit.actor_ref: (audit.target_id, audit.reason, audit.details)
        for audit in people.audits()
        if audit.action == "person.enabled"
    }
    assert enabled == {
        EXECUTION: (people.gwen, "OPS-3", {"already_enabled": False}),
        "again": (people.gwen, "OPS-3", {"already_enabled": True}),
    }
    events = [(event["message"], event["person_id"]) for event in lines.read()]
    assert events == [("platform.person_enabled", str(people.gwen))] * 2


# S4: remove an identity.


def test_removing_an_identity_ends_its_sessions_alone_and_keeps_their_history(
    hosted: Hosted, people: People, lines: Lines
) -> None:
    ended, kept = people.sessions[people.google], people.sessions[people.mock]
    now = datetime.now(UTC)
    with people.writing() as session:
        earlier = create_session(
            session,
            SessionInput(people.gwen, people.google, "earlier", now, revoked_at=now),
        ).id
        link = create_sign_in_transaction(
            session,
            SignInTransactionInput(
                raw_state="state",
                raw_cookie_token="cookie",  # noqa: S106 - a test's own
                nonce="nonce",
                code_verifier="verifier",
                created_at=now,
                expires_at=now + timedelta(minutes=5),
                purpose="link",
                initiating_session_id=ended,
                initiating_person_id=people.gwen,
            ),
        ).id

    argv = _by_id(people.gwen, "--provider", "google", "--reason", "OPS-4")
    assert hosted.run(remove_identity, argv) == 0

    with harness.admin_session(people.database) as session:
        assert session.get(Identity, people.google) is None
    for session_id in (ended, earlier):
        stored = people.read(AuthSession, session_id)
        assert stored.identity_id is None
        assert (stored.person_id, stored.revoked_at is None) == (people.gwen, False)
    assert people.read(AuthSession, earlier).revoked_at == now
    left = people.read(AuthSession, kept)
    assert (left.identity_id, left.revoked_at) == (people.mock, None)
    assert people.read(SignInTransaction, link).initiating_session_id == ended
    [audit] = people.audits()
    assert _audited(audit) == (
        "identity.removed",
        "identity",
        people.google,
        "OPS-4",
        {
            "person_id": str(people.gwen),
            "provider": "google",
            "issuer": GOOGLE_CANONICAL_ISSUER,
            "session_ids": [str(ended)],
        },
    )
    [event] = lines.read()
    logged = ("message", "person_id", "identity_id", "provider", "revoked_count")
    assert [event[name] for name in logged] == [
        "platform.identity_removed",
        str(people.gwen),
        str(people.google),
        "google",
        1,
    ]


def test_a_sole_missing_or_ambiguous_identity_is_not_removed(
    hosted: Hosted, people: People, lines: Lines, worker_admin: psycopg.Connection
) -> None:
    with people.writing() as session:
        ivy = seeding.person(session, "Ivy", issuer=GOOGLE_CANONICAL_ISSUER)[0].id
        for tenant in (2, 3):
            issuer = f"https://login.microsoftonline.com/{UUID(int=tenant)}/v2.0"
            seeding.identity(session, people.gwen, issuer=issuer, subject=f"entra-{tenant}")
    before = harness.stored_rows(worker_admin)

    refused = {
        "identity.sole_remaining": (ivy, "google"),
        "identity.not_found": (people.huw, "google"),
        "identity.ambiguous": (people.gwen, "entra"),
    }
    for person_id, provider in refused.values():
        assert hosted.run(remove_identity, _by_id(person_id, "--provider", provider)) == 1

    logged = lines.read()
    assert [line["code"] for line in logged] == list(refused)
    assert [line.get("instead") for line in logged] == ["roadmaps-disable-person", None, None]
    assert harness.stored_rows(worker_admin) == before


# Every command that changes someone.

CHANGES: Final = {name: RUNS[name] for name in ("disable", "enable", "remove")}


@pytest.mark.parametrize("change", CHANGES.values(), ids=CHANGES)
def test_a_change_needs_exactly_one_person_and_applies_once_for_each_execution(
    hosted: Hosted,
    people: People,
    lines: Lines,
    worker_admin: psycopg.Connection,
    change: tuple[Main, list[str]],
) -> None:
    main, more = change
    with people.writing() as session:
        seeding.identity(
            session, people.huw, issuer=ENTRA_ISSUER, subject="huw", email=SHARED_EMAIL
        )
    before = harness.stored_rows(worker_admin)
    refused = {
        "person.ambiguous": _by_email(),
        "person.not_found": _by_id(UNKNOWN),
        "tenant.not_found": _by_email("nowhere"),
    }
    for argv in refused.values():
        assert hosted.run(main, [*argv, *more]) == 1
    assert _codes(lines) == list(refused)
    assert harness.stored_rows(worker_admin) == before

    # Only Gwen was ever a member of this one.
    assert hosted.run(main, [*_by_email("gamma"), *more]) == 0
    applied = harness.stored_rows(worker_admin)
    assert applied != before
    lines.read()
    # A late repeat, after which a later command's work would be undone.
    assert hosted.run(main, _by_id(people.huw, *more)) == 1
    assert _codes(lines) == ["execution.already_applied"]
    assert harness.stored_rows(worker_admin) == applied


def test_a_change_queued_behind_its_own_execution_is_not_applied_again(
    hosted: Hosted, people: People, lines: Lines
) -> None:
    """Even to someone else, whom its email may have come to choose."""
    with ThreadPoolExecutor(max_workers=1) as pool:
        with psycopg.connect(libpq_url(harness.platform_url(people.database))) as first:
            applied = first.execute(
                "SELECT refusal FROM public.enable_person(%s, %s, NULL, NULL, NULL)",
                (EXECUTION, people.huw),
            ).fetchone()
            assert applied == (None,)
            job = _waiting(pool, hosted, people, enable_person, _by_id(people.gwen))
        assert job.result(timeout=20) == 1

    assert _codes(lines) == ["execution.already_applied"]
    assert [audit.target_id for audit in people.audits()] == [people.huw]


@pytest.mark.parametrize(
    ("command", "moves"),
    [*((command, False) for command in CHANGES), ("disable", True)],
)
def test_a_change_by_email_is_refused_when_a_sign_in_changes_the_email_meanwhile(
    hosted: Hosted, people: People, lines: Lines, command: str, *, moves: bool
) -> None:
    """A sign-in holds the person's row as it stores the email their provider gave.

    `moves` gives the email to someone else.
    """
    main, more = CHANGES[command]
    with ThreadPoolExecutor(max_workers=1) as pool:
        with people.writing() as session:
            session.scalars(select(Person).where(Person.id == people.gwen).with_for_update()).one()
            job = _waiting(pool, hosted, people, main, [*_by_email(), *more])
            session.get_one(Identity, people.google).email = "gwen.new@dhcw.example"
            if moves:
                seeding.identity(
                    session, people.huw, issuer=ENTRA_ISSUER, subject="huw", email=SHARED_EMAIL
                )
        assert job.result(timeout=20) == 1

    assert _codes(lines) == ["person.access_changed" if moves else "person.not_found"]
    assert people.audits() == []


def test_a_developer_s_lookup_alone_prints_what_it_found(
    people: People, local_environ: dict[str, str], capfd: pytest.CaptureFixture[str]
) -> None:
    for main, more in RUNS.values():
        assert main(_by_id(people.gwen, *more), local_environ) == 0

    looked_up, found, *changed = capfd.readouterr().out.splitlines()
    output = json.loads(found)
    assert [person["personId"] for person in output["people"]] == [str(people.gwen)]
    assert output["execution_id"] == json.loads(looked_up)["execution_id"]
    assert [json.loads(event)["message"] for event in changed] == [
        "platform.person_disabled",
        "platform.person_enabled",
        "platform.identity_removed",
    ]


def test_the_database_takes_one_way_of_choosing_someone(worker_database: str) -> None:
    with psycopg.connect(libpq_url(harness.platform_url(worker_database))) as job:
        for person_id, slug, email in (
            (None, None, None),
            (UNKNOWN, "alpha", SHARED_EMAIL),
            (None, "alpha", None),
        ):
            with (
                job.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.InvalidParameterValue),
            ):
                job.execute(
                    "SELECT * FROM public.lookup_person('e', %s, %s, %s, NULL)",
                    (person_id, slug, email),
                )


def test_only_a_revoked_session_outlives_its_identity(people: People) -> None:
    with (
        harness.admin(people.database) as admin,
        pytest.raises(psycopg.errors.CheckViolation, match="identity_unless_revoked"),
    ):
        admin.execute("DELETE FROM identities WHERE id = %s", (people.google,))


def test_the_providers_the_database_names_are_the_api_s(
    worker_admin: psycopg.Connection,
) -> None:
    """`identity_provider_internal` against `provider_for_issuer`."""
    issuers = [
        GOOGLE_CANONICAL_ISSUER,
        LOCAL_MOCK_ISSUER,
        ENTRA_ISSUER,
        "https://login.microsoftonline.com/common/v2.0/extra",
        "https://accounts.google.com.evil.example",
    ]
    named = [
        worker_admin.execute("SELECT public.identity_provider_internal(%s)", (issuer,)).fetchone()
        for issuer in issuers
    ]
    assert named == [(_named(issuer),) for issuer in issuers]


def _named(issuer: str) -> str | None:
    try:
        return provider_for_issuer(issuer).value
    except ValueError:
        return None
