"""STY-111 S2 and S3: Tenant Admins change a member's role and end a membership.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's
principal injected. Each write is one completed `'access'` change set: the membership,
then the member's assignments, then their unexpired invitations, then STY-166's scratch
deletion as a statement of its own (D4, D9 to D11). The last enabled Admin is never
removed or demoted (D1, D7, D8). Races on the access lock are
`test_member_write_races.py`'s; which members reach the routes and the cross-tenant sweep
are `test_authorisation.py`'s.
"""

import json
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    PERSON_ASSERTION_HEADER,
    Permission,
    ShippedRoleKey,
    get_current_principal,
)
from roadmaps_api.models import (
    AuthSession,
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Invitation,
    Membership,
    RoadmapAssignment,
    RoadmapScratch,
    RolePermission,
)
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import (
    SAME_ORIGIN_HEADERS,
    SAME_ORIGIN_JSON_HEADERS,
    make_principal,
    make_settings,
    statements_run,
)
from tools.seed.factories import SessionInput, create_session

MEMBERS: Final = "/api/v1/tenants/alpha/members"
# A route for `members:manage` alone; the roles list refuses this tenant for its unknown role.
INVITATIONS: Final = "/api/v1/tenants/alpha/invitations"
BETA_MEMBERS: Final = "/api/v1/tenants/beta/members"
UNKNOWN_PERMISSION: Final = "future:planted-permission"
EXPIRED_ISSUE: Final = timedelta(days=8)


@dataclass(frozen=True)
class WritesFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    roles: dict[str, uuid.UUID]
    beta_admin_role: uuid.UUID
    beta_viewer_role: uuid.UUID
    roadmaps: tuple[uuid.UUID, uuid.UUID]
    beta_roadmap: uuid.UUID
    # Enabled Admins of alpha; `admin` is an Admin of beta too.
    admin: uuid.UUID
    other_admin: uuid.UUID
    # An active Admin membership of a disabled person, and an ended Admin membership.
    disabled_admin: uuid.UUID
    ended_admin: uuid.UUID
    # Holds a custom role with `members:manage` alone: a member manager, not an Admin.
    manager: uuid.UUID
    viewer: uuid.UUID
    # A member of beta alone.
    outsider: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> WritesFixture:
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        names = ("Admin", "Other Admin", "Disabled Admin", "Ended Admin", "Manager", "Viewer")
        admin, other_admin, disabled_admin, ended_admin, manager, viewer = (
            seeding.person(session, name)[0].id for name in names
        )
        outsider = seeding.person(session, "Outsider")[0].id
        seeding.disable_person(session, disabled_admin)
        roadmaps = (
            seeding.roadmap(session, alpha, "nhs-app").id,
            seeding.roadmap(session, alpha, "welsh-gp-record").id,
        )
        beta_roadmap = seeding.roadmap(session, beta, "nhs-app").id
        with seeding.access_change_set(session, alpha, "members"):
            roles: dict[str, uuid.UUID] = {
                key.value: role.id for key, role in seeding.shipped_roles(session, alpha).items()
            }
            roles["manager"] = seeding.role(
                session, alpha, "Member manager", Permission.MEMBERS_MANAGE
            ).id
            roles["unknown"] = seeding.role(session, alpha, "Unknown", Permission.ROADMAPS_EDIT).id
            session.add(
                RolePermission(
                    tenant_id=alpha,
                    role_id=roles["unknown"],
                    permission=UNKNOWN_PERMISSION,
                    created_at=SEED_TIME,
                )
            )
            for person_id, key in (
                (admin, "admin"),
                (other_admin, "admin"),
                (disabled_admin, "admin"),
                (manager, "manager"),
                (viewer, "viewer"),
            ):
                seeding.membership(session, alpha, person_id, roles[key])
            seeding.membership(session, alpha, ended_admin, roles["admin"], ended_at=SEED_TIME)
            # Another's assignment, which no write to a target ends.
            seeding.roadmap_assignment(session, alpha, roadmaps[0], other_admin)
        with seeding.access_change_set(session, beta, "beta-members"):
            beta_roles = seeding.shipped_roles(session, beta)
            seeding.membership(session, beta, admin, beta_roles[ShippedRoleKey.ADMIN].id)
            seeding.membership(session, beta, outsider, beta_roles[ShippedRoleKey.VIEWER].id)
        session.commit()
        return WritesFixture(
            alpha=alpha,
            beta=beta,
            roles=roles,
            beta_admin_role=beta_roles[ShippedRoleKey.ADMIN].id,
            beta_viewer_role=beta_roles[ShippedRoleKey.VIEWER].id,
            roadmaps=roadmaps,
            beta_roadmap=beta_roadmap,
            admin=admin,
            other_admin=other_admin,
            disabled_admin=disabled_admin,
            ended_admin=ended_admin,
            manager=manager,
            viewer=viewer,
            outsider=outsider,
        )


