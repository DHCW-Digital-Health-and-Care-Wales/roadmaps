"""A roadmap whose co-leads save edits that merge or conflict (STY-147, STY-154).

The scenario `test_roadmap_save.py` saves through the service and
`test_roadmap_save_api.py` through the route: its tenants, lists, items and people, and
two co-leads' edits from the same base, the second in conflict with the first in every
way a save can be.
"""

import uuid
from dataclasses import dataclass
from datetime import date
from typing import Any, Final

from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey, TenantContext
from roadmaps_api.models import Category, Family, Roadmap
from roadmaps_api.scratch_payload import RoadmapScratchPayload
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from tests import harness, seeding
from tests.seeding import SEED_TIME

ADMIN: Final = SHIPPED_ROLES[ShippedRoleKey.ADMIN]
LEAD: Final = SHIPPED_ROLES[ShippedRoleKey.PRODUCT_LEAD]
VIEWER: Final = SHIPPED_ROLES[ShippedRoleKey.VIEWER]
LAST_UPDATED: Final = date(2026, 11, 1)
DETAILS: Final = "Plan\n- Build\n-- Test"
DETAILS_CY: Final = "Cynllun\n- Adeiladu"


def edit(base: Any, value: Any) -> dict[str, Any]:  # noqa: ANN401 - any field's values
    return {"base": base, "value": value}


def ids(*entry_ids: uuid.UUID) -> list[str]:
    return [str(entry_id) for entry_id in entry_ids]


@dataclass(frozen=True)
class SaveFixture:
    alpha: uuid.UUID
    beta: uuid.UUID
    people: dict[str, uuid.UUID]
    # The role of each person's membership of alpha, by name.
    roles: dict[str, uuid.UUID]
    roadmap: uuid.UUID
    retired: uuid.UUID
    # Items of the roadmap by name; "other" is another roadmap's of alpha, "beta" beta's.
    items: dict[str, uuid.UUID]
    # List entries by name: the roadmap's, new ones, retired ones and beta's.
    entries: dict[str, uuid.UUID]

    def item(self, name: str) -> uuid.UUID:
        return self.items[name]

    def entry(self, name: str) -> uuid.UUID:
        return self.entries[name]


def _seed_lists(session: Session, alpha: uuid.UUID, beta: uuid.UUID) -> dict[str, uuid.UUID]:
    with seeding.lists_change_set(session, alpha, "lists"):
        entries = {
            "family": seeding.family(session, alpha, "Family").id,
            "new_family": seeding.family(session, alpha, "New family").id,
            "retired_family": seeding.family(session, alpha, "Retired family").id,
            "category": seeding.category(session, alpha, "Category").id,
            "new_category": seeding.category(session, alpha, "New category").id,
            "retired_category": seeding.category(session, alpha, "Retired category").id,
            "tag": seeding.tag(session, alpha, "Alpha tag", name_cy="Tag alffa").id,
            "new_tag": seeding.tag(session, alpha, "Beta tag").id,
            "retired_tag": seeding.tag(session, alpha, "Old tag", retired_at=SEED_TIME).id,
            "organisation": seeding.organisation(session, alpha, "ORG").id,
            "new_organisation": seeding.organisation(session, alpha, "NEW").id,
            "retired_organisation": seeding.organisation(
                session, alpha, "OLD", retired_at=SEED_TIME
            ).id,
        }
        session.get_one(Family, entries["retired_family"]).retired_at = SEED_TIME
        session.get_one(Category, entries["retired_category"]).retired_at = SEED_TIME
        session.flush()
    with seeding.lists_change_set(session, beta, "beta-lists"):
        entries["beta_tag"] = seeding.tag(session, beta, "Beta's tag").id
    return entries


