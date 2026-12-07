"""S2 (DB), S3, S4 (read-only GET), S5: tenant dependency, matrix and cross-tenant sweep.

Runs against real PostgreSQL 18 as `roadmaps_app` on the shared single-connection pool
fixture (`pool_size=1, max_overflow=0`) so pooled transactions meet any leaked session
state. Uses a minimal test-only probe router beside `create_app(...)` alongside the
contract routes to cover every policy kind and a tenant write before `EPC-025` adds
tenant routes (D1, D4, D11, D12, D15).
"""

import dataclasses
import hashlib
import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Self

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
    CurrentPrincipal,
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    PolicyKind,
    RoutePolicy,
    ShippedRoleKey,
    get_current_principal,
    public,
    signed_in,
    tenant_member,
    tenant_permission,
)
from roadmaps_api.models import RoadmapScratch, RolePermission
from roadmaps_api.repositories.change_set import AccessChangeSetRepository
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.wire import ApiRequestModel
from tests import harness, seeding
from tests.harness import PROBE_TABLE
from tests.seeding import SEED_TIME
from tests.support import (
    SAME_ORIGIN_HEADERS,
    Lines,
    make_principal,
    make_settings,
)
from tools.seed.factories import (
    SessionInput,
    create_session,
)

SESSION_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000aa")
# Tenant A's one family, which the matrix changes (STY-132).
FAMILY_A_ID: Final = uuid.UUID("01950000-0000-7000-8000-0000000000fa")
FAMILY_A_COLOUR: Final = "#12a3c9"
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

# Shared probe-table SQL, raw since the harness's probe table has no model (PROBE_TABLE is a
# test harness constant, never user input).
PROBE_INSERT: Final = text(
    f"INSERT INTO {PROBE_TABLE} (tenant_id) VALUES (:tenant_id)"  # noqa: S608 - harness constant
)
PROBE_SELECT: Final = text(f"SELECT tenant_id FROM {PROBE_TABLE}")  # noqa: S608 - harness constant
# The rows a tenant write leaves, counted raw in one read since the probe table, counted
# beside the change sets, roadmaps, families, tags, publications, scratches and items, has
# no model.
WRITE_COUNTS_SQL: Final = (
    f"SELECT (SELECT count(*) FROM {PROBE_TABLE}),"  # noqa: S608 - harness constant
    " (SELECT count(*) FROM public.change_sets), (SELECT count(*) FROM public.roadmaps),"
    " (SELECT count(*) FROM public.families),"
    " (SELECT max(updated_at) FROM public.families),"
    " (SELECT count(*) FROM public.tags),"
    " (SELECT count(*) FROM public.publications),"
    " (SELECT count(*) FROM public.publications WHERE ended_at IS NULL),"
    " (SELECT count(*) FROM public.roadmap_scratches),"
    " (SELECT max(updated_at) FROM public.roadmap_scratches),"
    " (SELECT count(*) FROM public.roadmap_items)"
).encode()
PROBE_CTE_INSERT: Final = text(
    f"WITH inserted AS (INSERT INTO {PROBE_TABLE} (tenant_id)"  # noqa: S608 - harness constant
    " VALUES (:tenant_id) RETURNING tenant_id)"
    " SELECT tenant_id FROM inserted"
)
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


class ProbeWriteBody(ApiRequestModel):
    label: str


@dataclass(frozen=True)
class AuthzFixture:
    tenant_a_id: uuid.UUID
    tenant_a_slug: str
    tenant_b_id: uuid.UUID
    tenant_b_slug: str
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
        with seeding.access_change_set(session, tenant_b_id, "roles-b"):
            roles_b = {
                k: role.id for k, role in seeding.shipped_roles(session, tenant_b_id).items()
            }

        people = [
            seeding.person(session, name)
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
            ):
                seeding.membership(
                    session, tenant_a_id, person_id, roles_a[role_key], ended_at=ended
                )

        with seeding.access_change_set(session, tenant_b_id, "members-b"):
            for person_id, role_key in (
                (admin_b, ShippedRoleKey.ADMIN),
                (multi_ab, ShippedRoleKey.VIEWER),
            ):
                seeding.membership(session, tenant_b_id, person_id, roles_b[role_key])

        with seeding.lists_change_set(session, tenant_a_id, "lists-a"):
            seeding.family(session, tenant_a_id, "Family A", family_id=FAMILY_A_ID)
        seeding.roadmap(session, tenant_a_id, "roadmap-a", roadmap_id=ROADMAP_A_ID)
        seeding.roadmap(
            session, tenant_a_id, "roadmap-a-publishing", roadmap_id=ROADMAP_A_PUBLISHING_ID
        )
        # So the Product Lead, whose role publishes, may publish these (STY-141, STY-148).
        with seeding.access_change_set(session, tenant_a_id, "assignments-a"):
            for roadmap_id in (ROADMAP_A_ID, ROADMAP_A_PUBLISHING_ID):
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