@dataclass(frozen=True)
class Target:
    """A member of alpha, assigned to its first roadmap, with scratches and invitations.

    `pending` and `expired` are invitations the target issued; `others` one another Admin
    issued to the same tenant.
    """

    person_id: uuid.UUID
    pending: uuid.UUID
    expired: uuid.UUID
    others: uuid.UUID
    session_id: uuid.UUID


def _scratch(tenant_id: uuid.UUID, roadmap_id: uuid.UUID, person_id: uuid.UUID) -> RoadmapScratch:
    return RoadmapScratch(
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        person_id=person_id,
        schema_version=1,
        base_revision=1,
        payload={"roadmap": {}},
    )


def _add_target(worker_database: str, env: WritesFixture, role: str) -> Target:
    """A new member of alpha in `role`: assigned to its first roadmap, a scratch of each.

    Also a Viewer of beta with a scratch there, and signed in to a live session.
    """
    now = datetime.now(UTC)
    with harness.admin_session(worker_database) as session:
        person, identity = seeding.person(session, f"Target {uuid.uuid4().hex[:8]}")
        with seeding.access_change_set(session, env.alpha, f"target-{person.id}"):
            seeding.membership(session, env.alpha, person.id, env.roles[role])
            seeding.roadmap_assignment(session, env.alpha, env.roadmaps[0], person.id)
            pending = seeding.invitation(
                session,
                env.alpha,
                env.roles["viewer"],
                "pending@care.example",
                invited_by=person.id,
            ).id
            expired = seeding.invitation(
                session,
                env.alpha,
                env.roles["viewer"],
                "expired@care.example",
                invited_by=person.id,
                issued_at=now - EXPIRED_ISSUE,
            ).id
            others = seeding.invitation(
                session, env.alpha, env.roles["viewer"], "others@care.example", invited_by=env.admin
            ).id
        with seeding.access_change_set(session, env.beta, f"target-beta-{person.id}"):
            seeding.membership(session, env.beta, person.id, env.beta_viewer_role)
        session.add_all(_scratch(env.alpha, roadmap_id, person.id) for roadmap_id in env.roadmaps)
        session.add(_scratch(env.beta, env.beta_roadmap, person.id))
        live = create_session(
            session,
            SessionInput(
                person_id=person.id,
                identity_id=identity.id,
                raw_token=f"target-{uuid.uuid4().hex}",
                signed_in_at=now,
            ),
        )
        session.commit()
        return Target(
            person_id=person.id,
            pending=pending,
            expired=expired,
            others=others,
            session_id=live.id,
        )


@pytest.fixture
def app(database_url: str) -> FastAPI:
    return create_app(make_settings(database_url))


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


type Send = Callable[..., httpx2.Response]


@pytest.fixture
def send(app: FastAPI, client: TestClient, env: WritesFixture) -> Send:
    """Sends a request as the Admin unless another caller is given, a write under a new key."""

    def _send(
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        *,
        key: uuid.UUID | None = None,
        caller: uuid.UUID | None = None,
    ) -> httpx2.Response:
        caller = caller or env.admin
        principal = make_principal(caller)
        app.dependency_overrides[get_current_principal] = lambda: principal
        if method == "GET":
            return client.get(path)
        headers = (SAME_ORIGIN_HEADERS if body is None else SAME_ORIGIN_JSON_HEADERS) | {
            PERSON_ASSERTION_HEADER: str(caller),
            "Idempotency-Key": str(key or uuid.uuid4()),
        }
        return client.request(
            method, path, headers=headers, content=None if body is None else json.dumps(body)
        )

    return _send


