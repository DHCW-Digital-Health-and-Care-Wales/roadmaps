"""STY-110 S1 and D8-D15: Tenant Admins create, list, revoke and reissue invitations.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected; the post-lock caller check through the service itself. Which members
reach the routes, their same-origin and person guards and the cross-tenant sweep are
`test_authorisation.py`'s.
"""

import hashlib
import json
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import httpx2
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    PERSON_ASSERTION_HEADER,
    SHIPPED_ROLES,
    ShippedRoleKey,
    TenantContext,
    get_current_principal,
)
from roadmaps_api.email_address import EmailAddress
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.identity import OidcClient, build_provider_configs
from roadmaps_api.models import ChangeSet, ChangeSummary, Invitation, Membership, Person
from roadmaps_api.services.invitations import InvitationsService, NewInvitation
from roadmaps_api.settings import EditorSettings
from tests import harness, seeding
from tests.support import (
    RESPONSE_HEADERS,
    SAME_ORIGIN_JSON_HEADERS,
    Lines,
    make_principal,
    make_settings,
    poll_until,
)

INVITATIONS: Final = "/api/v1/tenants/alpha/invitations"
# Never dialled: discovery is fetched only when a sign-in starts.
LOCAL_MOCK_URL: Final = "http://127.0.0.1:1"
GOOGLE_DOMAIN: Final = "dhcw.example"
PENDING_CAP: Final = 100
TOKEN_LENGTH: Final = 43  # 32 random bytes, URL-safe base64 without padding


@dataclass(frozen=True)
class InvitationsFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    roles: dict[ShippedRoleKey, uuid.UUID]
    beta_admin_role: uuid.UUID
    admin: uuid.UUID
    other_admin: uuid.UUID
    lead: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> InvitationsFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, other_admin, lead = (
            seeding.person(session, name)[0].id for name in ("Admin", "Other Admin", "Lead")
        )
        with seeding.access_change_set(session, alpha, "members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, alpha).items()}
            for person_id, key in (
                (admin, ShippedRoleKey.ADMIN),
                (other_admin, ShippedRoleKey.ADMIN),
                (lead, ShippedRoleKey.PRODUCT_LEAD),
            ):
                seeding.membership(session, alpha, person_id, roles[key])
        with seeding.access_change_set(session, beta, "beta-members"):
            beta_roles = seeding.shipped_roles(session, beta)
        session.commit()
        return InvitationsFixture(
            alpha=alpha,
            beta=beta,
            roles=roles,
            beta_admin_role=beta_roles[ShippedRoleKey.ADMIN].id,
            admin=admin,
            other_admin=other_admin,
            lead=lead,
        )


def _settings(database_url: str, *, google: bool = True, local_mock: bool = True) -> EditorSettings:
    settings = make_settings(
        database_url, local_mock_oidc_url=LOCAL_MOCK_URL if local_mock else None
    )
    if not google:
        return settings
    return replace(
        settings,
        google_client_id="roadmaps-test.apps.googleusercontent.com",
        google_client_secret="google-client-secret",  # noqa: S106 - test value
        google_allowed_hd=(GOOGLE_DOMAIN,),
    )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


type Send = Callable[..., httpx2.Response]


@pytest.fixture
def send(app: FastAPI, client: TestClient, env: InvitationsFixture) -> Send:
    """Sends a write as the Admin unless another person is given, under a new key unless given."""

    def _send(
        path: str = INVITATIONS,
        body: dict[str, Any] | None = None,
        *,
        key: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
    ) -> httpx2.Response:
        person_id = person_id or env.admin
        principal = make_principal(person_id)
        app.dependency_overrides[get_current_principal] = lambda: principal
        headers = SAME_ORIGIN_JSON_HEADERS | {
            PERSON_ASSERTION_HEADER: str(person_id),
            "Idempotency-Key": str(key or uuid.uuid4()),
        }
        return client.post(
            path, headers=headers, content=None if body is None else json.dumps(body)
        )

    return _send


@pytest.fixture
def listed(app: FastAPI, client: TestClient, env: InvitationsFixture) -> Callable[[], list[dict]]:
    def _listed() -> list[dict[str, Any]]:
        principal = make_principal(env.admin)
        app.dependency_overrides[get_current_principal] = lambda: principal
        response = client.get(INVITATIONS)
        assert response.status_code == 200, response.text
        assert RESPONSE_HEADERS.items() <= response.headers.items()
        return response.json()["invitations"]

    return _listed


def _body(
    email: str,
    env: InvitationsFixture,
    *,
    provider: str = "local_mock",
    role: uuid.UUID | None = None,
) -> dict[str, Any]:
    return {
        "email": email,
        "provider": provider,
        "roleId": str(role or env.roles[ShippedRoleKey.PRODUCT_LEAD]),
    }


def _revoke_path(invitation_id: uuid.UUID | str) -> str:
    return f"{INVITATIONS}/{invitation_id}/revoke"


def _reissue_path(invitation_id: uuid.UUID | str) -> str:
    return f"{INVITATIONS}/{invitation_id}/reissue"


def _code(response: httpx2.Response) -> tuple[int, str]:
    return response.status_code, response.json()["code"]


def _seed(  # noqa: PLR0913 - one keyword per invitation state
    worker_database: str,
    env: InvitationsFixture,
    email: str,
    *,
    invited_by: uuid.UUID | None = None,
    platform: bool = False,
    issued_ago: timedelta = timedelta(0),
    revoked: bool = False,
    redeemed: bool = False,
    provider: str = "local_mock",
    tenant_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """An invitation issued `issued_ago` (expired past 7 days), by the Admin unless given."""
    tenant_id = tenant_id or env.alpha
    role_id = env.roles[ShippedRoleKey.VIEWER] if tenant_id == env.alpha else env.beta_admin_role
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, tenant_id, f"seed-{uuid.uuid4()}"):
            invitation = seeding.invitation(
                session,
                tenant_id,
                role_id,
                email,
                invited_by=None if platform else (invited_by or env.admin),
                platform_execution_id="platform-execution-1" if platform else None,
                revoked_by=env.admin if revoked else None,
                redeemed_by=env.lead if redeemed else None,
                issued_at=datetime.now(UTC) - issued_ago,
                provider=provider,
            )
        session.commit()
        return invitation.id


def _set_membership(
    worker_database: str,
    env: InvitationsFixture,
    person_id: uuid.UUID,
    *,
    role: ShippedRoleKey | None = None,
    ended: bool = False,
) -> None:
    """Moves the person's active alpha membership to `role`, or ends it."""
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, f"member-{uuid.uuid4()}"):
            statement = update(Membership).where(
                Membership.tenant_id == env.alpha,
                Membership.person_id == person_id,
                Membership.ended_at.is_(None),
            )
            values: dict[str, Any] = {"ended_at": func.now()} if ended else {}
            if role is not None:
                values["role_id"] = env.roles[role]
            session.execute(statement.values(**values))
        session.commit()