def _add_probe_router(app: FastAPI) -> None:
    """Minimal test-only probe router exercising every policy kind and a tenant write (D15)."""
    probe = APIRouter(prefix="/api/v1", route_class=PolicyAPIRoute)

    @probe.get("/probe/public", dependencies=[public()])
    def probe_public() -> dict[str, str]:
        return {"scope": "public"}

    @probe.get("/probe/signed-in", dependencies=[signed_in()])
    def probe_signed_in_get(principal: CurrentPrincipal) -> dict[str, str]:
        return {"personId": str(principal.person_id)}

    @probe.post("/probe/signed-in", dependencies=[signed_in()])
    def probe_signed_in_post(principal: CurrentPrincipal) -> dict[str, str]:
        return {"personId": str(principal.person_id)}

    tenant_probe = APIRouter(route_class=PolicyAPIRoute)

    @tenant_probe.get("/probe/member", dependencies=[tenant_member()])
    def probe_tenant_member(tenant: CurrentTenant) -> dict[str, Any]:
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

    @tenant_probe.get(
        "/probe/tags",
        dependencies=[tenant_permission(Permission.TAGS_EDIT)],
    )
    def probe_tags(tenant: CurrentTenant) -> dict[str, str]:
        return {"tenantId": str(tenant.tenant_id)}

    @tenant_probe.get(
        "/probe/lead-only",
        dependencies=[tenant_permission(Permission.ROADMAPS_EDIT)],
    )
    def probe_lead_only(tenant: CurrentTenant) -> dict[str, str]:
        return {"tenantId": str(tenant.tenant_id)}

    @tenant_probe.post(
        "/probe/write",
        dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)],
    )
    def probe_write(body: ProbeWriteBody, tenant: CurrentTenant) -> dict[str, str]:
        with tenant.open_session() as session:
            session.execute(PROBE_INSERT, {"tenant_id": tenant.tenant_id})
            session.commit()
        return {"tenantId": str(tenant.tenant_id), "label": body.label}

    probe.include_router(tenant_probe, prefix="/tenants/{tenantSlug}")
    app.include_router(probe)


@pytest.fixture
def authz_app(
    database_url: str,
    engine: Engine,
    sessions: sessionmaker[Session],
    mock_oidc_base_url: str,
) -> FastAPI:
    """The real app (plus D15 probe router) wired to the shared single-connection pool."""
    settings = make_settings(database_url, local_mock_oidc_url=mock_oidc_base_url)
    app = create_app(settings)
    app.state.engine.dispose()
    app.state.engine = engine
    app.state.sessions = sessions
    _add_probe_router(app)
    return app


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

    `new_request` gives a write that must differ on each call its body and headers, such
    as a new roadmap's id and idempotency key. `edits_roadmap` marks a member's route whose
    service also asks for the right to edit its roadmap (ADR-019), which a Viewer lacks.
    """

    policy: RoutePolicy
    path_for: Callable[[str], str]
    json_body: dict[str, Any] | None = None
    success_status: int = 200
    needs_live_session: bool = False
    new_request: Callable[[], tuple[dict[str, Any] | None, dict[str, str]]] | None = None
    edits_roadmap: bool = False

    def request(self) -> tuple[dict[str, Any] | None, dict[str, str]]:
        """The body and extra headers of one call."""
        if self.new_request is None:
            return self.json_body, {}
        return self.new_request()


def _new_roadmap() -> tuple[dict[str, Any], dict[str, str]]:
    roadmap_id = uuid.uuid7()
    body = {
        "id": str(roadmap_id),
        "shortName": f"Matrix {roadmap_id.hex}",
        "title": {"en": "Matrix roadmap"},
    }
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_family() -> tuple[dict[str, Any], dict[str, str]]:
    family_id = uuid.uuid7()
    body = {"id": str(family_id), "name": {"en": f"Matrix {family_id.hex}"}, "colour": "#00a3e0"}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_tag() -> tuple[dict[str, Any], dict[str, str]]:
    tag_id = uuid.uuid7()
    body = {"id": str(tag_id), "name": {"en": f"Matrix {tag_id.hex}"}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


def _new_key() -> tuple[dict[str, Any] | None, dict[str, str]]:
    """No body, and a new idempotency key: a bodyless write admitted twice answers 200 again."""
    return None, {"Idempotency-Key": str(uuid.uuid4())}


def _save_scratch() -> tuple[dict[str, Any], dict[str, str]]:
    """The seeded scratch's version, and a new idempotency key."""
    return {"scratchVersion": str(SCRATCH_A_VERSION)}, {"Idempotency-Key": str(uuid.uuid4())}


