"""STY-172 S2: whoever holds an invitation's token previews it, signed out, unredeemed.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, signed out: the lookup
definer answers a valid pending invitation's tenant, inviter, role, provider and expiry,
never its email or an id, and refuses every other token with one answer, writing nothing.
Its policy, same-origin guard and place in the role-by-route matrix are
`test_authorisation.py`'s; its definer's grants, policies and owner
`test_schema_and_privileges.py`'s.
"""

import json
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import httpx2
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy import func, update

from roadmaps_api.app import create_app
from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.models import Invitation, Membership, Person, Role, Tenant
from roadmaps_api.repositories.invitations import InvitationsRepository
from roadmaps_api.services.invitations import hash_invitation_token
from tests import harness, seeding
from tests.support import RESPONSE_HEADERS, SAME_ORIGIN_JSON_HEADERS, Lines, make_settings
from tools.bootstrap_database import libpq_url

LOOKUP: Final = "/api/v1/invitations/lookup"
# Never dialled: no sign-in starts here.
LOCAL_MOCK_URL: Final = "http://127.0.0.1:1"
TOKEN_MAX_LENGTH: Final = 256
NON_ASCII_TOKEN: Final = "tökén-" + "a" * 37
DEFINER_LOOKUP: Final = "SELECT * FROM public.lookup_invitation(%s)"


@dataclass(frozen=True)
class LookupFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    roles: dict[ShippedRoleKey, uuid.UUID]
    beta_roles: dict[ShippedRoleKey, uuid.UUID]
    admin: uuid.UUID
    inviter: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> LookupFixture:
    """Alpha, in both languages, whose Admin and inviter are its Admins; Beta, in English.

    The inviter holds no membership of Beta.
    """
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        session.execute(
            update(Tenant).where(Tenant.id == beta).values(name_en="Beta Board", name_cy=None)
        )
        admin, inviter = (seeding.person(session, name)[0].id for name in ("Admin", "Inviter"))
        with seeding.access_change_set(session, alpha, "alpha-members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, alpha).items()}
            for person_id in (admin, inviter):
                seeding.membership(session, alpha, person_id, roles[ShippedRoleKey.ADMIN])
        with seeding.access_change_set(session, beta, "beta-roles"):
            beta_roles = {
                key: role.id for key, role in seeding.shipped_roles(session, beta).items()
            }
        session.commit()
        return LookupFixture(
            alpha=alpha,
            beta=beta,
            roles=roles,
            beta_roles=beta_roles,
            admin=admin,
            inviter=inviter,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url, local_mock_oidc_url=LOCAL_MOCK_URL))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


type Look = Callable[..., httpx2.Response]


@pytest.fixture
def look(client: TestClient) -> Look:
    """Posts the token as the JSON body, signed out, from the editor's origin."""

    def _look(token: str) -> httpx2.Response:
        return client.post(LOOKUP, headers=SAME_ORIGIN_JSON_HEADERS, json={"token": token})

    return _look


def _new_token() -> str:
    return f"token-{uuid.uuid4().hex}"


def _seed(  # noqa: PLR0913 - one keyword per invitation state
    worker_database: str,
    env: LookupFixture,
    token: str,
    *,
    platform: bool = False,
    issued_ago: timedelta = timedelta(0),
    revoked: bool = False,
    redeemed: bool = False,
    tenant: str = "alpha",
    role: ShippedRoleKey = ShippedRoleKey.PRODUCT_LEAD,
) -> uuid.UUID:
    """An invitation to `email@care.example` holding `token`, by the inviter unless a job's."""
    tenant_id, roles = (env.alpha, env.roles) if tenant == "alpha" else (env.beta, env.beta_roles)
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, tenant_id, f"seed-{uuid.uuid4()}"):
            invitation = seeding.invitation(
                session,
                tenant_id,
                roles[role],
                "invitee@care.example",
                invited_by=None if platform else env.inviter,
                platform_execution_id="platform-execution-1" if platform else None,
                revoked_by=env.admin if revoked else None,
                redeemed_by=env.admin if redeemed else None,
                issued_at=datetime.now(UTC) - issued_ago,
                raw_token=token,
            )
        session.commit()
        return invitation.id


def _set_inviter_membership(
    worker_database: str,
    env: LookupFixture,
    *,
    role: ShippedRoleKey | None = None,
    ended: bool = False,
) -> None:
    """Moves the inviter's active alpha membership to `role`, or ends it."""
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, f"member-{uuid.uuid4()}"):
            values: dict[str, Any] = {"ended_at": func.now()} if ended else {}
            if role is not None:
                values["role_id"] = env.roles[role]
            session.execute(
                update(Membership)
                .where(
                    Membership.tenant_id == env.alpha,
                    Membership.person_id == env.inviter,
                    Membership.ended_at.is_(None),
                )
                .values(**values)
            )
        session.commit()


