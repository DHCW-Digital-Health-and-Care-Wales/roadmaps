"""STY-176 S1 and S4: a tenant's members, and the roles a member manager may give.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Every member reads each active member's name and role; only a caller
holding `members:manage` reads their emails, last sign-in and whether they are disabled,
and a caller without it never reads `identities` at all (STY-111 D5, D8). Which members
and non-members reach each route (a non-member's 404, a non-manager's 403 on the roles)
is `test_authorisation.py`'s matrix and cross-tenant sweep.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from roadmaps_api.app import create_app
from roadmaps_api.authz import Permission, ShippedRoleKey, get_current_principal
from roadmaps_api.identity import GOOGLE_CANONICAL_ISSUER
from roadmaps_api.models import Person, RolePermission
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, Lines, make_principal, make_settings, statements_run
from tools.seed.personas import LOCAL_MOCK_ISSUER

MEMBERS: Final = "/api/v1/tenants/alpha/members"
ROLES: Final = "/api/v1/tenants/alpha/roles"
ENTRA_ISSUER: Final = "https://login.microsoftonline.com/00000000-0000-0000-0000-00000000a1fa/v2.0"
EARLIER: Final = SEED_TIME + timedelta(days=1)
LATER: Final = SEED_TIME + timedelta(days=2)


def _id(n: int) -> uuid.UUID:
    """A fixed UUIDv7-shaped id, so a test can insert a higher one before a lower."""
    return uuid.UUID(f"01950000-0000-7000-8000-{n:012x}")


@dataclass(frozen=True)
class MembersFixture:
    alpha: uuid.UUID
    admin: uuid.UUID
    lead: uuid.UUID
    viewer: uuid.UUID
    dai: tuple[uuid.UUID, uuid.UUID, uuid.UUID]
    disabled: uuid.UUID
    no_identity: uuid.UUID
    roles: dict[ShippedRoleKey, uuid.UUID]
    custom: dict[str, uuid.UUID]


def _twin(
    session: Session, display_name: str, n: int, *, issuers: tuple[str, str, str], signed_in: bool
) -> uuid.UUID:
    """A person with three identities, the higher explicit id inserted before the lower.

    Each identity signed in at the same moment, or none ever, so only the tie-break by
    identity id orders their emails: the two explicit ids, then the seeded one's newer id.
    """
    first, second, third = issuers
    person, seeded = seeding.person(session, display_name, issuer=first, person_id=_id(n))
    at = LATER if signed_in else None
    seeded.last_sign_in_at = at
    for issuer, suffix in ((second, 0xFF), (third, 0x01)):
        seeding.identity(
            session,
            person.id,
            issuer=issuer,
            subject=f"twin-{n:x}-{suffix:x}",
            email=f"twin-{n:x}-{suffix:x}@example.org",
            last_sign_in_at=at,
            identity_id=_id(n * 0x100 + suffix),
        )
    return person.id


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> MembersFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        admin, admin_identity = seeding.person(session, "Angharad Admin")
        admin_identity.last_sign_in_at = EARLIER
        # Her identities: Google signed in last, the seeded one before it, Entra never,
        # which a descending order would otherwise put first; each email as stored.
        lead, lead_identity = seeding.person(session, "bethan lead")
        lead_identity.last_sign_in_at = EARLIER
        seeding.identity(
            session,
            lead.id,
            issuer=GOOGLE_CANONICAL_ISSUER,
            subject="bethan-google",
            email="Bethan.Lead@Gmail.Example",
            last_sign_in_at=LATER,
        )
        seeding.identity(
            session,
            lead.id,
            issuer=ENTRA_ISSUER,
            subject="bethan-entra",
            email="bethan@nhs.example",
        )
        viewer = seeding.person(session, "Vaughan Viewer")[0].id
        # Equal once trimmed and case-folded, so ordered by person id, inserted highest first.
        # The database's collation alone would put the padded name, then the lower-case
        # one, before "Dai Jones".
        dai_padded = seeding.person(
            session, " Dai Jones", issuer=ENTRA_ISSUER, person_id=_id(0xF3)
        )[0].id
        dai_lower = _twin(
            session,
            "dai jones",
            0xF2,
            issuers=(GOOGLE_CANONICAL_ISSUER, ENTRA_ISSUER, LOCAL_MOCK_ISSUER),
            signed_in=False,
        )
        dai = _twin(
            session,
            "Dai Jones",
            0xF1,
            issuers=(LOCAL_MOCK_ISSUER, ENTRA_ISSUER, GOOGLE_CANONICAL_ISSUER),
            signed_in=True,
        )
        disabled = seeding.person(session, "Owen Hughes", disabled_at=SEED_TIME)[0].id
        # With no identity at all.
        no_identity_person = Person(
            display_name="Zara Nobody", created_at=SEED_TIME, updated_at=SEED_TIME
        )
        session.add(no_identity_person)
        session.flush()
        no_identity = no_identity_person.id
        ended = seeding.person(session, "Elen Pritchard")[0].id
        ending = seeding.person(session, "Gwyn Ending")[0].id
        beta_only = seeding.person(session, "Beta Only")[0].id

        with seeding.access_change_set(session, alpha, "members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, alpha).items()}
            # After the shipped roles, whatever their names: by trimmed, case-folded name,
            # then id, the higher id inserted first.
            custom = {
                "Approver": seeding.role(
                    session, alpha, "Approver", Permission.TAGS_EDIT, Permission.ROADMAPS_EDIT
                ).id,
                " Auditor": seeding.role(
                    session, alpha, " Auditor", Permission.LISTS_EDIT, role_id=_id(0xA3)
                ).id,
                "auditor": seeding.role(session, alpha, "auditor", role_id=_id(0xA2)).id,
                "Auditor": seeding.role(session, alpha, "Auditor", role_id=_id(0xA1)).id,
            }
            for person_id, role_id in (
                (admin.id, roles[ShippedRoleKey.ADMIN]),
                (lead.id, roles[ShippedRoleKey.PRODUCT_LEAD]),
                (viewer, roles[ShippedRoleKey.VIEWER]),
                (dai, roles[ShippedRoleKey.VIEWER]),
                (dai_lower, roles[ShippedRoleKey.VIEWER]),
                (dai_padded, roles[ShippedRoleKey.VIEWER]),
                (disabled, roles[ShippedRoleKey.VIEWER]),
                (no_identity, custom["Approver"]),
                (ending, roles[ShippedRoleKey.VIEWER]),
            ):
                seeding.membership(session, alpha, person_id, role_id)
            seeding.membership(
                session, alpha, ended, roles[ShippedRoleKey.ADMIN], ended_at=SEED_TIME
            )
        # Ended after it began, as a role change or removal ends one.
        with seeding.access_change_set(session, alpha, "ending"):
            seeding.change_membership(session, alpha, ending, ended=True)
        # Another tenant's members and roles, one of them active here too.
        with seeding.access_change_set(session, beta, "beta-members"):
            beta_admin = seeding.shipped_roles(session, beta)[ShippedRoleKey.ADMIN].id
            seeding.role(session, beta, "Aaa Beta Custom")
            for person_id in (ended, beta_only, lead.id):
                seeding.membership(session, beta, person_id, beta_admin)
        session.commit()
        return MembersFixture(
            alpha=alpha,
            admin=admin.id,
            lead=lead.id,
            viewer=viewer,
            dai=(dai, dai_lower, dai_padded),
            disabled=disabled,
            no_identity=no_identity,
            roles=roles,
            custom=custom,
        )


def _app_as(database_url: str, person_id: uuid.UUID) -> FastAPI:
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return app


def _get(database_url: str, person_id: uuid.UUID, path: str) -> tuple[Any, list[str]]:
    """The answer's body, and every statement the app ran to give it."""
    app = _app_as(database_url, person_id)
    with TestClient(app) as client, statements_run(app.state.engine) as statements:
        response = client.get(path)
    assert response.status_code == 200, response.text
    assert RESPONSE_HEADERS.items() <= response.headers.items()
    return response.json(), statements


