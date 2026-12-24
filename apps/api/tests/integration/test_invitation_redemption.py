"""STY-173 S3. The real OIDC callback and the redemption definer as roadmaps_app."""

import json
from collections.abc import Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import httpx2
import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.database import session_info
from roadmaps_api.models import (
    AuthSession,
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Identity,
    Invitation,
    Membership,
    Person,
    PlatformAuditLog,
    RoadmapAssignment,
    SignInTransaction,
)
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.change_set import AccessChangeSetRepository
from roadmaps_api.repositories.invitations import InvitationsRepository
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.services.invitations import hash_invitation_token
from tests import harness, seeding
from tests.support import (
    SAME_ORIGIN_JSON_HEADERS,
    TEST_EDITOR_ORIGIN,
    Lines,
    make_settings,
    security_events,
    until_a_lock_waits,
)
from tools.bootstrap_database import libpq_url
from tools.mock_oidc.accounts import invited_persona
from tools.seed.factories import (
    SessionInput,
    SignInTransactionInput,
    create_session,
    create_sign_in_transaction,
)
from tools.seed.personas import LOCAL_MOCK_ISSUER

START = "/api/v1/auth/sign-in"
CALLBACK = "/api/v1/auth/callback/local_mock"
EMAIL = "kai@care.example"
PRIOR = "prior-session-value"
TOKEN = "invitation-" + uuid4().hex


@dataclass(frozen=True)
class Offer:
    tenant: UUID
    role: UUID
    admin: UUID
    invitation: UUID


def _issue(
    database: str, *, slug: str = "alpha", token: str = TOKEN, provider: str = "local_mock"
) -> Offer:
    with harness.admin_session(database) as session:
        tenant = seeding.tenant(session, slug).id
        admin = seeding.person(session, f"{slug} Admin")[0].id
        with seeding.access_change_set(session, tenant, "issue"):
            roles = seeding.shipped_roles(session, tenant)
            seeding.membership(session, tenant, admin, roles[ShippedRoleKey.ADMIN].id)
            role = roles[ShippedRoleKey.VIEWER].id
            invitation = seeding.invitation(
                session, tenant, role, EMAIL, invited_by=admin, raw_token=token, provider=provider
            ).id
        session.commit()
    return Offer(tenant, role, admin, invitation)


@pytest.fixture
def offer(worker_database: str, database_url: str) -> Offer:  # noqa: ARG001 - teardown
    return _issue(worker_database)


@pytest.fixture
def client(database_url: str, mock_oidc_base_url: str) -> Iterator[TestClient]:
    httpx2.post(f"{mock_oidc_base_url}/_test/reset")
    app = create_app(make_settings(database_url, local_mock_oidc_url=mock_oidc_base_url))
    # HTTPS sends both Secure cookies, including the prior session on the callback.
    with TestClient(app, base_url="https://testserver", follow_redirects=False) as browser:
        yield browser


def _start(client: TestClient, token: str = TOKEN) -> httpx2.Response:
    return client.post(
        START,
        headers=SAME_ORIGIN_JSON_HEADERS,
        json={
            "provider": "local_mock",
            "purpose": "redeem",
            "invitationToken": token,
            "returnPath": "/alpha/",
        },
    )


def _authorise(client: TestClient, email: str = EMAIL) -> str:
    start = _start(client)
    assert start.status_code == 200, start.text
    assert TOKEN not in start.text
    response = httpx2.get(f"{start.json()['authorizationUrl']}&email={email}&display_name=Kai")
    assert response.status_code == 302
    return urlsplit(response.headers["location"]).query


