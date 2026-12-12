"""STY-166 S1, S2: another person's scratches are deleted only where they can no longer edit.

Proves against real PostgreSQL 18, as `roadmaps_app` inside its own open person
`'access'` change set, that `delete_person_uneditable_scratches` deletes a person's
scratches on every roadmap of the session's tenant their active membership's role and
active assignments no longer let them edit, and `delete_person_roadmap_scratch` their
scratch of one such roadmap, leaving every other person's, every other tenant's and every
still-editable scratch; that both refuse without the session's tenant and person or the
caller's open change set, and the per-roadmap one while the person can still edit the
roadmap; and that `roadmaps_scratch_definer` reads no payload and no other tenant's row
(ADR-015 _STY-166 amendments_, STY-166 D2, D3, D7).
"""

import hashlib
import uuid
from collections.abc import Callable
from dataclasses import dataclass

import psycopg
import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import Permission, ShippedRoleKey
from roadmaps_api.database import PERSON_SETTING, TENANT_SETTING, session_info
from roadmaps_api.models import ChangeSet, RoadmapAssignment, RoadmapScratch
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ListsChangeSetRepository,
)
from roadmaps_api.roles import SCRATCH_DEFINER_ROLE
from tests import harness, seeding

DELETE_UNEDITABLE = text("SELECT public.delete_person_uneditable_scratches(:person_id)")
DELETE_ROADMAP = text("SELECT public.delete_person_roadmap_scratch(:roadmap_id, :person_id)")


@dataclass(frozen=True)
class DeletionEnv:
    """Tenant A's Admin acting on its member `target`, beside `other`, a lead of A."""

    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    actor: uuid.UUID
    target: uuid.UUID
    other: uuid.UUID
    roadmaps: tuple[uuid.UUID, uuid.UUID, uuid.UUID]
    roadmap_b: uuid.UUID
    roles: dict[str, uuid.UUID]


def _scratch(tenant_id: uuid.UUID, roadmap_id: uuid.UUID, person_id: uuid.UUID) -> RoadmapScratch:
    return RoadmapScratch(
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        person_id=person_id,
        schema_version=1,
        base_revision=1,
        payload={"roadmap": {}},
    )


@pytest.fixture
def deletion_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> DeletionEnv:
    """Tenant A's roles and three roadmaps, and the target's own scratch in tenant B.

    `other` leads every roadmap of A and holds a scratch of each, and the target, an
    Admin of B, holds one there; a test gives the target its role in A with `_target`.
    """
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        actor = seeding.person(session, "Rhys")[0].id
        target = seeding.person(session, "Lowri")[0].id
        other = seeding.person(session, "Gareth")[0].id
        roadmaps = (
            seeding.roadmap(session, tenant_a, "nhs-app").id,
            seeding.roadmap(session, tenant_a, "welsh-gp-record").id,
            seeding.roadmap(session, tenant_a, "patient-portal").id,
        )
        roadmap_b = seeding.roadmap(session, tenant_b, "nhs-app").id
        with seeding.access_change_set(session, tenant_a, "members-a"):
            shipped = seeding.shipped_roles(session, tenant_a)
            roles = {key.value: role.id for key, role in shipped.items()}
            # A custom role keeps or loses the edit right by its permissions alone (D3).
            roles["editor_any"] = seeding.role(
                session, tenant_a, "Editor", Permission.ROADMAPS_EDIT_ANY
            ).id
            roles["publisher"] = seeding.role(
                session, tenant_a, "Publisher", Permission.ROADMAPS_PUBLISH
            ).id
            seeding.membership(session, tenant_a, actor, roles[ShippedRoleKey.ADMIN])
            seeding.membership(session, tenant_a, other, roles[ShippedRoleKey.PRODUCT_LEAD])
            for roadmap_id in roadmaps:
                seeding.roadmap_assignment(session, tenant_a, roadmap_id, other)
        with seeding.access_change_set(session, tenant_b, "members-b"):
            shipped_b = seeding.shipped_roles(session, tenant_b)
            seeding.membership(session, tenant_b, target, shipped_b[ShippedRoleKey.ADMIN].id)
        session.add_all(_scratch(tenant_a, roadmap_id, other) for roadmap_id in roadmaps)
        session.add(_scratch(tenant_b, roadmap_b, target))
        session.commit()
    return DeletionEnv(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        actor=actor,
        target=target,
        other=other,
        roadmaps=roadmaps,
        roadmap_b=roadmap_b,
        roles=roles,
    )