def _at(value: str | None) -> datetime | None:
    return None if value is None else datetime.fromisoformat(value).astimezone(UTC)


def _expected_names_and_roles(env: MembersFixture) -> list[tuple[str, str, dict[str, Any]]]:
    viewer = {"id": str(env.roles[ShippedRoleKey.VIEWER]), "name": "Viewer", "systemKey": "viewer"}
    return [
        (
            str(env.admin),
            "Angharad Admin",
            {"id": str(env.roles[ShippedRoleKey.ADMIN]), "name": "Admin", "systemKey": "admin"},
        ),
        (
            str(env.lead),
            "bethan lead",
            {
                "id": str(env.roles[ShippedRoleKey.PRODUCT_LEAD]),
                "name": "Product Lead",
                "systemKey": "product_lead",
            },
        ),
        (str(env.dai[0]), "Dai Jones", viewer),
        (str(env.dai[1]), "dai jones", viewer),
        (str(env.dai[2]), " Dai Jones", viewer),
        (str(env.disabled), "Owen Hughes", viewer),
        (str(env.viewer), "Vaughan Viewer", viewer),
        (
            str(env.no_identity),
            "Zara Nobody",
            {"id": str(env.custom["Approver"]), "name": "Approver", "systemKey": None},
        ),
    ]


@pytest.mark.parametrize("caller", ["lead", "viewer"])
def test_a_member_without_members_manage_reads_names_and_roles_and_never_identities(
    database_url: str, env: MembersFixture, caller: str
) -> None:
    """S1: active members only, by trimmed, case-folded name then id, disabled ones listed."""
    body, statements = _get(database_url, getattr(env, caller), MEMBERS)

    assert list(body) == ["members"]
    assert [
        (member["personId"], member["displayName"], member["role"]) for member in body["members"]
    ] == _expected_names_and_roles(env)
    for member in body["members"]:
        # A required key, never omitted: null, so no email, sign-in or disabled state.
        assert member == {
            "personId": member["personId"],
            "displayName": member["displayName"],
            "role": member["role"],
            "management": None,
        }
    assert not [statement for statement in statements if "identities" in statement]