def _save_and_publish_scratch() -> tuple[dict[str, Any], dict[str, str]]:
    """The second roadmap's seeded scratch's version, and a new idempotency key."""
    return {"scratchVersion": str(SCRATCH_A_PUBLISHING_VERSION)}, {
        "Idempotency-Key": str(uuid.uuid4())
    }


def _family_change() -> tuple[dict[str, Any], dict[str, str]]:
    # From the seeded colour to one fixed value, so a second admitted change is one
    # already made, answering 200 again.
    body = {"colour": {"base": FAMILY_A_COLOUR, "value": "#000000"}}
    return body, {"Idempotency-Key": str(uuid.uuid4())}


CALL_SPECS: Final[dict[tuple[str, str], CallSpec]] = {
    ("GET", "/health"): CallSpec(RoutePolicy(PolicyKind.PUBLIC), lambda _slug: "/health"),
    ("GET", "/ready"): CallSpec(RoutePolicy(PolicyKind.PUBLIC), lambda _slug: "/ready"),
    ("GET", "/api/v1/auth/providers"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC), lambda _slug: "/api/v1/auth/providers"
    ),
    ("POST", "/api/v1/auth/sign-in"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda _slug: "/api/v1/auth/sign-in",
        json_body={"provider": "local_mock"},
    ),
    ("GET", "/api/v1/auth/callback/{provider}"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC),
        lambda _slug: "/api/v1/auth/callback/local_mock",
        success_status=302,
    ),
    ("GET", "/api/v1/me"): CallSpec(RoutePolicy(PolicyKind.SIGNED_IN), lambda _slug: "/api/v1/me"),
    ("POST", "/api/v1/auth/extend"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _slug: "/api/v1/auth/extend",
        needs_live_session=True,
    ),
    ("POST", "/api/v1/auth/sign-out"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _slug: "/api/v1/auth/sign-out",
        needs_live_session=True,
    ),
    ("POST", "/api/v1/auth/sign-out-all"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN),
        lambda _slug: "/api/v1/auth/sign-out-all",
        needs_live_session=True,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/families"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/families",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/families"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda slug: f"/api/v1/tenants/{slug}/families",
        success_status=201,
        new_request=_new_family,
    ),
    ("PATCH", "/api/v1/tenants/{tenantSlug}/families/{familyId}"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.LISTS_EDIT),
        lambda slug: f"/api/v1/tenants/{slug}/families/{FAMILY_A_ID}",
        new_request=_family_change,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/tags"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.TAGS_EDIT),
        lambda slug: f"/api/v1/tenants/{slug}/tags",
        success_status=201,
        new_request=_new_tag,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/categories"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/categories",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/organisations"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/organisations",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_CREATE),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps",
        success_status=201,
        new_request=_new_roadmap,
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_ID}/items",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_ID}/publish",
        new_request=_new_key,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/unpublish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_ID}/unpublish",
        new_request=_new_key,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_ID}/save",
        new_request=_save_scratch,
        edits_roadmap=True,
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save-and-publish"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_PUBLISH),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_PUBLISHING_ID}/save-and-publish",
        new_request=_save_and_publish_scratch,
        edits_roadmap=True,
    ),
    ("PUT", "/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/roadmaps/{ROADMAP_A_ID}/scratch",
        json_body={"baseRevision": 1},
        edits_roadmap=True,
    ),
    ("GET", "/api/v1/probe/public"): CallSpec(
        RoutePolicy(PolicyKind.PUBLIC), lambda _slug: "/api/v1/probe/public"
    ),
    ("GET", "/api/v1/probe/signed-in"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN), lambda _slug: "/api/v1/probe/signed-in"
    ),
    ("POST", "/api/v1/probe/signed-in"): CallSpec(
        RoutePolicy(PolicyKind.SIGNED_IN), lambda _slug: "/api/v1/probe/signed-in"
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/probe/member"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_MEMBER),
        lambda slug: f"/api/v1/tenants/{slug}/probe/member",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/probe/tags"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.TAGS_EDIT),
        lambda slug: f"/api/v1/tenants/{slug}/probe/tags",
    ),
    ("GET", "/api/v1/tenants/{tenantSlug}/probe/lead-only"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.ROADMAPS_EDIT),
        lambda slug: f"/api/v1/tenants/{slug}/probe/lead-only",
    ),
    ("POST", "/api/v1/tenants/{tenantSlug}/probe/write"): CallSpec(
        RoutePolicy(PolicyKind.TENANT_PERMISSION, Permission.MEMBERS_MANAGE),
        lambda slug: f"/api/v1/tenants/{slug}/probe/write",
        json_body={"label": "probe"},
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
    spec: CallSpec, *, role_key: ShippedRoleKey | None, signed_in_caller: bool
) -> int:
    policy = spec.policy
    if policy.kind is PolicyKind.PUBLIC:
        return spec.success_status
    if not signed_in_caller:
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
    # A route that edits a roadmap needs either right to edit it, as Tenant A's Product
    # Lead is assigned to the roadmap every such route names.
    may_edit = not spec.edits_roadmap or bool(held & ROADMAP_EDIT_RIGHTS)
    return spec.success_status if permitted and may_edit else 403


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


