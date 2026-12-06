"""STY-137 S1: the caller's right to edit a roadmap, as ADR-019 gives it.

`can_edit_roadmap` and `edit_rights` over real PostgreSQL 18 as `roadmaps_app`, each case
asked of both, with the assignment reads each makes counted; and `refuse_unless_editable`,
which every roadmap write route asks first (STY-141 D3, STY-153). What a route does with
the answer otherwise (the hints) is its own test's.
"""

import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import RoadmapAssignment
from roadmaps_api.services.edit_rights import (
    can_edit_roadmap,
    edit_rights,
    refuse_unless_editable,
)
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import statements_run

# No roadmap's id in any tenant.
UNKNOWN_ROADMAP = uuid.UUID("01950000-0000-7000-8000-0000000000ee")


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
    )


def _as(
    sessions: sessionmaker[Session],
    env: RightsFixture,
    person: str,
    permissions: frozenset[Permission],
) -> TenantContext:
    return TenantContext(
        tenant_id=env.tenant,
        tenant_slug="alpha",
        person_id=env.people[person],
        role_id=uuid.uuid7(),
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


def _refusal(tenant: TenantContext, roadmap_id: uuid.UUID) -> ErrorCode | None:
    with tenant.open_session() as session:
        try:
            refuse_unless_editable(session, tenant, roadmap_id)
        except ApiError as refused:
            return refused.code
    return None


@pytest.mark.parametrize("roadmap", ["unknown", "retired", "other_tenant"])
@pytest.mark.parametrize(
    ("permissions", "person"),
    [(ADMIN, "unassigned"), (LEAD, "assigned"), (LEAD, "unassigned"), (VIEWER, "assigned")],
    ids=["edit-any", "edit, assigned", "edit, unassigned", "viewer, assigned"],
)
def test_a_roadmap_not_active_here_is_refused_as_not_found_to_every_caller(
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    person: str,
    roadmap: str,
) -> None:
    """Before the right is asked, so who may not edit it learns nothing of its retirement."""
    roadmap_id = {
        "unknown": UNKNOWN_ROADMAP,
        "retired": rights_env.retired,
        "other_tenant": rights_env.other_tenants_roadmap,
    }[roadmap]

    assert _refusal(_as(sessions, rights_env, person, permissions), roadmap_id) is (
        ErrorCode.NOT_FOUND
    )


@pytest.mark.parametrize(
    ("permissions", "person", "refusal"),
    [(LEAD, "assigned", None), (LEAD, "unassigned", ErrorCode.FORBIDDEN)],
    ids=["may edit", "may not edit"],
)
def test_an_active_roadmap_is_refused_as_forbidden_unless_the_caller_may_edit_it(
    sessions: sessionmaker[Session],
    rights_env: RightsFixture,
    permissions: frozenset[Permission],
    person: str,
    refusal: ErrorCode | None,
) -> None:
    tenant = _as(sessions, rights_env, person, permissions)

    assert _refusal(tenant, rights_env.roadmap) is refusal
