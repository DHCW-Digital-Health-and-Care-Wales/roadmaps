"""STY-252 S1 and S2: `GET …/tags` lists the active tags on the tenant's shared drafts.

Through the real app over real PostgreSQL 18 as `roadmaps_app`, with the caller's principal
injected. Which members reach the route, and that it writes nothing, is
`test_authorisation.py`'s.
"""

import uuid
from collections.abc import Iterable, Mapping
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.database import session_info
from roadmaps_api.models import ItemTag, Roadmap, Tag
from roadmaps_api.repositories.lists import TenantListsRepository
from tests import harness, seeding
from tests.seeding import SEED_TIME
from tests.support import RESPONSE_HEADERS, app_as

pytestmark = pytest.mark.usefixtures("database_url")


def _seed_tenant(
    session: Session, slug: str, members: Mapping[uuid.UUID, ShippedRoleKey]
) -> uuid.UUID:
    tenant_id = seeding.tenant(session, slug).id
    with seeding.access_change_set(session, tenant_id, "members"):
        roles = seeding.shipped_roles(session, tenant_id)
        for person_id, role in members.items():
            seeding.membership(session, tenant_id, person_id, roles[role].id)
    return tenant_id


def _seed_tags(session: Session, tenant_id: uuid.UUID, *names: str) -> list[uuid.UUID]:
    with seeding.lists_change_set(session, tenant_id, "tags"):
        return [seeding.tag(session, tenant_id, name).id for name in names]


def _retire_tag(session: Session, tenant_id: uuid.UUID, tag_id: uuid.UUID) -> None:
    with seeding.lists_change_set(session, tenant_id, f"retire:{tag_id}"):
        session.get_one(Tag, tag_id).retired_at = SEED_TIME
        session.flush()


def _seed_roadmap(
    session: Session, tenant_id: uuid.UUID, slug: str, *items: Iterable[uuid.UUID]
) -> Roadmap:
    """A roadmap with an item for each of `items`, holding its tags."""
    roadmap = seeding.roadmap(session, tenant_id, slug)
    with seeding.roadmap_change_set(session, tenant_id, roadmap.id, f"items:{slug}", kind="save"):
        for position, tag_ids in enumerate(items, start=1):
            seeding.roadmap_item(session, tenant_id, roadmap.id, "now", position, tag_ids=tag_ids)
    return roadmap


def _read(database_url: str, person_id: uuid.UUID, tenant: str, query: str = "") -> Any:  # noqa: ANN401 - the body as sent
    with TestClient(app_as(database_url, person_id)) as client:
        response = client.get(f"/api/v1/tenants/{tenant}/tags{query}")
    assert response.status_code == 200, response.text
    for name, value in RESPONSE_HEADERS.items():
        assert response.headers.get(name) == value
    assert not [name for name in response.headers if name.startswith("access-control-")]
    return response.json()


def _names(body: Any) -> list[str]:  # noqa: ANN401 - as `_read` answers
    return [tag["name"]["en"] for tag in body["tags"]]


