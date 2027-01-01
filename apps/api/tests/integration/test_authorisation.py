"""S2 (DB), S3, S4 (read-only GET), S5: tenant dependency, matrix and cross-tenant sweep.

Runs against real PostgreSQL 18 as `roadmaps_app` on the shared single-connection pool
fixture (`pool_size=1, max_overflow=0`) so pooled transactions meet any leaked session
state. The sweeps run over the contract routes alone, which hold every policy kind and
tenant writes; a test that needs what no contract route shows, such as the tenant context
a route receives, adds a route of its own outside them (D1, D4, D11, D12, D15).
"""

import dataclasses
import hashlib
import re
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Self

import httpx2
import psycopg
import pytest
from fastapi import APIRouter, FastAPI
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    PERSON_ASSERTION_HEADER,
    SHIPPED_ROLES,
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    PolicyKind,
    RoutePolicy,
    ShippedRoleKey,
    get_current_principal,
    signed_in,
    tenant_member,
)
from roadmaps_api.models import RoadmapScratch, RolePermission
from roadmaps_api.repositories.change_set import AccessChangeSetRepository
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from tests import harness, seeding
from tests.harness import PROBE_TABLE
from tests.seeding import SEED_TIME
from tests.support import (
    PLANTED,
    SAME_ORIGIN_HEADERS,
    Lines,
    make_principal,
    make_public_settings,
    make_settings,
    security_events,
)
from tools.seed.factories import (
    RoleInput,
    SessionInput,
    create_role,
    create_session,
)

SESSION_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000aa")
# Tenant A's one family, which the matrix changes (STY-132).
FAMILY_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000fa")
FAMILY_A_COLOUR: Final = "#12a3c9"
# Tenant A's one category, "Category A", which the matrix renames (STY-242).
CATEGORY_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000ca")
# Tenant A's one organisation, not national, which the matrix makes national (STY-243).
ORGANISATION_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-00000000000a")
# Tenant A's first roadmap, active, whose items every member reads (STY-137) and which its
# Admin and its assigned Product Lead publish and unpublish (STY-141) and keep a scratch
# of (STY-153), which each saves (STY-154).
ROADMAP_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a1")
# The version of Tenant A's Admin's and Product Lead's scratches of that roadmap, each of
# no edits, so a save of it answers 200 once, writing nothing but the scratch's deletion.
SCRATCH_A_VERSION: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a5")
# Tenant A's second roadmap, which its Admin and its assigned Product Lead save and publish
# (STY-148): its own scratches, as the matrix's first save of the first roadmap deletes
# theirs. Of no edits, so the first call publishes the roadmap, under its key alone, and the
# second finds it published at its latest snapshot already: each answers 200.
ROADMAP_A_PUBLISHING_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a2")
SCRATCH_A_PUBLISHING_VERSION: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a6")
# Tenant A's third assigned roadmap, with no seeded scratch, so `DELETE …/scratch` and
# `PUT …/scratch` (`expectedVersion: null`) both succeed `200` in either order without
# interfering with `POST …/save`'s seeded scratches on `ROADMAP_A_ID` (STY-220 S6).
ROADMAP_A_SCRATCH_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a7")
# PUT names the existing assignment. DELETE names the same lead on an unassigned
# roadmap, so neither call takes away the access the matrix needs for other routes.
LEAD_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a3")
UNASSIGNED_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000a4")
ASSIGNMENT_PATH: Final = "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/assignments/{personId}"
# A role of Tenant A's, beside its shipped ones, that the matrix invites people to; and two
# of its Admin's pending invitations, which the matrix revokes (convergent: a second revoke
# answers 200 again) and reissues (once, as the Admin alone is admitted) (STY-110).
INVITEE_ROLE_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000b1")
INVITATION_A_REVOKED_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000b2")
INVITATION_A_REISSUED_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000b3")
# Anyone can preview the third invitation and start redemption (STY-172, STY-173).
INVITATION_A_LOOKUP_TOKEN: Final = "matrix-lookup-token"  # noqa: S105 - test value
# Two Viewers of Tenant A beside those the matrix calls as: its Admin, alone admitted, moves
# the first to the invitee role (a second change finds it there: 200 again), and removes
# the second, once (STY-111).
PROMOTED_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000c1")
REMOVED_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000c2")

# Shared probe-table SQL, raw since the harness's probe table has no model (PROBE_TABLE is a
# test harness constant, never user input).
PROBE_INSERT: Final = text(
    f"INSERT INTO {PROBE_TABLE} (tenant_id) VALUES (:tenant_id)"  # noqa: S608 - harness constant
)
PROBE_SELECT: Final = text(f"SELECT tenant_id FROM {PROBE_TABLE}")  # noqa: S608 - harness constant
# The rows a tenant write leaves, counted raw in one read since the probe table, counted
# beside the change sets, roadmaps, families, categories, organisations, tags, publications,
# scratches, items, invitations, memberships and assignments, has no model.
WRITE_COUNTS_SQL: Final = (
    f"SELECT (SELECT count(*) FROM {PROBE_TABLE}),"  # noqa: S608 - harness constant
    " (SELECT count(*) FROM public.change_sets), (SELECT count(*) FROM public.roadmaps),"
    " (SELECT count(*) FROM public.families),"
    " (SELECT max(updated_at) FROM public.families),"
    " (SELECT count(*) FROM public.categories),"
    " (SELECT max(updated_at) FROM public.categories),"
    " (SELECT count(*) FROM public.organisations),"
    " (SELECT max(updated_at) FROM public.organisations),"
    " (SELECT count(*) FROM public.tags),"
    " (SELECT count(*) FROM public.publications),"
    " (SELECT count(*) FROM public.publications WHERE ended_at IS NULL),"
    " (SELECT count(*) FROM public.roadmap_scratches),"
    " (SELECT max(updated_at) FROM public.roadmap_scratches),"
    " (SELECT count(*) FROM public.roadmap_items),"
    " (SELECT count(*) FROM public.invitations),"
    " (SELECT max(updated_at) FROM public.invitations),"
    " (SELECT count(*) FROM public.memberships WHERE ended_at IS NULL),"
    " (SELECT max(updated_at) FROM public.memberships),"
    " (SELECT count(*) FROM public.roadmap_assignments WHERE ended_at IS NULL),"
    " (SELECT max(updated_at) FROM public.roadmap_assignments)"
).encode()
CURRENT_RLS_SETTINGS: Final = text(
    "SELECT current_setting('app.tenant_id', true), current_setting('app.person_id', true)"
)

# Either right to edit a roadmap: every one of the tenant's, or those assigned (ADR-019).
ROADMAP_EDIT_RIGHTS: Final = frozenset({Permission.ROADMAPS_EDIT_ANY, Permission.ROADMAPS_EDIT})

# Standing S4 exemption list: only the OIDC callback route may write on GET (D4, D15, STY-106).
READ_ONLY_GET_EXEMPTIONS: Final[frozenset[str]] = frozenset({"/api/v1/auth/callback/{provider}"})

# SQL patterns: session-activity bookkeeping (`STY-106` D12) registers its exact
# definer routine here so same-origin GETs may update last_activity_at while same-site /
# cross-site GETs must still write nothing at all (D4).
SESSION_BOOKKEEPING_PATTERNS: Final[tuple[re.Pattern[str], ...]] = (
    re.compile(r"\bpublic\.touch_session_activity\(", re.IGNORECASE),
)
WRITE_SQL_PATTERN: Final = re.compile(
    r"^\s*(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE|CALL)\b"
    r"|^\s*WITH\b.*\b(?:INSERT|UPDATE|DELETE|MERGE)\b",
    re.IGNORECASE | re.DOTALL,
)


@dataclass(frozen=True)
class AuthzFixture:
    tenant_a_id: uuid.UUID
    tenant_a_slug: str
    tenant_b_id: uuid.UUID
    tenant_b_slug: str
    tag_b_id: uuid.UUID
    snapshot_a_id: uuid.UUID
    # An item of `UNASSIGNED_A_ID`, whose history a member who may not edit it reads too.
    item_a_id: uuid.UUID
    roles_a: dict[ShippedRoleKey, uuid.UUID]
    roles_b: dict[ShippedRoleKey, uuid.UUID]
    admin_a: uuid.UUID
    lead_a: uuid.UUID
    viewer_a: uuid.UUID
    ended_a: uuid.UUID
    demoted_a: uuid.UUID
    admin_b: uuid.UUID
    multi_ab: uuid.UUID
    identity_by_person: dict[uuid.UUID, uuid.UUID]


def _empty_scratch(
    tenant_id: uuid.UUID, roadmap_id: uuid.UUID, person_id: uuid.UUID, version: uuid.UUID
) -> RoadmapScratch:
    """A person's scratch of the roadmap, of no edits, at `version`."""
    return RoadmapScratch(
        tenant_id=tenant_id,
        roadmap_id=roadmap_id,
        person_id=person_id,
        schema_version=SCRATCH_SCHEMA_VERSION,
        base_revision=1,
        version=version,
        payload=RoadmapScratchPayload().stored_payload(),
    )