def _seed_items(
    session: Session, alpha: uuid.UUID, roadmap: uuid.UUID, entries: dict[str, uuid.UUID]
) -> dict[str, uuid.UUID]:
    with seeding.roadmap_change_set(session, alpha, roadmap, "items", kind="save"):
        row = session.get_one(Roadmap, roadmap)
        row.status_label_en, row.status_label_cy = "Live", "Byw"
        row.vision_en, row.vision_cy = "Vision", "Gweledigaeth"
        row.service_description_en, row.service_description_cy = "Service", "Gwasanaeth"
        row.product_lead = "Ann"
        row.last_updated = LAST_UPDATED
        session.flush()
        place = seeding.roadmap_item
        return {
            "first": place(
                session,
                alpha,
                roadmap,
                "now",
                1,
                title_en="First",
                tag_ids=[entries["tag"]],
                organisation_ids=[entries["organisation"]],
                title_cy="Cyntaf",
                description_en="Description",
                description_cy="Disgrifiad",
                expected_outcome_en="Outcome",
                expected_outcome_cy="Canlyniad",
                phase_en="Alpha",
                phase_cy="Alffa",
                details_en=DETAILS,
                details_cy=DETAILS_CY,
            ).id,
            "second": place(session, alpha, roadmap, "now", 2, title_en="Second").id,
            "third": place(session, alpha, roadmap, "now", 3, title_en="Third").id,
            "next": place(
                session,
                alpha,
                roadmap,
                "next",
                1,
                title_en="Next",
                description_en="Soon",
                description_cy="Cyn bo hir",
            ).id,
            "later": place(session, alpha, roadmap, "later", 1, title_en="Later").id,
            "gone": place(session, alpha, roadmap, "later", 2, title_en="Gone").id,
        }


def seed_save_fixture(worker_database: str) -> SaveFixture:
    """Alpha's roadmap of six items over its lists, another of alpha's and one of beta's.

    Alpha's Admin, Viewer and Product Leads: two assigned, one never and one no longer.
    """
    with harness.admin_session(worker_database) as session:
        alpha = seeding.tenant(session, "alpha").id
        beta = seeding.tenant(session, "beta").id
        people = {
            name: seeding.person(session, name)[0].id
            for name in ("admin", "lead", "co_lead", "unassigned", "ended", "viewer")
        }
        entries = _seed_lists(session, alpha, beta)
        roadmap = seeding.roadmap(
            session,
            alpha,
            "roadmap",
            title_cy="Map",
            family_id=entries["family"],
            category_id=entries["category"],
        ).id
        items = _seed_items(session, alpha, roadmap, entries)
        other = seeding.roadmap(session, alpha, "other").id
        with seeding.roadmap_change_set(session, alpha, other, "other-items", kind="save"):
            items["other"] = seeding.roadmap_item(session, alpha, other, "now", 1).id
        beta_roadmap = seeding.roadmap(session, beta, "beta").id
        with seeding.roadmap_change_set(session, beta, beta_roadmap, "beta-items", kind="save"):
            items["beta"] = seeding.roadmap_item(session, beta, beta_roadmap, "now", 1).id
        retired = seeding.roadmap(session, alpha, "retired").id
        with seeding.access_change_set(session, alpha, "assign"):
            shipped = seeding.shipped_roles(session, alpha)
            roles = {
                name: shipped[role_key].id
                for name, role_key in (
                    ("admin", ShippedRoleKey.ADMIN),
                    ("lead", ShippedRoleKey.PRODUCT_LEAD),
                    ("co_lead", ShippedRoleKey.PRODUCT_LEAD),
                    ("unassigned", ShippedRoleKey.PRODUCT_LEAD),
                    ("ended", ShippedRoleKey.PRODUCT_LEAD),
                    ("viewer", ShippedRoleKey.VIEWER),
                )
            }
            for name, role_id in roles.items():
                seeding.membership(session, alpha, people[name], role_id)
            for name in ("lead", "co_lead", "ended"):
                for roadmap_id in (roadmap, retired):
                    seeding.roadmap_assignment(session, alpha, roadmap_id, people[name])
        seeding.unassign(session, alpha, people["ended"], "unassign")
        seeding.retire(session, alpha, retired, "retire")
        session.commit()
    return SaveFixture(
        alpha=alpha,
        beta=beta,
        people=people,
        roles=roles,
        roadmap=roadmap,
        retired=retired,
        items=items,
        entries=entries,
    )