def _member(person_id: uuid.UUID) -> str:
    return f"{MEMBERS}/{person_id}"


def _patch(
    send: Send,
    person_id: uuid.UUID,
    role_id: uuid.UUID | str,
    *,
    key: uuid.UUID | None = None,
    caller: uuid.UUID | None = None,
) -> httpx2.Response:
    return send("PATCH", _member(person_id), {"roleId": str(role_id)}, key=key, caller=caller)


def _delete(
    send: Send,
    person_id: uuid.UUID,
    *,
    key: uuid.UUID | None = None,
    caller: uuid.UUID | None = None,
) -> httpx2.Response:
    return send("DELETE", _member(person_id), key=key, caller=caller)


def _code(response: httpx2.Response) -> tuple[int, str]:
    return response.status_code, response.json()["code"]


def _change_set_count(worker_database: str) -> int:
    return harness.count_rows(worker_database, ChangeSet)


@dataclass(frozen=True)
class Stored:
    """What the write left of the target in alpha, and in beta."""

    role_id: uuid.UUID | None
    assignments: int
    others_assignments: int
    scratches: frozenset[uuid.UUID]
    revoked: frozenset[uuid.UUID]
    beta_scratches: int
    beta_member: bool
    live_session: bool


def _stored(worker_database: str, env: WritesFixture, target: Target) -> Stored:
    with harness.admin_session(worker_database) as session:
        person = target.person_id
        role_id = session.scalars(
            select(Membership.role_id).where(
                Membership.tenant_id == env.alpha,
                Membership.person_id == person,
                Membership.ended_at.is_(None),
            )
        ).one_or_none()
        assignments = session.scalars(
            select(RoadmapAssignment.person_id).where(
                RoadmapAssignment.tenant_id == env.alpha, RoadmapAssignment.ended_at.is_(None)
            )
        ).all()
        scratches = session.execute(
            select(RoadmapScratch.tenant_id, RoadmapScratch.roadmap_id).where(
                RoadmapScratch.person_id == person
            )
        ).all()
        revoked = session.scalars(
            select(Invitation.id).where(
                Invitation.tenant_id == env.alpha, Invitation.revoked_at.is_not(None)
            )
        ).all()
        beta_member = session.scalars(
            select(Membership.id).where(
                Membership.tenant_id == env.beta,
                Membership.person_id == person,
                Membership.ended_at.is_(None),
            )
        ).one_or_none()
        live = session.scalars(
            select(AuthSession.id).where(
                AuthSession.id == target.session_id, AuthSession.revoked_at.is_(None)
            )
        ).one_or_none()
    return Stored(
        role_id=role_id,
        assignments=sum(1 for assigned in assignments if assigned == person),
        others_assignments=sum(1 for assigned in assignments if assigned != person),
        scratches=frozenset(roadmap for tenant, roadmap in scratches if tenant == env.alpha),
        revoked=frozenset(revoked),
        beta_scratches=sum(1 for tenant, _roadmap in scratches if tenant == env.beta),
        beta_member=beta_member is not None,
        live_session=live is not None,
    )


def _latest_change_set(worker_database: str) -> tuple[ChangeSet, bool, set[tuple[str, str]]]:
    """The newest change set, whether it was signed off and its summaries' entity and action."""
    with harness.admin_session(worker_database) as session:
        change_set = session.scalars(select(ChangeSet).order_by(ChangeSet.id.desc())).first()
        assert change_set is not None
        signed_off = (
            session.get(ChangeSetSignoff, (change_set.tenant_id, change_set.id)) is not None
        )
        summaries = session.scalars(
            select(ChangeSummary).where(ChangeSummary.change_set_id == change_set.id)
        ).all()
        session.expunge(change_set)
    return change_set, signed_off, {(s.entity_type, s.action) for s in summaries}


def _assert_one_access_change(
    worker_database: str, caller: uuid.UUID, entities: set[str], *, before: int
) -> None:
    """One more change set, the caller's completed access change, summarising `entities`."""
    assert _change_set_count(worker_database) == before + 1
    change_set, signed_off, summaries = _latest_change_set(worker_database)
    assert (change_set.scope, change_set.kind, change_set.actor_person_id) == (
        "access",
        "access_change",
        caller,
    )
    assert signed_off
    assert {entity for entity, _action in summaries} == entities