@pytest.fixture
def authz_data(
    database_url: str,  # noqa: ARG001 - ensures teardown empties tables
    worker_database: str,
) -> AuthzFixture:
    ended_at = SEED_TIME + timedelta(hours=1)
    with harness.admin_session(worker_database) as session:
        tenant_a_id = seeding.tenant(session, "tenant-a").id
        tenant_b_id = seeding.tenant(session, "tenant-b").id
        with seeding.access_change_set(session, tenant_a_id, "roles-a"):
            roles_a = {
                k: role.id for k, role in seeding.shipped_roles(session, tenant_a_id).items()
            }
            create_role(
                session,
                RoleInput(
                    tenant_id=tenant_a_id,
                    name="Matrix invitee",
                    created_at=SEED_TIME,
                    role_id=INVITEE_ROLE_A_ID,
                ),
            )
        with seeding.access_change_set(session, tenant_b_id, "roles-b"):
            roles_b = {
                k: role.id for k, role in seeding.shipped_roles(session, tenant_b_id).items()
            }

        for person_id, name in ((PROMOTED_A_ID, "Promoted A"), (REMOVED_A_ID, "Removed A")):
            seeding.person(session, name, person_id=person_id)
        people = [
            seeding.person(session, name, person_id=LEAD_A_ID if name == "Lead A" else None)
            for name in (
                "Admin A",
                "Lead A",
                "Viewer A",
                "Ended A",
                "Demoted A",
                "Admin B",
                "Multi AB",
            )
        ]
        identity_by_person = {person.id: identity.id for person, identity in people}
        admin_a, lead_a, viewer_a, ended_a, demoted_a, admin_b, multi_ab = (
            person.id for person, _identity in people
        )

        with seeding.access_change_set(session, tenant_a_id, "members-a"):
            for person_id, role_key, ended in (
                (admin_a, ShippedRoleKey.ADMIN, None),
                (lead_a, ShippedRoleKey.PRODUCT_LEAD, None),
                (viewer_a, ShippedRoleKey.VIEWER, None),
                (ended_a, ShippedRoleKey.ADMIN, ended_at),
                # D1: ended Admin + active Viewer in the same tenant must resolve to Viewer.
                (demoted_a, ShippedRoleKey.ADMIN, ended_at),
                (demoted_a, ShippedRoleKey.VIEWER, None),
                (multi_ab, ShippedRoleKey.ADMIN, None),
                (PROMOTED_A_ID, ShippedRoleKey.VIEWER, None),
                (REMOVED_A_ID, ShippedRoleKey.VIEWER, None),
            ):
                seeding.membership(
                    session, tenant_a_id, person_id, roles_a[role_key], ended_at=ended
                )

        with seeding.access_change_set(session, tenant_a_id, "invitations-a"):
            for invitation_id in (INVITATION_A_REVOKED_ID, INVITATION_A_REISSUED_ID):
                seeding.invitation(
                    session,
                    tenant_a_id,
                    INVITEE_ROLE_A_ID,
                    f"{invitation_id}@matrix.example",
                    invited_by=admin_a,
                    invitation_id=invitation_id,
                )
            seeding.invitation(
                session,
                tenant_a_id,
                INVITEE_ROLE_A_ID,
                "lookup@matrix.example",
                invited_by=admin_a,
                raw_token=INVITATION_A_LOOKUP_TOKEN,
            )

        with seeding.access_change_set(session, tenant_b_id, "members-b"):
            for person_id, role_key in (
                (admin_b, ShippedRoleKey.ADMIN),
                (multi_ab, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, tenant_b_id, person_id, roles_b[role_key])

        with seeding.lists_change_set(session, tenant_a_id, "lists-a"):
            seeding.family(session, tenant_a_id, "Family A", family_id=FAMILY_A_ID)
            seeding.category(session, tenant_a_id, "Category A", category_id=CATEGORY_A_ID)
            seeding.organisation(session, tenant_a_id, "ORGA", organisation_id=ORGANISATION_A_ID)
        with seeding.lists_change_set(session, tenant_b_id, "lists-b"):
            tag_b_id = seeding.tag(session, tenant_b_id, "Secret Tenant B Tag").id
        seeding.roadmap(session, tenant_a_id, "roadmap-a", roadmap_id=ROADMAP_A_ID)
        snapshot_a_id = seeding.snapshot_at(session, ROADMAP_A_ID, 1)
        seeding.roadmap(
            session, tenant_a_id, "roadmap-a-publishing", roadmap_id=ROADMAP_A_PUBLISHING_ID
        )
        seeding.roadmap(session, tenant_a_id, "roadmap-a-scratch", roadmap_id=ROADMAP_A_SCRATCH_ID)
        seeding.roadmap(session, tenant_a_id, "unassigned", roadmap_id=UNASSIGNED_A_ID)
        with seeding.roadmap_change_set(
            session, tenant_a_id, UNASSIGNED_A_ID, "item-a", kind="save"
        ):
            item_a_id = seeding.roadmap_item(session, tenant_a_id, UNASSIGNED_A_ID, "now", 1).id
        # So the Product Lead, whose role publishes, may publish and edit these
        # (STY-141, STY-148, STY-220).
        with seeding.access_change_set(session, tenant_a_id, "assignments-a"):
            for roadmap_id in (ROADMAP_A_ID, ROADMAP_A_PUBLISHING_ID, ROADMAP_A_SCRATCH_ID):
                seeding.roadmap_assignment(session, tenant_a_id, roadmap_id, lead_a)
        session.add_all(
            _empty_scratch(tenant_a_id, roadmap_id, person_id, version)
            for roadmap_id, version in (
                (ROADMAP_A_ID, SCRATCH_A_VERSION),
                (ROADMAP_A_PUBLISHING_ID, SCRATCH_A_PUBLISHING_VERSION),
            )
            for person_id in (admin_a, lead_a)
        )

        session.commit()

    return AuthzFixture(
        tenant_a_id=tenant_a_id,
        tenant_a_slug="tenant-a",
        tenant_b_id=tenant_b_id,
        tenant_b_slug="tenant-b",
        tag_b_id=tag_b_id,
        snapshot_a_id=snapshot_a_id,
        item_a_id=item_a_id,
        roles_a=roles_a,
        roles_b=roles_b,
        admin_a=admin_a,
        lead_a=lead_a,
        viewer_a=viewer_a,
        ended_a=ended_a,
        demoted_a=demoted_a,
        admin_b=admin_b,
        multi_ab=multi_ab,
        identity_by_person=identity_by_person,
    )


@pytest.fixture
def authz_app(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    mock_oidc_base_url: str,
) -> FastAPI:
    """The real app wired to the shared single-connection pool."""
    settings = make_settings(database_url, local_mock_oidc_url=mock_oidc_base_url)
    app = create_app(settings)
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions
    return app


@pytest.fixture
def public_authz_app(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> Iterator[FastAPI]:
    """The public-mode app, as the site reader's login (STY-161)."""
    app = create_app(make_public_settings(harness.site_reader_url(worker_database)))
    yield app
    app.state.engine.dispose()


type Served = dict[tuple[str, str], tuple[FastAPI, RoutePolicy]]


@pytest.fixture
def served(authz_app: FastAPI, public_authz_app: FastAPI) -> Served:
    """Every route either serving mode mounts, with the app serving it and its policy.

    The probes, which both mount, are the editor's.
    """
    return {
        key: (app, policy)
        for app in (public_authz_app, authz_app)
        for key, policy in _discover_policy_routes(app).items()
    }


def _policies(served: Served) -> dict[tuple[str, str], RoutePolicy]:
    return {key: policy for key, (_app, policy) in served.items()}


def _set_principal(
    app: FastAPI,
    person_id: uuid.UUID | None,
    *,
    session_id: uuid.UUID = SESSION_ID,
) -> None:
    if person_id is None:
        app.dependency_overrides.pop(get_current_principal, None)
    else:
        principal = make_principal(person_id, session_id=session_id)
        app.dependency_overrides[get_current_principal] = lambda: principal


def _seed_live_session(
    worker_database: str, authz_data: AuthzFixture, person_id: uuid.UUID
) -> uuid.UUID:
    now = datetime.now(UTC)
    with harness.admin_session(worker_database) as session:
        created = create_session(
            session,
            SessionInput(
                person_id=person_id,
                identity_id=authz_data.identity_by_person[person_id],
                raw_token=f"authz-{uuid.uuid4().hex}",
                signed_in_at=now,
            ),
        )
        sid = created.id
        session.commit()
    return sid


def _headers_for(method: str, person_id: uuid.UUID | None) -> dict[str, str]:
    headers: dict[str, str] = {}
    if method != "GET":
        headers.update(SAME_ORIGIN_HEADERS)
        if person_id is not None:
            headers[PERSON_ASSERTION_HEADER] = str(person_id)
    return headers


# ---------------------------------------------------------------------------
# Fail-closed call-spec registry (D15)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class CallSpec:
    """How the standing matrix, sweeps and read-only GET suite call and expect one route.

    `new_request` gives a write that must differ on each call (or read seeded IDs from
    `AuthzFixture`) its body and headers, such as a new roadmap's id, a snapshot pin and
    an idempotency key. `member_allowed` adds the service's object check for the
    particular roadmap and target this call names.
    """

    policy: RoutePolicy
    path_for: Callable[[AuthzFixture], str]
    json_body: dict[str, Any] | None = None
    success_status: int = 200
    needs_live_session: bool = False
    new_request: Callable[[AuthzFixture], tuple[dict[str, Any] | None, dict[str, str]]] | None = (
        None
    )
    member_allowed: Callable[[frozenset[Permission], uuid.UUID], bool] | None = None

    def request(self, data: AuthzFixture) -> tuple[dict[str, Any] | None, dict[str, str]]:
        """The body and extra headers of one call."""
        if self.new_request is None:
            return self.json_body, {}
        return self.new_request(data)


def _new_roadmap(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    roadmap_id = uuid.uuid7()
    body = {
        "id": str(roadmap_id),
        "shortName": f"Matrix {roadmap_id.hex}",
        "title": {"en": "Matrix roadmap"},
    }
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_family(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    family_id = uuid.uuid7()
    body = {"id": str(family_id), "name": {"en": f"Matrix {family_id.hex}"}, "colour": "#00a3e0"}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_category(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    category_id = uuid.uuid7()
    body = {"id": str(category_id), "name": {"en": f"Matrix {category_id.hex}"}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_organisation(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    organisation_id = uuid.uuid7()
    body = {
        "id": str(organisation_id),
        "shortName": {"en": "Matrix"},
        "name": {"en": f"Matrix {organisation_id.hex}"},
        "national": False,
    }
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_tag(_data: AuthzFixture | None = None) -> tuple[dict[str, Any], dict[str, str]]:
    tag_id = uuid.uuid7()
    body = {"id": str(tag_id), "name": {"en": f"Matrix {tag_id.hex}"}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_key(_data: AuthzFixture | None = None) -> tuple[dict[str, Any] | None, dict[str, str]]:
    """No body, and a new idempotency key: a bodyless write admitted twice answers 200 again."""
    return None, {"Idempotency-Key": str(uuid.uuid4())}


def _publish_roadmap(data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    """Pins `ROADMAP_A_ID`'s initial snapshot: first publishes, second converges 200 (STY-185)."""
    body = {"snapshotId": str(data.snapshot_a_id), "expectedPublishedSnapshotId": None}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _unpublish_roadmap(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    """Required JSON body `{}` and a fresh idempotency key (STY-185 D4)."""
    return {}, {"Idempotency-Key": str(uuid.uuid4())}


def _new_invitation(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    body = {
        "email": f"matrix-{uuid.uuid4().hex}@matrix.example",
        "provider": "local_mock",
        "roleId": str(INVITEE_ROLE_A_ID),
    }
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _role_change(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    """To the invitee role, and a new key: a second admitted change finds it made."""
    return {"roleId": str(INVITEE_ROLE_A_ID)}, {"Idempotency-Key": str(uuid.uuid4())}


def _save_scratch(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    """The seeded scratch's version, and a new idempotency key."""
    return {"scratchVersion": str(SCRATCH_A_VERSION)}, {"Idempotency-Key": str(uuid.uuid4())}


def _save_and_publish_scratch(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    """The second roadmap's seeded scratch's version, and a new idempotency key."""
    return {"scratchVersion": str(SCRATCH_A_PUBLISHING_VERSION)}, {
        "Idempotency-Key": str(uuid.uuid4())
    }


def _family_change(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    # From the seeded colour to one fixed value, so a second admitted change is one
    # already made, answering 200 again.
    body = {"colour": {"base": FAMILY_A_COLOUR, "value": "#000000"}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _category_change(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    # To one fixed name, as `_family_change` is to one colour.
    body = {"name": {"base": {"en": "Category A"}, "value": {"en": "Category A renamed"}}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _organisation_change(_data: AuthzFixture) -> tuple[dict[str, Any], dict[str, str]]:
    # To one fixed value, as `_family_change` is to one colour.
    body = {"national": {"base": False, "value": True}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _may_edit(held: frozenset[Permission], _caller: uuid.UUID) -> bool:
    # The matrix's Product Lead is assigned to each roadmap these routes edit.
    return bool(held & ROADMAP_EDIT_RIGHTS)


def _may_assign(held: frozenset[Permission], _caller: uuid.UUID) -> bool:
    # The matrix's Product Lead is assigned to ROADMAP_A_ID, where PUT adds a co-lead.
    return Permission.ASSIGNMENTS_MANAGE in held or Permission.ROADMAPS_EDIT in held


def _assignment_path(slug: str, roadmap: uuid.UUID, target: uuid.UUID) -> str:
    return ASSIGNMENT_PATH.format(tenantSlug=slug, roadmapId=roadmap, personId=target)


# The one route whose answer is compressed (ADR-020 _STY-318 amendments_).
TENANT_ITEMS: Final = "/api/v1/tenants/{tenantSlug}/items"

CALL_SPECS: Final[dict[tuple[str, str], CallSpec]] = {
    ("GET", "/health"): CallSpec(RoutePolicy(PolicyKind.PUBLIC), lambda _data: "/health"),
    ("GET", "/ready"): CallSpec(RoutePolicy(PolicyKind.PUBLIC), lambda _data: "/ready"),
    ("GET", "/api/v1/auth/providers"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC), lambda _data: "/api/v1/auth/providers"
    ),
    ("POST", "/api/v1/auth/sign-in"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda _data: "/api/v1/auth/sign-in",
        json_body={
            "provider": "local_mock",
            "purpose": "redeem",
            "invitationToken": INVITATION_A_LOOKUP_TOKEN,
        },
    ),
    ("GET", "/api/v1/auth/callback/{provider}"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda _data: "/api/v1/auth/callback/local_mock",
        success_status=302,
    ),
    ("POST", "/api/v1/invitations/lookup"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda _data: "/api/v1/invitations/lookup",
        json_body={"token": INVITATION_A_LOOKUP_TOKEN},
    ),
    ("GET", "/api/v1/me"): CallSpec(RoutePolicy(PolicyKind.SIGNED_IN), lambda _data: "/api/v1/me"),
    ("POST", "/api/v1/auth/extend"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _data: "/api/v1/auth/extend",
        needs_live_session=True,
    ),
    ("POST", "/api/v1/auth/sign-out"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _data: "/api/v1/auth/sign-out",
        needs_live_session=True,
    ),
    ("POST", "/api/v1/auth/sign-out-all"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _data: "/api/v1/auth/sign-out-all",
        needs_live_session=True,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/families"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/families",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/families"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/families",
        success_status=201,
        new_request=_new_family,
    ),
    ("PATCH", "/api/v1/tenants/{tenantSlug}/families/{familyId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/families/{FAMILY_A_ID}",
        new_request=_family_change,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/families/{familyId}/usage"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/families/{FAMILY_A_ID}/usage",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/tags"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/tags",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/tags"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.TAGS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/tags",
        success_status=201,
        new_request=_new_tag,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/categories"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/categories"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories",
        success_status=201,
        new_request=_new_category,
    ),
    ("PATCH", "/api/v1/tenants/{tenantSlug}/categories/{categoryId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories/{CATEGORY_A_ID}",
        new_request=_category_change,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/categories/{categoryId}/retire"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories/{CATEGORY_A_ID}/retire",
        new_request=_new_key,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/categories/{categoryId}/reinstate"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories/{CATEGORY_A_ID}/reinstate",
        new_request=_new_key,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/categories/{categoryId}/usage"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/categories/{CATEGORY_A_ID}/usage",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/organisations"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/organisations",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/organisations"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/organisations",
        success_status=201,
        new_request=_new_organisation,
    ),
    ("PATCH", "/api/v1/tenants/{tenantSlug}/organisations/{organisationId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/organisations/{ORGANISATION_A_ID}",
        new_request=_organisation_change,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/organisations/{organisationId}/retire"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/organisations/{ORGANISATION_A_ID}/retire"
        ),
        new_request=_new_key,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/organisations/{organisationId}/reinstate"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/organisations/{ORGANISATION_A_ID}/reinstate"
        ),
        new_request=_new_key,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/organisations/{ORGANISATION_A_ID}/usage"
        ),
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmap-assignments"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmap-assignments",
    ),
    ("PUT", ASSIGNMENT_PATH): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: _assignment_path(data.tenant_a_slug, ROADMAP_A_ID, LEAD_A_ID),
        new_request=_new_key,
        member_allowed=_may_assign,
    ),
    ("DELETE", ASSIGNMENT_PATH): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: _assignment_path(data.tenant_a_slug, UNASSIGNED_A_ID, LEAD_A_ID),
        new_request=_new_key,
        member_allowed=lambda held, caller: (
            Permission.ASSIGNMENTS_MANAGE in held
            or (Permission.ROADMAPS_EDIT in held and caller == LEAD_A_ID)
        ),
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_CREATE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps",
        success_status=201,
        new_request=_new_roadmap,
    ),
    ("GET", TENANT_ITEMS): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/items",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/items",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items/{itemId}/history"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}"
            f"/roadmaps/{UNASSIGNED_A_ID}/items/{data.item_a_id}/history"
        ),
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/product-details/history"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}"
            f"/roadmaps/{UNASSIGNED_A_ID}/product-details/history"
        ),
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/snapshots",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}"
            f"/roadmaps/{ROADMAP_A_ID}/snapshots/{data.snapshot_a_id}"
        ),
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/publish",
        new_request=_publish_roadmap,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/unpublish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/unpublish",
        new_request=_unpublish_roadmap,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/save",
        new_request=_save_scratch,
        member_allowed=_may_edit,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save-and-publish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}"
            f"/roadmaps/{ROADMAP_A_PUBLISHING_ID}/save-and-publish"
        ),
        new_request=_save_and_publish_scratch,
        member_allowed=_may_edit,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/invitations"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/invitations",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/invitations"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/invitations",
        success_status=201,
        new_request=_new_invitation,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/invitations/{invitationId}/revoke"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/invitations/{INVITATION_A_REVOKED_ID}/revoke"
        ),
        new_request=_new_key,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/invitations/{invitationId}/reissue"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/invitations/{INVITATION_A_REISSUED_ID}/reissue"
        ),
        success_status=201,
        new_request=_new_key,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/members"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/members",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roles"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roles",
    ),
    ("PATCH", "/api/v1/tenants/{tenantSlug}/members/{personId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/members/{PROMOTED_A_ID}",
        new_request=_role_change,
    ),
    ("DELETE", "/api/v1/tenants/{tenantSlug}/members/{personId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/members/{REMOVED_A_ID}",
        new_request=_new_key,
    ),
    # Public mode's alone (STY-161): the public-mode app serves it (`served`).
    ("GET", "/api/v1/public/{tenantSlug}/roadmaps"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda data: f"/api/v1/public/{data.tenant_a_slug}/roadmaps",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/scratch",
        member_allowed=_may_edit,
    ),
    ("PUT", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_SCRATCH_ID}/scratch"
        ),
        json_body={"baseRevision": 1, "expectedVersion": None},
        member_allowed=_may_edit,
    ),
    ("DELETE", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda data: (
            f"/api/v1/tenants/{data.tenant_a_slug}/roadmaps/{ROADMAP_A_SCRATCH_ID}/scratch"
        ),
        member_allowed=_may_edit,
    ),
}


def _discover_policy_routes(app: FastAPI) -> dict[tuple[str, str], RoutePolicy]:
    discovered: dict[tuple[str, str], RoutePolicy] = {}
    for ctx in iter_route_contexts(app.routes):
        original = ctx.original_route
        assert isinstance(original, PolicyAPIRoute)
        assert ctx.methods
        assert ctx.path_format
        for method in ctx.methods:
            discovered[(method, ctx.path_format)] = original.policy
    return discovered


def _assert_call_specs_cover_all_routes(
    discovered: dict[tuple[str, str], RoutePolicy],
    specs: dict[tuple[str, str], CallSpec],
) -> None:
    missing = set(discovered) - set(specs)
    extra = set(specs) - set(discovered)
    assert not missing, f"Routes missing from CALL_SPECS: {sorted(missing)}"
    assert not extra, f"Stale entries in CALL_SPECS: {sorted(extra)}"
    mismatched = [
        (key, discovered[key], specs[key].policy)
        for key in sorted(discovered)
        if discovered[key] != specs[key].policy
    ]
    assert not mismatched, f"Route policy drift from CALL_SPECS: {mismatched}"


def _expected_status(
    spec: CallSpec, *, role_key: ShippedRoleKey | None, caller: uuid.UUID | None
) -> int:
    policy = spec.policy
    if policy.kind is PolicyKind.PUBLIC:
        return spec.success_status
    if caller is None:
        return 401
    if policy.kind is PolicyKind.SIGNED_IN:
        return spec.success_status
    if role_key is None:
        return 404
    held = SHIPPED_ROLES[role_key]
    if policy.kind is PolicyKind.TENANT_MEMBER:
        # A member's route needs no permission.
        permitted = True
    else:
        assert policy.permission is not None
        permitted = policy.permission in held
    allowed = spec.member_allowed is None or spec.member_allowed(held, caller)
    return spec.success_status if permitted and allowed else 403


def _authorised_person_for(policy: RoutePolicy, data: AuthzFixture) -> uuid.UUID:
    """Picks a seeded Tenant A person authorised to reach the handler for `policy`."""
    if policy.kind is PolicyKind.TENANT_PERMISSION:
        assert policy.permission is not None
        by_role = {
            ShippedRoleKey.ADMIN: data.admin_a,
            ShippedRoleKey.PRODUCT_LEAD: data.lead_a,
            ShippedRoleKey.VIEWER: data.viewer_a,
        }
        for role_key, person_id in by_role.items():
            if policy.permission in SHIPPED_ROLES[role_key]:
                return person_id
        pytest.fail(f"No shipped role holds {policy.permission}")
    return data.admin_a


# ---------------------------------------------------------------------------
# S3: tenant dependency, isolation, frozen context and pool hygiene
# ---------------------------------------------------------------------------


def _add_tenant_context_route(app: FastAPI) -> str:
    """A member's route answering the tenant context it receives; its path's template."""
    shown = APIRouter(route_class=PolicyAPIRoute)

    @shown.get("/tenant-context", dependencies=[tenant_member()])
    def tenant_context(tenant: CurrentTenant) -> dict[str, Any]:
        with tenant.open_session() as session:
            current_tenant, current_person = session.execute(CURRENT_RLS_SETTINGS).one()
        return {
            "tenantId": str(tenant.tenant_id),
            "tenantSlug": tenant.tenant_slug,
            "personId": str(tenant.person_id),
            "roleId": str(tenant.role_id),
            "permissions": sorted(p.value for p in tenant.permissions),
            "rlsTenant": current_tenant,
            "rlsPerson": current_person,
        }

    app.include_router(shown, prefix="/api/v1/tenants/{tenantSlug}")
    return "/api/v1/tenants/{}/tenant-context"


def test_tenant_dependency_scopes_session_and_isolates_roles_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    context = _add_tenant_context_route(authz_app)
    with TestClient(authz_app) as client:
        # Active Admin of Tenant A receives scoped TenantContext and RLS settings.
        _set_principal(authz_app, authz_data.admin_a)
        res = client.get(context.format(authz_data.tenant_a_slug))
        assert res.status_code == 200
        assert res.json() == {
            "tenantId": str(authz_data.tenant_a_id),
            "tenantSlug": authz_data.tenant_a_slug,
            "personId": str(authz_data.admin_a),
            "roleId": str(authz_data.roles_a[ShippedRoleKey.ADMIN]),
            "permissions": sorted(p.value for p in SHIPPED_ROLES[ShippedRoleKey.ADMIN]),
            "rlsTenant": str(authz_data.tenant_a_id),
            "rlsPerson": str(authz_data.admin_a),
        }

        # Multi-tenant person resolves Admin in Tenant A and Viewer in Tenant B.
        _set_principal(authz_app, authz_data.multi_ab)
        in_a = client.get(context.format(authz_data.tenant_a_slug)).json()
        in_b = client.get(context.format(authz_data.tenant_b_slug)).json()
        assert (in_a["roleId"], in_a["permissions"], in_a["rlsTenant"]) == (
            str(authz_data.roles_a[ShippedRoleKey.ADMIN]),
            sorted(p.value for p in SHIPPED_ROLES[ShippedRoleKey.ADMIN]),
            str(authz_data.tenant_a_id),
        )
        assert (in_b["roleId"], in_b["permissions"], in_b["rlsTenant"]) == (
            str(authz_data.roles_b[ShippedRoleKey.VIEWER]),
            [],
            str(authz_data.tenant_b_id),
        )

        # Unknown and malformed slugs (including NUL bytes) return uniform 404, never 500.
        unknown = client.get(context.format("no-such-tenant"))
        assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")
        for bad_slug in ("%00", "Tenant-A", "a", "a" * 64):
            malformed = client.get(context.format(bad_slug))
            assert (malformed.status_code, malformed.json()) == (404, unknown.json()), bad_slug

        _set_principal(authz_app, authz_data.admin_b)
        non_member = client.get(context.format(authz_data.tenant_a_slug))
        assert non_member.json() == unknown.json()

        _set_principal(authz_app, authz_data.ended_a)
        ended = client.get(context.format(authz_data.tenant_a_slug))
        assert ended.json() == unknown.json()


def test_tenant_context_is_frozen_and_never_leaks_rls_across_pooled_connections(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    captured: list[Any] = []
    extra = APIRouter(route_class=PolicyAPIRoute)

    @extra.post("/probe/check-frozen", dependencies=[tenant_member()])
    def check_frozen(tenant: CurrentTenant) -> dict[str, str]:
        captured.append(tenant)
        with tenant.open_session() as session:
            session.execute(PROBE_INSERT, {"tenant_id": tenant.tenant_id})
            session.commit()
            # A second transaction on the same session retains tenant and person.
            second = session.execute(CURRENT_RLS_SETTINGS).one()
            assert second == (str(tenant.tenant_id), str(tenant.person_id))
        return {"status": "ok"}

    authz_app.include_router(extra, prefix="/api/v1/tenants/{tenantSlug}")

    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        res = client.post(
            f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/check-frozen",
            headers=_headers_for("POST", authz_data.admin_a),
        )
        assert res.status_code == 200

    [tenant_ctx] = captured
    with pytest.raises(dataclasses.FrozenInstanceError):
        tenant_ctx.tenant_slug = "mutated"

    # Next transaction on the single-connection pool sees empty tenant/person and zero rows.
    with authz_app.state.sessions() as session:
        assert session.execute(CURRENT_RLS_SETTINGS).one() == ("", "")
        assert list(session.scalars(PROBE_SELECT)) == []


def test_tenant_dependency_fails_closed_if_route_lacks_tenant_slug(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    @authz_app.get("/api/v1/probe/miswired-no-slug", dependencies=[tenant_member()])
    def miswired(tenant: CurrentTenant) -> dict[str, str]:
        return {"tenantId": str(tenant.tenant_id)}

    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        res = client.get("/api/v1/probe/miswired-no-slug")

    assert (res.status_code, res.json()["code"]) == (404, "request.not_found")


def test_tenant_and_permission_checks_run_before_body_validation(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    url = f"/api/v1/tenants/{authz_data.tenant_a_slug}/tags"
    bad_body = {"unexpectedField": 1}

    def post(person_id: uuid.UUID, body: dict[str, Any]) -> httpx2.Response:
        _set_principal(authz_app, person_id)
        headers = _headers_for("POST", person_id) | _new_tag()[1]
        return client.post(url, headers=headers, json=body)

    with TestClient(authz_app) as client:
        # Non-member with invalid body -> 404 before 422.
        res = post(authz_data.admin_b, bad_body)
        assert (res.status_code, res.json()["code"]) == (404, "request.not_found")

        # Member lacking permission with invalid body -> 403 before 422.
        res = post(authz_data.viewer_a, bad_body)
        assert (res.status_code, res.json()["code"]) == (403, "authz.forbidden")

        # Authorised Admin wiring check: invalid body reaches 422, valid body succeeds.
        res = post(authz_data.admin_a, bad_body)
        assert (res.status_code, res.json()["code"]) == (422, "request.invalid")
        assert post(authz_data.admin_a, _new_tag()[0]).status_code == 201


# ---------------------------------------------------------------------------
# S2 (DB): unknown permission fails closed and logs IDs only (D11)
# ---------------------------------------------------------------------------


def test_unknown_permission_in_role_fails_closed_without_logging_raw_value(
    authz_app: FastAPI,
    authz_data: AuthzFixture,
    worker_database: str,
    lines: Lines,
) -> None:
    unknown_permission = "future:planted-secret"
    # Insert a valid-format unknown permission onto Tenant A's Viewer role (D1).
    with harness.admin_session(worker_database) as session:
        with seeding.access_change_set(session, authz_data.tenant_a_id, "unknown-perm"):
            session.add(
                RolePermission(
                    tenant_id=authz_data.tenant_a_id,
                    role_id=authz_data.roles_a[ShippedRoleKey.VIEWER],
                    permission=unknown_permission,
                    created_at=SEED_TIME,
                )
            )
        session.commit()

    families = "/api/v1/tenants/{}/families"
    tags = f"/api/v1/tenants/{authz_data.tenant_a_slug}/tags"

    def add_tag(person_id: uuid.UUID) -> httpx2.Response:
        _set_principal(authz_app, person_id)
        body, headers = _new_tag()
        return client.post(tags, headers=_headers_for("POST", person_id) | headers, json=body)

    with TestClient(authz_app) as client:
        _set_principal(authz_app, authz_data.viewer_a)
        # Fails closed on BOTH tenant_member and tenant_permission routes (D11).
        member_res = client.get(families.format(authz_data.tenant_a_slug))
        perm_res = add_tag(authz_data.viewer_a)
        assert (member_res.status_code, member_res.json()["code"]) == (403, "authz.forbidden")
        assert (perm_res.status_code, perm_res.json()["code"]) == (403, "authz.forbidden")
        assert unknown_permission not in member_res.text
        assert unknown_permission not in perm_res.text

        # Other roles in the same tenant and other tenants are unaffected.
        assert add_tag(authz_data.lead_a).status_code == 201
        _set_principal(authz_app, authz_data.admin_b)
        assert client.get(families.format(authz_data.tenant_b_slug)).status_code == 200

    all_lines = lines.read()
    assert unknown_permission not in str(all_lines)
    unknown_events = [
        line for line in all_lines if line.get("message") == "authz.unknown_permission"
    ]
    assert len(unknown_events) == 2
    # Its own alert covers it, so no `authz.refused` beside it.
    assert all(line.get("message") != "authz.refused" for line in all_lines)
    for event_line in unknown_events:
        assert event_line["level"] == "error"
        assert event_line["tenant_id"] == str(authz_data.tenant_a_id)
        assert event_line["role_id"] == str(authz_data.roles_a[ShippedRoleKey.VIEWER])
        assert event_line["code"] == "authz.forbidden"


# ---------------------------------------------------------------------------
# S5: generated role-by-route matrix, non-GET same-origin sweep & cross-tenant sweep
# ---------------------------------------------------------------------------


def test_call_specs_registry_is_fail_closed_for_unregistered_routes(
    authz_app: FastAPI, served: Served
) -> None:
    discovered = _policies(served)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)

    # Weakening a route's policy without updating CALL_SPECS fails the check immediately.
    weakened = dict(discovered)
    weakened[("POST", "/api/v1/tenants/{tenantSlug}/tags")] = RoutePolicy(PolicyKind.TENANT_MEMBER)
    with pytest.raises(AssertionError, match="policy drift"):
        _assert_call_specs_cover_all_routes(weakened, CALL_SPECS)

    # Adding an uncatalogued route fails the completeness check immediately.
    @authz_app.get("/api/v1/probe/uncatalogued", dependencies=[signed_in()])
    def uncatalogued() -> dict[str, str]:
        return {"status": "ok"}

    with pytest.raises(AssertionError, match="uncatalogued"):
        _assert_call_specs_cover_all_routes(
            discovered | _discover_policy_routes(authz_app), CALL_SPECS
        )


def _refusal(
    route: str, code: str, reason: str, person: uuid.UUID, tenant: uuid.UUID | None = None
) -> dict[str, str]:
    """The one line a refusal writes: a tenant is named only to its member."""
    named = {} if tenant is None else {"tenant_id": str(tenant)}
    values = {"level": "warning", "route": route, "code": code, "reason": reason}
    return values | {"person_id": str(person)} | named


def _expected_refusals(  # noqa: PLR0913 - one matrix call: its route, caller and answer
    data: AuthzFixture,
    spec: CallSpec,
    route: str,
    *,
    status: int,
    role_key: ShippedRoleKey | None,
    caller: uuid.UUID | None,
) -> list[dict[str, str]]:
    if caller is None or status not in {403, 404}:
        return []
    if role_key is None:
        return [_refusal(route, "request.not_found", "not_a_member", caller)]
    lacks = spec.policy.permission not in {None, *SHIPPED_ROLES[role_key]}
    reason = "missing_permission" if lacks else "object_forbidden"
    return [_refusal(route, "authz.forbidden", reason, caller, data.tenant_a_id)]


def test_generated_role_by_route_matrix_exercises_every_route_and_principal(  # noqa: PLR0913, PLR0917
    authz_app: FastAPI,
    public_authz_app: FastAPI,
    served: Served,
    authz_data: AuthzFixture,
    worker_database: str,
    lines: Lines,
) -> None:
    _assert_call_specs_cover_all_routes(_policies(served), CALL_SPECS)

    principals: list[tuple[str, uuid.UUID | None, ShippedRoleKey | None]] = [
        ("admin", authz_data.admin_a, ShippedRoleKey.ADMIN),
        ("product_lead", authz_data.lead_a, ShippedRoleKey.PRODUCT_LEAD),
        ("viewer", authz_data.viewer_a, ShippedRoleKey.VIEWER),
        ("ended_member", authz_data.ended_a, None),
        ("demoted_viewer", authz_data.demoted_a, ShippedRoleKey.VIEWER),
        ("non_member", authz_data.admin_b, None),
        ("anonymous", None, None),
    ]

    with TestClient(authz_app) as editor, TestClient(public_authz_app) as public:
        for (method, template), (app, _policy) in sorted(served.items()):
            client = editor if app is authz_app else public
            spec = CALL_SPECS[(method, template)]
            path = spec.path_for(authz_data)
            for label, person_id, role_key in principals:
                sid = (
                    _seed_live_session(worker_database, authz_data, person_id)
                    if person_id is not None and spec.needs_live_session
                    else SESSION_ID
                )
                _set_principal(authz_app, person_id, session_id=sid)
                expected = _expected_status(
                    spec,
                    role_key=role_key,
                    caller=person_id,
                )
                body, headers = spec.request(authz_data)
                response = client.request(
                    method,
                    path,
                    headers=_headers_for(method, person_id) | headers,
                    json=body,
                    follow_redirects=False,
                )
                assert response.status_code == expected, (
                    f"{method} {template} as {label}: expected {expected}, "
                    f"got {response.status_code} ({response.text})"
                )
                # Every call accepts gzip, as a browser does.
                assert "gzip" in response.request.headers["accept-encoding"]
                assert ("content-encoding" in response.headers) == (
                    template == TENANT_ITEMS and expected == 200
                ), f"{method} {template} as {label}"
                if expected == 401:
                    assert response.json()["code"] == "auth.unauthenticated"
                elif expected == 403:
                    assert response.json()["code"] == "authz.forbidden"
                elif expected == 404:
                    assert response.json()["code"] == "request.not_found"
                assert security_events(lines.read(), "authz.refused") == _expected_refusals(
                    authz_data,
                    spec,
                    template,
                    status=expected,
                    role_key=role_key,
                    caller=person_id,
                ), f"{method} {template} as {label}"


def test_a_refusal_s_line_holds_nothing_the_caller_sent_and_a_missing_resource_writes_none(
    authz_app: FastAPI, authz_data: AuthzFixture, lines: Lines
) -> None:
    families = "/api/v1/tenants/{tenantSlug}/families"
    items = "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items"
    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        # `Lines` fails on the planted value in any line: here a malformed slug, one in
        # form that names no tenant, a query and a header.
        for slug in (PLANTED, PLANTED.lower()):
            path = families.format(tenantSlug=slug)
            response = client.get(f"{path}?q={PLANTED}", headers={"X-Planted": PLANTED})
            assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
            logged = lines.read()
            assert PLANTED.lower() not in str(logged)
            assert [line["message"] for line in logged] == ["authz.refused", "request"]
        response = client.get(families.format(tenantSlug=authz_data.tenant_b_slug))
        assert response.status_code == 404
        logged = lines.read()
        assert authz_data.tenant_b_slug not in str(logged)
        assert str(authz_data.tenant_b_id) not in str(logged)

        # A member's own tenant holds no such roadmap: a missing resource, no refusal.
        response = client.get(
            items.format(tenantSlug=authz_data.tenant_a_slug, roadmapId=uuid.uuid4())
        )
        assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
        # Its access line alone, naming the route: the service answered, not the router.
        assert [(line["message"], line["route"]) for line in lines.read()] == [("request", items)]


def test_every_non_get_route_refuses_missing_same_origin_proof(
    authz_app: FastAPI, served: Served, authz_data: AuthzFixture
) -> None:
    _assert_call_specs_cover_all_routes(_policies(served), CALL_SPECS)
    # Every write is the editor's: public mode serves none.
    discovered = _discover_policy_routes(authz_app)
    write_routes = [(m, t) for (m, t) in sorted(discovered) if m != "GET"]
    assert write_routes

    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        for method, template in write_routes:
            spec = CALL_SPECS[(method, template)]
            body, headers = spec.request(authz_data)
            response = client.request(
                method,
                spec.path_for(authz_data),
                headers={PERSON_ASSERTION_HEADER: str(authz_data.admin_a)} | headers,
                json=body,
            )
            assert (response.status_code, response.json()["code"]) == (
                403,
                "request.origin_not_allowed",
            )


def test_every_signed_in_non_get_route_refuses_a_missing_or_other_person(
    authz_app: FastAPI, served: Served, authz_data: AuthzFixture, lines: Lines
) -> None:
    _assert_call_specs_cover_all_routes(_policies(served), CALL_SPECS)
    # Every write is the editor's: public mode serves none.
    discovered = _discover_policy_routes(authz_app)
    write_routes = [
        (method, template)
        for (method, template), policy in sorted(discovered.items())
        if method != "GET" and policy.kind is not PolicyKind.PUBLIC
    ]
    assert write_routes

    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        for method, template in write_routes:
            spec = CALL_SPECS[(method, template)]
            for asserted in (None, str(authz_data.lead_a)):
                body, headers = spec.request(authz_data)
                person = {} if asserted is None else {PERSON_ASSERTION_HEADER: asserted}
                response = client.request(
                    method,
                    spec.path_for(authz_data),
                    headers=SAME_ORIGIN_HEADERS | person | headers,
                    json=body,
                )
                assert (response.status_code, response.json()["code"]) == (
                    409,
                    "auth.person_mismatch",
                ), (method, template, asserted)
                # The signed-in person, never the one the header names.
                assert security_events(lines.read(), "authz.refused") == [
                    _refusal(
                        template, "auth.person_mismatch", "person_mismatch", authz_data.admin_a
                    )
                ]


def test_cross_tenant_sweep_returns_404_and_changes_nothing(
    authz_app: FastAPI,
    served: Served,
    authz_data: AuthzFixture,
    worker_admin: psycopg.Connection,
) -> None:
    _assert_call_specs_cover_all_routes(_policies(served), CALL_SPECS)
    # Every tenant route is the editor's: the public read names its tenant for anyone.
    discovered = _discover_policy_routes(authz_app)
    tenant_routes = [
        (method, template)
        for (method, template), policy in sorted(discovered.items())
        if policy.kind in {PolicyKind.TENANT_MEMBER, PolicyKind.TENANT_PERMISSION}
    ]
    assert tenant_routes

    before_count = worker_admin.execute(WRITE_COUNTS_SQL).fetchone()
    assert before_count is not None

    _set_principal(authz_app, authz_data.admin_b)
    with TestClient(authz_app) as client:
        for method, template in tenant_routes:
            spec = CALL_SPECS[(method, template)]
            body, headers = spec.request(authz_data)
            response = client.request(
                method,
                spec.path_for(authz_data),
                headers=_headers_for(method, authz_data.admin_b) | headers,
                json=body,
            )
            assert (response.status_code, response.json()["code"]) == (404, "request.not_found")

        # Tenant A's family, category and organisation under the caller's own tenant's path
        # (STY-273 S3, STY-242 S3, STY-243 S4, STY-244 S4).
        lists_path = f"/api/v1/tenants/{authz_data.tenant_b_slug}"
        for path, (body, key) in (
            (f"{lists_path}/families/{FAMILY_A_ID}", _family_change(authz_data)),
            (f"{lists_path}/categories/{CATEGORY_A_ID}", _category_change(authz_data)),
            (
                f"{lists_path}/organisations/{ORGANISATION_A_ID}",
                _organisation_change(authz_data),
            ),
        ):
            headers = _headers_for("PATCH", authz_data.admin_b) | key
            for response in (
                client.patch(path, headers=headers, json=body),
                client.get(f"{path}/usage"),
            ):
                assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
        for path in (f"categories/{CATEGORY_A_ID}", f"organisations/{ORGANISATION_A_ID}"):
            for action in ("retire", "reinstate"):
                response = client.post(
                    f"{lists_path}/{path}/{action}",
                    headers=_headers_for("POST", authz_data.admin_b) | _new_key()[1],
                )
                assert (response.status_code, response.json()["code"]) == (404, "request.not_found")

        # A new category or organisation under its id answers as any id in use does.
        for entries, entry_id, (body, key) in (
            ("categories", CATEGORY_A_ID, _new_category(authz_data)),
            ("organisations", ORGANISATION_A_ID, _new_organisation(authz_data)),
        ):
            response = client.post(
                f"{lists_path}/{entries}",
                headers=_headers_for("POST", authz_data.admin_b) | key,
                json=body | {"id": str(entry_id)},
            )
            assert (response.status_code, response.json()["code"]) == (
                409,
                "request.idempotency_conflict",
            )

        assert worker_admin.execute(WRITE_COUNTS_SQL).fetchone() == before_count

        # An authorised caller naming a person only in Tenant B must learn no more
        # than for an unknown id. Unassigning a missing assignment converges (ADR-019).
        _set_principal(authz_app, authz_data.admin_a)
        path = _assignment_path(authz_data.tenant_a_slug, ROADMAP_A_ID, authz_data.admin_b)
        for method in ("PUT", "DELETE"):
            headers = _headers_for(method, authz_data.admin_a) | _new_key()[1]
            response = client.request(method, path, headers=headers)
            if method == "PUT":
                assert (response.status_code, response.json()["code"]) == (404, "request.not_found")
            else:
                assert (response.status_code, response.json()) == (200, {"status": "ok"})
            assert worker_admin.execute(WRITE_COUNTS_SQL).fetchone() == before_count


def test_cross_tenant_tag_uuid_in_scratch_never_resolves_on_get_scratch(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    """STY-221 S6 / STY-183 D8: a foreign tenant's tag UUID in a scratch never resolves its name."""
    item_id = str(uuid.uuid7())
    removed_id = str(uuid.uuid7())
    new_item_id = str(uuid.uuid7())
    scratch_path = (
        f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_SCRATCH_ID}/scratch"
    )
    tag_b = str(authz_data.tag_b_id)
    # Multi-tenant member (Admin in Tenant A, Viewer in Tenant B) places Tenant B's tag UUID
    # in every payload tag slot on Tenant A's scratch.
    _set_principal(authz_app, authz_data.multi_ab)
    with TestClient(authz_app) as client:
        put_res = client.put(
            scratch_path,
            headers=_headers_for("PUT", authz_data.multi_ab),
            json={
                "baseRevision": 1,
                "expectedVersion": None,
                "items": [
                    {
                        "itemId": item_id,
                        "fields": {"tagIds": {"base": [tag_b], "value": [tag_b]}},
                    }
                ],
                "newItems": [
                    {
                        "id": new_item_id,
                        "title": "Cross-tenant tag probe",
                        "placement": "now",
                        "tagIds": [tag_b],
                    }
                ],
                "removals": [
                    {
                        "itemId": removed_id,
                        "baseline": {
                            "placement": "now",
                            "title": {"en": "Gone"},
                            "tagIds": [tag_b],
                        },
                    }
                ],
            },
        )
        assert put_res.status_code == 200, put_res.text

        get_res = client.get(scratch_path)

    assert get_res.status_code == 200, get_res.text
    assert get_res.json()["scratch"]["tags"] == []
    assert "Secret Tenant B Tag" not in get_res.text


def test_roadmaps_list_isolates_scratch_presence_across_callers_and_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    """STY-183 S5/S6: caller scratch presence never leaks across people, roles or tenants."""
    with harness.admin_session(worker_database) as session:
        roadmap_b_id = seeding.roadmap(session, authz_data.tenant_b_id, "roadmap-b").id
        session.add_all(
            [
                _empty_scratch(
                    authz_data.tenant_a_id,
                    ROADMAP_A_SCRATCH_ID,
                    authz_data.multi_ab,
                    uuid.uuid7(),
                ),
                # Orphaned scratches for Viewers (Tenant A Viewer and multi_ab as Tenant B Viewer).
                _empty_scratch(
                    authz_data.tenant_a_id, ROADMAP_A_ID, authz_data.viewer_a, uuid.uuid7()
                ),
                _empty_scratch(
                    authz_data.tenant_b_id, roadmap_b_id, authz_data.admin_b, uuid.uuid7()
                ),
                _empty_scratch(
                    authz_data.tenant_b_id, roadmap_b_id, authz_data.multi_ab, uuid.uuid7()
                ),
            ]
        )
        session.commit()

    def presence(person_id: uuid.UUID, slug: str) -> dict[str, bool]:
        _set_principal(authz_app, person_id)
        response = client.get(f"/api/v1/tenants/{slug}/roadmaps")
        assert response.status_code == 200, response.text
        return {r["id"]: r["hasScratch"] for r in response.json()["roadmaps"]}

    with TestClient(authz_app) as client:
        # Tenant A: Admin and Lead each see only their own two seeded scratches; multi_ab sees
        # only its own on ROADMAP_A_SCRATCH_ID; Viewer and demoted Viewer see none.
        expected_a = {
            str(ROADMAP_A_ID): True,
            str(ROADMAP_A_PUBLISHING_ID): True,
            str(ROADMAP_A_SCRATCH_ID): False,
            str(UNASSIGNED_A_ID): False,
        }
        assert presence(authz_data.admin_a, authz_data.tenant_a_slug) == expected_a
        assert presence(authz_data.lead_a, authz_data.tenant_a_slug) == expected_a
        assert presence(authz_data.multi_ab, authz_data.tenant_a_slug) == {
            str(ROADMAP_A_ID): False,
            str(ROADMAP_A_PUBLISHING_ID): False,
            str(ROADMAP_A_SCRATCH_ID): True,
            str(UNASSIGNED_A_ID): False,
        }
        all_false_a = dict.fromkeys(expected_a, False)
        assert presence(authz_data.viewer_a, authz_data.tenant_a_slug) == all_false_a
        assert presence(authz_data.demoted_a, authz_data.tenant_a_slug) == all_false_a

        # Tenant B: admin_b sees own scratch; multi_ab (Viewer in Tenant B) sees False despite
        # holding an orphaned row in Tenant B and Admin rights in Tenant A.
        assert presence(authz_data.admin_b, authz_data.tenant_b_slug) == {str(roadmap_b_id): True}
        assert presence(authz_data.multi_ab, authz_data.tenant_b_slug) == {str(roadmap_b_id): False}


def test_roadmap_draft_and_publication_status_is_isolated_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    """STY-222 S4: snapshot and publication status stays isolated per tenant."""
    with harness.admin_session(worker_database) as session:
        # Tenant A: ROADMAP_A_ID unpublished; ROADMAP_A_PUBLISHING_ID published at latest;
        # ROADMAP_A_SCRATCH_ID published then saved (draft ahead -> hasUnpublishedChanges: True).
        seeding.publish(session, authz_data.tenant_a_id, ROADMAP_A_PUBLISHING_ID, "authz-pub")
        seeding.publish(session, authz_data.tenant_a_id, ROADMAP_A_SCRATCH_ID, "authz-pub-draft")
        seeding.save(session, authz_data.tenant_a_id, ROADMAP_A_SCRATCH_ID, "authz-save-draft")
        # Tenant B: its own published roadmap whose snapshot/publication must never leak to A.
        roadmap_b_id = seeding.roadmap(
            session, authz_data.tenant_b_id, "roadmap-b-status", published=True
        ).id
        session.commit()

    def status_of(person_id: uuid.UUID, slug: str) -> dict[str, tuple[bool, bool, str]]:
        _set_principal(authz_app, person_id)
        response = client.get(f"/api/v1/tenants/{slug}/roadmaps")
        assert response.status_code == 200, response.text
        return {
            r["id"]: (
                r["publication"] is not None,
                r["hasUnpublishedChanges"],
                r["latestSnapshot"]["id"],
            )
            for r in response.json()["roadmaps"]
        }

    with TestClient(authz_app) as client:
        tenant_a_view = status_of(authz_data.admin_a, authz_data.tenant_a_slug)
        assert {
            rid: (is_pub, has_unpub) for rid, (is_pub, has_unpub, _) in tenant_a_view.items()
        } == {
            str(ROADMAP_A_ID): (False, False),
            str(ROADMAP_A_PUBLISHING_ID): (True, False),
            str(ROADMAP_A_SCRATCH_ID): (True, True),
            str(UNASSIGNED_A_ID): (False, False),
        }
        assert status_of(authz_data.multi_ab, authz_data.tenant_a_slug) == tenant_a_view

        # Tenant B sees only Tenant B's status, with distinct snapshot IDs from Tenant A.
        tenant_b_view = status_of(authz_data.admin_b, authz_data.tenant_b_slug)
        assert {
            rid: (is_pub, has_unpub) for rid, (is_pub, has_unpub, _) in tenant_b_view.items()
        } == {str(roadmap_b_id): (True, False)}
        assert status_of(authz_data.multi_ab, authz_data.tenant_b_slug) == tenant_b_view
        assert {snap for _, _, snap in tenant_a_view.values()}.isdisjoint(
            {snap for _, _, snap in tenant_b_view.values()}
        )


def test_roadmap_snapshots_are_isolated_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    """STY-223 S4 & STY-184 S4: snapshot list and single-snapshot reads stay tenant-isolated."""
    with harness.admin_session(worker_database) as session:
        seeding.publish(session, authz_data.tenant_a_id, ROADMAP_A_ID, "authz-snap-pub-a")
        roadmap_b_id = seeding.roadmap(
            session, authz_data.tenant_b_id, "roadmap-b-snaps", published=True
        ).id
        snapshot_b_id = seeding.snapshot_at(session, roadmap_b_id, 1)
        session.commit()

    with TestClient(authz_app) as client:
        for caller in (authz_data.admin_a, authz_data.multi_ab):
            _set_principal(authz_app, caller)
            for query in ("", "?publishedOnly=true"):
                cross = client.get(
                    f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{roadmap_b_id}/snapshots{query}"
                )
                assert (cross.status_code, cross.json()["code"]) == (404, "request.not_found")
            for forbidden_path in (
                f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{roadmap_b_id}/snapshots/{snapshot_b_id}",
                f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/snapshots/{snapshot_b_id}",
            ):
                cross_detail = client.get(forbidden_path)
                assert (cross_detail.status_code, cross_detail.json()["code"]) == (
                    404,
                    "request.not_found",
                )
            # STY-185 S2/S4: publishing a foreign tenant's snapshot on Tenant A's roadmap -> 404.
            cross_publish = client.post(
                f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/publish",
                headers=_headers_for("POST", caller) | {"Idempotency-Key": str(uuid.uuid4())},
                json={
                    "snapshotId": str(snapshot_b_id),
                    "expectedPublishedSnapshotId": str(authz_data.snapshot_a_id),
                },
            )
            assert (cross_publish.status_code, cross_publish.json()["code"]) == (
                404,
                "request.not_found",
            )

        _set_principal(authz_app, authz_data.admin_a)
        snaps_a = {
            s["id"]
            for s in client.get(
                f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/snapshots"
            ).json()["snapshots"]
        }
        detail_a = client.get(
            f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}/snapshots/{authz_data.snapshot_a_id}"
        )
        assert detail_a.status_code == 200
        assert detail_a.json()["id"] == str(authz_data.snapshot_a_id)

        _set_principal(authz_app, authz_data.admin_b)
        snaps_b = {
            s["id"]
            for s in client.get(
                f"/api/v1/tenants/{authz_data.tenant_b_slug}/roadmaps/{roadmap_b_id}/snapshots"
            ).json()["snapshots"]
        }
        detail_b = client.get(
            f"/api/v1/tenants/{authz_data.tenant_b_slug}/roadmaps/{roadmap_b_id}/snapshots/{snapshot_b_id}"
        )
        assert detail_b.status_code == 200
        assert detail_b.json()["id"] == str(snapshot_b_id)
        assert snaps_a
        assert snaps_b
        assert snaps_a.isdisjoint(snaps_b)


def test_an_item_s_history_is_isolated_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    """STY-281 S4: a member of one tenant names another's roadmap and item under their own."""
    with harness.admin_session(worker_database) as session:
        roadmap_b_id = seeding.roadmap(session, authz_data.tenant_b_id, "roadmap-b-history").id
        with seeding.roadmap_change_set(
            session, authz_data.tenant_b_id, roadmap_b_id, "item-b", kind="save"
        ):
            item_b_id = seeding.roadmap_item(
                session, authz_data.tenant_b_id, roadmap_b_id, "now", 1
            ).id
        session.commit()

    def status(roadmap_id: uuid.UUID, item_id: uuid.UUID) -> int:
        return client.get(
            f"/api/v1/tenants/{authz_data.tenant_b_slug}"
            f"/roadmaps/{roadmap_id}/items/{item_id}/history"
        ).status_code

    with TestClient(authz_app) as client:
        for caller in (authz_data.admin_b, authz_data.multi_ab):
            _set_principal(authz_app, caller)
            assert status(roadmap_b_id, item_b_id) == 200
            assert status(UNASSIGNED_A_ID, authz_data.item_a_id) == 404
            assert status(roadmap_b_id, authz_data.item_a_id) == 404


def test_a_product_details_history_is_isolated_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    """STY-288 S4: a member of one tenant names another's roadmap under their own."""
    with harness.admin_session(worker_database) as session:
        roadmap_b_id = seeding.roadmap(session, authz_data.tenant_b_id, "roadmap-b-history").id
        session.commit()

    with TestClient(authz_app) as client:
        for caller in (authz_data.admin_b, authz_data.multi_ab):
            _set_principal(authz_app, caller)
            for roadmap_id, status in ((roadmap_b_id, 200), (UNASSIGNED_A_ID, 404)):
                response = client.get(
                    f"/api/v1/tenants/{authz_data.tenant_b_slug}"
                    f"/roadmaps/{roadmap_id}/product-details/history"
                )
                assert response.status_code == status


# ---------------------------------------------------------------------------
# S4: standing read-only GET guarantee (D4, D15)
# ---------------------------------------------------------------------------


class _WriteTracker:
    """Detects every DB write during a GET: DML, writable CTEs and definer/trigger writes.

    Pairs SQL statement classification (catching zero-row DML attempts) with PostgreSQL's
    `pg_current_xact_id_if_assigned()` and `pg_stat_xact_user_tables` tuple-write counters
    checked on a separate DBAPI cursor after each statement (catching any write hidden
    inside a `SECURITY DEFINER` routine, trigger or CTE, even if another statement in the
    same transaction already acquired a transaction ID).
    """

    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self.bookkeeping: list[str] = []
        self.domain_writes: list[str] = []
        self._tx_xid: int | None = None
        self._tx_tuple_writes: int = 0

    def clear(self) -> None:
        self.bookkeeping.clear()
        self.domain_writes.clear()
        self._tx_xid = None
        self._tx_tuple_writes = 0

    def _on_begin(self, _conn: Connection) -> None:
        self._tx_xid = None
        self._tx_tuple_writes = 0

    def _on_end(self, _conn: Connection) -> None:
        self._tx_xid = None
        self._tx_tuple_writes = 0

    def _on_after_execute(
        self,
        conn: Connection,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,  # noqa: FBT001 - SQLAlchemy event hook signature
    ) -> None:
        xid_assigned_now = False
        tuple_wrote_now = False
        raw_conn = conn.connection.dbapi_connection
        assert raw_conn is not None
        probe = raw_conn.cursor()
        try:
            probe.execute(
                "SELECT pg_current_xact_id_if_assigned(),"
                " COALESCE((SELECT SUM(n_tup_ins + n_tup_upd + n_tup_del)"
                " FROM pg_stat_xact_user_tables), 0)"
            )
            row = probe.fetchone()
            xid = row[0] if row is not None else None
            tuple_writes = int(row[1]) if row is not None else 0
        finally:
            probe.close()
        # PostgreSQL 18 `pg_stat_xact_user_tables` can still report the previous transaction's
        # tuple count on a pooled connection before a new XID is assigned; gate diffs on `xid`.
        if xid is not None:
            if self._tx_xid is None:
                self._tx_xid = xid
                xid_assigned_now = True
                self._tx_tuple_writes = tuple_writes
            elif tuple_writes > self._tx_tuple_writes:
                self._tx_tuple_writes = tuple_writes
                tuple_wrote_now = True

        if any(pattern.search(statement) for pattern in SESSION_BOOKKEEPING_PATTERNS):
            self.bookkeeping.append(statement)
        elif xid_assigned_now or tuple_wrote_now or WRITE_SQL_PATTERN.search(statement):
            self.domain_writes.append(statement)

    def __enter__(self) -> Self:
        event.listen(self._engine, "begin", self._on_begin)
        event.listen(self._engine, "commit", self._on_end)
        event.listen(self._engine, "rollback", self._on_end)
        event.listen(self._engine, "after_cursor_execute", self._on_after_execute)
        return self

    def __exit__(self, *_exc: object) -> None:
        event.remove(self._engine, "after_cursor_execute", self._on_after_execute)
        event.remove(self._engine, "rollback", self._on_end)
        event.remove(self._engine, "commit", self._on_end)
        event.remove(self._engine, "begin", self._on_begin)


def test_every_non_exempt_get_route_makes_no_domain_write_and_cross_site_writes_nothing(
    authz_app: FastAPI, public_authz_app: FastAPI, served: Served, authz_data: AuthzFixture
) -> None:
    get_routes = [
        (template, app, policy)
        for (method, template), (app, policy) in sorted(served.items())
        if method == "GET" and template not in READ_ONLY_GET_EXEMPTIONS
    ]
    assert get_routes
    missing = {("GET", template) for template, _, _ in get_routes} - set(CALL_SPECS)
    assert not missing, f"GET routes missing from CALL_SPECS: {sorted(missing)}"

    for serving in (authz_app, public_authz_app):
        with _WriteTracker(serving.state.engine) as tracker, TestClient(serving) as client:
            for template, app, policy in get_routes:
                if app is not serving:
                    continue
                _set_principal(authz_app, _authorised_person_for(policy, authz_data))
                path = CALL_SPECS[("GET", template)].path_for(authz_data)

                for site_header in ("same-origin", None, "same-site", "cross-site"):
                    tracker.clear()
                    headers = {"Sec-Fetch-Site": site_header} if site_header is not None else {}
                    response = client.get(path, headers=headers)
                    assert response.status_code == 200, f"{template} ({site_header})"
                    assert tracker.domain_writes == [], (
                        f"GET {template} executed writes: {tracker.domain_writes}"
                    )
                    if site_header in {"same-site", "cross-site"}:
                        assert tracker.bookkeeping == [], (
                            f"{site_header} GET {template} wrote session bookkeeping: "
                            f"{tracker.bookkeeping}"
                        )


def test_a_real_session_s_get_writes_only_its_same_origin_bookkeeping(
    authz_app: FastAPI,
    worker_database: str,
    engine: Engine,
    authz_data: AuthzFixture,
) -> None:
    """The sweep above overrides the principal; here the session authenticator runs.

    What the sliding writes, and the throttle, are `test_auth.py`'s.
    """
    now = datetime.now(UTC)
    with harness.admin_session(worker_database) as admin_sess:
        create_session(
            admin_sess,
            SessionInput(
                person_id=authz_data.admin_a,
                identity_id=authz_data.identity_by_person[authz_data.admin_a],
                raw_token="tracker-session-token",  # noqa: S106 - test fixture
                signed_in_at=now - timedelta(minutes=10),
                last_activity_at=now - timedelta(minutes=5),
                idle_expires_at=now + timedelta(minutes=55),
                absolute_expires_at=now + timedelta(hours=9),
            ),
        )
        admin_sess.commit()

    # Same-origin last: once it slides the session, the throttle would hide a touch.
    with _WriteTracker(engine) as tracker, TestClient(authz_app) as client:
        for site_header, touches in (("same-site", 0), ("cross-site", 0), ("same-origin", 1)):
            tracker.clear()
            res = client.get(
                "/api/v1/me",
                headers={
                    "Cookie": "__Host-session=tracker-session-token",
                    "Sec-Fetch-Site": site_header,
                },
            )
            assert res.status_code == 200
            assert (tracker.domain_writes, len(tracker.bookkeeping)) == ([], touches), site_header


def _write_definer_select(tenant: CurrentTenant) -> None:
    with tenant.open_session() as session:
        repo = AccessChangeSetRepository(session, tenant.tenant_id)
        opened = repo.open(
            idempotency_key="bad-get-definer",
            request_hash=hashlib.sha256(b"bad-get-definer").digest(),
        )
        repo.sign_off(opened.change_set_id)
        session.commit()


def test_read_only_get_detector_catches_a_write_hidden_in_a_definer_select(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    """The tracker's planted breach, so the sweep above cannot pass by seeing nothing.

    A `SELECT` of a `SECURITY DEFINER` routine that writes: no statement's text names the
    write, so only the transaction-ID and tuple-count probe sees it.
    """
    rogue = APIRouter(route_class=PolicyAPIRoute)

    @rogue.get("/probe/bad-get", dependencies=[tenant_member()])
    def bad_get(tenant: CurrentTenant) -> dict[str, str]:
        _write_definer_select(tenant)
        return {"status": "ok"}

    authz_app.include_router(rogue, prefix="/api/v1/tenants/{tenantSlug}")

    with _WriteTracker(authz_app.state.engine) as tracker, TestClient(authz_app) as client:
        _set_principal(authz_app, authz_data.admin_a)
        res = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/bad-get")
        assert res.status_code == 200
        assert any("sign_off_access_change_set" in stmt for stmt in tracker.domain_writes), (
            f"Expected the definer routine's call in detected writes: {tracker.domain_writes}"
        )