def _target(
    worker_database: str,
    env: DeletionEnv,
    role: str,
    *,
    assigned: tuple[int, ...] = (),
    scratches: tuple[int, ...] = (0, 1),
) -> None:
    """The target's membership of A, their assignments and their scratches, by roadmap index."""
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.tenant_a, "target-a"):
            seeding.membership(session, env.tenant_a, env.target, env.roles[role])
            for index in assigned:
                seeding.roadmap_assignment(session, env.tenant_a, env.roadmaps[index], env.target)
        session.add_all(
            _scratch(env.tenant_a, env.roadmaps[index], env.target) for index in scratches
        )
        session.commit()


def _actor_session(sessions: sessionmaker[Session], env: DeletionEnv) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.actor))


def _open_access(session: Session, env: DeletionEnv, key: str) -> Callable[[], None]:
    """Opens the actor's access change set in the session; returns its sign-off."""
    change_sets = AccessChangeSetRepository(session, env.tenant_a)
    opened = change_sets.open(
        idempotency_key=key, request_hash=hashlib.sha256(key.encode()).digest()
    )
    return lambda: change_sets.sign_off(opened.change_set_id)


def _in_access_change(
    sessions: sessionmaker[Session],
    env: DeletionEnv,
    change: Callable[[Session], None],
    routine: Callable[[Session], int],
) -> int:
    """Opens the actor's access change set, makes the change, runs the routine, signs off."""
    with _actor_session(sessions, env) as session:
        sign_off = _open_access(session, env, uuid.uuid4().hex)
        change(session)
        deleted = routine(session)
        sign_off()
        session.commit()
    return deleted


def _uneditable(person_id: uuid.UUID | None) -> Callable[[Session], int]:
    def run(session: Session) -> int:
        return session.execute(DELETE_UNEDITABLE, {"person_id": person_id}).scalar_one()

    return run


def _roadmap(roadmap_id: uuid.UUID | None, person_id: uuid.UUID | None) -> Callable[[Session], int]:
    def run(session: Session) -> int:
        return session.execute(
            DELETE_ROADMAP, {"roadmap_id": roadmap_id, "person_id": person_id}
        ).scalar_one()

    return run


def _membership(
    env: DeletionEnv, *, role: str | None = None, ended: bool = False
) -> Callable[[Session], None]:
    """Moves the target's active membership in A to `role`, or ends it, as `roadmaps_app`."""
    role_id = None if role is None else env.roles[role]

    def run(session: Session) -> None:
        seeding.change_membership(session, env.tenant_a, env.target, role_id=role_id, ended=ended)

    return run


def _unassign(env: DeletionEnv, index: int) -> Callable[[Session], None]:
    """Ends the target's active assignment to one of A's roadmaps, as `roadmaps_app` may."""

    def run(session: Session) -> None:
        session.execute(
            update(RoadmapAssignment)
            .where(
                RoadmapAssignment.tenant_id == env.tenant_a,
                RoadmapAssignment.roadmap_id == env.roadmaps[index],
                RoadmapAssignment.person_id == env.target,
                RoadmapAssignment.ended_at.is_(None),
            )
            .values(ended_at=func.now())
        )

    return run


def _no_change(_session: Session) -> None:
    pass


def _scratches(worker_database: str) -> set[tuple[uuid.UUID, uuid.UUID, uuid.UUID]]:
    with harness.admin_session(worker_database) as session:
        rows = session.execute(
            select(RoadmapScratch.tenant_id, RoadmapScratch.roadmap_id, RoadmapScratch.person_id)
        )
        return {(row.tenant_id, row.roadmap_id, row.person_id) for row in rows}


def _others(env: DeletionEnv) -> set[tuple[uuid.UUID, uuid.UUID, uuid.UUID]]:
    """Every scratch the fixture seeds but the target's in A: none is ever deleted."""
    return {(env.tenant_a, roadmap_id, env.other) for roadmap_id in env.roadmaps} | {
        (env.tenant_b, env.roadmap_b, env.target)
    }


def _targets(env: DeletionEnv, *indexes: int) -> set[tuple[uuid.UUID, uuid.UUID, uuid.UUID]]:
    return {(env.tenant_a, env.roadmaps[index], env.target) for index in indexes}