def test_tenant_dependency_scopes_session_and_isolates_roles_across_tenants(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    with TestClient(authz_app) as client:
        # Active Admin of Tenant A receives scoped TenantContext and RLS settings.
        _set_principal(authz_app, authz_data.admin_a)
        res = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/member")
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
        assert (
            client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/tags").status_code == 200
        )
        b_tags = client.get(f"/api/v1/tenants/{authz_data.tenant_b_slug}/probe/tags")
        assert (b_tags.status_code, b_tags.json()["code"]) == (403, "authz.forbidden")

        # Unknown and malformed slugs (including NUL bytes) return uniform 404, never 500.
        unknown = client.get("/api/v1/tenants/no-such-tenant/probe/member")
        assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")
        for bad_slug in ("%00", "Tenant-A", "a", "a" * 64):
            malformed = client.get(f"/api/v1/tenants/{bad_slug}/probe/member")
            assert (malformed.status_code, malformed.json()) == (404, unknown.json()), bad_slug

        _set_principal(authz_app, authz_data.admin_b)
        non_member = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/member")
        assert non_member.json() == unknown.json()

        _set_principal(authz_app, authz_data.ended_a)
        ended = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/member")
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
    url = f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/write"
    bad_body = {"unexpectedField": 1}

    with TestClient(authz_app) as client:
        # Non-member with invalid body -> 404 before 422.
        _set_principal(authz_app, authz_data.admin_b)
        res = client.post(url, headers=_headers_for("POST", authz_data.admin_b), json=bad_body)
        assert (res.status_code, res.json()["code"]) == (404, "request.not_found")

        # Member lacking permission with invalid body -> 403 before 422.
        _set_principal(authz_app, authz_data.viewer_a)
        res = client.post(url, headers=_headers_for("POST", authz_data.viewer_a), json=bad_body)
        assert (res.status_code, res.json()["code"]) == (403, "authz.forbidden")

        # Authorised Admin wiring check: invalid body reaches 422, valid body succeeds.
        _set_principal(authz_app, authz_data.admin_a)
        res = client.post(url, headers=_headers_for("POST", authz_data.admin_a), json=bad_body)
        assert (res.status_code, res.json()["code"]) == (422, "request.invalid")
        res = client.post(
            url, headers=_headers_for("POST", authz_data.admin_a), json={"label": "ok"}
        )
        assert res.status_code == 200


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

    with TestClient(authz_app) as client:
        _set_principal(authz_app, authz_data.viewer_a)
        # Fails closed on BOTH tenant_member and tenant_permission routes (D11).
        member_res = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/member")
        perm_res = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/tags")
        assert (member_res.status_code, member_res.json()["code"]) == (403, "authz.forbidden")
        assert (perm_res.status_code, perm_res.json()["code"]) == (403, "authz.forbidden")
        assert unknown_permission not in member_res.text
        assert unknown_permission not in perm_res.text

        # Other roles in the same tenant and other tenants are unaffected.
        _set_principal(authz_app, authz_data.lead_a)
        assert (
            client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/tags").status_code == 200
        )
        _set_principal(authz_app, authz_data.admin_b)
        assert (
            client.get(f"/api/v1/tenants/{authz_data.tenant_b_slug}/probe/member").status_code
            == 200
        )

    all_lines = lines.read()
    assert unknown_permission not in str(all_lines)
    unknown_events = [
        line for line in all_lines if line.get("message") == "authz.unknown_permission"
    ]
    assert len(unknown_events) == 2
    for event_line in unknown_events:
        assert event_line["level"] == "error"
        assert event_line["tenant_id"] == str(authz_data.tenant_a_id)
        assert event_line["role_id"] == str(authz_data.roles_a[ShippedRoleKey.VIEWER])
        assert event_line["code"] == "authz.forbidden"


# ---------------------------------------------------------------------------
# S5: generated role-by-route matrix, non-GET same-origin sweep & cross-tenant sweep
# ---------------------------------------------------------------------------


def test_call_specs_registry_is_fail_closed_for_unregistered_routes(authz_app: FastAPI) -> None:
    discovered = _discover_policy_routes(authz_app)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)

    # Weakening a route's policy without updating CALL_SPECS fails the check immediately.
    weakened = dict(discovered)
    weakened[("POST", "/api/v1/tenants/{tenantSlug}/probe/write")] = RoutePolicy(
        PolicyKind.TENANT_MEMBER
    )
    with pytest.raises(AssertionError, match="policy drift"):
        _assert_call_specs_cover_all_routes(weakened, CALL_SPECS)

    # Adding an uncatalogued route fails the completeness check immediately.
    @authz_app.get("/api/v1/probe/uncatalogued", dependencies=[signed_in()])
    def uncatalogued() -> dict[str, str]:
        return {"status": "ok"}

    with pytest.raises(AssertionError, match="uncatalogued"):
        _assert_call_specs_cover_all_routes(_discover_policy_routes(authz_app), CALL_SPECS)


