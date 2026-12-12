"""STY-177 S1, S2: assignments and eligible members in one tenant snapshot.

The route runs as roadmaps_app on PostgreSQL. The matrix and sweeps in
test_authorisation.py cover non-members, foreign tenant slugs and writes.
"""

from typing import Final
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Connection

from roadmaps_api.app import create_app
from roadmaps_api.authz import Permission, ShippedRoleKey, get_current_principal
from roadmaps_api.identity import GOOGLE_CANONICAL_ISSUER
from tests import harness, seeding
from tests.support import before_first, make_principal, make_settings, statements_run
from tools.seed.personas import LOCAL_MOCK_ISSUER

PATH: Final = "/api/v1/tenants/alpha/roadmap-assignments"


def _app_as(database_url: str, person_id: UUID) -> FastAPI:
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return app


@pytest.mark.parametrize(
    ("caller", "can_assign"),
    [
        ("Admin", True),
        ("Lead", True),
        ("Viewer", False),
        ("Assigner", True),
        ("Manager", False),
    ],
)
def test_members_see_only_current_assignments_and_candidates_by_permission(
    database_url: str, worker_database: str, caller: str, *, can_assign: bool
) -> None:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        active = seeding.roadmap(session, alpha, "active").id
        retired = seeding.roadmap(session, alpha, "retired").id
        other = seeding.roadmap(session, beta, "other").id
        people = {
            name: seeding.person(session, name)[0].id
            for name in ("Admin", "Lead", "Viewer", "Assigner", "Manager", "Ended", "Other")
        }
        disabled = seeding.person(session, "Bethan", disabled_at=seeding.SEED_TIME)[0].id

        with seeding.access_change_set(session, alpha, "access"):
            roles = seeding.shipped_roles(session, alpha)
            lead_role = roles[ShippedRoleKey.PRODUCT_LEAD].id
            assigner = seeding.role(session, alpha, "Assigner", Permission.ASSIGNMENTS_MANAGE)
            manager = seeding.role(
                session, alpha, "Manager", Permission.MEMBERS_MANAGE, Permission.ROADMAPS_EDIT_ANY
            )
            seeding.membership(session, alpha, people["Assigner"], assigner.id)
            seeding.membership(session, alpha, people["Manager"], manager.id)
            for person in (
                people["Admin"],
                people["Lead"],
                people["Viewer"],
                people["Ended"],
                disabled,
            ):
                seeding.membership(session, alpha, person, lead_role)
                seeding.roadmap_assignment(session, alpha, active, person)
            seeding.roadmap_assignment(session, alpha, retired, disabled)
        seeding.retire(session, alpha, retired, "retire")

        # Deliberately leave stale assignments behind on the two role changes and removal.
        with seeding.access_change_set(session, alpha, "changes"):
            seeding.change_membership(
                session, alpha, people["Admin"], role_id=roles[ShippedRoleKey.ADMIN].id
            )
            seeding.change_membership(
                session, alpha, people["Viewer"], role_id=roles[ShippedRoleKey.VIEWER].id
            )
            seeding.change_membership(session, alpha, people["Ended"], ended=True)
            seeding.end_assignments(session, alpha, people["Lead"])
        with seeding.access_change_set(session, beta, "other"):
            other_role = seeding.shipped_roles(session, beta)[ShippedRoleKey.PRODUCT_LEAD].id
            for person in (people["Other"], people["Ended"], disabled):
                seeding.membership(session, beta, person, other_role)
                seeding.roadmap_assignment(session, beta, other, person)
        session.commit()

    # Even a member receiving just one list gets a read-only snapshot.
    modes: list[tuple[str, str]] = []

    def record_snapshot(connection: Connection) -> None:
        driver = connection.connection.dbapi_connection
        assert driver is not None
        isolation = driver.execute("SHOW transaction_isolation").fetchone()[0]
        read_only = driver.execute("SHOW transaction_read_only").fetchone()[0]
        modes.append((isolation, read_only))

    app = _app_as(database_url, people[caller])
    with (
        TestClient(app) as client,
        before_first(app.state.engine, "roadmap_assignments", record_snapshot),
        statements_run(app.state.engine) as statements,
    ):
        response = client.get(PATH)

    assert response.status_code == 200, response.text
    assert modes == [("repeatable read", "on")]
    assigned = {"personId": str(disabled), "displayName": "Bethan"}
    unassigned = {"personId": str(people["Lead"]), "displayName": "Lead"}
    assert response.json() == {
        "assignments": [{"roadmapId": str(active), **assigned}],
        "assignableMembers": [assigned, unassigned] if can_assign else None,
    }
    # Each list reads names once. Without either permission even the second read is absent.
    reads = [sql for sql in statements if "people" in sql]
    assert len(reads) == (2 if can_assign else 1)
    assert "roadmap_assignments" in reads[0]
    assert all("identities" not in sql and "disabled_at" not in sql for sql in statements)


