"""STY-167 S3. One roadmap assignment per access change, as roadmaps_app."""

from dataclasses import dataclass
from uuid import UUID, uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import PERSON_ASSERTION_HEADER, Permission, ShippedRoleKey, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import (
    ChangeSet,
    ChangeSetSignoff,
    Roadmap,
    RoadmapAssignment,
    RoadmapScratch,
)
from roadmaps_api.services.roadmap_assignments import RoadmapAssignmentsService
from tests import harness, seeding
from tests.support import SAME_ORIGIN_HEADERS, app_as, resolved_as, statements_run


@dataclass(frozen=True)
class Assignments:
    tenant: UUID
    roadmap: UUID
    other: UUID
    admin: TenantContext
    lead: TenantContext
    viewer: TenantContext
    candidate: UUID


@pytest.fixture
def env(sessions: sessionmaker[Session], worker_database: str) -> Assignments:
    """One lead on both roadmaps and a second Product Lead on neither."""
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        roadmap = seeding.roadmap(session, tenant, "first").id
        other = seeding.roadmap(session, tenant, "other").id
        people = {key: seeding.person(session, key.value)[0].id for key in ShippedRoleKey}
        candidate = seeding.person(session, "Candidate")[0].id
        lead = people[ShippedRoleKey.PRODUCT_LEAD]
        with seeding.access_change_set(session, tenant, "access"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, tenant).items()}
            for key, person_id in people.items():
                seeding.membership(session, tenant, person_id, roles[key])
            seeding.membership(session, tenant, candidate, roles[ShippedRoleKey.PRODUCT_LEAD])
            for roadmap_id in (roadmap, other):
                seeding.roadmap_assignment(session, tenant, roadmap_id, lead)
        session.commit()

    def caller(key: ShippedRoleKey) -> TenantContext:
        return resolved_as(
            sessions, tenant_id=tenant, person_id=people[key], role_id=roles[key], role=key
        )

    return Assignments(
        tenant,
        roadmap,
        other,
        caller(ShippedRoleKey.ADMIN),
        caller(ShippedRoleKey.PRODUCT_LEAD),
        caller(ShippedRoleKey.VIEWER),
        candidate,
    )


def _write(
    caller: TenantContext, roadmap: UUID, person: UUID, *, assigned: bool, key: UUID | None = None
) -> None:
    service = RoadmapAssignmentsService()
    write = service.assign if assigned else service.unassign
    write(caller, roadmap_id=roadmap, person_id=person, idempotency_key=key or uuid4())


