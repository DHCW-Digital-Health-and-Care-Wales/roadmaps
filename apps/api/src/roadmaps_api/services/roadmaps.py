"""Service for `GET` and `POST /api/v1/tenants/{tenantSlug}/roadmaps` (STY-116 S4, STY-128).

Lists the tenant's active roadmaps in one read-only transaction, shaped as the wire has
them: bilingual text as one `{ en, cy }` value, absent when its English is (ADR-017
_STY-116 amendments_). Creates one in one transaction that writes its `'create'` change
set and, for a creator holding `roadmaps:edit`, their assignment in an `'access'` one.
"""

from dataclasses import dataclass
from datetime import date
from typing import Annotated, Final, cast
from uuid import UUID, uuid7

import psycopg
from fastapi import Depends
from psycopg import errors as pg_errors
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Roadmap
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import (
    RoadmapCategory,
    RoadmapFamily,
    category_entry,
    family_entry,
)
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


def _summary(roadmap: Roadmap) -> RoadmapSummary:
    return RoadmapSummary(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=LocalisedText(en=roadmap.title_en, cy=roadmap.title_cy),
        published=roadmap.published,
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
    )


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_):
# none, from `open_roadmap_change_set`, is a key reused with another request or an id
# already in the tenant, and the primary key's an id in another tenant, which answers the
# same so as not to tell the two apart. The change sets' key index is a race on one key.
_CONFLICTS: Final[dict[str | None, ErrorCode]] = {
    "uq_roadmaps_tenant_id_slug": ErrorCode.ROADMAP_SHORT_NAME_TAKEN,
    None: ErrorCode.IDEMPOTENCY_CONFLICT,
    "pk_roadmaps": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_change_sets_tenant_id_idempotency_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


def conflict_code(error: IntegrityError) -> ErrorCode | None:
    """The code a creation's integrity error answers, or `None` if it is the code's fault.

    Classified by SQLSTATE and constraint name, never by the error's text.
    """
    # psycopg raises every integrity error SQLAlchemy wraps.
    cause = cast("psycopg.Error", error.orig)
    if not isinstance(cause, pg_errors.UniqueViolation):
        return None
    return _CONFLICTS.get(cause.diag.constraint_name)


class RoadmapsService:
    """Lists a tenant's roadmaps for any of its members, and creates one (ADR-019)."""

    def list_roadmaps(self, tenant: TenantContext) -> tuple[RoadmapSummary, ...]:
        with tenant.open_session() as session:
            roadmaps = RoadmapsRepository(session, tenant.tenant_id).list_active()
            return tuple(_summary(roadmap) for roadmap in roadmaps)

    def create_roadmap(
        self, tenant: TenantContext, *, idempotency_key: UUID, roadmap: NewRoadmap
    ) -> RoadmapSummary:
        """Creates an unpublished roadmap, or replays the request that did (STY-128 S2, S3).

        Its creator is assigned to it when their role holds `roadmaps:edit`; an admin's
        `roadmaps:edit-any` already covers it (ADR-019).
        """
        try:
            with tenant.open_session() as session:
                created = self._create(session, tenant, str(idempotency_key), roadmap)
                session.commit()
                return created
        except IntegrityError as error:
            code = conflict_code(error)
            if code is None:
                raise
            raise ApiError(code) from None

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
        return _summary(roadmaps.get(roadmap.id))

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
    def _replayed(session: Session, tenant: TenantContext, roadmap: Roadmap) -> RoadmapSummary:
        """The roadmap as it is now, if the caller may still see it (ADR-019).

        A retired roadmap is seen by holders of `roadmaps:edit-any` and its assigned leads.
        """
        if roadmap.retired_at is not None and not (
            Permission.ROADMAPS_EDIT_ANY in tenant.permissions
            or (
                Permission.ROADMAPS_EDIT in tenant.permissions
                and RoadmapAssignmentRepository(session, tenant.tenant_id).is_assigned(
                    roadmap_id=roadmap.id, person_id=tenant.person_id
                )
            )
        ):
            raise ApiError(ErrorCode.NOT_FOUND)
        return _summary(roadmap)


def get_roadmaps_service() -> RoadmapsService:
    return RoadmapsService()


RoadmapsSvc = Annotated[RoadmapsService, Depends(get_roadmaps_service)]