def test_generated_role_by_route_matrix_exercises_every_route_and_principal(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_database: str
) -> None:
    discovered = _discover_policy_routes(authz_app)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)

    principals: list[tuple[str, uuid.UUID | None, ShippedRoleKey | None]] = [
        ("admin", authz_data.admin_a, ShippedRoleKey.ADMIN),
        ("product_lead", authz_data.lead_a, ShippedRoleKey.PRODUCT_LEAD),
        ("viewer", authz_data.viewer_a, ShippedRoleKey.VIEWER),
        ("ended_member", authz_data.ended_a, None),
        ("demoted_viewer", authz_data.demoted_a, ShippedRoleKey.VIEWER),
        ("non_member", authz_data.admin_b, None),
        ("anonymous", None, None),
    ]

    with TestClient(authz_app) as client:
        for (method, template), _policy in sorted(discovered.items()):
            spec = CALL_SPECS[(method, template)]
            path = spec.path_for(authz_data.tenant_a_slug)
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
                    signed_in_caller=person_id is not None,
                )
                body, headers = spec.request()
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
                if expected == 401:
                    assert response.json()["code"] == "auth.unauthenticated"
                elif expected == 403:
                    assert response.json()["code"] == "authz.forbidden"
                elif expected == 404:
                    assert response.json()["code"] == "request.not_found"


def test_every_non_get_route_refuses_missing_same_origin_proof(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    discovered = _discover_policy_routes(authz_app)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)
    write_routes = [(m, t) for (m, t) in sorted(discovered) if m != "GET"]
    assert write_routes

    _set_principal(authz_app, authz_data.admin_a)
    with TestClient(authz_app) as client:
        for method, template in write_routes:
            spec = CALL_SPECS[(method, template)]
            body, headers = spec.request()
            response = client.request(
                method,
                spec.path_for(authz_data.tenant_a_slug),
                headers={PERSON_ASSERTION_HEADER: str(authz_data.admin_a)} | headers,
                json=body,
            )
            assert (response.status_code, response.json()["code"]) == (
                403,
                "request.origin_not_allowed",
            )