def test_start_binds_only_the_hash_and_provider_and_refuses_without_a_write(
    client: TestClient, worker_database: str, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    offer = _issue(worker_database)
    wrong = uuid4().hex
    _issue(worker_database, slug="beta", token=wrong, provider="google")
    before = harness.stored_rows(worker_admin)
    extra = client.post(
        START,
        headers=SAME_ORIGIN_JSON_HEADERS,
        json={
            "provider": "local_mock",
            "purpose": "redeem",
            "invitationToken": TOKEN,
            "invitationId": str(offer.invitation),
        },
    )
    assert extra.status_code == 422
    assert TOKEN not in extra.text
    for token in (wrong, "a" * 256, "tökén"):
        refused = _start(client, token)
        assert (refused.status_code, refused.json()["code"]) == (404, "invitation.unavailable")
        assert token not in refused.text
        assert not refused.cookies
    assert harness.stored_rows(worker_admin) == before

    started = _start(client)
    assert started.status_code == 200
    with harness.admin_session(worker_database) as session:
        tx = session.scalars(select(SignInTransaction)).one()
        assert (tx.purpose, tx.invitation_id) == ("redeem", offer.invitation)
    logged = json.dumps(lines.read())
    assert START in logged
    for secret in (wrong, TOKEN):
        assert secret not in logged + started.text
        assert hash_invitation_token(secret).hex() not in logged
    assert TOKEN not in str(harness.stored_rows(worker_admin))


def _prior_session(database: str, client: TestClient) -> None:
    now = datetime.now(UTC)
    with harness.admin_session(database) as session:
        person, identity = seeding.person(session, "Prior")
        create_session(
            session,
            SessionInput(
                person_id=person.id,
                identity_id=identity.id,
                raw_token=PRIOR,
                signed_in_at=now,
                last_activity_at=now,
                idle_expires_at=now + timedelta(hours=1),
                absolute_expires_at=now + timedelta(hours=10),
            ),
        )
        session.commit()
    client.cookies.set("__Host-session", PRIOR, domain="testserver.local", path="/")
    assert client.get("/api/v1/me").json()["displayName"] == "Prior"


def _only_consumed_state(before: dict[str, str], worker_admin: psycopg.Connection) -> None:
    """A refusal spends the matched OIDC state and leaves every other column alone."""
    after = harness.stored_rows(worker_admin)
    original = [json.loads(row) for row in before.pop("sign_in_transactions").splitlines()]
    current = [json.loads(row) for row in after.pop("sign_in_transactions").splitlines()]
    [pending] = [tx for tx in original if tx["consumed_at"] is None]
    consumed = next(tx for tx in current if tx["id"] == pending["id"])
    assert consumed["consumed_at"] is not None
    consumed["consumed_at"] = None
    assert current == original
    assert after == before


def _refused(response: httpx2.Response, code: str) -> None:
    assert response.status_code == 302
    assert response.headers["location"] == f"{TEST_EDITOR_ORIGIN}/#/sign-in?error={code}"
    assert "__Host-session" not in str(response.headers.get_list("set-cookie"))
    assert EMAIL not in str(response.headers) + response.text


def test_callback_mismatch_preserves_the_session_and_retry_joins_only_the_invited_tenant(
    client: TestClient,
    worker_database: str,
    worker_admin: psycopg.Connection,
    mock_oidc_base_url: str,
    lines: Lines,
) -> None:
    offer = _issue(worker_database)
    _prior_session(worker_database, client)
    _issue(worker_database, slug="beta", token=uuid4().hex)
    for email in ("wrong@care.example", "\u212aai@care.example"):
        httpx2.post(f"{mock_oidc_base_url}/_test/fault", json={"claimOverrides": {"email": email}})
        query = _authorise(client)
        before = harness.stored_rows(worker_admin)
        mismatch = client.get(f"{CALLBACK}?{query}")
        _refused(mismatch, "invitation_email_mismatch")
        assert client.cookies["__Host-session"] == PRIOR
        _only_consumed_state(before, worker_admin)
        _refused(client.get(f"{CALLBACK}?{query}"), "sign_in_failed")

    httpx2.post(
        f"{mock_oidc_base_url}/_test/fault", json={"claimOverrides": {"email": EMAIL.upper()}}
    )
    callback = client.get(f"{CALLBACK}?{_authorise(client)}")
    assert callback.status_code == 302
    assert (
        callback.headers["location"] == f"{TEST_EDITOR_ORIGIN}/#/auth/callback?returnTo=%2Falpha%2F"
    )
    assert client.cookies["__Host-session"] != PRIOR
    me = client.get("/api/v1/me").json()
    assert me["displayName"] == "Kai"
    assert [m["tenantSlug"] for m in me["memberships"]] == ["alpha"]
    assert me["identities"][0]["email"] == EMAIL.upper()
    _assert_new_member(worker_database, offer, UUID(me["personId"]))
    assert _start(client).status_code == 404
    events = lines.read()
    assert [
        event.get("invitation_id")
        for event in events
        if event.get("message") == "auth.sign_in_refused"
        and event.get("reason") == "invitation_email_mismatch"
    ] == [str(offer.invitation)] * 2
    assert security_events(events, "platform.person_created") == [
        {
            "level": "info",
            "person_id": me["personId"],
            "tenant_id": str(offer.tenant),
            "invitation_id": str(offer.invitation),
            "provider": "local_mock",
        }
    ]
    logs = json.dumps(events)
    assert EMAIL not in logs.lower()
    assert "wrong@care.example" not in logs
    assert TOKEN not in logs
    assert hash_invitation_token(TOKEN).hex() not in logs
    assert TOKEN not in str(harness.stored_rows(worker_admin))


def _assert_new_member(database: str, offer: Offer, person_id: UUID) -> None:
    with harness.admin_session(database) as session:
        invitation = session.get_one(Invitation, offer.invitation)
        assert invitation.redeemed_by_person_id == person_id
        assert invitation.redeemed_at is not None
        membership = session.scalars(
            select(Membership).where(Membership.person_id == person_id)
        ).one()
        assert (membership.tenant_id, membership.role_id) == (offer.tenant, offer.role)
        change = session.scalars(select(ChangeSet).where(ChangeSet.actor_kind == "person")).one()
        assert (change.actor_person_id, change.scope, change.tenant_id) == (
            person_id,
            "access",
            offer.tenant,
        )
        assert change.idempotency_key.startswith("redeem:")
        assert UUID(change.idempotency_key.removeprefix("redeem:")).version == 7
        assert session.get(ChangeSetSignoff, (offer.tenant, change.id)) is not None
        assert set(
            session.scalars(
                select(ChangeSummary.entity_id).where(ChangeSummary.change_set_id == change.id)
            )
        ) == {offer.invitation, membership.id}
        audit = session.scalars(select(PlatformAuditLog)).one()
        assert (audit.action, audit.actor_kind, audit.actor_person_id) == (
            "person.created",
            "person",
            person_id,
        )
        assert (audit.target_type, audit.target_id) == ("person", person_id)
        assert audit.details == {
            "invitation_id": str(offer.invitation),
            "tenant_id": str(offer.tenant),
            "provider": "local_mock",
        }


def test_only_a_matched_redeem_uses_invitation_provider_errors(
    client: TestClient, worker_database: str, worker_admin: psycopg.Connection, lines: Lines
) -> None:
    offer = _issue(worker_database)
    _prior_session(worker_database, client)
    for suffix in ("?error=access_denied&state=unknown", "?code=bad", "?state=missing-code"):
        _refused(client.get(CALLBACK + suffix), "sign_in_failed")
    for error, expected in (
        ("error=access_denied", "invitation_sign_in_cancelled"),
        ("error=server_error", "invitation_sign_in_failed"),
        ("code=invalid", "invitation_sign_in_failed"),
    ):
        state = parse_qs(_authorise(client))["state"][0]
        before = harness.stored_rows(worker_admin)
        callback = client.get(f"{CALLBACK}?state={state}&{error}")
        _only_consumed_state(before, worker_admin)
        _refused(callback, expected)
        assert "Max-Age=0" in callback.headers["set-cookie"]
    assert client.cookies["__Host-session"] == PRIOR
    assert [
        event.get("invitation_id")
        for event in lines.read()
        if event.get("message") == "auth.sign_in_refused"
    ] == [None] * 3 + [str(offer.invitation)] * 3


def test_start_refuses_a_caller_supplied_invitation_even_with_a_valid_token(
    database_url: str, offer: Offer, worker_admin: psycopg.Connection
) -> None:
    before = harness.stored_rows(worker_admin)
    with (
        psycopg.connect(libpq_url(database_url)) as app,
        pytest.raises(psycopg.errors.InvalidParameterValue),
    ):
        app.execute(
            "SELECT * FROM public.create_sign_in_transaction("
            "%s, %s, 'nonce', 'verifier', 'local_mock', %s, 'redeem', '/',"
            "p_invitation_id => %s, p_invitation_token_hash => %s)",
            (
                bytes(32),
                bytes(32),
                LOCAL_MOCK_ISSUER,
                offer.invitation,
                hash_invitation_token(TOKEN),
            ),
        )
    assert harness.stored_rows(worker_admin) == before


def _transaction(
    database: str,
    invitation: UUID | None,
    *,
    provider: str = "local_mock",
    issuer: str = LOCAL_MOCK_ISSUER,
    age: timedelta | None = timedelta(),
) -> UUID:
    now = datetime.now(UTC)
    with harness.admin_session(database) as session:
        tx = create_sign_in_transaction(
            session,
            SignInTransactionInput(
                raw_state=uuid4().hex,
                raw_cookie_token=uuid4().hex,
                nonce="nonce",
                code_verifier="verifier",
                provider=provider,
                issuer=issuer,
                purpose="redeem" if invitation else "sign-in",
                invitation_id=invitation,
                created_at=now - timedelta(minutes=7),
                expires_at=now + timedelta(minutes=3),
                consumed_at=now - age if age is not None else None,
            ),
        )
        tx_id = tx.id
        session.commit()
        return tx_id


def _redeem(
    app: psycopg.Connection,
    tx: UUID,
    *,
    subject: str = "kai",
    email: str = EMAIL,
    session_hash: bytes | None = None,
) -> UUID:
    # The five columns the API read before `0029`, whose revision serves while it deploys.
    row = app.execute(
        "SELECT person_id, session_id, signed_in_at, idle_expires_at, absolute_expires_at"
        " FROM public.redeem_invitation(%s, %s, %s, %s, %s, NULL, %s)",
        (
            tx,
            "local_mock",
            LOCAL_MOCK_ISSUER,
            subject,
            email,
            session_hash or uuid4().bytes + uuid4().bytes,
        ),
    ).fetchone()
    assert row is not None
    return row[0]


def test_only_a_recent_consumed_matching_redeem_transaction_can_grant_access(
    worker_database: str,
    database_url: str,
    offer: Offer,
    worker_admin: psycopg.Connection,
) -> None:
    # Matching both email and subject at a different issuer must never link people.
    with harness.admin_session(worker_database) as session:
        previous, identity = seeding.person(session, "Kai", issuer="https://other.example")
        identity.email = EMAIL
        previous_id = previous.id
        session.commit()
    tx = _transaction(worker_database, offer.invitation)
    invalid = (
        uuid4(),
        _transaction(worker_database, None),
        _transaction(worker_database, offer.invitation, age=None),
        _transaction(worker_database, offer.invitation, age=timedelta(minutes=6)),
        _transaction(worker_database, offer.invitation, provider="google"),
        _transaction(worker_database, offer.invitation, issuer="https://other.example"),
    )
    before = harness.stored_rows(worker_admin)
    with psycopg.connect(libpq_url(database_url), autocommit=True) as app:
        for invalid_tx in invalid:
            with pytest.raises(psycopg.errors.RaiseException, match="invitation unavailable"):
                _redeem(app, invalid_tx)
        with pytest.raises(psycopg.errors.RaiseException, match="invitation email mismatch"):
            _redeem(app, tx, email="\u212aai@care.example")
        # A failure at the last insert must also undo signed-off access and the audit.
        with pytest.raises(psycopg.errors.CheckViolation, match="token_hash_sha256"):
            _redeem(app, tx, session_hash=b"too short")
        assert harness.stored_rows(worker_admin) == before
        person_id = _redeem(app, tx)
    assert person_id != previous_id
    with harness.admin_session(worker_database) as session:
        assert session.get_one(Person, person_id).display_name == "Invited member"


def test_even_an_identical_non_ascii_address_cannot_redeem(
    worker_database: str, database_url: str, offer: Offer
) -> None:
    # A platform job can supply an address outside the API's ASCII input grammar.
    address = "\u212aai@care.example"
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, offer.tenant, "platform"):
            invitation = seeding.invitation(
                session, offer.tenant, offer.role, address, platform_execution_id="bootstrap"
            ).id
        session.commit()
    tx = _transaction(worker_database, invitation)
    with (
        psycopg.connect(libpq_url(database_url)) as app,
        pytest.raises(psycopg.errors.RaiseException, match="invitation email mismatch"),
    ):
        _redeem(app, tx, email=address)