def test_a_tag_is_listed_once_by_how_many_roadmaps_use_it_then_by_name(
    database_url: str, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        member = seeding.person(session, "Member")[0].id
        alpha = _seed_tenant(session, "alpha", {member: ShippedRoleKey.VIEWER})
        # In name order. The database's collation gives case and spaces so little weight that
        # these two pairs alone would swap if the case, or the outer space, were not ignored.
        by_name = ("e mail", " email", "On site", "onsite")
        shared, busy, *named = _seed_tags(session, alpha, "Shared", "Busy", *reversed(by_name))
        named.reverse()
        with seeding.lists_change_set(session, alpha, "welsh"):
            welsh = seeding.tag(session, alpha, "access", name_cy="mynediad").id
        # `Busy` is on the most items, all of one roadmap; `Shared` on one item of each.
        _seed_roadmap(session, alpha, "one", [busy, shared], [busy, *named], [busy, welsh])
        _seed_roadmap(session, alpha, "two", [shared])
        session.commit()

    listed = _read(database_url, member, "alpha")

    assert listed == {
        "tags": [
            {"id": str(shared), "name": {"en": "Shared", "cy": None}},
            {"id": str(welsh), "name": {"en": "access", "cy": "mynediad"}},
            {"id": str(busy), "name": {"en": "Busy", "cy": None}},
            *(
                {"id": str(tag_id), "name": {"en": name, "cy": None}}
                for tag_id, name in zip(named, by_name, strict=True)
            ),
        ]
    }


def test_every_member_lists_only_what_the_shared_drafts_of_roadmaps_not_retired_use(
    database_url: str, worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        viewer, unassigned, lead, admin = (
            seeding.person(session, name)[0].id
            for name in ("Viewer", "Unassigned", "Lead", "Admin")
        )
        alpha = _seed_tenant(
            session,
            "alpha",
            {
                viewer: ShippedRoleKey.VIEWER,
                unassigned: ShippedRoleKey.PRODUCT_LEAD,
                lead: ShippedRoleKey.PRODUCT_LEAD,
                admin: ShippedRoleKey.ADMIN,
            },
        )
        (in_one, in_two, on_retired, retired, removed, in_scratch, _unused) = _seed_tags(
            session,
            alpha,
            "Alpha",
            "Beta",
            "On a retired roadmap",
            "Retired",
            "Removed since publishing",
            "In a scratch",
            "Unused",
        )
        # `Alpha` is on three roadmaps to `Beta`'s two, but two of them are retired.
        kept = _seed_roadmap(session, alpha, "kept", [in_one, in_two, retired], [removed])
        _seed_roadmap(session, alpha, "kept-too", [in_two])
        gone = [
            _seed_roadmap(session, alpha, slug, [in_one, on_retired])
            for slug in ("gone", "gone-too")
        ]
        with seeding.access_change_set(session, alpha, "assignments"):
            for roadmap in (kept, *gone):
                seeding.roadmap_assignment(session, alpha, roadmap.id, lead)
        for roadmap in gone:
            seeding.retire(session, alpha, roadmap.id, f"retire:{roadmap.slug}")
        _retire_tag(session, alpha, retired)
        # Its active publication still pins the snapshot naming `removed`.
        seeding.publish(session, alpha, kept.id, "publish")
        with seeding.roadmap_change_set(session, alpha, kept.id, "remove", kind="save"):
            session.execute(delete(ItemTag).where(ItemTag.tag_id == removed))
        # Each may edit the roadmap, so each reads beside a scratch of their own and another's.
        for person_id in (lead, admin):
            scratch = seeding.scratch(alpha, kept.id, person_id)
            scratch.payload = {"newItems": [{"tagIds": [str(in_scratch)]}]}
            session.add(scratch)
        session.commit()

    for person_id in (viewer, unassigned, lead, admin):
        assert _names(_read(database_url, person_id, "alpha")) == ["Beta", "Alpha"]
    # No query is read, so none asks for the retired (D5).
    assert _names(_read(database_url, viewer, "alpha", "?includeRetired=true")) == ["Beta", "Alpha"]


def test_a_tenant_using_no_active_tag_lists_none(database_url: str, worker_database: str) -> None:
    with harness.admin_session(worker_database) as session:
        member = seeding.person(session, "Member")[0].id
        members = {member: ShippedRoleKey.VIEWER}
        _seed_tenant(session, "empty", members)
        unused = _seed_tenant(session, "unused", members)
        _orphan, retired = _seed_tags(session, unused, "Orphan", "Retired")
        _seed_roadmap(session, unused, "roadmap", [retired])
        _retire_tag(session, unused, retired)
        session.commit()

    for tenant in ("empty", "unused"):
        assert _read(database_url, member, tenant) == {"tags": []}


def test_a_member_of_two_tenants_lists_each_one_s_tags_alone(
    database_url: str, sessions: sessionmaker[Session], worker_database: str
) -> None:
    with harness.admin_session(worker_database) as session:
        member = seeding.person(session, "Member")[0].id
        tenants: dict[str, uuid.UUID] = {}
        for slug in ("alpha", "beta"):
            tenant_id = _seed_tenant(session, slug, {member: ShippedRoleKey.VIEWER})
            _seed_roadmap(
                session, tenant_id, "roadmap", _seed_tags(session, tenant_id, f"Only {slug}")
            )
            tenants[slug] = tenant_id
        session.commit()

    for slug in tenants:
        assert _names(_read(database_url, member, slug)) == [f"Only {slug}"]
    with TestClient(app_as(database_url, member)) as client:
        unknown = client.get("/api/v1/tenants/unknown/tags")
    assert (unknown.status_code, unknown.json()["code"]) == (404, "request.not_found")

    # Row-level security shows this session Beta's rows, so only the query's own tenant
    # filters keep them from Alpha's repository.
    with sessions(info=session_info(tenant_id=tenants["beta"], person_id=member)) as session:
        assert [
            [tag.name_en for tag in TenantListsRepository(session, tenant_id).tags_in_use()]
            for tenant_id in tenants.values()
        ] == [[], ["Only beta"]]