def test_a_lead_can_assign_a_disabled_co_lead_without_learning_their_status(
    database_url: str, env: Assignments, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        seeding.disable_person(session, env.candidate)
        session.commit()
    app = app_as(database_url, env.lead.person_id)
    headers = SAME_ORIGIN_HEADERS | {PERSON_ASSERTION_HEADER: str(env.lead.person_id)}
    path = f"/api/v1/tenants/alpha/roadmaps/{env.roadmap}/assignments"
    with TestClient(app) as client, statements_run(app.state.engine) as statements:
        response = client.put(
            f"{path}/{env.candidate}", headers=headers | {"Idempotency-Key": str(uuid4())}
        )
        assert (response.status_code, response.json()) == (200, {"status": "ok"})
        read = client.get("/api/v1/tenants/alpha/roadmap-assignments").json()
        candidate = {"personId": str(env.candidate), "displayName": "Candidate"}
        assert candidate in read["assignableMembers"]
        assert {"roadmapId": str(env.roadmap), **candidate} in read["assignments"]
        response = client.delete(
            f"{path}/{env.lead.person_id}", headers=headers | {"Idempotency-Key": str(uuid4())}
        )
        assert (response.status_code, response.json()) == (200, {"status": "ok"})
        remaining = client.get("/api/v1/tenants/alpha/roadmap-assignments").json()["assignments"]
        assert [row["personId"] for row in remaining if row["roadmapId"] == str(env.roadmap)] == [
            str(env.candidate)
        ]
    # The caller's own re-check reads whether they are disabled (STY-259 D2), and nothing
    # about whom they assign does.
    eligibility = [sql for sql in statements if "role_permissions" in sql]
    assert any("people" in sql for sql in eligibility)
    assert all("disabled_at" not in sql for sql in eligibility)
    assert all("identities" not in sql for sql in statements)


def test_a_disabled_viewer_is_refused_as_any_other_viewer_is(
    env: Assignments, worker_database: str
) -> None:
    """STY-167 D7: the answer says nothing of whether they are disabled."""
    viewer = env.viewer.person_id
    answers = []
    for disabled in (False, True):
        if disabled:
            with harness.admin_session(worker_database) as session:
                seeding.disable_person(session, viewer)
                session.commit()
        with pytest.raises(ApiError) as refused:
            _write(env.lead, env.roadmap, viewer, assigned=True)
        answers.append((refused.value.code, refused.value.params))
    assert answers == [(ErrorCode.ASSIGNMENT_NOT_ELIGIBLE, {})] * 2


@pytest.mark.parametrize(
    ("grant", "expected"),
    [(Permission.ASSIGNMENTS_MANAGE, 200), (Permission.ROADMAPS_EDIT_ANY, 403)],
)
def test_managing_assignments_is_independent_of_editing_every_roadmap(
    database_url: str, worker_database: str, env: Assignments, grant: Permission, expected: int
) -> None:
    with harness.admin_session(worker_database) as session:
        caller = seeding.person(session, "Custom")[0].id
        with seeding.access_change_set(session, env.tenant, "custom"):
            role = seeding.role(session, env.tenant, "Custom", grant)
            seeding.membership(session, env.tenant, caller, role.id)
        session.commit()

    headers = SAME_ORIGIN_HEADERS | {PERSON_ASSERTION_HEADER: str(caller)}
    path = f"/api/v1/tenants/alpha/roadmaps/{env.roadmap}/assignments/{env.candidate}"
    with TestClient(app_as(database_url, caller)) as client:
        for method in ("PUT", "DELETE"):
            response = client.request(
                method, path, headers=headers | {"Idempotency-Key": str(uuid4())}
            )
            assert response.status_code == expected, response.text


def test_only_active_members_with_the_edit_grant_can_be_assigned_even_over_a_stale_row(
    database_url: str, env: Assignments, worker_database: str, worker_admin: psycopg.Connection
) -> None:
    # Leave stale assignments behind deliberately, as for the STY-177 read proofs.
    seeding.commit_membership_change(worker_database, env.tenant, env.lead.person_id, ended=True)
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.tenant, "stale"):
            seeding.roadmap_assignment(session, env.tenant, env.roadmap, env.viewer.person_id)
        session.commit()
    before = harness.stored_rows(worker_admin)
    headers = SAME_ORIGIN_HEADERS | {PERSON_ASSERTION_HEADER: str(env.admin.person_id)}
    with TestClient(app_as(database_url, env.admin.person_id)) as client:
        for person, status, code in (
            (env.viewer.person_id, 409, "assignment.not_eligible"),
            (env.admin.person_id, 409, "assignment.not_eligible"),
            (env.lead.person_id, 404, "request.not_found"),
            (uuid4(), 404, "request.not_found"),
        ):
            response = client.put(
                f"/api/v1/tenants/alpha/roadmaps/{env.roadmap}/assignments/{person}",
                headers=headers | {"Idempotency-Key": str(uuid4())},
            )
            body = response.json()
            assert (response.status_code, body["code"], body["params"]) == (status, code, {})
    assert harness.stored_rows(worker_admin) == before


def test_an_admin_ends_only_one_assignment_and_its_scratch_in_one_access_change(
    env: Assignments, worker_database: str, engine: Engine
) -> None:
    lead = env.lead.person_id
    _write(env.admin, env.roadmap, env.candidate, assigned=True)
    with harness.admin_session(worker_database) as session:
        for roadmap, person in (
            (env.roadmap, lead),
            (env.other, lead),
            (env.roadmap, env.candidate),
        ):
            session.add(seeding.scratch(env.tenant, roadmap, person))
        session.commit()

    with statements_run(engine) as statements:
        _write(env.admin, env.roadmap, lead, assigned=False)

    # The deletion must get its own READ COMMITTED snapshot after the UPDATE (D3).
    def first(fragment: str) -> int:
        return next(i for i, sql in enumerate(statements) if fragment in sql)

    opened = first("open_access_change_set")
    locked = first("FOR SHARE")
    assert "FROM roadmaps" in statements[locked]
    assert opened < first("FROM memberships") < locked < first("UPDATE roadmap_assignments")
    assert first("UPDATE roadmap_assignments") < first("delete_person_roadmap_scratch")
    assert first("delete_person_roadmap_scratch") < first("sign_off_access_change_set")
    with harness.admin_session(worker_database) as session:
        remaining = {(env.other, lead), (env.roadmap, env.candidate)}
        assert (
            set(session.execute(select(RoadmapScratch.roadmap_id, RoadmapScratch.person_id)))
            == remaining
        )
        rows = session.scalars(select(RoadmapAssignment)).all()
        assert {(r.roadmap_id, r.person_id) for r in rows if r.ended_at is None} == remaining
        [ended] = [r for r in rows if r.ended_at is not None]
        assert (ended.roadmap_id, ended.person_id, ended.updated_at) == (
            env.roadmap,
            lead,
            ended.ended_at,
        )
        changes = session.scalars(
            select(ChangeSet).where(ChangeSet.actor_person_id == env.admin.person_id)
        ).all()
        assert len(changes) == 2
        for change in changes:
            assert change.scope == "access"
            assert session.get(ChangeSetSignoff, (env.tenant, change.id)) is not None
        assert session.get_one(Roadmap, env.roadmap).revision == 1