def test_disabled_and_active_people_cannot_probe_the_expected_email(
    worker_database: str,
    database_url: str,
    offer: Offer,
    worker_admin: psycopg.Connection,
) -> None:
    tx = _transaction(worker_database, offer.invitation)
    with harness.admin_session(worker_database) as session:
        seeding.person(session, "Disabled", disabled_at=datetime.now(UTC))
        session.commit()
    before = harness.stored_rows(worker_admin)
    with psycopg.connect(libpq_url(database_url), autocommit=True) as app:
        for subject, error in (
            ("disabled", "person is disabled"),
            ("alpha-admin", "invitation unavailable"),
        ):
            with pytest.raises(psycopg.errors.RaiseException, match=error):
                _redeem(app, tx, subject=subject, email="other@care.example")
    assert harness.stored_rows(worker_admin) == before


def test_former_member_rejoins_with_a_fresh_role_without_a_second_creation_audit(
    worker_database: str, database_url: str, offer: Offer
) -> None:
    with harness.admin_session(worker_database) as session:
        person, identity = seeding.person(session, "Kai")
        person_id, identity_id = person.id, identity.id
        # Holding an Entra identity bars Google, not the local test provider.
        seeding.identity(
            session,
            person_id,
            issuer="https://login.microsoftonline.com/directory/v2.0",
            subject="other",
        )
        with seeding.access_change_set(session, offer.tenant, "former"):
            former = seeding.membership(
                session, offer.tenant, person_id, offer.role, ended_at=datetime.now(UTC)
            ).id
        session.commit()
    tx = _transaction(worker_database, offer.invitation)
    with psycopg.connect(libpq_url(database_url)) as app:
        assert _redeem(app, tx) == person_id
    with harness.admin_session(worker_database) as session:
        assert session.get_one(Membership, former).ended_at is not None
        joined = session.scalars(
            select(Membership).where(
                Membership.person_id == person_id, Membership.ended_at.is_(None)
            )
        ).one()
        assert joined.id != former
        assert (joined.tenant_id, joined.role_id) == (offer.tenant, offer.role)
        assert session.get_one(Identity, identity_id).email == EMAIL
        assert session.scalars(select(AuthSession.identity_id)).one() == identity_id
        assert not session.scalars(select(PlatformAuditLog)).all()