def test_both_lists_order_names_trimmed_and_folded_then_by_id_within_roadmap_slug(
    database_url: str, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        last = seeding.roadmap(session, alpha, "zeta").id
        first = seeding.roadmap(session, alpha, "alpha").id
        # Same name once trimmed and folded, inserted highest id first. The identities
        # use distinct issuers because their subjects all derive from the same name.
        tied = [
            seeding.person(session, name, issuer=issuer, person_id=UUID(int=n, version=7))[0]
            for n, name, issuer in (
                (3, " Dai Jones", "https://example.org"),
                (2, "dai jones", GOOGLE_CANONICAL_ISSUER),
                (1, "Dai Jones", LOCAL_MOCK_ISSUER),
            )
        ]
        alys = seeding.person(session, "Alys")[0]
        with seeding.access_change_set(session, alpha, "leads"):
            editor = seeding.role(session, alpha, "Editor", Permission.ROADMAPS_EDIT)
            for lead in [*tied, alys]:
                seeding.membership(session, alpha, lead.id, editor.id)
                seeding.roadmap_assignment(session, alpha, first, lead.id)
            seeding.roadmap_assignment(session, alpha, last, alys.id)
        ordered = [
            {"personId": str(lead.id), "displayName": lead.display_name}
            for lead in [alys, *reversed(tied)]
        ]
        caller = alys.id
        session.commit()

    with TestClient(_app_as(database_url, caller)) as client:
        response = client.get(PATH)

    assert response.status_code == 200, response.text
    assert response.json() == {
        "assignments": [
            *[{"roadmapId": str(first), **lead} for lead in ordered],
            {"roadmapId": str(last), **ordered[0]},
        ],
        "assignableMembers": ordered,
    }


def test_a_removal_between_the_reads_is_not_half_seen(
    database_url: str, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        roadmap = seeding.roadmap(session, alpha, "active").id
        admin = seeding.person(session, "Admin")[0].id
        lead = seeding.person(session, "Lead")[0].id
        with seeding.access_change_set(session, alpha, "access"):
            roles = seeding.shipped_roles(session, alpha)
            seeding.membership(session, alpha, admin, roles[ShippedRoleKey.ADMIN].id)
            seeding.membership(session, alpha, lead, roles[ShippedRoleKey.PRODUCT_LEAD].id)
            seeding.roadmap_assignment(session, alpha, roadmap, lead)
        session.commit()

    def remove_lead(_connection: Connection) -> None:
        with harness.admin_session(worker_database) as session:
            with seeding.access_change_set(session, alpha, "removal"):
                seeding.change_membership(session, alpha, lead, ended=True)
                seeding.end_assignments(session, alpha, lead)
            session.commit()

    app = _app_as(database_url, admin)
    with TestClient(app) as client:
        # Only the candidates query starts from people. The assignments query joins them.
        with before_first(app.state.engine, "FROM people", remove_lead) as fired:
            during = client.get(PATH)
        after = client.get(PATH)

    assert fired
    member = {"personId": str(lead), "displayName": "Lead"}
    assert during.json() == {
        "assignments": [{"roadmapId": str(roadmap), **member}],
        "assignableMembers": [member],
    }
    assert after.json() == {"assignments": [], "assignableMembers": []}