def _disable_inviter(worker_database: str, env: LookupFixture) -> None:
    with harness.admin_session(worker_database) as session:
        session.execute(
            update(Person).where(Person.id == env.inviter).values(disabled_at=func.now())
        )
        session.commit()


def _admin_elsewhere_only(worker_database: str, env: LookupFixture) -> None:
    """Ends the inviter's alpha membership, leaving them an Admin of Beta alone."""
    _set_inviter_membership(worker_database, env, ended=True)
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.beta, "beta-admin"):
            seeding.membership(session, env.beta, env.inviter, env.beta_roles[ShippedRoleKey.ADMIN])
        session.commit()


# Each way an issued invitation stops being valid pending (STY-110 D9), and how to reach
# it from a valid one the inviter issued.
type Arrange = Callable[[str, LookupFixture, str], uuid.UUID]


def _issued(**state: Any) -> Arrange:  # noqa: ANN401 - `_seed`'s keywords
    return lambda db, env, token: _seed(db, env, token, **state)


def _then(change: Callable[[str, LookupFixture], None]) -> Arrange:
    def arrange(db: str, env: LookupFixture, token: str) -> uuid.UUID:
        invitation_id = _seed(db, env, token)
        change(db, env)
        return invitation_id

    return arrange


UNAVAILABLE: Final[dict[str, Arrange]] = {
    "revoked": _issued(revoked=True),
    "redeemed": _issued(redeemed=True),
    "expired": _issued(issued_ago=timedelta(days=7, seconds=1)),
    "inviter-ended": _then(lambda db, env: _set_inviter_membership(db, env, ended=True)),
    "inviter-demoted": _then(
        lambda db, env: _set_inviter_membership(db, env, role=ShippedRoleKey.PRODUCT_LEAD)
    ),
    "inviter-disabled": _then(_disable_inviter),
    "inviter-admin-elsewhere-only": _then(_admin_elsewhere_only),
}
AVAILABLE: Final[dict[str, Arrange]] = {
    "person-issued": _issued(),
    "platform-issued": _issued(platform=True),
    "platform-issued-expiring": _issued(platform=True, issued_ago=timedelta(days=6, hours=23)),
}


def _stored_rows(worker_admin: psycopg.Connection) -> dict[str, list[str]]:
    """Every row of every table in `public`, as JSON text, by table.

    Raw, since it compares every table, column for column, models or not.
    """
    tables = [
        name
        for (name,) in worker_admin.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
        ).fetchall()
    ]
    return {
        table: sorted(
            row[0]
            for row in worker_admin.execute(
                sql.SQL("SELECT row_to_json(t)::text FROM public.{} AS t").format(
                    sql.Identifier(table)
                )
            ).fetchall()
        )
        for table in tables
    }


def _iso(moment: datetime) -> str:
    return moment.isoformat().replace("+00:00", "Z")


# ---------------------------------------------------------------------------
# S2: a valid pending invitation previews its tenant, inviter, role, provider and expiry
# ---------------------------------------------------------------------------


def test_a_valid_invitation_previews_its_tenant_inviter_role_provider_and_expiry(
    look: Look, env: LookupFixture, worker_database: str
) -> None:
    token = _new_token()
    invitation_id = _seed(worker_database, env, token)

    response = look(token)

    assert response.status_code == 200, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    with harness.admin_session(worker_database) as session:
        invitation = session.get_one(Invitation, invitation_id)
        role = session.get_one(Role, invitation.role_id)
        expected = {
            "tenant": {"slug": "alpha", "name": {"en": "Alpha", "cy": "Alpha"}},
            "invitedByKind": "person",
            "invitedByDisplayName": "Inviter",
            "role": {"name": role.name, "systemKey": "product_lead"},
            "provider": "local_mock",
            "expiresAt": _iso(invitation.expires_at),
        }
    assert response.json() == expected
    # Never the email, nor an id beyond what redemption needs: none at all.
    for withheld in (
        invitation.email,
        invitation_id,
        invitation.role_id,
        env.alpha,
        env.inviter,
        token,
    ):
        assert str(withheld) not in response.text


def test_a_platform_issued_invitation_previews_with_no_inviter_name(
    look: Look, env: LookupFixture, worker_database: str
) -> None:
    token = _new_token()
    _seed(worker_database, env, token, platform=True, tenant="beta", role=ShippedRoleKey.ADMIN)

    response = look(token)

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["tenant"] == {"slug": "beta", "name": {"en": "Beta Board", "cy": None}}
    assert (payload["invitedByKind"], payload["invitedByDisplayName"]) == ("platform_job", None)
    assert payload["role"]["systemKey"] == "admin"