def test_platform_invitation_creates_the_first_admin(
    client: TestClient, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        with seeding.access_change_set(session, tenant, "first-admin"):
            role = seeding.shipped_roles(session, tenant)[ShippedRoleKey.ADMIN].id
            seeding.invitation(
                session,
                tenant,
                role,
                EMAIL.upper(),
                platform_execution_id="bootstrap",
                raw_token=TOKEN,
            )
        session.commit()
    response = client.get(f"{CALLBACK}?{_authorise(client)}")
    assert response.headers["location"].endswith("/#/auth/callback?returnTo=%2Falpha%2F")
    [membership] = client.get("/api/v1/me").json()["memberships"]
    assert membership["role"]["systemKey"] == "admin"


@pytest.mark.parametrize("change", ["expired", "inviter-ended", "wrong-provider", "disabled"])
def test_callback_rechecks_availability_and_person_before_email(
    client: TestClient,
    offer: Offer,
    worker_database: str,
    worker_admin: psycopg.Connection,
    change: str,
) -> None:
    query = _authorise(client, "other@care.example")
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, offer.tenant, "invalidate"):
            invitation = session.get_one(Invitation, offer.invitation)
            if change == "expired":
                now = datetime.now(UTC)
                invitation.created_at = now - timedelta(days=8)
                invitation.expires_at = now - timedelta(days=1)
            elif change == "inviter-ended":
                seeding.change_membership(session, offer.tenant, offer.admin, ended=True)
            elif change == "wrong-provider":
                invitation.provider = "google"
            else:
                other = invited_persona("other@care.example")
                assert other is not None
                person, identity = seeding.person(session, "Other")
                identity.subject = other.subject
                seeding.disable_person(session, person.id)
            session.flush()
        session.commit()
    before = harness.stored_rows(worker_admin)
    callback = client.get(f"{CALLBACK}?{query}")
    _refused(callback, "person_disabled" if change == "disabled" else "invitation_unavailable")
    if change != "disabled":
        assert _start(client).status_code == 404
    _only_consumed_state(before, worker_admin)


