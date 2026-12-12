"""STY-111 S3, D7, D11: member writes racing on the tenant's `'access'` lock.

Over real PostgreSQL 18, each write as `roadmaps_app` through `MembersService`, the caller
as the tenant dependency resolved them. Once the open holds the lock, the caller is read
again before any replay: removed meanwhile answers `404`, demoted `403`, writing nothing.
Two Admins writing at once queue on that lock, so the second reads what the first
committed and at least one enabled Admin survives: going themselves, the second meets
`member.last_admin`; going after each other, the second's caller re-check refuses it.
"""

import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from typing import Final

import pytest
from sqlalchemy import Connection, Engine, create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, ShippedRoleKey, TenantContext
from roadmaps_api.database import create_sessions
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import ChangeSet, Membership, Person, Role
from roadmaps_api.services.members import MembersService
from tests import harness, seeding
from tests.support import before_first, until_a_lock_waits

type Write = Callable[[MembersService, TenantContext, uuid.UUID, uuid.UUID], object]


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Connections enough for two writes racing and their setup."""
    engine = create_engine(database_url, pool_size=3, max_overflow=0)
    yield engine
    engine.dispose()


@pytest.fixture
def sessions(engine: Engine) -> sessionmaker[Session]:
    return create_sessions(engine)


@dataclass(frozen=True)
class RaceFixture:
    alpha: uuid.UUID
    roles: dict[ShippedRoleKey, uuid.UUID]
    first: uuid.UUID
    second: uuid.UUID
    viewer: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> RaceFixture:
    """Two enabled Admins of alpha, and a Viewer."""
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        first, second, viewer = (
            seeding.person(session, name)[0].id for name in ("First", "Second", "Viewer")
        )
        with seeding.access_change_set(session, alpha, "members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, alpha).items()}
            for person_id, key in (
                (first, ShippedRoleKey.ADMIN),
                (second, ShippedRoleKey.ADMIN),
                (viewer, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, alpha, person_id, roles[key])
        session.commit()
    return RaceFixture(alpha=alpha, roles=roles, first=first, second=second, viewer=viewer)


def _as_admin(
    sessions: sessionmaker[Session], env: RaceFixture, person_id: uuid.UUID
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


def _writes(env: RaceFixture) -> dict[str, Write]:
    return {
        "demote": lambda service, caller, key, target: service.change_role(
            caller, idempotency_key=key, person_id=target, role_id=env.roles[ShippedRoleKey.VIEWER]
        ),
        "remove": lambda service, caller, key, target: service.remove(
            caller, idempotency_key=key, person_id=target
        ),
    }


WRITES: Final = ("demote", "remove")


def _set_membership(
    worker_database: str,
    env: RaceFixture,
    person_id: uuid.UUID,
    *,
    role: ShippedRoleKey | None = None,
    ended: bool = False,
) -> None:
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, env.alpha, f"member-{uuid.uuid4()}"):
            seeding.change_membership(
                session,
                env.alpha,
                person_id,
                role_id=None if role is None else env.roles[role],
                ended=ended,
            )
        session.commit()


def _enabled_admins(worker_database: str, env: RaceFixture) -> int:
    with harness.admin_session(worker_database) as session:
        return len(
            session.scalars(
                select(Membership.id)
                .join(
                    Role, (Role.tenant_id == Membership.tenant_id) & (Role.id == Membership.role_id)
                )
                .join(Person, Person.id == Membership.person_id)
                .where(
                    Membership.tenant_id == env.alpha,
                    Membership.ended_at.is_(None),
                    Role.system_key == ShippedRoleKey.ADMIN.value,
                    Person.disabled_at.is_(None),
                )
            ).all()
        )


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
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    write: str,
    change: dict[str, object],
    expected: ErrorCode,
    *,
    replay: bool,
) -> None:
    service = MembersService()
    caller = _as_admin(sessions, env, env.second)
    key = uuid.uuid4()
    if replay:
        _writes(env)[write](service, caller, key, env.viewer)
        # The viewer back, so a write that wrongly ran again would change them again.
        _set_membership(worker_database, env, env.viewer, role=ShippedRoleKey.VIEWER)
    _set_membership(worker_database, env, env.second, **change)  # ty: ignore[invalid-argument-type]
    change_sets = harness.count_rows(worker_database, ChangeSet)

    with pytest.raises(ApiError) as refused:
        _writes(env)[write](service, caller, key, env.viewer)

    assert refused.value.code is expected
    assert harness.count_rows(worker_database, ChangeSet) == change_sets


@pytest.mark.parametrize("first_write", WRITES)
@pytest.mark.parametrize("second_write", WRITES)
@pytest.mark.parametrize(
    ("targets", "expected"),
    [
        # Each going themselves: the second finds no other enabled Admin.
        (
            "themselves",
            {"demote": ErrorCode.MEMBER_LAST_ADMIN, "remove": ErrorCode.MEMBER_LAST_ADMIN},
        ),
        # Each removing or demoting the other: the second's caller is gone or demoted.
        ("each_other", {"remove": ErrorCode.NOT_FOUND, "demote": ErrorCode.FORBIDDEN}),
    ],
)
def test_two_admins_racing_leave_one_enabled_admin(  # noqa: PLR0913, PLR0917
    engine: Engine,
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    first_write: str,
    second_write: str,
    targets: str,
    expected: dict[str, ErrorCode],
) -> None:
    service = MembersService()
    writes = _writes(env)
    first_caller = _as_admin(sessions, env, env.first)
    second_caller = _as_admin(sessions, env, env.second)
    first_target, second_target = (
        (env.first, env.second) if targets == "themselves" else (env.second, env.first)
    )
    queued: list[Future[object]] = []

    with ThreadPoolExecutor(max_workers=1) as pool:

        def start_second(_connection: Connection) -> None:
            future = pool.submit(
                writes[second_write], service, second_caller, uuid.uuid4(), second_target
            )
            queued.append(future)
            until_a_lock_waits(
                worker_database,
                future,
                failure="the second write never waited for the access lock",
            )

        with before_first(engine, "sign_off_access_change_set", start_second) as triggered:
            writes[first_write](service, first_caller, uuid.uuid4(), first_target)
        assert triggered
        with pytest.raises(ApiError) as refused:
            queued[0].result(timeout=20.0)

    # Going themselves, the second's own write decides; after each other, the first's.
    decided_by = second_write if targets == "themselves" else first_write
    assert refused.value.code is expected[decided_by]
    assert _enabled_admins(worker_database, env) == 1
