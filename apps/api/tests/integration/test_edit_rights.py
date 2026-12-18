"""STY-137 S1: the caller's right to edit a roadmap, as ADR-019 gives it.

`can_edit_roadmap` and `edit_rights` over real PostgreSQL 18 as `roadmaps_app`, each case
asked of both, with the assignment reads each makes counted and no row locked; and
`hold_edit_right`, through which every write to an existing roadmap takes its right,
holding the caller's membership and assignment, in the order STY-166 D6 refuses
(STY-175), beside `refuse_unless_editable`, the read-only check before a roadmap's lock
(STY-141 D3). What a route does with the answer otherwise (the hints) is its own test's;
the races the hold settles, `test_access_change_races.py`'s.
"""

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Final

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import ChangeSet, RoadmapAssignment
from roadmaps_api.services.edit_rights import (
    can_edit_roadmap,
    edit_rights,
    hold_edit_right,
    lock_editable,
    open_editable_change,
    refuse_unless_editable,
)
from tests import harness, seeding
from tests.seeding import SEED_TIME, UNKNOWN_ROADMAP
from tests.support import ROW_LOCK, statements_run

# The statements that first hold a roadmap: `lock_editable`'s queue and the open.
ROADMAP_QUEUE: Final = "pg_advisory_xact_lock"
ROADMAP_OPEN: Final = "open_roadmap_change_set"


@dataclass(frozen=True)
class RightsFixture:
    tenant: uuid.UUID
    roadmap: uuid.UUID
    other_roadmap: uuid.UUID
    # Assigned to "assigned" before it was retired.
    retired: uuid.UUID
    other_tenants_roadmap: uuid.UUID
    # A person by their assignment: to the roadmap, ended, to the other roadmap, none.
    people: dict[str, uuid.UUID]
    # The tenant's shipped roles; every person is a member as its Product Lead.
    roles: dict[ShippedRoleKey, uuid.UUID]


@pytest.fixture
def rights_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> RightsFixture:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        roadmap = seeding.roadmap(session, tenant, "roadmap").id
        other_roadmap = seeding.roadmap(session, tenant, "other").id
        retired = seeding.roadmap(session, tenant, "retired").id
        other_tenants_roadmap = seeding.roadmap(
            session, seeding.tenant(session, "beta").id, "beta"
        ).id
        people = {
            name: seeding.person(session, name)[0].id
            for name in ("assigned", "ended", "elsewhere", "unassigned")
        }
        with seeding.access_change_set(session, tenant, "assign"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, tenant).items()}
            for person_id in people.values():
                seeding.membership(session, tenant, person_id, roles[ShippedRoleKey.PRODUCT_LEAD])
            for name, roadmap_id in (
                ("assigned", roadmap),
                ("ended", roadmap),
                ("elsewhere", other_roadmap),
                ("assigned", retired),
            ):
                seeding.roadmap_assignment(session, tenant, roadmap_id, people[name])
        with seeding.access_change_set(session, tenant, "unassign"):
            session.scalars(
                select(RoadmapAssignment).where(RoadmapAssignment.person_id == people["ended"])
            ).one().ended_at = SEED_TIME
            session.flush()
        seeding.retire(session, tenant, retired, "retire")
        session.commit()
    return RightsFixture(
        tenant=tenant,
        roadmap=roadmap,
        other_roadmap=other_roadmap,
        retired=retired,
        other_tenants_roadmap=other_tenants_roadmap,
        people=people,
        roles=roles,
    )


def _as(
    sessions: sessionmaker[Session],
    env: RightsFixture,
    person: str,
    permissions: frozenset[Permission],
) -> TenantContext:
    """The person as resolved from their membership, `permissions` standing for its role's."""
    return TenantContext(
        tenant_id=env.tenant,
        tenant_slug="alpha",
        person_id=env.people[person],
        role_id=env.roles[ShippedRoleKey.PRODUCT_LEAD],
        permissions=permissions,
        _sessions=sessions,
    )


ADMIN = SHIPPED_ROLES[ShippedRoleKey.ADMIN]
LEAD = SHIPPED_ROLES[ShippedRoleKey.PRODUCT_LEAD]
VIEWER = SHIPPED_ROLES[ShippedRoleKey.VIEWER]