def _accept(database_url: str, tx: UUID, subject: str) -> UUID:
    with psycopg.connect(libpq_url(database_url)) as app:
        return _redeem(app, tx, subject=subject)


@pytest.mark.parametrize("same_offer", [True, False], ids=["same-token", "same-identity"])
def test_concurrent_redemptions_spend_each_token_once_and_create_one_person(
    database_url: str,
    worker_database: str,
    offer: Offer,
    worker_admin: psycopg.Connection,
    *,
    same_offer: bool,
) -> None:
    """Two identities with one token, or one new identity joining two tenants."""
    second = offer if same_offer else _issue(worker_database, slug="beta", token=uuid4().hex)
    first_tx = _transaction(worker_database, offer.invitation)
    second_tx = _transaction(worker_database, second.invitation)
    with ThreadPoolExecutor(max_workers=1) as pool:
        with psycopg.connect(libpq_url(database_url)) as app:
            person = _redeem(app, first_tx)
            # The invitation is locked FOR UPDATE, stronger than the non-key write alone.
            with (
                worker_admin.transaction(force_rollback=True),
                pytest.raises(psycopg.errors.LockNotAvailable),
            ):
                worker_admin.execute(
                    "SELECT id FROM public.invitations WHERE id = %s FOR KEY SHARE NOWAIT",
                    (offer.invitation,),
                )
            other: Future[object] = pool.submit(
                _accept, database_url, second_tx, "different" if same_offer else "kai"
            )
            until_a_lock_waits(
                worker_database, other, failure="the second redemption did not queue"
            )
        if same_offer:
            with pytest.raises(psycopg.errors.RaiseException, match="invitation unavailable"):
                other.result(timeout=20)
        else:
            assert other.result(timeout=20) == person

    with harness.admin_session(worker_database) as session:
        assert set(
            session.scalars(select(Membership.tenant_id).where(Membership.person_id == person))
        ) == {offer.tenant, second.tenant}
        assert session.scalars(select(PlatformAuditLog.target_id)).one() == person
        assert (
            session.scalars(select(Identity.person_id).where(Identity.email == EMAIL)).one()
            == person
        )
    assert harness.count_rows(worker_database, Person) == (2 if same_offer else 3)
    assert harness.count_rows(worker_database, AuthSession) == (1 if same_offer else 2)