def _invitation(worker_database: str, invitation_id: uuid.UUID | str) -> Invitation:
    with harness.admin_session(worker_database) as session:
        invitation = session.get_one(Invitation, uuid.UUID(str(invitation_id)))
        session.expunge(invitation)
        return invitation


def _change_set_count(worker_database: str) -> int:
    return harness.count_rows(worker_database, ChangeSet)


def _stored_rows(worker_admin: psycopg.Connection) -> dict[str, str]:
    """Every row of every table in `public`, as JSON text, by table, bytes in hex.

    Raw, since it reads every table, column for column, models or not.
    """
    tables = [
        name
        for (name,) in worker_admin.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
        ).fetchall()
    ]
    stored: dict[str, str] = {}
    for table in tables:
        query = sql.SQL("SELECT row_to_json(t)::text FROM public.{} AS t").format(
            sql.Identifier(table)
        )
        stored[table] = "\n".join(row[0] for row in worker_admin.execute(query).fetchall())
    return stored


# ---------------------------------------------------------------------------
# S1, D1, D11: create
# ---------------------------------------------------------------------------


def test_create_issues_a_seven_day_invitation_storing_only_the_token_hash(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    response = send(body=_body("  New.Person@Care.EXAMPLE ", env))

    assert response.status_code == 201, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    payload = response.json()
    token = payload["token"]
    assert isinstance(token, str)
    assert len(token) == TOKEN_LENGTH
    invitation = payload["invitation"]
    stored = _invitation(worker_database, invitation["id"])
    assert stored.id.version == 7
    assert stored.token_hash == hashlib.sha256(token.encode("ascii")).digest()
    assert (stored.email, stored.provider, stored.role_id) == (
        "new.person@care.example",
        "local_mock",
        env.roles[ShippedRoleKey.PRODUCT_LEAD],
    )
    assert (stored.invited_by_kind, stored.invited_by_person_id) == ("person", env.admin)
    assert stored.expires_at - stored.created_at == timedelta(days=7)
    assert invitation == {
        "id": str(stored.id),
        "email": "new.person@care.example",
        "provider": "local_mock",
        "roleId": str(env.roles[ShippedRoleKey.PRODUCT_LEAD]),
        "status": "pending",
        "invitedByKind": "person",
        "invitedByPersonId": str(env.admin),
        "invitedByDisplayName": "Admin",
        "canRevoke": True,
        "createdAt": stored.created_at.isoformat().replace("+00:00", "Z"),
        "expiresAt": stored.expires_at.isoformat().replace("+00:00", "Z"),
    }
    with harness.admin_session(worker_database) as session:
        [change_set] = session.scalars(
            select(ChangeSet).where(ChangeSet.tenant_id == env.alpha, ChangeSet.revision == 2)
        ).all()
        assert (change_set.scope, change_set.actor_person_id) == ("access", env.admin)
        summaries = session.scalars(
            select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
        ).all()
        assert [(s.entity_type, s.entity_id, s.action) for s in summaries] == [
            ("invitation", stored.id, "added")
        ]


def test_a_replayed_create_answers_no_token_and_the_raw_token_is_stored_nowhere(
    send: Send,
    env: InvitationsFixture,
    worker_database: str,
    worker_admin: psycopg.Connection,
    lines: Lines,
) -> None:
    key = uuid.uuid4()
    body = _body("replayed@care.example", env)
    created = send(body=body, key=key)
    assert created.status_code == 201, created.text
    change_sets = _change_set_count(worker_database)

    replayed = send(body=body, key=key)

    assert replayed.status_code == 201, replayed.text
    assert replayed.json() == {"invitation": created.json()["invitation"], "token": None}
    assert _change_set_count(worker_database) == change_sets
    token = created.json()["token"]
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    stored = _stored_rows(worker_admin)
    assert not [table for table, rows in stored.items() if token in rows]
    # The hash in the invitation's row alone: never a change summary or request hash.
    assert [table for table, rows in stored.items() if token_hash in rows] == ["invitations"]
    assert [table for table, rows in stored.items() if "replayed@care.example" in rows] == [
        "invitations"
    ]
    assert token not in json.dumps(lines.read())


@pytest.mark.parametrize("since", ["revoked", "redeemed"])
def test_a_replay_answers_the_invitation_as_it_is_now(
    send: Send, env: InvitationsFixture, worker_database: str, since: str
) -> None:
    key = uuid.uuid4()
    body = _body("since@care.example", env)
    invitation_id = uuid.UUID(send(body=body, key=key).json()["invitation"]["id"])
    if since == "revoked":
        assert send(_revoke_path(invitation_id)).status_code == 200
    else:
        with harness.admin_session(worker_database) as session:
            with seeding.access_change_set(session, env.alpha, "redeem"):
                session.execute(
                    update(Invitation)
                    .where(Invitation.id == invitation_id)
                    .values(redeemed_at=func.now(), redeemed_by_person_id=env.lead)
                )
            session.commit()

    replayed = send(body=body, key=key).json()

    assert replayed["token"] is None
    assert (replayed["invitation"]["status"], replayed["invitation"]["canRevoke"]) == (since, False)


def test_the_request_hash_omits_the_email(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    for email in ("first@care.example", "second@care.example"):
        assert send(body=_body(email, env)).status_code == 201
    with harness.admin_session(worker_database) as session:
        hashes = session.scalars(
            select(ChangeSet.request_hash)
            .where(ChangeSet.tenant_id == env.alpha, ChangeSet.revision > 1)
            .order_by(ChangeSet.revision)
        ).all()
    assert len(hashes) == 2
    assert hashes[0] == hashes[1]


def test_a_key_reused_for_another_email_or_role_conflicts(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    key = uuid.uuid4()
    assert send(body=_body("keyed@care.example", env), key=key).status_code == 201
    change_sets = _change_set_count(worker_database)

    other_email = send(body=_body("other@care.example", env), key=key)
    other_role = send(
        body=_body("keyed@care.example", env, role=env.roles[ShippedRoleKey.VIEWER]), key=key
    )

    assert _code(other_email) == (409, "request.idempotency_conflict")
    assert _code(other_role) == (409, "request.idempotency_conflict")
    assert _change_set_count(worker_database) == change_sets


def test_a_replay_of_a_purged_invitation_is_not_found(
    send: Send, env: InvitationsFixture, worker_admin: psycopg.Connection
) -> None:
    key = uuid.uuid4()
    body = _body("purged@care.example", env)
    created = send(body=body, key=key)
    with worker_admin.transaction():
        # As the 90-day purge removes it, past the access triggers.
        worker_admin.execute("SET LOCAL session_replication_role = replica")
        worker_admin.execute(
            "DELETE FROM public.invitations WHERE id = %s", (created.json()["invitation"]["id"],)
        )

    assert _code(send(body=body, key=key)) == (404, "request.not_found")


@pytest.mark.parametrize(
    "email",
    [
        "   ",
        "two@at@care.example",
        "\N{KELVIN SIGN}elvin@care.example",  # lower-cases to ASCII "k"
        "x" * 321,
    ],
)
def test_an_email_not_an_ascii_address_is_refused(
    send: Send, env: InvitationsFixture, worker_database: str, email: str
) -> None:
    change_sets = _change_set_count(worker_database)

    response = send(body=_body(email, env))

    assert _code(response) == (422, "request.invalid")
    assert _change_set_count(worker_database) == change_sets


@pytest.mark.parametrize(
    ("provider", "email"),
    [
        ("local_mock", "mock@care.example"),
        ("local_mock", "MOCK@deep.sub.example"),
        ("google", f"staff@{GOOGLE_DOMAIN}"),
        ("google", f"Staff@{GOOGLE_DOMAIN.upper()}"),
    ],
)
def test_create_admits_each_enabled_provider_s_domains(
    send: Send, env: InvitationsFixture, provider: str, email: str
) -> None:
    response = send(body=_body(email, env, provider=provider))

    assert response.status_code == 201, response.text
    assert response.json()["invitation"]["provider"] == provider


@pytest.mark.parametrize(
    ("provider", "email"),
    [
        ("local_mock", "mock@example.com"),
        ("local_mock", "mock@care.example.org"),
        ("local_mock", "mock@careexample.org"),
        ("google", f"staff@sub.{GOOGLE_DOMAIN}"),
        ("google", f"staff@{GOOGLE_DOMAIN}.evil"),
        ("google", "staff@care.example"),
    ],
)
def test_create_refuses_an_email_outside_the_provider_s_domains(
    send: Send, env: InvitationsFixture, worker_database: str, provider: str, email: str
) -> None:
    change_sets = _change_set_count(worker_database)

    response = send(body=_body(email, env, provider=provider))

    assert _code(response) == (400, "invitation.email_domain_not_allowed")
    assert _change_set_count(worker_database) == change_sets


def test_create_refuses_a_provider_not_enabled(
    database_url: str, env: InvitationsFixture, worker_database: str
) -> None:
    app = create_app(_settings(database_url, google=False))
    principal = make_principal(env.admin)
    app.dependency_overrides[get_current_principal] = lambda: principal
    headers = SAME_ORIGIN_JSON_HEADERS | {PERSON_ASSERTION_HEADER: str(env.admin)}
    with TestClient(app) as client:
        responses = [
            client.post(
                INVITATIONS,
                headers=headers | {"Idempotency-Key": str(uuid.uuid4())},
                json=_body(email, env, provider=provider),
            )
            for provider, email in (("google", f"a@{GOOGLE_DOMAIN}"), ("entra", "a@care.example"))
        ]

    assert [_code(r) for r in responses] == [(400, "auth.provider_not_enabled")] * 2
    assert harness.count_rows(worker_database, Invitation) == 0


@pytest.mark.parametrize("tenant_role", [False, True])
def test_create_refuses_a_role_the_tenant_does_not_hold(
    send: Send, env: InvitationsFixture, *, tenant_role: bool
) -> None:
    role = env.beta_admin_role if tenant_role else uuid.uuid7()

    response = send(body=_body("role@care.example", env, role=role))

    assert _code(response) == (409, "invitation.role_not_found")


def test_create_may_invite_with_any_shipped_role(send: Send, env: InvitationsFixture) -> None:
    for key, role in env.roles.items():
        response = send(body=_body(f"{key.value}@care.example", env, role=role))
        assert response.status_code == 201, (key, response.text)


# ---------------------------------------------------------------------------
# D8, D9: one valid pending invitation per email
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("platform", [False, True])
def test_create_refuses_an_email_with_a_valid_pending_invitation(
    send: Send, env: InvitationsFixture, worker_database: str, *, platform: bool
) -> None:
    _seed(worker_database, env, "pending@care.example", platform=platform)

    response = send(body=_body("  PENDING@care.example", env))

    assert _code(response) == (409, "invitation.already_pending")


@pytest.mark.parametrize(
    "state",
    [
        {"issued_ago": timedelta(days=7, seconds=1)},
        {"revoked": True},
        {"redeemed": True},
        {"tenant_id": "beta"},
    ],
)
def test_create_admits_an_email_whose_invitation_is_not_pending_here(
    send: Send, env: InvitationsFixture, worker_database: str, state: dict[str, Any]
) -> None:
    if state.get("tenant_id") == "beta":
        state = {"tenant_id": env.beta}
    _seed(worker_database, env, "again@care.example", **state)

    assert send(body=_body("again@care.example", env)).status_code == 201


def test_an_inviter_invalidated_invitation_is_revoked_by_the_next_and_never_revives(
    send: Send,
    env: InvitationsFixture,
    worker_database: str,
    listed: Callable[[], list[dict[str, Any]]],
) -> None:
    """Demote, re-invite, restore: the first invitation stays revoked (D9)."""
    first = _seed(worker_database, env, "ghost@care.example", invited_by=env.other_admin)
    _set_membership(worker_database, env, env.other_admin, role=ShippedRoleKey.VIEWER)
    assert listed() == []

    reinvited = send(body=_body("ghost@care.example", env))
    _set_membership(worker_database, env, env.other_admin, role=ShippedRoleKey.ADMIN)

    assert reinvited.status_code == 201, reinvited.text
    revoked = _invitation(worker_database, first)
    assert revoked.revoked_at is not None
    assert (revoked.revoked_by_kind, revoked.revoked_by_person_id) == ("person", env.admin)
    assert [row["id"] for row in listed()] == [reinvited.json()["invitation"]["id"]]
    reinvited_id = uuid.UUID(reinvited.json()["invitation"]["id"])
    with harness.admin_session(worker_database) as session:
        # The revocation is in the change set that added its successor (D9).
        revoked_in, added_in = (
            session.scalars(
                select(ChangeSummary.change_set_id)
                .where(ChangeSummary.entity_id == entity_id, ChangeSummary.action == action)
                .distinct()
            ).one()
            for entity_id, action in ((first, "changed"), (reinvited_id, "added"))
        )
    assert revoked_in == added_in


@pytest.mark.parametrize(
    "invalidate",
    [
        lambda db, env: _set_membership(db, env, env.other_admin, ended=True),
        lambda db, env: _set_membership(db, env, env.other_admin, role=ShippedRoleKey.PRODUCT_LEAD),
        lambda db, env: _disable(db, env.other_admin),
    ],
    ids=["ended", "demoted", "disabled"],
)
def test_an_invitation_whose_inviter_no_longer_manages_members_is_not_pending(
    send: Send,
    env: InvitationsFixture,
    worker_database: str,
    listed: Callable[[], list[dict[str, Any]]],
    invalidate: Callable[[str, InvitationsFixture], None],
) -> None:
    _seed(worker_database, env, "inviter@care.example", invited_by=env.other_admin)
    invalidate(worker_database, env)

    assert listed() == []
    assert send(body=_body("inviter@care.example", env)).status_code == 201


def _disable(worker_database: str, person_id: uuid.UUID) -> None:
    with harness.admin_session(worker_database) as session:
        session.execute(update(Person).where(Person.id == person_id).values(disabled_at=func.now()))
        session.commit()


# ---------------------------------------------------------------------------
# D13: at most 100 valid pending invitations per tenant
# ---------------------------------------------------------------------------


def _fill_to_cap(worker_database: str, env: InvitationsFixture, count: int) -> list[uuid.UUID]:
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, "fill"):
            ids = [
                seeding.invitation(
                    session,
                    env.alpha,
                    env.roles[ShippedRoleKey.VIEWER],
                    f"cap-{n}@care.example",
                    invited_by=env.admin,
                ).id
                for n in range(count)
            ]
        session.commit()
    return ids


def test_create_refuses_past_the_tenant_s_pending_cap(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    _fill_to_cap(worker_database, env, PENDING_CAP - 1)
    # Neither an expired nor an inviter-invalidated invitation counts.
    _seed(worker_database, env, "expired@care.example", issued_ago=timedelta(days=8))
    _seed(worker_database, env, "ghost@care.example", invited_by=env.other_admin)
    _set_membership(worker_database, env, env.other_admin, role=ShippedRoleKey.VIEWER)

    assert send(body=_body("hundredth@care.example", env)).status_code == 201
    response = send(body=_body("hundred-and-first@care.example", env))

    assert _code(response) == (409, "invitation.pending_limit_reached")


# ---------------------------------------------------------------------------
# D8, D11: the list
# ---------------------------------------------------------------------------


def test_the_list_shows_pending_then_recently_expired_invitations(
    env: InvitationsFixture,
    worker_database: str,
    listed: Callable[[], list[dict[str, Any]]],
) -> None:
    older = _seed(worker_database, env, "older@care.example", issued_ago=timedelta(hours=2))
    platform = _seed(worker_database, env, "platform@care.example", platform=True)
    newer = _seed(worker_database, env, "newer@care.example")
    expired_late = _seed(worker_database, env, "late@care.example", issued_ago=timedelta(days=8))
    expired_early = _seed(worker_database, env, "early@care.example", issued_ago=timedelta(days=20))
    # Expired, though its inviter no longer manages members: still listed and reissuable.
    expired_ghost = _seed(
        worker_database,
        env,
        "expired-ghost@care.example",
        invited_by=env.other_admin,
        issued_ago=timedelta(days=9),
    )
    # Not listed: revoked, redeemed, expired past 30 days, superseded or inviter-invalidated.
    _seed(worker_database, env, "revoked@care.example", revoked=True)
    _seed(worker_database, env, "redeemed@care.example", redeemed=True)
    _seed(worker_database, env, "old@care.example", issued_ago=timedelta(days=38))
    _seed(worker_database, env, "Superseded@care.example", issued_ago=timedelta(days=10))
    _seed(worker_database, env, "superseded@care.example", revoked=True)
    _seed(worker_database, env, "ghost@care.example", invited_by=env.other_admin)
    _seed(worker_database, env, "beta@care.example", tenant_id=env.beta)
    _set_membership(worker_database, env, env.other_admin, role=ShippedRoleKey.VIEWER)

    rows = listed()

    assert [(row["id"], row["status"]) for row in rows] == [
        (str(newer), "pending"),
        (str(platform), "pending"),
        (str(older), "pending"),
        (str(expired_late), "expired"),
        (str(expired_ghost), "expired"),
        (str(expired_early), "expired"),
    ]
    by_id = {row["id"]: row for row in rows}
    assert by_id[str(platform)] | {"id": None, "createdAt": None, "expiresAt": None} == {
        "id": None,
        "email": "platform@care.example",
        "provider": "local_mock",
        "roleId": str(env.roles[ShippedRoleKey.VIEWER]),
        "status": "pending",
        "invitedByKind": "platform_job",
        "invitedByPersonId": None,
        "invitedByDisplayName": None,
        "canRevoke": False,
        "createdAt": None,
        "expiresAt": None,
    }
    assert by_id[str(expired_ghost)]["invitedByDisplayName"] == "Other Admin"
    assert by_id[str(expired_ghost)]["canRevoke"] is True
    assert not [row for row in rows if {"token", "tokenHash"} & row.keys()]


# ---------------------------------------------------------------------------
# D11: revoking an invitation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "issued_ago", [timedelta(0), timedelta(days=8)], ids=["pending", "expired"]
)
def test_revoke_revokes_a_person_issued_invitation_once(
    send: Send, env: InvitationsFixture, worker_database: str, issued_ago: timedelta
) -> None:
    invitation_id = _seed(worker_database, env, "revoke@care.example", issued_ago=issued_ago)
    key = uuid.uuid4()

    revoked = send(_revoke_path(invitation_id), key=key)
    change_sets = _change_set_count(worker_database)
    replayed = send(_revoke_path(invitation_id), key=key)
    again = send(_revoke_path(invitation_id))

    assert revoked.status_code == 200, revoked.text
    stored = _invitation(worker_database, invitation_id)
    assert stored.revoked_at is not None
    assert (stored.revoked_by_kind, stored.revoked_by_person_id) == ("person", env.admin)
    expected = {
        "id": str(invitation_id),
        "revokedAt": stored.revoked_at.isoformat().replace("+00:00", "Z"),
    }
    assert revoked.json() == expected
    assert (replayed.status_code, replayed.json()) == (200, expected)
    assert (again.status_code, again.json()) == (200, expected)
    assert _change_set_count(worker_database) == change_sets


def test_revoke_refuses_a_platform_issued_redeemed_or_unknown_invitation(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    platform = _seed(worker_database, env, "platform@care.example", platform=True)
    redeemed = _seed(worker_database, env, "redeemed@care.example", redeemed=True)
    other_tenant = _seed(worker_database, env, "beta@care.example", tenant_id=env.beta)
    change_sets = _change_set_count(worker_database)

    assert _code(send(_revoke_path(platform))) == (403, "authz.forbidden")
    assert _code(send(_revoke_path(redeemed))) == (409, "invitation.not_pending")
    assert _code(send(_revoke_path(other_tenant))) == (404, "request.not_found")
    assert _code(send(_revoke_path(uuid.uuid7()))) == (404, "request.not_found")
    assert _code(send(_revoke_path("not-a-uuid"))) == (422, "request.invalid")
    assert _change_set_count(worker_database) == change_sets
    assert _invitation(worker_database, platform).revoked_at is None


# ---------------------------------------------------------------------------
# D8, D9, D11, D13: reissue
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "issued_ago", [timedelta(0), timedelta(days=8)], ids=["pending", "expired"]
)
def test_reissue_revokes_the_source_and_issues_a_fresh_invitation_in_one_change_set(
    send: Send,
    env: InvitationsFixture,
    worker_database: str,
    worker_admin: psycopg.Connection,
    issued_ago: timedelta,
) -> None:
    source = _seed(
        worker_database, env, "reissue@dhcw.example", issued_ago=issued_ago, provider="google"
    )
    key = uuid.uuid4()

    reissued = send(_reissue_path(source), key=key)
    change_sets = _change_set_count(worker_database)
    replayed = send(_reissue_path(source), key=key)

    assert reissued.status_code == 201, reissued.text
    token = reissued.json()["token"]
    invitation = reissued.json()["invitation"]
    fresh = _invitation(worker_database, invitation["id"])
    old = _invitation(worker_database, source)
    assert old.revoked_at is not None
    assert old.revoked_by_person_id == env.admin
    assert (fresh.email, fresh.role_id, fresh.provider) == (old.email, old.role_id, old.provider)
    assert fresh.token_hash == hashlib.sha256(token.encode("ascii")).digest()
    assert fresh.expires_at - fresh.created_at == timedelta(days=7)
    assert invitation["status"] == "pending"
    assert (replayed.status_code, replayed.json()) == (
        201,
        {"invitation": invitation, "token": None},
    )
    assert _change_set_count(worker_database) == change_sets
    with harness.admin_session(worker_database) as session:
        summaries = session.scalars(
            select(ChangeSummary).where(ChangeSummary.entity_type == "invitation")
        ).all()
        written = {(s.entity_id, s.action) for s in summaries if s.entity_id in {source, fresh.id}}
        change_set_ids = {s.change_set_id for s in summaries if s.entity_id == fresh.id}
        assert written >= {(source, "changed"), (fresh.id, "added")}
        assert {
            s.change_set_id for s in summaries if s.entity_id == source and s.action == "changed"
        } == change_set_ids
    stored = _stored_rows(worker_admin)
    assert not [table for table, rows in stored.items() if token in rows]


def test_reissue_refuses_what_cannot_be_reissued(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    platform = _seed(worker_database, env, "platform@care.example", platform=True)
    redeemed = _seed(worker_database, env, "redeemed@care.example", redeemed=True)
    revoked = _seed(worker_database, env, "revoked@care.example", revoked=True)
    ghost = _seed(worker_database, env, "ghost@care.example", invited_by=env.other_admin)
    other_tenant = _seed(worker_database, env, "beta@care.example", tenant_id=env.beta)
    _set_membership(worker_database, env, env.other_admin, role=ShippedRoleKey.VIEWER)
    change_sets = _change_set_count(worker_database)

    assert _code(send(_reissue_path(platform))) == (403, "authz.forbidden")
    for source in (redeemed, revoked, ghost):
        assert _code(send(_reissue_path(source))) == (409, "invitation.not_pending")
    assert _code(send(_reissue_path(other_tenant))) == (404, "request.not_found")
    assert _code(send(_reissue_path(uuid.uuid7()))) == (404, "request.not_found")
    assert _change_set_count(worker_database) == change_sets


def test_reissue_of_an_expired_invitation_refuses_an_email_pending_again(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    expired = _seed(worker_database, env, "Twice@care.example", issued_ago=timedelta(days=8))
    _seed(worker_database, env, "twice@care.example", platform=True)

    assert _code(send(_reissue_path(expired))) == (409, "invitation.already_pending")


def test_reissue_revokes_the_email_s_inviter_invalidated_invitations(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    expired = _seed(worker_database, env, "same@care.example", issued_ago=timedelta(days=8))
    ghost = _seed(worker_database, env, "same@care.example", invited_by=env.other_admin)
    _set_membership(worker_database, env, env.other_admin, ended=True)

    assert send(_reissue_path(expired)).status_code == 201
    assert _invitation(worker_database, ghost).revoked_by_person_id == env.admin


def test_reissue_at_the_cap_swaps_a_pending_invitation_but_not_an_expired_one(
    send: Send, env: InvitationsFixture, worker_database: str
) -> None:
    pending = _fill_to_cap(worker_database, env, PENDING_CAP)
    expired = _seed(worker_database, env, "expired@care.example", issued_ago=timedelta(days=8))

    assert send(_reissue_path(pending[0])).status_code == 201
    assert _code(send(_reissue_path(expired))) == (409, "invitation.pending_limit_reached")
    assert _code(send(body=_body("new@care.example", env))) == (
        409,
        "invitation.pending_limit_reached",
    )


def test_reissue_refuses_a_provider_no_longer_enabled_or_a_domain_no_longer_allowed(
    database_url: str, env: InvitationsFixture, worker_database: str
) -> None:
    google = _seed(worker_database, env, f"g@{GOOGLE_DOMAIN}", provider="google")
    disallowed = _seed(worker_database, env, "other@other.org", provider="local_mock")
    app = create_app(_settings(database_url, google=False))
    principal = make_principal(env.admin)
    app.dependency_overrides[get_current_principal] = lambda: principal
    headers = SAME_ORIGIN_JSON_HEADERS | {PERSON_ASSERTION_HEADER: str(env.admin)}
    with TestClient(app) as client:
        codes = [
            _code(
                client.post(
                    _reissue_path(source), headers=headers | {"Idempotency-Key": str(uuid.uuid4())}
                )
            )
            for source in (google, disallowed)
        ]

    assert codes == [
        (400, "auth.provider_not_enabled"),
        (400, "invitation.email_domain_not_allowed"),
    ]
    assert _invitation(worker_database, google).revoked_at is None


# ---------------------------------------------------------------------------
# D15: the caller re-checked once the access lock is held, before any replay
# ---------------------------------------------------------------------------


def _service(database_url: str) -> InvitationsService:
    return InvitationsService(OidcClient(build_provider_configs(_settings(database_url))))


def _as_admin(
    sessions: sessionmaker[Session], env: InvitationsFixture, person_id: uuid.UUID
) -> TenantContext:
    """The person as resolved while they were alpha's Admin."""
    return TenantContext(
        tenant_id=env.alpha,
        tenant_slug="alpha",
        person_id=person_id,
        role_id=env.roles[ShippedRoleKey.ADMIN],
        permissions=SHIPPED_ROLES[ShippedRoleKey.ADMIN],
        _sessions=sessions,
    )


type Write = Callable[[InvitationsService, TenantContext, uuid.UUID, uuid.UUID], object]

WRITES: Final[dict[str, Write]] = {
    "create": lambda service, caller, key, _source: service.create(
        caller,
        idempotency_key=key,
        invitation=NewInvitation(
            address=EmailAddress("late", "care.example"),
            provider="local_mock",
            role_id=caller.role_id,
        ),
    ),
    "revoke": lambda service, caller, key, source: service.revoke(
        caller, idempotency_key=key, invitation_id=source
    ),
    "reissue": lambda service, caller, key, source: service.reissue(
        caller, idempotency_key=key, invitation_id=source
    ),
}


@pytest.mark.parametrize("write", WRITES)
@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"ended": True}, ErrorCode.NOT_FOUND),
        ({"role": ShippedRoleKey.VIEWER}, ErrorCode.FORBIDDEN),
    ],
    ids=["removed", "demoted"],
)
@pytest.mark.parametrize("replay", [False, True], ids=["first", "replay"])
def test_a_caller_removed_or_demoted_since_resolving_writes_nothing(  # noqa: PLR0913, PLR0917
    database_url: str,
    sessions: sessionmaker[Session],
    env: InvitationsFixture,
    worker_database: str,
    write: str,
    change: dict[str, Any],
    expected: ErrorCode,
    *,
    replay: bool,
) -> None:
    service = _service(database_url)
    caller = _as_admin(sessions, env, env.other_admin)
    source = _seed(worker_database, env, "source@care.example")
    key = uuid.uuid4()
    if replay:
        WRITES[write](service, caller, key, source)
    change_sets = _change_set_count(worker_database)
    _set_membership(worker_database, env, env.other_admin, **change)
    change_sets += 1

    with pytest.raises(ApiError) as refused:
        WRITES[write](service, caller, key, source)

    assert refused.value.code is expected
    assert _change_set_count(worker_database) == change_sets


def test_a_create_queued_on_the_access_lock_meets_the_removal_committed_first(
    database_url: str,
    sessions: sessionmaker[Session],
    env: InvitationsFixture,
    worker_database: str,
) -> None:
    service = _service(database_url)
    caller = _as_admin(sessions, env, env.other_admin)
    with harness.open_admin(worker_database) as admin, ThreadPoolExecutor(max_workers=1) as pool:
        # Raw, in the psycopg transaction that holds the access lock while the create queues.
        with admin.transaction():
            change_set = harness.open_access_change_set(admin, env.alpha, "remove-other-admin")
            admin.execute(
                "UPDATE public.memberships SET ended_at = now()"
                " WHERE tenant_id = %s AND person_id = %s AND ended_at IS NULL",
                (env.alpha, env.other_admin),
            )
            admin.execute(
                "SELECT public.sign_off_access_change_set_internal(%s, %s)",
                (env.alpha, change_set),
            )
            queued: Future[object] = pool.submit(
                WRITES["create"], service, caller, uuid.uuid4(), uuid.uuid7()
            )
            _until_it_waits(worker_database, queued)
        with pytest.raises(ApiError) as refused:
            queued.result(timeout=20.0)

    assert refused.value.code is ErrorCode.NOT_FOUND
    assert harness.count_rows(worker_database, Invitation) == 0


def _until_it_waits(database: str, other: Future[object]) -> None:
    def waiting() -> bool:
        if other.done():
            other.result()
            pytest.fail("the create never waited for the access lock")
        with harness.admin(database) as admin:
            row = admin.execute(
                "SELECT count(*) FROM pg_stat_activity"
                " WHERE datname = current_database() AND wait_event_type = 'Lock'"
            ).fetchone()
        return row is not None and row[0] > 0

    poll_until(waiting, timeout=20.0, failure="the create never waited for the access lock")