# ---------------------------------------------------------------------------
# S2, D3, D4, D10, D11: a role change and what it ends
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("before", "after", "assignment_kept", "scratches_kept", "invitations_revoked"),
    [
        # Off `roadmaps:edit-any` to an assigned edit: the unassigned roadmap's scratch goes.
        ("admin", "product_lead", True, (0,), True),
        ("admin", "viewer", False, (), True),
        ("product_lead", "viewer", False, (), True),
        # Off `roadmaps:edit` to `roadmaps:edit-any`: assignments end, every scratch stays.
        ("product_lead", "admin", False, (0, 1), False),
        ("viewer", "product_lead", True, (0,), True),
        ("viewer", "admin", False, (0, 1), False),
        # A custom role that manages members but edits nothing.
        ("product_lead", "manager", False, (), False),
    ],
)
def test_a_role_change_ends_what_the_new_role_no_longer_grants_in_one_change_set(  # noqa: PLR0913, PLR0917
    send: Send,
    env: WritesFixture,
    worker_database: str,
    before: str,
    after: str,
    assignment_kept: bool,  # noqa: FBT001 - parametrised
    scratches_kept: tuple[int, ...],
    invitations_revoked: bool,  # noqa: FBT001 - parametrised
) -> None:
    target = _add_target(worker_database, env, before)
    change_sets = _change_set_count(worker_database)

    response = _patch(send, target.person_id, env.roles[after])

    assert response.status_code == 200, response.text
    stored = _stored(worker_database, env, target)
    assert stored.role_id == env.roles[after]
    assert (stored.assignments, stored.others_assignments) == (1 if assignment_kept else 0, 1)
    assert stored.scratches == {env.roadmaps[index] for index in scratches_kept}
    revoked = {target.pending} if invitations_revoked else set()
    # An expired invitation stays, for its Admins to reissue, and another's is untouched.
    assert stored.revoked == revoked
    assert (stored.beta_scratches, stored.beta_member, stored.live_session) == (1, True, True)
    entities = {"membership"}
    if not assignment_kept:
        entities.add("roadmap_assignment")
    if invitations_revoked:
        entities.add("invitation")
    _assert_one_access_change(worker_database, env.admin, entities, before=change_sets)


def test_a_role_change_answers_the_member_and_takes_effect_on_the_next_request(
    send: Send, env: WritesFixture
) -> None:
    assert send("GET", INVITATIONS, caller=env.viewer).status_code == 403

    response = _patch(send, env.viewer, env.roles["admin"])

    assert response.status_code == 200, response.text
    body = response.json()
    assert {key: body[key] for key in ("personId", "displayName", "role")} == {
        "personId": str(env.viewer),
        "displayName": "Viewer",
        "role": {"id": str(env.roles["admin"]), "name": "Admin", "systemKey": "admin"},
    }
    assert body["management"] == {
        "emails": ["viewer@example.org"],
        "lastSignInAt": None,
        "disabled": False,
    }
    listed = send("GET", MEMBERS).json()["members"]
    assert body in listed
    assert send("GET", INVITATIONS, caller=env.viewer).status_code == 200


def test_the_writes_run_in_the_binding_lock_order(
    app: FastAPI, send: Send, env: WritesFixture, worker_database: str
) -> None:
    target = _add_target(worker_database, env, "product_lead")
    engine: Engine = app.state.engine

    with statements_run(engine) as statements:
        response = _patch(send, target.person_id, env.roles["viewer"])

    assert response.status_code == 200, response.text

    def first(fragment: str) -> int:
        return next(i for i, sql in enumerate(statements) if fragment in sql)

    order = [
        first("open_access_change_set"),
        first("UPDATE memberships"),
        first("UPDATE roadmap_assignments"),
        first("UPDATE invitations"),
        first("delete_person_uneditable_scratches"),
        first("sign_off_access_change_set"),
    ]
    assert order == sorted(order)
    # The scratch deletion runs as a statement of its own, after the updates (D4).
    [deletion] = [sql for sql in statements if "delete_person_uneditable_scratches" in sql]
    assert "UPDATE" not in deletion