def as_caller(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    person: str,
    permissions: frozenset[Permission] = LEAD,
) -> TenantContext:
    """The person, by name, as resolved from their membership of alpha, holding `permissions`.

    `permissions` stand for their role's: a write holding the membership checks its role
    (STY-175), not what that role holds.
    """
    return TenantContext(
        tenant_id=env.alpha,
        tenant_slug="alpha",
        person_id=env.people[person],
        role_id=env.roles[person],
        permissions=permissions,
        _sessions=sessions,
    )


def put_scratch(
    caller: TenantContext,
    roadmap_id: uuid.UUID,
    edits: dict[str, Any],
    *,
    expected_version: uuid.UUID | None = None,
) -> uuid.UUID:
    """Writes the caller's scratch as `PUT …/scratch` does; its new version."""
    return (
        RoadmapScratchesService()
        .put_scratch(
            caller,
            roadmap_id,
            expected_version=expected_version,
            base_revision=1,
            scratch=RoadmapScratchPayload.model_validate(edits),
        )
        .version
    )


def co_lead_edits(env: SaveFixture) -> dict[str, Any]:
    return {
        "roadmap": {"title": edit("Roadmap roadmap", "Co title")},
        "items": [
            {
                "itemId": str(env.item("first")),
                "fields": {
                    "title": edit("First", "Co first"),
                    "tagIds": edit(
                        ids(env.entry("tag")), ids(env.entry("tag"), env.entry("new_tag"))
                    ),
                    "organisationIds": edit(
                        ids(env.entry("organisation")), ids(env.entry("new_organisation"))
                    ),
                },
            },
            {"itemId": str(env.item("next")), "fields": {"description": edit("Soon", "Sooner")}},
        ],
        "orders": [
            {
                "placement": "now",
                "base": ids(env.item("first"), env.item("second"), env.item("third")),
                "items": ids(env.item("third"), env.item("first"), env.item("second")),
            }
        ],
        "removals": [
            {
                "itemId": str(env.item(name)),
                "baseline": {"placement": "later", "title": {"en": title}},
            }
            for name, title in (("later", "Later"), ("gone", "Gone"))
        ],
    }


def lead_edits(env: SaveFixture) -> dict[str, Any]:
    """Each edit in conflict with the co-lead's, from the base both loaded."""
    return {
        "roadmap": {"title": edit("Roadmap roadmap", "Lead title")},
        "items": [
            {
                "itemId": str(env.item("first")),
                "fields": {
                    "title": edit("First", "Lead first"),
                    "tagIds": edit(ids(env.entry("tag")), []),
                    "organisationIds": edit(ids(env.entry("organisation")), []),
                },
            },
            {"itemId": str(env.item("later")), "fields": {"title": edit("Later", "Lead later")}},
        ],
        "orders": [
            {
                "placement": "now",
                "base": ids(env.item("first"), env.item("second"), env.item("third")),
                "items": ids(env.item("second"), env.item("first"), env.item("third")),
            }
        ],
        "removals": [
            {
                "itemId": str(env.item("next")),
                "baseline": {
                    "placement": "next",
                    "title": {"en": "Next"},
                    "description": {"en": "Soon"},
                },
            },
            # Removed by the co-lead already: done, not missing.
            {
                "itemId": str(env.item("gone")),
                "baseline": {"placement": "later", "title": {"en": "Gone"}},
            },
        ],
    }


def first_removal(env: SaveFixture) -> dict[str, Any]:
    """The seeded `first` item's full removal entry, matching every column seeded for it."""
    return {
        "itemId": str(env.item("first")),
        "baseline": {
            "placement": "now",
            "title": {"en": "First", "cy": "Cyntaf"},
            "description": {"en": "Description", "cy": "Disgrifiad"},
            "expectedOutcome": {"en": "Outcome", "cy": "Canlyniad"},
            "phase": {"en": "Alpha", "cy": "Alffa"},
            "details": {"en": DETAILS, "cy": DETAILS_CY},
            "tagIds": ids(env.entry("tag")),
            "organisationIds": ids(env.entry("organisation")),
        },
    }