@dataclass(frozen=True)
class AccessChange:
    """The target's role and assignments in A, then a change made in the caller's change set."""

    role: str
    change: str
    to_role: str | None = None
    assigned: tuple[int, ...] = ()
    kept: tuple[int, ...] = ()


TENANT_WIDE: dict[str, AccessChange] = {
    "membership ended": AccessChange(ShippedRoleKey.PRODUCT_LEAD, "end", assigned=(0, 1)),
    "Admin to Product Lead": AccessChange(
        ShippedRoleKey.ADMIN, "role", to_role=ShippedRoleKey.PRODUCT_LEAD
    ),
    "Admin to Viewer": AccessChange(ShippedRoleKey.ADMIN, "role", to_role=ShippedRoleKey.VIEWER),
    # An assignment left active does not keep a scratch once the role cannot edit.
    "Product Lead to Viewer": AccessChange(
        ShippedRoleKey.PRODUCT_LEAD, "role", to_role=ShippedRoleKey.VIEWER, assigned=(0, 1)
    ),
    "custom role off the edit right": AccessChange(
        "editor_any", "role", to_role="publisher", assigned=(0,)
    ),
    "Product Lead to Admin": AccessChange(
        ShippedRoleKey.PRODUCT_LEAD, "role", to_role=ShippedRoleKey.ADMIN, kept=(0, 1)
    ),
    "custom role onto the edit right": AccessChange(
        "publisher", "role", to_role="editor_any", kept=(0, 1)
    ),
    "an Admin unchanged": AccessChange(ShippedRoleKey.ADMIN, "none", kept=(0, 1)),
    "a Product Lead keeps assigned roadmaps only": AccessChange(
        ShippedRoleKey.PRODUCT_LEAD, "none", assigned=(0,), kept=(0,)
    ),
    "a Product Lead unassigned from one roadmap": AccessChange(
        ShippedRoleKey.PRODUCT_LEAD, "unassign", assigned=(0, 1), kept=(1,)
    ),
}


@pytest.mark.parametrize("case", TENANT_WIDE.values(), ids=TENANT_WIDE)
def test_the_tenant_wide_routine_deletes_only_scratches_the_person_can_no_longer_edit(
    case: AccessChange,
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, case.role, assigned=case.assigned)
    change = {
        "end": _membership(env, ended=True),
        "role": _membership(env, role=case.to_role or case.role),
        "unassign": _unassign(env, 0),
        "none": _no_change,
    }[case.change]

    deleted = _in_access_change(sessions, env, change, _uneditable(env.target))

    assert deleted == 2 - len(case.kept)
    assert _scratches(worker_database) == _others(env) | _targets(env, *case.kept)


def test_deleted_scratches_read_back_absent_to_their_person_and_the_owner(
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.PRODUCT_LEAD, assigned=(0, 1))
    _in_access_change(
        sessions,
        env,
        _membership(env, role=ShippedRoleKey.VIEWER),
        _uneditable(env.target),
    )

    with sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.target)) as session:
        as_target = session.scalars(select(RoadmapScratch)).all()
    assert as_target == []
    assert (
        harness.count_rows(
            worker_database,
            RoadmapScratch,
            RoadmapScratch.tenant_id == env.tenant_a,
            RoadmapScratch.person_id == env.target,
        )
        == 0
    )


def test_the_per_roadmap_routine_deletes_the_one_scratch_once_unassigned(
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    """Only that roadmap's scratch, even beside another the person can no longer edit."""
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.PRODUCT_LEAD, assigned=(0, 1), scratches=(0, 1, 2))

    deleted = _in_access_change(
        sessions, env, _unassign(env, 0), _roadmap(env.roadmaps[0], env.target)
    )
    again = _in_access_change(sessions, env, _no_change, _roadmap(env.roadmaps[0], env.target))

    assert (deleted, again) == (1, 0)
    assert _scratches(worker_database) == _others(env) | _targets(env, 1, 2)


def test_a_lead_unassigning_themselves_deletes_their_own_scratch(
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    """The person is the change set's actor too, as when a lead leaves a roadmap (STY-167)."""
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.PRODUCT_LEAD, assigned=(0, 1))

    with sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.target)) as session:
        sign_off = _open_access(session, env, "self-unassign")
        _unassign(env, 0)(session)
        deleted = _roadmap(env.roadmaps[0], env.target)(session)
        sign_off()
        session.commit()

    assert deleted == 1
    assert _scratches(worker_database) == _others(env) | _targets(env, 1)