def test_redeem_queues_behind_revoke_before_locking_the_invitation(
    database_url: str, worker_database: str, offer: Offer, sessions: sessionmaker[Session]
) -> None:
    tx = _transaction(worker_database, offer.invitation)
    info = session_info(tenant_id=offer.tenant, person_id=offer.admin)
    with ThreadPoolExecutor(max_workers=1) as pool, sessions(info=info) as session:
        changes = AccessChangeSetRepository(session, offer.tenant)
        change = changes.open(idempotency_key="revoke", request_hash=bytes(32))
        other: Future[object] = pool.submit(_accept, database_url, tx, "kai")
        until_a_lock_waits(worker_database, other, failure="redemption did not wait for access")
        InvitationsRepository(
            session, offer.tenant, manages_members=Permission.MEMBERS_MANAGE
        ).revoke(offer.invitation, by=offer.admin)
        changes.sign_off(change.change_set_id)
        session.commit()
        with pytest.raises(psycopg.errors.RaiseException, match="invitation unavailable"):
            other.result(timeout=20)
    assert harness.count_rows(worker_database, AuthSession) == 0
    assert harness.count_rows(worker_database, Person) == 1


@dataclass(frozen=True)
class Member:
    """Kai, an active member of a tenant with one roadmap, assigned to them."""

    tenant: UUID
    roles: dict[ShippedRoleKey, UUID]
    person: UUID
    membership: UUID
    roadmap: UUID
    assignment: UUID


