"""Service for `GET` and `POST …/roadmaps` and `GET …/roadmaps/{roadmapId}/items`.

Lists the tenant's active roadmaps in one read-only transaction, shaped as the wire has
them: bilingual text as one `{ en, cy }` value, absent when its English is (ADR-017
_STY-116 amendments_), each with what the caller may do to it (STY-137 S1). Creates one
in one transaction that writes its `'create'` change set and, for a creator holding
`roadmaps:edit`, their assignment in an `'access'` one (STY-128). Reads a roadmap's
items and their links from one snapshot (STY-137 S2).
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Final
from uuid import UUID, uuid7

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import RoadmapItem
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmap_items import RoadmapItemsRepository
from roadmaps_api.repositories.roadmaps import ReadRoadmap, RoadmapsRepository
from roadmaps_api.services.edit_rights import can_edit_roadmap, edit_rights
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import (
    RoadmapCategory,
    RoadmapFamily,
    category_entry,
    family_entry,
)
from roadmaps_api.services.unique_violations import ConflictCodes, answering_conflicts
from roadmaps_api.short_name import short_name_slug


@dataclass(frozen=True)
class RoadmapSummary:
    id: UUID
    slug: str
    short_name: str
    title: LocalisedText
    published: bool
    family: RoadmapFamily | None
    category: RoadmapCategory | None
    status_label: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    revision: int
    # Hints for the editor's controls; each write route checks for itself (ADR-019).
    can_edit: bool
    can_publish: bool


@dataclass(frozen=True)
class RoadmapTag:
    id: UUID
    name: LocalisedText


@dataclass(frozen=True)
class RoadmapItemEntry:
    id: UUID
    placement: str
    position: int
    title: LocalisedText
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: tuple[RoadmapTag, ...]
    organisation_ids: tuple[UUID, ...]


@dataclass(frozen=True)
class RoadmapItems:
    """A roadmap's items at one revision of it."""

    revision: int
    items: tuple[RoadmapItemEntry, ...]


@dataclass(frozen=True)
class NewRoadmap:
    """A roadmap to create, as its request normalised it: trimmed, the short name joined."""

    id: UUID
    short_name: str
    title: LocalisedText
    family_id: UUID | None
    category_id: UUID | None
    product_lead: str | None

    def request_hash(self) -> bytes:
        """The hash of the request body this roadmap was read from."""
        return request_hash(
            {
                "id": str(self.id),
                "shortName": self.short_name,
                "title": {"en": self.title.en, "cy": self.title.cy},
                "familyId": _optional_id(self.family_id),
                "categoryId": _optional_id(self.category_id),
                "productLead": self.product_lead,
            }
        )


def _optional_id(value: UUID | None) -> str | None:
    return None if value is None else str(value)


def _optional_text(en: str | None, cy: str | None) -> LocalisedText | None:
    # The database holds no Welsh without its English (STY-116 S1).
    return None if en is None else LocalisedText(en=en, cy=cy)


def _summary(read: ReadRoadmap, tenant: TenantContext, *, editable: bool) -> RoadmapSummary:
    """The roadmap, with what the caller may do to it given their right to edit it.

    A retired roadmap is neither edited nor published until it is reinstated (ADR-015,
    STY-137 D4).
    """
    roadmap = read.roadmap
    can_edit = editable and roadmap.retired_at is None
    return RoadmapSummary(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=LocalisedText(en=roadmap.title_en, cy=roadmap.title_cy),
        published=read.published,
        family=None if roadmap.family is None else family_entry(roadmap.family),
        category=None if roadmap.category is None else category_entry(roadmap.category),
        status_label=_optional_text(roadmap.status_label_en, roadmap.status_label_cy),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=_optional_text(roadmap.vision_en, roadmap.vision_cy),
        service_description=_optional_text(
            roadmap.service_description_en, roadmap.service_description_cy
        ),
        revision=roadmap.revision,
        can_edit=can_edit,
        can_publish=can_edit and Permission.ROADMAPS_PUBLISH in tenant.permissions,
    )


def _item_entry(
    item: RoadmapItem, tags: list[RoadmapTag], organisation_ids: list[UUID]
) -> RoadmapItemEntry:
    return RoadmapItemEntry(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=LocalisedText(en=item.title_en, cy=item.title_cy),
        description=_optional_text(item.description_en, item.description_cy),
        expected_outcome=_optional_text(item.expected_outcome_en, item.expected_outcome_cy),
        phase=_optional_text(item.phase_en, item.phase_cy),
        details=_optional_text(item.details_en, item.details_cy),
        tags=tuple(tags),
        organisation_ids=tuple(organisation_ids),
    )