def test_a_member_manager_reads_each_member_s_management_details_in_one_query(
    database_url: str, env: MembersFixture
) -> None:
    """S1 and STY-111 D5, D8: emails latest sign-in first as stored, ties by identity id."""
    body, statements = _get(database_url, env.admin, MEMBERS)

    assert [
        (member["personId"], member["displayName"], member["role"]) for member in body["members"]
    ] == _expected_names_and_roles(env)
    management = {
        member["personId"]: (
            member["management"]["emails"],
            _at(member["management"]["lastSignInAt"]),
            member["management"]["disabled"],
        )
        for member in body["members"]
    }
    assert management == {
        str(env.admin): (["angharad-admin@example.org"], EARLIER, False),
        str(env.lead): (
            ["Bethan.Lead@Gmail.Example", "bethan-lead@example.org", "bethan@nhs.example"],
            LATER,
            False,
        ),
        # Never signed in, or all at once: each identity in id order.
        str(env.dai[0]): (
            ["twin-f1-1@example.org", "twin-f1-ff@example.org", "dai-jones@example.org"],
            LATER,
            False,
        ),
        str(env.dai[1]): (
            ["twin-f2-1@example.org", "twin-f2-ff@example.org", "dai-jones@example.org"],
            None,
            False,
        ),
        str(env.dai[2]): (["dai-jones@example.org"], None, False),
        str(env.disabled): (["owen-hughes@example.org"], None, True),
        str(env.viewer): (["vaughan-viewer@example.org"], None, False),
        str(env.no_identity): ([], None, False),
    }
    assert set(body["members"][0]["management"]) == {"emails", "lastSignInAt", "disabled"}
    assert len([statement for statement in statements if "identities" in statement]) == 1


def test_a_member_manager_reads_the_tenant_s_roles_shipped_first(
    database_url: str, env: MembersFixture
) -> None:
    """S4 and STY-111 D6: Admin, Product Lead, Viewer, then custom by trimmed name and id."""
    body, _ = _get(database_url, env.admin, ROLES)

    assert list(body) == ["roles"]
    assert body["roles"] == [
        {
            "id": str(env.roles[ShippedRoleKey.ADMIN]),
            "name": "Admin",
            "systemKey": "admin",
            "permissions": sorted(
                permission
                for permission in Permission
                if permission is not Permission.ROADMAPS_EDIT
            ),
        },
        {
            "id": str(env.roles[ShippedRoleKey.PRODUCT_LEAD]),
            "name": "Product Lead",
            "systemKey": "product_lead",
            "permissions": ["roadmaps:create", "roadmaps:edit", "roadmaps:publish", "tags:edit"],
        },
        {
            "id": str(env.roles[ShippedRoleKey.VIEWER]),
            "name": "Viewer",
            "systemKey": "viewer",
            "permissions": [],
        },
        {
            "id": str(env.custom["Approver"]),
            "name": "Approver",
            "systemKey": None,
            "permissions": ["roadmaps:edit", "tags:edit"],
        },
        {"id": str(env.custom["Auditor"]), "name": "Auditor", "systemKey": None, "permissions": []},
        {"id": str(env.custom["auditor"]), "name": "auditor", "systemKey": None, "permissions": []},
        {
            "id": str(env.custom[" Auditor"]),
            "name": " Auditor",
            "systemKey": None,
            "permissions": ["lists:edit"],
        },
    ]


def test_an_unknown_permission_on_any_role_refuses_the_roles_list(
    database_url: str, env: MembersFixture, worker_database: str, lines: Lines
) -> None:
    """STY-111 D6, ADR-019 _STY-105 amendments_: fails closed, logging only ids.

    Planted on a role the caller does not hold, so their own access still resolves.
    """
    unknown = "future:planted-secret"
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, "unknown-permission"):
            session.add(
                RolePermission(
                    tenant_id=env.alpha,
                    role_id=env.custom[" Auditor"],
                    permission=unknown,
                    created_at=SEED_TIME,
                )
            )
        session.commit()

    app = _app_as(database_url, env.admin)
    with TestClient(app) as client:
        response = client.get(ROLES)
        members = client.get(MEMBERS)

    assert (response.status_code, response.json()["code"]) == (403, "authz.forbidden")
    assert unknown not in response.text
    # The member list names each member's role, never its permissions: unaffected.
    assert members.status_code == 200
    logged = lines.read()
    assert unknown not in str(logged)
    events = [line for line in logged if line.get("message") == "authz.unknown_permission"]
    assert [(event["role_id"], event["tenant_id"]) for event in events] == [
        (str(env.custom[" Auditor"]), str(env.alpha))
    ]