def test_a_change_to_the_role_held_already_converges_keeping_nothing(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    target = _add_target(worker_database, env, "viewer")
    change_sets = _change_set_count(worker_database)

    response = _patch(send, target.person_id, env.roles["viewer"])

    assert response.status_code == 200, response.text
    assert response.json()["role"]["id"] == str(env.roles["viewer"])
    assert _change_set_count(worker_database) == change_sets
    stored = _stored(worker_database, env, target)
    # Nothing ran: the dormant assignment, both scratches and the invitation all stay.
    assert (stored.assignments, stored.scratches, stored.revoked) == (1, set(env.roadmaps), set())


def test_a_replayed_role_change_answers_the_member_as_it_is_now(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    target = _add_target(worker_database, env, "viewer")
    key = uuid.uuid4()

    changed = _patch(send, target.person_id, env.roles["product_lead"], key=key)
    moved = _patch(send, target.person_id, env.roles["viewer"])
    change_sets = _change_set_count(worker_database)
    replayed = _patch(send, target.person_id, env.roles["product_lead"], key=key)
    conflicting = _patch(send, target.person_id, env.roles["admin"], key=key)
    _delete(send, target.person_id)
    removed = _patch(send, target.person_id, env.roles["product_lead"], key=key)

    assert changed.status_code == 200, changed.text
    # Answered as the member now stands, never applied again.
    assert (replayed.status_code, replayed.json()) == (200, moved.json())
    assert replayed.json()["role"]["id"] == str(env.roles["viewer"])
    assert _code(conflicting) == (409, "request.idempotency_conflict")
    assert _code(removed) == (404, "request.not_found")
    assert _change_set_count(worker_database) == change_sets + 1


def test_a_role_change_refuses_a_role_not_the_tenant_s(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    change_sets = _change_set_count(worker_database)

    for role_id in (uuid.uuid7(), env.beta_admin_role):
        assert _code(_patch(send, env.viewer, role_id)) == (409, "member.role_not_found")

    assert _change_set_count(worker_database) == change_sets


def test_a_write_to_no_active_member_of_the_tenant_is_not_found(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    change_sets = _change_set_count(worker_database)

    for person_id in (uuid.uuid7(), env.outsider, env.ended_admin):
        assert _code(_patch(send, person_id, env.roles["viewer"])) == (404, "request.not_found")
        assert _code(_delete(send, person_id)) == (404, "request.not_found")

    assert _change_set_count(worker_database) == change_sets


@pytest.mark.parametrize("unknown_on", ["old", "new"])
def test_a_role_change_fails_closed_on_an_unknown_stored_permission(
    send: Send, env: WritesFixture, worker_database: str, unknown_on: str
) -> None:
    before, after = ("unknown", "viewer") if unknown_on == "old" else ("product_lead", "unknown")
    target = _add_target(worker_database, env, before)
    change_sets = _change_set_count(worker_database)

    response = _patch(send, target.person_id, env.roles[after])

    assert _code(response) == (403, "authz.forbidden")
    assert UNKNOWN_PERMISSION not in response.text
    assert _change_set_count(worker_database) == change_sets
    assert _stored(worker_database, env, target).role_id == env.roles[before]


@pytest.mark.parametrize("after", ["product_lead", "viewer", "manager"])
def test_an_admin_may_demote_themselves_answering_management_by_the_new_role(
    send: Send, env: WritesFixture, after: str
) -> None:
    response = _patch(send, env.admin, env.roles[after])

    assert response.status_code == 200, response.text
    management = response.json()["management"]
    if after == "manager":
        assert management is not None
    else:
        assert management is None
        assert send("GET", INVITATIONS).status_code == 403


# ---------------------------------------------------------------------------
# S3, D1, D7, D8: the last enabled Admin
# ---------------------------------------------------------------------------


def _end(worker_database: str, env: WritesFixture, person_id: uuid.UUID) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, f"end-{uuid.uuid4()}"):
            seeding.change_membership(session, env.alpha, person_id, ended=True)
        session.commit()


@pytest.mark.parametrize("write", ["demote", "remove"])
def test_the_last_enabled_admin_is_never_demoted_or_removed(
    send: Send, env: WritesFixture, worker_database: str, write: str
) -> None:
    # Left: the caller, a disabled Admin and an ended Admin membership, none of them counted.
    _end(worker_database, env, env.other_admin)
    change_sets = _change_set_count(worker_database)

    def act(target: uuid.UUID, caller: uuid.UUID) -> httpx2.Response:
        if write == "demote":
            return _patch(send, target, env.roles["viewer"], caller=caller)
        return _delete(send, target, caller=caller)

    themselves = act(env.admin, env.admin)
    # A member manager who is no Admin meets the same guard.
    by_manager = act(env.admin, env.manager)

    assert _code(themselves) == (409, "member.last_admin")
    assert _code(by_manager) == (409, "member.last_admin")
    assert _change_set_count(worker_database) == change_sets
    # A disabled Admin goes while an enabled one stays.
    assert act(env.disabled_admin, env.admin).status_code == 200


@pytest.mark.parametrize("write", ["demote", "remove"])
def test_an_admin_goes_while_another_enabled_admin_stays(
    send: Send, env: WritesFixture, write: str
) -> None:
    if write == "demote":
        response = _patch(send, env.other_admin, env.roles["product_lead"])
    else:
        response = _delete(send, env.other_admin)

    assert response.status_code == 200, response.text
    if write == "demote":
        assert _code(_patch(send, env.admin, env.roles["viewer"])) == (409, "member.last_admin")
    else:
        assert _code(_delete(send, env.admin)) == (409, "member.last_admin")


# ---------------------------------------------------------------------------
# S3, D7, D9, D10, D11: ending a membership
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["admin", "product_lead", "viewer"])
def test_removal_ends_the_membership_and_what_it_granted_in_one_change_set(
    send: Send, env: WritesFixture, worker_database: str, role: str
) -> None:
    target = _add_target(worker_database, env, role)
    change_sets = _change_set_count(worker_database)

    response = _delete(send, target.person_id)

    assert (response.status_code, response.json()) == (200, {"status": "ok"})
    stored = _stored(worker_database, env, target)
    assert (stored.role_id, stored.assignments, stored.scratches) == (None, 0, set())
    assert stored.others_assignments == 1
    assert stored.revoked == {target.pending}
    # Beta's membership and scratch, and the person's session, all stay (D7).
    assert (stored.beta_scratches, stored.beta_member, stored.live_session) == (1, True, True)
    _assert_one_access_change(
        worker_database,
        env.admin,
        {"membership", "roadmap_assignment", "invitation"},
        before=change_sets,
    )
    assert _code(send("GET", MEMBERS, caller=target.person_id)) == (404, "request.not_found")
    assert send("GET", BETA_MEMBERS, caller=target.person_id).status_code == 200


def test_an_admin_may_remove_themselves_revoking_their_invitations(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, "admin-invites"):
            own = seeding.invitation(
                session, env.alpha, env.roles["viewer"], "own@care.example", invited_by=env.admin
            ).id
        session.commit()

    response = _delete(send, env.admin)

    assert response.status_code == 200, response.text
    with harness.admin_session(worker_database) as session:
        revoked = session.get_one(Invitation, own)
        assert (revoked.revoked_by_kind, revoked.revoked_by_person_id) == ("person", env.admin)
    assert _code(send("GET", MEMBERS)) == (404, "request.not_found")
    assert send("GET", BETA_MEMBERS).status_code == 200


def test_a_replayed_removal_answers_ok_even_after_a_re_invite(
    send: Send, env: WritesFixture, worker_database: str
) -> None:
    target = _add_target(worker_database, env, "viewer")
    key = uuid.uuid4()

    removed = _delete(send, target.person_id, key=key)
    change_sets = _change_set_count(worker_database)
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, "re-invited"):
            seeding.membership(session, env.alpha, target.person_id, env.roles["viewer"])
        session.commit()
    replayed = _delete(send, target.person_id, key=key)
    conflicting = _patch(send, target.person_id, env.roles["viewer"], key=key)

    assert (removed.status_code, replayed.status_code) == (200, 200)
    assert replayed.json() == {"status": "ok"}
    assert _change_set_count(worker_database) == change_sets + 1
    assert _stored(worker_database, env, target).role_id == env.roles["viewer"]
    assert _code(conflicting) == (409, "request.idempotency_conflict")