@pytest.mark.parametrize(
    ("permissions", "person", "may_edit", "may_edit_other", "assignment_reads"),
    [
        (ADMIN, "unassigned", True, True, 0),
        (LEAD, "assigned", True, False, 1),
        (LEAD, "unassigned", False, False, 1),
        (LEAD, "ended", False, False, 1),
        (LEAD, "elsewhere", False, True, 1),
        # The edit right alone is enough: neither creating nor publishing is asked for.
        (frozenset({Permission.ROADMAPS_EDIT}), "assigned", True, False, 1),
        # Still assigned, in a role with no edit right: the assignment counts for nothing,
        # whatever else the role holds.
        (VIEWER, "assigned", False, False, 0),
        (
            frozenset({Permission.ROADMAPS_CREATE, Permission.ROADMAPS_PUBLISH}),
            "assigned",
            False,
            False,
            0,
        ),
    ],
    ids=[
        "edit-any",
        "edit, assigned",
        "edit, unassigned",
        "edit, assignment ended",
        "edit, assigned elsewhere",
        "edit alone, assigned",
        "viewer, assigned",
        "create and publish, assigned",
    ],
)
def test_both_helpers_agree_by_role_and_assignment(  # noqa: PLR0913, PLR0917
    engine: Engine,
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    person: str,
    may_edit: bool,  # noqa: FBT001 - parametrised
    may_edit_other: bool,  # noqa: FBT001 - parametrised
    assignment_reads: int,
) -> None:
    tenant = _as(sessions, rights_env, person, permissions)

    with tenant.open_session() as session, statements_run(engine) as statements:
        one = can_edit_roadmap(session, tenant, rights_env.roadmap)
        one_reads = sum("roadmap_assignments" in each for each in statements)
        listed = edit_rights(session, tenant)
        listed_reads = sum("roadmap_assignments" in each for each in statements) - one_reads

    assert (one, listed.covers(rights_env.roadmap)) == (may_edit, may_edit)
    assert (one_reads, listed_reads) == (assignment_reads, assignment_reads)
    assert listed.covers(rights_env.other_roadmap) == may_edit_other
    # Reads stay reads: neither holds a row for the transaction (STY-166 D5).
    assert not [each for each in statements if ROW_LOCK.search(each)]


type Check = Callable[[Session, TenantContext, uuid.UUID], None]


def _refusal(
    tenant: TenantContext, roadmap_id: uuid.UUID, check: Check = refuse_unless_editable
) -> ErrorCode | None:
    with tenant.open_session() as session:
        try:
            check(session, tenant, roadmap_id)
        except ApiError as refused:
            return refused.code
    return None


@pytest.mark.parametrize("check", [refuse_unless_editable, hold_edit_right], ids=["ask", "hold"])
@pytest.mark.parametrize("roadmap", ["unknown", "retired", "other_tenant"])
@pytest.mark.parametrize(
    ("permissions", "person"),
    [(ADMIN, "unassigned"), (LEAD, "assigned"), (LEAD, "unassigned"), (VIEWER, "assigned")],
    ids=["edit-any", "edit, assigned", "edit, unassigned", "viewer, assigned"],
)
def test_a_roadmap_not_active_here_is_refused_as_not_found_to_every_caller(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    person: str,
    roadmap: str,
    check: Check,
) -> None:
    """Before the right is asked, so who may not edit it learns nothing of its retirement."""
    roadmap_id = {
        "unknown": UNKNOWN_ROADMAP,
        "retired": rights_env.retired,
        "other_tenant": rights_env.other_tenants_roadmap,
    }[roadmap]

    assert _refusal(_as(sessions, rights_env, person, permissions), roadmap_id, check) is (
        ErrorCode.NOT_FOUND
    )


@pytest.mark.parametrize("check", [refuse_unless_editable, hold_edit_right], ids=["ask", "hold"])
@pytest.mark.parametrize(
    ("permissions", "person", "refusal"),
    [
        (LEAD, "assigned", None),
        (ADMIN, "unassigned", None),
        (LEAD, "unassigned", ErrorCode.FORBIDDEN),
        (LEAD, "ended", ErrorCode.FORBIDDEN),
        (VIEWER, "assigned", ErrorCode.FORBIDDEN),
    ],
    ids=["may edit", "edit-any", "may not edit", "assignment ended", "viewer, assigned"],
)
def test_an_active_roadmap_is_refused_as_forbidden_unless_the_caller_may_edit_it(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    person: str,
    refusal: ErrorCode | None,
    check: Check,
) -> None:
    tenant = _as(sessions, rights_env, person, permissions)

    assert _refusal(tenant, rights_env.roadmap, check) is refusal


# STY-175: the hold reads the caller's access as committed since they were resolved.


def _change_access(
    worker_database: str, env: RightsFixture, person: str, changes: tuple[str, ...]
) -> None:
    """Commits the changes to the person's access, after their context was resolved."""
    person_id = env.people[person]
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.tenant, "change"):
            if "ended" in changes:
                seeding.change_membership(session, env.tenant, person_id, ended=True)
            if "demoted" in changes:
                viewer = env.roles[ShippedRoleKey.VIEWER]
                seeding.change_membership(session, env.tenant, person_id, role_id=viewer)
            if "unassigned" in changes:
                seeding.end_assignments(session, env.tenant, person_id)
        session.commit()