def _join(session: Session, slug: str, held: ShippedRoleKey, kai: UUID, lead: UUID) -> Member:
    """A tenant Kai joins as `held`, beside a lead assigned to the same roadmap."""
    tenant = seeding.tenant(session, slug).id
    roadmap = seeding.roadmap(session, tenant, f"{slug}-plan").id
    with seeding.access_change_set(session, tenant, "members"):
        roles = {key: role.id for key, role in seeding.shipped_roles(session, tenant).items()}
        membership = seeding.membership(session, tenant, kai, roles[held]).id
        assignment = seeding.roadmap_assignment(session, tenant, roadmap, kai).id
        seeding.membership(session, tenant, lead, roles[ShippedRoleKey.PRODUCT_LEAD])
        seeding.roadmap_assignment(session, tenant, roadmap, lead)
    return Member(tenant, roles, kai, membership, roadmap, assignment)


def _offer_to_a_member(
    database: str,
    *,
    held: ShippedRoleKey = ShippedRoleKey.PRODUCT_LEAD,
    offered: ShippedRoleKey | None = ShippedRoleKey.ADMIN,
    platform_issued: bool = True,
) -> tuple[Member, UUID]:
    """Offers Kai, who has a scratch in alpha, a role there (a custom one for `None`).

    Kai belongs to beta too. Returns their place in alpha and the invitation.
    """
    with harness.admin_session(database) as session:
        kai, identity = seeding.person(session, "Kai")
        identity.subject = _subject()
        lead = seeding.person(session, "Other Lead")[0].id
        _join(session, "beta", held, kai.id, lead)
        alpha = _join(session, "alpha", held, kai.id, lead)
        session.add(seeding.scratch(alpha.tenant, alpha.roadmap, kai.id))
        inviter = None if platform_issued else seeding.person(session, "Inviter")[0].id
        with seeding.access_change_set(session, alpha.tenant, "offer"):
            if inviter:
                admin_role = alpha.roles[ShippedRoleKey.ADMIN]
                seeding.membership(session, alpha.tenant, inviter, admin_role)
            invitation = seeding.invitation(
                session,
                alpha.tenant,
                alpha.roles[offered] if offered else seeding.role(session, alpha.tenant, "Own").id,
                EMAIL.upper(),
                raw_token=TOKEN,
                invited_by=inviter,
                platform_execution_id="reissue" if platform_issued else None,
            ).id
        session.commit()
    return alpha, invitation


def _subject() -> str:
    """The subject the mock provider signs `EMAIL` in as."""
    persona = invited_persona(EMAIL)
    assert persona is not None
    return persona.subject


def _without(rows: str, *ids: UUID) -> list[str]:
    return [row for row in rows.splitlines() if json.loads(row)["id"] not in map(str, ids)]


@pytest.mark.parametrize("held", [ShippedRoleKey.PRODUCT_LEAD, ShippedRoleKey.ADMIN])
def test_platform_admin_invitation_promotes_an_active_member_and_keeps_their_scratch(
    client: TestClient,
    worker_database: str,
    worker_admin: psycopg.Connection,
    held: ShippedRoleKey,
    lines: Lines,
) -> None:
    member, offered = _offer_to_a_member(worker_database, held=held)
    query = _authorise(client)
    before = harness.stored_rows(worker_admin)

    callback = client.get(f"{CALLBACK}?{query}")

    assert callback.headers["location"].endswith("/#/auth/callback?returnTo=%2Falpha%2F")
    me = client.get("/api/v1/me").json()
    assert me["personId"] == str(member.person)
    assert {m["tenantSlug"]: m["role"]["systemKey"] for m in me["memberships"]} == {
        "alpha": "admin",
        "beta": held.value,
    }
    events = lines.read()
    assert len(security_events(events, "auth.signed_in")) == 1
    assert security_events(events, "platform.person_created") == []
    # The scratch is unchanged, as is everyone else's access and Kai's own in beta. An
    # Admin's membership is not even touched.
    after = harness.stored_rows(worker_admin)
    promoted = held is not ShippedRoleKey.ADMIN
    for table, changed in (
        ("roadmap_scratches", None),
        ("people", member.person),
        ("platform_audit_log", None),
        ("memberships", member.membership if promoted else None),
        ("roadmap_assignments", member.assignment),
    ):
        if changed is None:
            assert after[table] == before[table], table
        else:
            assert _without(after[table], changed) == _without(before[table], changed), table

    with harness.admin_session(worker_database) as session:
        membership = session.get_one(Membership, member.membership)
        assert (membership.role_id, membership.ended_at) == (
            member.roles[ShippedRoleKey.ADMIN],
            None,
        )
        assignment = session.get_one(RoadmapAssignment, member.assignment)
        assert assignment.ended_at is not None
        assert assignment.updated_at == assignment.ended_at
        assert not promoted or membership.updated_at == assignment.ended_at
        invitation = session.get_one(Invitation, offered)
        assert invitation.redeemed_by_person_id == member.person
        assert invitation.redeemed_at == assignment.ended_at
        change = session.scalars(select(ChangeSet).where(ChangeSet.actor_kind == "person")).one()
        assert (change.tenant_id, change.scope, change.actor_person_id) == (
            member.tenant,
            "access",
            member.person,
        )
        summaries = session.execute(
            select(ChangeSummary.entity_id, ChangeSummary.field).where(
                ChangeSummary.change_set_id == change.id
            )
        )
        assert {(entity, field) for entity, field in summaries} == {
            (offered, "redeemed_at"),
            (offered, "redeemed_by_person_id"),
            (member.assignment, "ended_at"),
        } | ({(member.membership, "role_id")} if promoted else set())
        assert session.scalars(select(AuthSession.person_id)).one() == member.person