PER_ROADMAP_UNEDITABLE: dict[str, tuple[str, str]] = {
    "membership ended": (ShippedRoleKey.PRODUCT_LEAD, "end"),
    "Product Lead to Viewer, still assigned": (ShippedRoleKey.PRODUCT_LEAD, "viewer"),
}


@pytest.mark.parametrize(
    ("role", "change"), PER_ROADMAP_UNEDITABLE.values(), ids=PER_ROADMAP_UNEDITABLE
)
def test_the_per_roadmap_routine_deletes_once_the_role_or_membership_no_longer_edits(
    role: str,
    change: str,
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, role, assigned=(0, 1))
    made = {
        "end": _membership(env, ended=True),
        "viewer": _membership(env, role=ShippedRoleKey.VIEWER),
    }[change]

    deleted = _in_access_change(sessions, env, made, _roadmap(env.roadmaps[0], env.target))

    assert deleted == 1
    assert _scratches(worker_database) == _others(env) | _targets(env, 1)


STILL_EDITABLE: dict[str, tuple[str, tuple[int, ...]]] = {
    "an Admin": (ShippedRoleKey.ADMIN, ()),
    "a custom role with roadmaps:edit-any": ("editor_any", ()),
    "a Product Lead still assigned": (ShippedRoleKey.PRODUCT_LEAD, (0,)),
}


@pytest.mark.parametrize(("role", "assigned"), STILL_EDITABLE.values(), ids=STILL_EDITABLE)
def test_the_per_roadmap_routine_refuses_while_the_person_can_still_edit_the_roadmap(
    role: str,
    assigned: tuple[int, ...],
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, role, assigned=assigned)

    with _actor_session(sessions, env) as session:
        _open_access(session, env, "still-editable")
        with pytest.raises(DBAPIError) as raised:
            _roadmap(env.roadmaps[0], env.target)(session)

    assert harness.sqlstate(raised.value) == "P0001"
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)


ROUTINES: dict[str, Callable[[DeletionEnv], Callable[[Session], int]]] = {
    "tenant-wide": lambda env: _uneditable(env.target),
    "per-roadmap": lambda env: _roadmap(env.roadmaps[0], env.target),
}


@dataclass(frozen=True)
class Context:
    """Whether the session gives its tenant and person, and which it then empties."""

    gives_tenant: bool = True
    gives_person: bool = True
    emptied: str | None = None


MISSING_CONTEXT: dict[str, Context] = {
    "tenant unset": Context(gives_tenant=False),
    "person unset": Context(gives_person=False),
    "tenant empty": Context(emptied=TENANT_SETTING),
    "person empty": Context(emptied=PERSON_SETTING),
}


@pytest.mark.parametrize("routine", ROUTINES, ids=ROUTINES)
@pytest.mark.parametrize("context", MISSING_CONTEXT.values(), ids=MISSING_CONTEXT)
def test_both_routines_refuse_without_the_sessions_tenant_and_person(
    routine: str,
    context: Context,
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.VIEWER)
    info = session_info(
        tenant_id=env.tenant_a if context.gives_tenant else None,
        person_id=env.actor if context.gives_person else None,
    )

    with sessions(info=info) as session:
        if context.emptied is not None:
            session.execute(
                text("SELECT set_config(:setting, '', true)"), {"setting": context.emptied}
            )
        with pytest.raises(DBAPIError) as raised:
            ROUTINES[routine](env)(session)

    assert harness.sqlstate(raised.value) == "22023"
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)


NULL_ARGUMENTS: dict[str, Callable[[DeletionEnv], Callable[[Session], int]]] = {
    "tenant-wide, no person": lambda _env: _uneditable(None),
    "per-roadmap, no roadmap": lambda env: _roadmap(None, env.target),
    "per-roadmap, no person": lambda env: _roadmap(env.roadmaps[0], None),
}


@pytest.mark.parametrize("routine", NULL_ARGUMENTS.values(), ids=NULL_ARGUMENTS)
def test_both_routines_refuse_a_null_argument(
    routine: Callable[[DeletionEnv], Callable[[Session], int]],
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.VIEWER)

    with _actor_session(sessions, env) as session:
        _open_access(session, env, "null-argument")
        with pytest.raises(DBAPIError) as raised:
            routine(env)(session)

    assert harness.sqlstate(raised.value) == "22023"
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)