def test_ending_a_stale_assignment_preserves_edit_any_access_and_scratch(
    env: Assignments, worker_database: str
) -> None:
    lead = env.lead.person_id
    seeding.commit_membership_change(worker_database, env.tenant, lead, role_id=env.admin.role_id)
    with harness.admin_session(worker_database) as session:
        session.add(seeding.scratch(env.tenant, env.roadmap, lead))
        session.commit()
    _write(env.admin, env.roadmap, lead, assigned=False)
    assert harness.count_rows(worker_database, RoadmapScratch) == 1
    assert (
        harness.count_rows(
            worker_database, RoadmapAssignment, RoadmapAssignment.ended_at.is_not(None)
        )
        == 1
    )


def test_the_last_lead_can_leave_and_retries_never_reverse_later_changes(
    env: Assignments, worker_admin: psycopg.Connection
) -> None:
    lead = env.lead.person_id
    delete, noop_put, noop_delete = uuid4(), uuid4(), uuid4()
    before = harness.stored_rows(worker_admin)
    _write(env.admin, env.roadmap, lead, assigned=True, key=noop_put)
    assert harness.stored_rows(worker_admin) == before
    _write(env.lead, env.roadmap, lead, assigned=False, key=delete)
    ended = harness.stored_rows(worker_admin)
    _write(env.lead, env.roadmap, lead, assigned=False, key=noop_delete)
    assert harness.stored_rows(worker_admin) == ended

    # No-op keys are judged afresh. The two committed changes replay without writing.
    _write(env.admin, env.roadmap, lead, assigned=True, key=noop_put)
    reassigned = harness.stored_rows(worker_admin)
    assert reassigned["roadmap_assignments"] != ended["roadmap_assignments"]
    _write(env.lead, env.roadmap, lead, assigned=False, key=delete)
    assert harness.stored_rows(worker_admin) == reassigned
    _write(env.lead, env.roadmap, lead, assigned=False, key=noop_delete)
    unassigned = harness.stored_rows(worker_admin)
    assert unassigned["roadmap_assignments"] != reassigned["roadmap_assignments"]
    _write(env.admin, env.roadmap, lead, assigned=True, key=noop_put)
    assert harness.stored_rows(worker_admin) == unassigned


def test_a_key_is_bound_to_the_operation_roadmap_and_person(env: Assignments) -> None:
    key = uuid4()
    _write(env.admin, env.roadmap, env.candidate, assigned=True, key=key)
    for roadmap, target, assigned in (
        (env.roadmap, env.candidate, False),
        (env.other, env.candidate, True),
        (env.roadmap, env.lead.person_id, True),
    ):
        with pytest.raises(ApiError) as refused:
            _write(env.admin, roadmap, target, assigned=assigned, key=key)
        assert refused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT


@pytest.mark.parametrize("assigned", [True, False], ids=["assign", "unassign"])
def test_roadmap_then_caller_are_checked_before_the_access_lock_or_key(
    env: Assignments, worker_database: str, engine: Engine, *, assigned: bool
) -> None:
    with harness.admin_session(worker_database) as session:
        seeding.retire(session, env.tenant, env.other, "retire")
        session.commit()
    key = uuid4()
    _write(env.admin, env.roadmap, env.candidate, assigned=True, key=key)
    if assigned:
        _write(env.lead, env.roadmap, env.lead.person_id, assigned=False)
    with statements_run(engine) as statements:
        for caller, roadmap, target, code in (
            (env.viewer, env.other, env.viewer.person_id, ErrorCode.NOT_FOUND),
            (env.viewer, uuid4(), env.viewer.person_id, ErrorCode.NOT_FOUND),
            (env.viewer, env.roadmap, env.viewer.person_id, ErrorCode.FORBIDDEN),
            (env.lead, env.roadmap, env.candidate, ErrorCode.FORBIDDEN),
        ):
            with pytest.raises(ApiError) as refused:
                _write(caller, roadmap, target, assigned=assigned, key=key)
            assert refused.value.code is code
    assert all("open_access_change_set" not in sql for sql in statements)