def test_every_signed_in_non_get_route_refuses_a_missing_or_other_person(
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    discovered = _discover_policy_routes(authz_app)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)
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
                body, headers = spec.request()
                person = {} if asserted is None else {PERSON_ASSERTION_HEADER: asserted}
                response = client.request(
                    method,
                    spec.path_for(authz_data.tenant_a_slug),
                    headers=SAME_ORIGIN_HEADERS | person | headers,
                    json=body,
                )
                assert (response.status_code, response.json()["code"]) == (
                    409,
                    "auth.person_mismatch",
                ), (method, template, asserted)


def test_cross_tenant_sweep_returns_404_and_changes_nothing(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_admin: psycopg.Connection
) -> None:
    discovered = _discover_policy_routes(authz_app)
    _assert_call_specs_cover_all_routes(discovered, CALL_SPECS)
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
            body, headers = spec.request()
            response = client.request(
                method,
                spec.path_for(authz_data.tenant_a_slug),
                headers=_headers_for(method, authz_data.admin_b) | headers,
                json=body,
            )
            assert (response.status_code, response.json()["code"]) == (404, "request.not_found")

    after_count = worker_admin.execute(WRITE_COUNTS_SQL).fetchone()
    assert after_count == before_count


def test_another_tenant_s_family_is_neither_changed_nor_told_apart_by_its_id(
    authz_app: FastAPI, authz_data: AuthzFixture, worker_admin: psycopg.Connection
) -> None:
    """STY-132 S3: Tenant B's admin names Tenant A's family in Tenant B's own routes."""
    before_count = worker_admin.execute(WRITE_COUNTS_SQL).fetchone()
    families = f"/api/v1/tenants/{authz_data.tenant_b_slug}/families"
    headers = _headers_for("POST", authz_data.admin_b)

    _set_principal(authz_app, authz_data.admin_b)
    with TestClient(authz_app) as client:
        change_body, change_headers = _family_change()
        changed = client.patch(
            f"{families}/{FAMILY_A_ID}", headers=headers | change_headers, json=change_body
        )
        new_headers = _new_family()[1]
        added = client.post(
            families,
            headers=headers | new_headers,
            json={"id": str(FAMILY_A_ID), "name": {"en": "Family B"}, "colour": "#00a3e0"},
        )

    assert (changed.status_code, changed.json()["code"]) == (404, "request.not_found")
    assert (added.status_code, added.json()["code"]) == (409, "request.idempotency_conflict")
    assert worker_admin.execute(WRITE_COUNTS_SQL).fetchone() == before_count


def test_a_role_that_edits_but_may_not_publish_saves_nothing_it_must_republish(
    authz_app: FastAPI,
    authz_data: AuthzFixture,
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    """STY-148 S3: a custom role holding edit without publish, which no shipped role is.

    `republishIfPublished` on a published roadmap is refused whole, its scratch kept; the
    route that always publishes refuses it before the save is asked.
    """
    with harness.admin_session(worker_database) as session:
        editor = seeding.person(session, "Editor A")[0].id
        with seeding.access_change_set(session, authz_data.tenant_a_id, "editor-a"):
            role = seeding.role(
                session,
                authz_data.tenant_a_id,
                "Editor",
                *(SHIPPED_ROLES[ShippedRoleKey.ADMIN] - {Permission.ROADMAPS_PUBLISH}),
            )
            seeding.membership(session, authz_data.tenant_a_id, editor, role.id)
        seeding.publish(session, authz_data.tenant_a_id, ROADMAP_A_ID, "published-a")
        session.add(_empty_scratch(authz_data.tenant_a_id, ROADMAP_A_ID, editor, SCRATCH_A_VERSION))
        session.commit()
    before_count = worker_admin.execute(WRITE_COUNTS_SQL).fetchone()
    base = f"/api/v1/tenants/{authz_data.tenant_a_slug}/roadmaps/{ROADMAP_A_ID}"

    _set_principal(authz_app, editor)
    with TestClient(authz_app) as client:
        answers = [
            client.post(
                f"{base}/{route}",
                headers=_headers_for("POST", editor) | {"Idempotency-Key": str(uuid.uuid4())},
                json=body,
            )
            for route, body in (
                (
                    "save",
                    {"scratchVersion": str(SCRATCH_A_VERSION), "republishIfPublished": True},
                ),
                ("save-and-publish", {"scratchVersion": str(SCRATCH_A_VERSION)}),
            )
        ]

    assert [(a.status_code, a.json()["code"]) for a in answers] == [(403, "authz.forbidden")] * 2
    assert worker_admin.execute(WRITE_COUNTS_SQL).fetchone() == before_count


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
    authz_app: FastAPI, authz_data: AuthzFixture
) -> None:
    discovered = _discover_policy_routes(authz_app)
    get_routes = [
        (method, template)
        for (method, template) in sorted(discovered)
        if method == "GET" and template not in READ_ONLY_GET_EXEMPTIONS
    ]
    assert get_routes
    missing = set(get_routes) - set(CALL_SPECS)
    assert not missing, f"GET routes missing from CALL_SPECS: {sorted(missing)}"

    with _WriteTracker(authz_app.state.engine) as tracker, TestClient(authz_app) as client:
        for method, template in get_routes:
            policy = discovered[(method, template)]
            _set_principal(authz_app, _authorised_person_for(policy, authz_data))
            path = CALL_SPECS[(method, template)].path_for(authz_data.tenant_a_slug)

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