def _open_lists(session: Session, env: DeletionEnv) -> None:
    ListsChangeSetRepository(session, env.tenant_a).open(
        idempotency_key="lists", request_hash=hashlib.sha256(b"lists").digest()
    )


def _open_and_sign_off(session: Session, env: DeletionEnv) -> None:
    _open_access(session, env, "signed-off")()


def _open_as_another_person(session: Session, env: DeletionEnv) -> None:
    _open_access(session, env, "another-person")
    session.execute(
        text("SELECT set_config(:setting, :person, true)"),
        {"setting": PERSON_SETTING, "person": str(env.other)},
    )


NO_OPEN_ACCESS_CHANGE: dict[str, Callable[[Session, DeletionEnv], None]] = {
    "no change set": lambda _session, _env: None,
    "the access change set signed off": _open_and_sign_off,
    "a lists change set": _open_lists,
    "another person's access change set": _open_as_another_person,
}


@pytest.mark.parametrize("routine", ROUTINES, ids=ROUTINES)
@pytest.mark.parametrize("opened", NO_OPEN_ACCESS_CHANGE.values(), ids=NO_OPEN_ACCESS_CHANGE)
def test_both_routines_refuse_outside_the_callers_open_access_change_set(
    routine: str,
    opened: Callable[[Session, DeletionEnv], None],
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.VIEWER)

    with _actor_session(sessions, env) as session:
        opened(session, env)
        with pytest.raises(DBAPIError) as raised:
            ROUTINES[routine](env)(session)

    assert harness.sqlstate(raised.value) == "P0001"
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)


@pytest.mark.parametrize("routine", ROUTINES, ids=ROUTINES)
def test_both_routines_refuse_an_open_change_set_of_another_transaction(
    routine: str,
    sessions: sessionmaker[Session],
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    """A committed, never signed-off access change set of the actor's, as no write leaves one.

    The superuser stands it up with triggers off, past the sign-off check at commit, so
    only the routine's own transaction check refuses it.
    """
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.VIEWER)
    with harness.admin_session(worker_database) as session:
        session.execute(text("SET LOCAL session_replication_role = replica"))
        revision = session.scalars(
            select(func.max(ChangeSet.revision)).where(
                ChangeSet.tenant_id == env.tenant_a, ChangeSet.scope == "access"
            )
        ).one()
        session.add(
            ChangeSet(
                tenant_id=env.tenant_a,
                scope="access",
                kind="access_change",
                actor_kind="person",
                actor_person_id=env.actor,
                base_revision=revision,
                revision=revision + 1,
                idempotency_key="stale",
                request_hash=hashlib.sha256(b"stale").digest(),
                opened_xid="1",
            )
        )
        session.commit()

    with _actor_session(sessions, env) as session, pytest.raises(DBAPIError) as raised:
        ROUTINES[routine](env)(session)

    assert harness.sqlstate(raised.value) == "P0001"
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)


def test_the_scratch_definer_reads_no_payload_and_no_other_tenants_row(
    worker_admin: psycopg.Connection,
    deletion_env: DeletionEnv,
    worker_database: str,
) -> None:
    """As the definer role itself: column-level refusal and tenant-scoped policies (D2)."""
    env = deletion_env
    _target(worker_database, env, ShippedRoleKey.VIEWER)

    # Reads and deletes as the role under test, inside a transaction rolled back.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(f"SET LOCAL ROLE {SCRATCH_DEFINER_ROLE}")
        unset = worker_admin.execute(
            "SELECT tenant_id, roadmap_id, person_id FROM public.roadmap_scratches"
        ).fetchall()
        worker_admin.execute("SELECT set_config(%s, %s, true)", (TENANT_SETTING, str(env.tenant_a)))
        keys = worker_admin.execute(
            "SELECT tenant_id, roadmap_id, person_id FROM public.roadmap_scratches"
        ).fetchall()
        across = worker_admin.execute(
            "DELETE FROM public.roadmap_scratches WHERE tenant_id = %s", (env.tenant_b,)
        ).rowcount
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InsufficientPrivilege),
        ):
            worker_admin.execute("SELECT payload FROM public.roadmap_scratches")
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.InsufficientPrivilege),
        ):
            worker_admin.execute("SELECT 1 FROM public.change_summaries")

    assert unset == []
    assert set(keys) == {
        key for key in _others(env) | _targets(env, 0, 1) if key[0] == env.tenant_a
    }
    assert across == 0
    assert _scratches(worker_database) == _others(env) | _targets(env, 0, 1)