@pytest.mark.parametrize(
    ("permissions", "person", "changes", "refusal"),
    [
        (LEAD, "assigned", ("ended",), ErrorCode.NOT_FOUND),
        (ADMIN, "unassigned", ("ended",), ErrorCode.NOT_FOUND),
        (LEAD, "assigned", ("demoted",), ErrorCode.FORBIDDEN),
        (ADMIN, "unassigned", ("demoted",), ErrorCode.FORBIDDEN),
        (LEAD, "assigned", ("unassigned",), ErrorCode.FORBIDDEN),
        # The membership is asked before the assignment.
        (LEAD, "assigned", ("ended", "unassigned"), ErrorCode.NOT_FOUND),
    ],
    ids=[
        "membership ended",
        "edit-any, membership ended",
        "role changed",
        "edit-any, role changed",
        "assignment ended",
        "membership and assignment ended",
    ],
)
def test_the_hold_refuses_access_ended_or_changed_since_the_caller_was_resolved(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    worker_database: str,
    permissions: frozenset[Permission],
    person: str,
    changes: tuple[str, ...],
    refusal: ErrorCode,
) -> None:
    """Ended membership `404`, then another role or an ended assignment `403` (STY-166 D6).

    The resolved context still holds the role's permissions, as a request's does once the
    tenant dependency resolved it; `refuse_unless_editable` trusts them, the hold does not.
    """
    tenant = _as(sessions, rights_env, person, permissions)
    _change_access(worker_database, rights_env, person, changes)

    assert _refusal(tenant, rights_env.roadmap, hold_edit_right) is refusal


def test_the_hold_refuses_a_retired_roadmap_before_a_changed_role(
    sessions: sessionmaker[Session], rights_env: RightsFixture, worker_database: str
) -> None:
    """A retired roadmap answers `404` first, whatever became of the caller (STY-166 D6)."""
    tenant = _as(sessions, rights_env, "assigned", LEAD)
    _change_access(worker_database, rights_env, "assigned", ("demoted",))

    assert _refusal(tenant, rights_env.retired, hold_edit_right) is ErrorCode.NOT_FOUND


def _open_editable_change(session: Session, tenant: TenantContext, roadmap_id: uuid.UUID) -> None:
    open_editable_change(
        session, tenant, roadmap_id, "publish", idempotency_key=uuid.uuid4(), request_hash=bytes(32)
    )


@pytest.mark.parametrize(
    ("permissions", "check", "lock", "held"),
    [
        (LEAD, lock_editable, ROADMAP_QUEUE, ["memberships", "roadmap_assignments"]),
        (ADMIN, lock_editable, ROADMAP_QUEUE, ["memberships"]),
        (LEAD, _open_editable_change, ROADMAP_OPEN, ["memberships", "roadmap_assignments"]),
        (ADMIN, _open_editable_change, ROADMAP_OPEN, ["memberships"]),
    ],
    ids=["lock, edit", "lock, edit-any", "open, edit", "open, edit-any"],
)
def test_a_write_holds_the_callers_access_only_once_it_holds_the_roadmap(  # noqa: PLR0913, PLR0917
    engine: Engine,
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    check: Check,
    lock: str,
    held: list[str],
) -> None:
    """The check before the roadmap's lock only reads; the one under it holds, `FOR SHARE`.

    In ADR-015's order: the roadmap, then the membership, then the assignment (STY-166 D4).
    """
    tenant = _as(sessions, rights_env, "assigned", permissions)

    with tenant.open_session() as session, statements_run(engine) as statements:
        check(session, tenant, rights_env.roadmap)

    roadmap_lock = next(index for index, each in enumerate(statements) if lock in each)
    assert not [each for each in statements[:roadmap_lock] if ROW_LOCK.search(each)]
    holds = [each for each in statements[roadmap_lock:] if "FOR SHARE" in each]
    assert [_table(each) for each in holds] == held


def _table(statement: str) -> str:
    """The table a single-table `SELECT` reads."""
    found = re.search(r"\bFROM (\w+)", statement)
    assert found is not None
    return found[1]


@pytest.mark.parametrize("note", ["Published after clinical review", None], ids=["note", "none"])
def test_open_editable_change_forwards_optional_note(
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    note: str | None,
) -> None:
    """STY-224 D2 (`STY-185` Starting point): `open_editable_change` passes `note` through."""
    tenant = _as(sessions, rights_env, "assigned", LEAD)

    with tenant.open_session() as session:
        _, opened = open_editable_change(
            session,
            tenant,
            rights_env.roadmap,
            "save",
            idempotency_key=uuid.uuid4(),
            request_hash=bytes(32),
            note=note,
        )
        stored = session.scalars(
            select(ChangeSet.note).where(ChangeSet.id == opened.change_set_id)
        ).one()

    assert stored == note