@pytest.mark.parametrize(
    "arrange", [*AVAILABLE.values(), *UNAVAILABLE.values()], ids=[*AVAILABLE, *UNAVAILABLE]
)
def test_the_lookup_holds_the_administration_s_valid_pending_rule(
    look: Look, env: LookupFixture, worker_database: str, arrange: Arrange
) -> None:
    """One test of valid pending, the repository's and the definer's alike (STY-110 D9)."""
    token = _new_token()
    invitation_id = arrange(worker_database, env, token)
    with harness.admin_session(worker_database) as session:
        tenant_id = session.get_one(Invitation, invitation_id).tenant_id
        stored = InvitationsRepository(
            session, tenant_id, manages_members=Permission.MEMBERS_MANAGE
        ).get(invitation_id)
    assert stored is not None

    response = look(token)

    assert (response.status_code == 200) is stored.valid_pending, response.text


# ---------------------------------------------------------------------------
# S2: every other token is refused alike, writing nothing
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "arrange",
    [None, *UNAVAILABLE.values(), "non-ascii"],
    ids=["unknown", *UNAVAILABLE, "non-ascii"],
)
def test_every_unavailable_token_is_refused_alike_and_writes_nothing(
    look: Look,
    env: LookupFixture,
    worker_database: str,
    worker_admin: psycopg.Connection,
    arrange: Arrange | str | None,
) -> None:
    token = _new_token()
    if arrange == "non-ascii":
        token = NON_ASCII_TOKEN
    elif arrange is not None:
        assert callable(arrange)
        arrange(worker_database, env, token)
    reference = look(_new_token())
    before = _stored_rows(worker_admin)

    response = look(token)

    assert (response.status_code, response.json()) == (404, reference.json())
    assert response.json()["code"] == "invitation.unavailable"
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    assert _stored_rows(worker_admin) == before


def test_a_non_ascii_token_is_refused_before_it_is_hashed(look: Look) -> None:
    with pytest.raises(UnicodeEncodeError):
        hash_invitation_token(NON_ASCII_TOKEN)

    assert (look(NON_ASCII_TOKEN).status_code, look("é").json()["code"]) == (
        404,
        "invitation.unavailable",
    )


# ---------------------------------------------------------------------------
# S2: the token travels in the JSON body alone, bounded, and reaches no log line
# ---------------------------------------------------------------------------


def test_the_token_is_read_from_a_bounded_json_body_alone(
    client: TestClient, look: Look, env: LookupFixture, worker_database: str
) -> None:
    token = _new_token()
    _seed(worker_database, env, token)

    in_query = client.post(f"{LOOKUP}?token={token}", headers=SAME_ORIGIN_JSON_HEADERS, json={})
    extra_key = client.post(
        LOOKUP, headers=SAME_ORIGIN_JSON_HEADERS, json={"token": token, "email": "x@care.example"}
    )

    for refused in (in_query, extra_key, look(""), look("a" * (TOKEN_MAX_LENGTH + 1))):
        assert (refused.status_code, refused.json()["code"]) == (422, "request.invalid")
        assert token not in refused.text
    longest = look("a" * TOKEN_MAX_LENGTH)
    assert (longest.status_code, longest.json()["code"]) == (404, "invitation.unavailable")


def test_the_raw_token_reaches_no_log_line(
    client: TestClient, look: Look, env: LookupFixture, worker_database: str, lines: Lines
) -> None:
    token, revoked = _new_token(), _new_token()
    _seed(worker_database, env, token)
    _seed(worker_database, env, revoked, revoked=True)

    assert look(token).status_code == 200
    assert look(revoked).status_code == 404
    assert (
        client.post(f"{LOOKUP}?token={token}", headers=SAME_ORIGIN_JSON_HEADERS).status_code == 422
    )

    logged = json.dumps(lines.read())
    assert LOOKUP in logged
    for raw in (token, revoked):
        assert raw not in logged
        assert hash_invitation_token(raw).hex() not in logged


# ---------------------------------------------------------------------------
# The definer, called as `roadmaps_app`
# ---------------------------------------------------------------------------


def test_the_definer_answers_roadmaps_app_whose_own_read_finds_nothing_and_writes_nothing(
    env: LookupFixture, worker_database: str
) -> None:
    token = _new_token()
    _seed(worker_database, env, token)

    with (
        psycopg.connect(libpq_url(harness.app_url(worker_database))) as connection,
        connection.transaction(force_rollback=True),
    ):
        # Raw: it reads as the login under test, in a transaction it rolls back. Signed
        # out, with no tenant, row-level security shows the app no invitation.
        assert connection.execute("SELECT count(*) FROM public.invitations").fetchone() == (0,)
        rows = connection.execute(DEFINER_LOOKUP, (hash_invitation_token(token),)).fetchall()
        missing = connection.execute(DEFINER_LOOKUP, (hash_invitation_token(_new_token()),))
        assert missing.fetchall() == []
        # No transaction id was ever assigned: nothing was written, not even a lock row.
        assert connection.execute("SELECT pg_current_xact_id_if_assigned()").fetchone() == (None,)

    assert len(rows) == 1