def test_a_platform_admin_invitation_checks_a_members_email_before_promoting_them(
    client: TestClient,
    worker_database: str,
    worker_admin: psycopg.Connection,
    mock_oidc_base_url: str,
) -> None:
    _offer_to_a_member(worker_database)
    httpx2.post(
        f"{mock_oidc_base_url}/_test/fault",
        json={"claimOverrides": {"email": "wrong@care.example"}},
    )
    query = _authorise(client)
    before = harness.stored_rows(worker_admin)
    _refused(client.get(f"{CALLBACK}?{query}"), "invitation_email_mismatch")
    _only_consumed_state(before, worker_admin)


# Each differs from the promoting offer in one part; a custom role's `system_key` is NULL.
OTHER_OFFERS: Final = {
    "person-issued-admin": (ShippedRoleKey.ADMIN, False),
    "platform-issued-viewer": (ShippedRoleKey.VIEWER, True),
    "platform-issued-custom": (None, True),
}


@pytest.mark.parametrize("offer_kind", OTHER_OFFERS)
def test_any_other_invitation_still_refuses_an_active_member_whatever_their_email(
    database_url: str, worker_database: str, worker_admin: psycopg.Connection, offer_kind: str
) -> None:
    offered, platform_issued = OTHER_OFFERS[offer_kind]
    _, invitation = _offer_to_a_member(
        worker_database, offered=offered, platform_issued=platform_issued
    )
    tx = _transaction(worker_database, invitation)
    before = harness.stored_rows(worker_admin)
    with psycopg.connect(libpq_url(database_url), autocommit=True) as app:
        for email in (EMAIL, "other@care.example"):
            with pytest.raises(psycopg.errors.RaiseException, match="invitation unavailable"):
                _redeem(app, tx, subject=_subject(), email=email)
    assert harness.stored_rows(worker_admin) == before


def test_promotion_waits_for_the_membership_before_it_locks_an_assignment(
    database_url: str, worker_database: str, sessions: sessionmaker[Session]
) -> None:
    """A roadmap write holds the two in that order, so the other order would deadlock."""
    member, invitation = _offer_to_a_member(worker_database)
    tx = _transaction(worker_database, invitation)
    info = session_info(tenant_id=member.tenant, person_id=member.person)
    with ThreadPoolExecutor(max_workers=1) as pool, sessions(info=info) as write:
        TenantAuthorisationRepository(write, member.tenant).hold_caller_role_id(
            person_id=member.person
        )
        promotion: Future[object] = pool.submit(_accept, database_url, tx, _subject())
        until_a_lock_waits(worker_database, promotion, failure="the promotion did not wait")
        assert RoadmapAssignmentRepository(write, member.tenant).hold_assignment(
            roadmap_id=member.roadmap, person_id=member.person
        )
        write.commit()
        assert promotion.result(timeout=20) == member.person