def test_real_session_cookie_get_me_tracks_bookkeeping_only_on_same_origin(
    authz_app: FastAPI,
    worker_database: str,
    engine: Engine,
    authz_data: AuthzFixture,
) -> None:
    """Real cookie auth through `_WriteTracker`: same-origin slides, cross-site writes nothing."""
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

    with _WriteTracker(engine) as tracker, TestClient(authz_app) as client:
        for site_header in ("same-site", "cross-site"):
            tracker.clear()
            res = client.get(
                "/api/v1/me",
                headers={
                    "Cookie": "__Host-session=tracker-session-token",
                    "Sec-Fetch-Site": site_header,
                },
            )
            assert res.status_code == 200
            assert tracker.domain_writes == []
            assert tracker.bookkeeping == []

        tracker.clear()
        res_same = client.get(
            "/api/v1/me",
            headers={
                "Cookie": "__Host-session=tracker-session-token",
                "Sec-Fetch-Site": "same-origin",
            },
        )
        assert res_same.status_code == 200
        assert tracker.domain_writes == []
        assert len(tracker.bookkeeping) == 1


def _write_plain_insert(tenant: CurrentTenant) -> None:
    with tenant.open_session() as session:
        session.execute(PROBE_INSERT, {"tenant_id": tenant.tenant_id})
        session.commit()


def _write_cte(tenant: CurrentTenant) -> None:
    with tenant.open_session() as session:
        session.execute(PROBE_CTE_INSERT, {"tenant_id": tenant.tenant_id})
        session.commit()


def _write_definer_select(tenant: CurrentTenant) -> None:
    with tenant.open_session() as session:
        repo = AccessChangeSetRepository(session, tenant.tenant_id)
        opened = repo.open(
            idempotency_key="bad-get-definer",
            request_hash=hashlib.sha256(b"bad-get-definer").digest(),
        )
        repo.sign_off(opened.change_set_id)
        session.commit()


MUTATING_GET_WRITES: dict[str, tuple[Callable[[CurrentTenant], None], str]] = {
    "plain INSERT": (_write_plain_insert, "INSERT INTO"),
    "writable CTE (WITH ... INSERT ... SELECT)": (_write_cte, "WITH inserted AS"),
    "mutating SECURITY DEFINER SELECT": (_write_definer_select, "sign_off_access_change_set"),
}


@pytest.mark.parametrize(
    ("do_write", "expected_fragment"),
    MUTATING_GET_WRITES.values(),
    ids=MUTATING_GET_WRITES,
)
def test_read_only_get_detector_catches_every_write_kind(
    authz_app: FastAPI,
    authz_data: AuthzFixture,
    do_write: Callable[[CurrentTenant], None],
    expected_fragment: str,
) -> None:
    rogue = APIRouter(route_class=PolicyAPIRoute)

    @rogue.get("/probe/bad-get", dependencies=[tenant_member()])
    def bad_get(tenant: CurrentTenant) -> dict[str, str]:
        do_write(tenant)
        return {"status": "ok"}

    authz_app.include_router(rogue, prefix="/api/v1/tenants/{tenantSlug}")

    with _WriteTracker(authz_app.state.engine) as tracker, TestClient(authz_app) as client:
        _set_principal(authz_app, authz_data.admin_a)
        res = client.get(f"/api/v1/tenants/{authz_data.tenant_a_slug}/probe/bad-get")
        assert res.status_code == 200
        assert any(expected_fragment in stmt for stmt in tracker.domain_writes), (
            f"Expected {expected_fragment!r} in detected writes: {tracker.domain_writes}"
        )