def _begin_one_snapshot(session: Session) -> None:
    """Begins the session's transaction as one read-only snapshot (STY-137 S2).

    A save committed between two of its reads is then seen whole or not at all, so a
    revision is never paired with another revision's items. Call it before the session's
    first statement: SQLAlchemy drops options given to a transaction already begun.
    """
    session.connection(
        execution_options={"isolation_level": "REPEATABLE READ", "postgresql_readonly": True}
    )


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_):
# none, from `open_roadmap_change_set`, is a key reused with another request or an id
# already in the tenant, and the primary key's an id in another tenant, which answers the
# same so as not to tell the two apart. The change sets' key index is a race on one key.
ROADMAP_CONFLICTS: Final[ConflictCodes] = {
    "uq_roadmaps_tenant_id_slug": ErrorCode.ROADMAP_SHORT_NAME_TAKEN,
    None: ErrorCode.IDEMPOTENCY_CONFLICT,
    "pk_roadmaps": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_change_sets_tenant_id_idempotency_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


class RoadmapsService:
    """Lists a tenant's roadmaps and their items for its members, and creates one (ADR-019)."""

    def list_roadmaps(self, tenant: TenantContext) -> tuple[RoadmapSummary, ...]:
        with tenant.open_session() as session:
            rights = edit_rights(session, tenant)
            roadmaps = RoadmapsRepository(session, tenant.tenant_id).list_active()
            return tuple(
                _summary(read, tenant, editable=rights.covers(read.roadmap.id)) for read in roadmaps
            )

    def list_roadmap_items(self, tenant: TenantContext, roadmap_id: UUID) -> RoadmapItems:
        """The roadmap's revision and its items in page order, each with every link.

        A retired roadmap is seen only by who may edit it, and is otherwise answered as one
        that does not exist (ADR-015 Option 33, STY-137 D4).
        """
        with tenant.open_session() as session:
            _begin_one_snapshot(session)
            read = RoadmapsRepository(session, tenant.tenant_id).get_or_none(roadmap_id)
            if read is None or (
                read.roadmap.retired_at is not None
                and not can_edit_roadmap(session, tenant, roadmap_id)
            ):
                raise ApiError(ErrorCode.NOT_FOUND)
            items = RoadmapItemsRepository(session, tenant.tenant_id)
            tags: defaultdict[UUID, list[RoadmapTag]] = defaultdict(list)
            for item_id, tag in items.item_tags(roadmap_id):
                tags[item_id].append(
                    RoadmapTag(id=tag.id, name=LocalisedText(en=tag.name_en, cy=tag.name_cy))
                )
            organisation_ids: defaultdict[UUID, list[UUID]] = defaultdict(list)
            for item_id, organisation_id in items.item_organisation_ids(roadmap_id):
                organisation_ids[item_id].append(organisation_id)
            return RoadmapItems(
                revision=read.roadmap.revision,
                items=tuple(
                    _item_entry(item, tags[item.id], organisation_ids[item.id])
                    for item in items.in_page_order(roadmap_id)
                ),
            )

    def create_roadmap(
        self, tenant: TenantContext, *, idempotency_key: UUID, roadmap: NewRoadmap
    ) -> RoadmapSummary:
        """Creates an unpublished roadmap, or replays the request that did (STY-128 S2, S3).

        Its creator is assigned to it when their role holds `roadmaps:edit`; an admin's
        `roadmaps:edit-any` already covers it (ADR-019).
        """
        with answering_conflicts(ROADMAP_CONFLICTS), tenant.open_session() as session:
            created = self._create(session, tenant, str(idempotency_key), roadmap)
            session.commit()
            return created

    def _create(
        self, session: Session, tenant: TenantContext, key: str, roadmap: NewRoadmap
    ) -> RoadmapSummary:
        assigns_creator = Permission.ROADMAPS_EDIT in tenant.permissions
        batch_ref = uuid7() if assigns_creator else None
        hashed = roadmap.request_hash()
        access = AccessChangeSetRepository(session, tenant.tenant_id)
        if assigns_creator:
            # The tenant's scope before the roadmap's, as every two-scope writer takes them.
            access.lock()
        change_sets = RoadmapChangeSetRepository(
            session, tenant.tenant_id, roadmap_id=roadmap.id, kind="create"
        )
        opened = change_sets.open(idempotency_key=key, request_hash=hashed, batch_ref=batch_ref)
        roadmaps = RoadmapsRepository(session, tenant.tenant_id)
        if opened.is_replay:
            return self._replayed(session, tenant, roadmaps.get(roadmap.id))

        self._lock_choices(TenantListsRepository(session, tenant.tenant_id), roadmap)
        roadmaps.create(
            roadmap_id=roadmap.id,
            short_name=roadmap.short_name,
            slug=short_name_slug(roadmap.short_name),
            title=roadmap.title,
            family_id=roadmap.family_id,
            category_id=roadmap.category_id,
            product_lead=roadmap.product_lead,
        )
        change_sets.sign_off(opened.change_set_id)
        if assigns_creator:
            assignment = access.open(
                idempotency_key=f"{key}:access", request_hash=hashed, batch_ref=batch_ref
            )
            RoadmapAssignmentRepository(session, tenant.tenant_id).assign(
                roadmap_id=roadmap.id, person_id=tenant.person_id
            )
            access.sign_off(assignment.change_set_id)
        return _summary(
            roadmaps.get(roadmap.id),
            tenant,
            editable=can_edit_roadmap(session, tenant, roadmap.id),
        )

    @staticmethod
    def _lock_choices(lists: TenantListsRepository, roadmap: NewRoadmap) -> None:
        """Refuses a family or category not listed, and holds those that are until commit."""
        unlisted = [
            field
            for field, entry_id, lock in (
                ("familyId", roadmap.family_id, lists.lock_active_family),
                ("categoryId", roadmap.category_id, lists.lock_active_category),
            )
            if entry_id is not None and not lock(entry_id)
        ]
        if unlisted:
            raise ApiError(ErrorCode.ROADMAP_CHOICE_NOT_LISTED, {"fields": unlisted})

    @staticmethod
    def _replayed(session: Session, tenant: TenantContext, read: ReadRoadmap) -> RoadmapSummary:
        """The roadmap as it is now, if the caller may still see it (ADR-019).

        A retired roadmap is seen only by who may edit it (ADR-015 Option 33).
        """
        editable = can_edit_roadmap(session, tenant, read.roadmap.id)
        if read.roadmap.retired_at is not None and not editable:
            raise ApiError(ErrorCode.NOT_FOUND)
        return _summary(read, tenant, editable=editable)


def get_roadmaps_service() -> RoadmapsService:
    return RoadmapsService()


RoadmapsSvc = Annotated[RoadmapsService, Depends(get_roadmaps_service)]
