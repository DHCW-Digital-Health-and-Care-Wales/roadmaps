"""Service for `GET` and `POST …/roadmaps`, the reads of their items, and publishing.

Lists the tenant's active roadmaps in one read-only transaction, shaped as the wire has
them: bilingual text as one `{ en, cy }` value, absent when its English is (ADR-017
_STY-116 amendments_), each with what the caller may do to it (STY-137 S1). Creates one
in one transaction that writes its `'create'` change set and, for a creator holding
`roadmaps:edit`, their assignment in an `'access'` one (STY-128). Reads a roadmap's
items and their links from one snapshot (STY-137 S2), or every active roadmap's (STY-318).
Pins any valid v2 snapshot of a roadmap, or unpublishes it, in one `'publish'` or
`'unpublish'` change set (STY-141, STY-185).
"""

from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Final, Literal
from uuid import UUID, uuid7

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText, optional_text
from roadmaps_api.models import RoadmapItem
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ChangeSetOpenResult,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.publications import PublicationsRepository
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmap_items import RoadmapItemsRepository
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository
from roadmaps_api.repositories.roadmaps import (
    LatestSnapshot,
    ReadRoadmap,
    RoadmapPublication,
    RoadmapsRepository,
)
from roadmaps_api.services.caller_membership import hold_caller_membership
from roadmaps_api.services.edit_rights import (
    can_edit_roadmap,
    edit_rights,
    open_editable_change,
    readable_roadmap,
)
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import (
    RoadmapCategory,
    RoadmapFamily,
    RoadmapTag,
    category_entry,
    family_entry,
    tag_entry,
)
from roadmaps_api.services.roadmap_snapshots import load_resolved_snapshot
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)
from roadmaps_api.short_name import short_name_slug

type ChoiceField = Literal["familyId", "categoryId"]


@dataclass(frozen=True)
class UnlistedItemChoices:
    """The tags and organisations newly given an item, new or not, that are not listed."""

    item_id: UUID
    tag_ids: tuple[UUID, ...]
    organisation_ids: tuple[UUID, ...]


@dataclass(frozen=True)
class UnlistedChoices:
    """Each list entry a write newly chose that the tenant does not list, or has retired.

    A new roadmap's family and category; a save's, and its items' tags and organisations.
    """

    fields: tuple[ChoiceField, ...]
    items: tuple[UnlistedItemChoices, ...] = ()


class ChoicesNotListedError(Exception):
    """A write newly chose a family, category, tag or organisation not listed."""

    def __init__(self, unlisted: UnlistedChoices) -> None:
        super().__init__("The write chose entries not listed.")
        self.unlisted = unlisted


@dataclass(frozen=True)
class RoadmapSummary:
    id: UUID
    slug: str
    short_name: str
    title: LocalisedText
    latest_snapshot: LatestSnapshot
    publication: RoadmapPublication | None
    has_unpublished_changes: bool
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
    # Whether the caller holds their own private scratch of the roadmap (STY-183 D7).
    has_scratch: bool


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


def _can_edit(read: ReadRoadmap, *, editable: bool) -> bool:
    """Whether the caller may edit `read` now (retired roadmaps cannot be edited)."""
    return editable and read.roadmap.retired_at is None


def _summary(
    read: ReadRoadmap,
    tenant: TenantContext,
    *,
    editable: bool,
    has_scratch: bool,
) -> RoadmapSummary:
    """The roadmap, with what the caller may do to it given their right to edit it.

    A retired roadmap is neither edited nor published until it is reinstated (ADR-015,
    STY-137 D4). `has_unpublished_changes` compares the active publication's pinned
    snapshot against the latest saved snapshot (`False` when unpublished or retired,
    STY-222, STY-184 D3). Caller scratch presence is gated by `can_edit` (STY-183 D7).
    """
    roadmap = read.roadmap
    can_edit = _can_edit(read, editable=editable)
    has_unpublished_changes = (
        read.publication is not None and read.publication.snapshot_id != read.latest_snapshot.id
    )
    return RoadmapSummary(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=LocalisedText(en=roadmap.title_en, cy=roadmap.title_cy),
        latest_snapshot=read.latest_snapshot,
        publication=read.publication,
        has_unpublished_changes=has_unpublished_changes,
        family=None if roadmap.family is None else family_entry(roadmap.family),
        category=None if roadmap.category is None else category_entry(roadmap.category),
        status_label=optional_text(roadmap.status_label_en, roadmap.status_label_cy),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_text(roadmap.vision_en, roadmap.vision_cy),
        service_description=optional_text(
            roadmap.service_description_en, roadmap.service_description_cy
        ),
        revision=roadmap.revision,
        can_edit=can_edit,
        can_publish=can_edit and Permission.ROADMAPS_PUBLISH in tenant.permissions,
        has_scratch=can_edit and has_scratch,
    )


def _summary_with_scratch(
    session: Session, tenant: TenantContext, read: ReadRoadmap, *, editable: bool
) -> RoadmapSummary:
    """`_summary` with the caller's own scratch presence, read only when they may edit it."""
    has_scratch = _can_edit(read, editable=editable) and RoadmapScratchesRepository(
        session, tenant.tenant_id, tenant.person_id
    ).exists(read.roadmap.id)
    return _summary(read, tenant, editable=editable, has_scratch=has_scratch)


def _item_entry(
    item: RoadmapItem, tags: list[RoadmapTag], organisation_ids: list[UUID]
) -> RoadmapItemEntry:
    return RoadmapItemEntry(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=LocalisedText(en=item.title_en, cy=item.title_cy),
        description=optional_text(item.description_en, item.description_cy),
        expected_outcome=optional_text(item.expected_outcome_en, item.expected_outcome_cy),
        phase=optional_text(item.phase_en, item.phase_cy),
        details=optional_text(item.details_en, item.details_cy),
        tags=tuple(tags),
        organisation_ids=tuple(organisation_ids),
    )


def item_entries(
    session: Session, tenant: TenantContext, roadmap_ids: Collection[UUID]
) -> dict[UUID, tuple[RoadmapItemEntry, ...]]:
    """Each roadmap's items in page order, each with every link, in three queries in all.

    Every roadmap asked for has its entry, in the order asked, one with no items too.
    """
    items = RoadmapItemsRepository(session, tenant.tenant_id)
    tags: defaultdict[UUID, list[RoadmapTag]] = defaultdict(list)
    for item_id, tag in items.item_tags(roadmap_ids):
        tags[item_id].append(tag_entry(tag))
    organisation_ids: defaultdict[UUID, list[UUID]] = defaultdict(list)
    for item_id, organisation_id in items.item_organisation_ids(roadmap_ids):
        organisation_ids[item_id].append(organisation_id)
    entries: dict[UUID, list[RoadmapItemEntry]] = {roadmap_id: [] for roadmap_id in roadmap_ids}
    for item in items.in_page_order(roadmap_ids):
        entries[item.roadmap_id].append(_item_entry(item, tags[item.id], organisation_ids[item.id]))
    return {roadmap_id: tuple(listed) for roadmap_id, listed in entries.items()}


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_),
# beside a reused key's: none, from `open_roadmap_change_set`, is also an id already in
# the tenant, and the primary key's an id in another tenant, which answers the same so as
# not to tell the two apart.
ROADMAP_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "uq_roadmaps_tenant_id_slug": ErrorCode.ROADMAP_SHORT_NAME_TAKEN,
    "pk_roadmaps": ErrorCode.IDEMPOTENCY_CONFLICT,
}


@dataclass(frozen=True)
class PublicationPrecondition:
    """Active publication snapshot expected before pinning another (`None` = unpublished)."""

    snapshot_id: UUID | None


def roadmap_now(
    session: Session, tenant: TenantContext, roadmap_id: UUID, *, editable: bool
) -> RoadmapSummary:
    """The roadmap as the session's transaction reads it, given the caller's right to edit it."""
    return _summary_with_scratch(
        session,
        tenant,
        RoadmapsRepository(session, tenant.tenant_id).get(roadmap_id),
        editable=editable,
    )


def roll_back_unchanged(
    session: Session, tenant: TenantContext, roadmap_id: UUID
) -> RoadmapSummary:
    """Rolls back the open of a change already made; the roadmap as it then is.

    No empty change set is kept and the revision stays, so a retry with the key is judged
    afresh (STY-141 D3). Read anew after the rollback in one read-only snapshot, the
    caller's right and scratch presence too.
    """
    session.rollback()
    begin_one_snapshot(session)
    return roadmap_now(
        session, tenant, roadmap_id, editable=can_edit_roadmap(session, tenant, roadmap_id)
    )


def pin_snapshot(  # noqa: PLR0913 - session, scope, snapshot, change set, precondition, repo
    session: Session,
    *,
    tenant_id: UUID,
    roadmap_id: UUID,
    snapshot_id: UUID,
    change_set_id: UUID,
    precondition: PublicationPrecondition | None = None,
    publications: PublicationsRepository | None = None,
) -> bool:
    """Validates and pins `snapshot_id` in the open `'publish'` change set (STY-185 D5, D8).

    Runs `load -> validate -> convergent no-op -> precondition (when supplied) -> end active ->
    insert active`. Returns `False`, writing nothing, when the active publication already
    pins `snapshot_id`. When `publications` is passed, it must be scoped to the same
    `session`, `tenant_id` and `roadmap_id`.
    """
    load_resolved_snapshot(
        session, tenant_id=tenant_id, roadmap_id=roadmap_id, snapshot_id=snapshot_id
    )
    publications = publications or PublicationsRepository(session, tenant_id, roadmap_id)
    active = publications.active()
    if active is not None and active.snapshot_id == snapshot_id:
        return False
    if precondition is not None:
        active_snapshot_id = None if active is None else active.snapshot_id
        if active_snapshot_id != precondition.snapshot_id:
            raise ApiError(ErrorCode.ROADMAP_PUBLICATION_CONFLICT)
    if active is not None:
        publications.end(active.id, change_set_id=change_set_id)
    publications.publish(snapshot_id, change_set_id=change_set_id)
    return True


class RoadmapsService:
    """Lists a tenant's roadmaps and their items for its members, and creates one (ADR-019)."""

    def list_roadmaps(self, tenant: TenantContext) -> tuple[RoadmapSummary, ...]:
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            rights = edit_rights(session, tenant)
            roadmaps = RoadmapsRepository(session, tenant.tenant_id).list_active()
            editable_ids = {read.roadmap.id for read in roadmaps if rights.covers(read.roadmap.id)}
            scratch_ids = (
                RoadmapScratchesRepository(
                    session, tenant.tenant_id, tenant.person_id
                ).roadmap_ids()
                if editable_ids
                else frozenset()
            )
            return tuple(
                _summary(
                    read,
                    tenant,
                    editable=read.roadmap.id in editable_ids,
                    has_scratch=read.roadmap.id in scratch_ids,
                )
                for read in roadmaps
            )

    def list_roadmap_items(self, tenant: TenantContext, roadmap_id: UUID) -> RoadmapItems:
        """The roadmap's revision and its items in page order, each with every link.

        A retired roadmap is seen only by who may edit it, and is otherwise answered as one
        that does not exist (ADR-015 Option 33, STY-137 D4).
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            read = readable_roadmap(session, tenant, roadmap_id)
            return RoadmapItems(
                revision=read.roadmap.revision,
                items=item_entries(session, tenant, [roadmap_id])[roadmap_id],
            )

    def list_tenant_items(self, tenant: TenantContext) -> dict[UUID, RoadmapItems]:
        """Each active roadmap's revision and items, by its id, in the roadmaps list's order.

        The same for every member, whatever their role: a retired roadmap is left out even
        for who may edit it, and nobody's private edits are read (STY-318 S2). The caller may
        have waited seconds for a turn since their membership was resolved, so it is read
        again in the snapshot: one ended meanwhile answers not found, as for any non-member.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            members = TenantAuthorisationRepository(session, tenant.tenant_id)
            if members.caller_role_id(person_id=tenant.person_id) is None:
                raise ApiError(ErrorCode.NOT_FOUND)
            revisions = RoadmapsRepository(session, tenant.tenant_id).active_revisions()
            entries = item_entries(session, tenant, revisions.keys())
            return {
                roadmap_id: RoadmapItems(revision=revision, items=entries[roadmap_id])
                for roadmap_id, revision in revisions.items()
            }

    def create_roadmap(
        self, tenant: TenantContext, *, idempotency_key: UUID, roadmap: NewRoadmap
    ) -> RoadmapSummary:
        """Creates an unpublished roadmap, or replays the request that did (STY-128 S2, S3).

        Its creator is assigned to it when their role holds `roadmaps:edit`; an admin's
        `roadmaps:edit-any` already covers it (ADR-019). Once the open holds the new
        roadmap, the creator's membership is held until the commit, refusing one ended or
        moved to another role meanwhile, a replay included (STY-175). A family or category
        not listed raises `ChoicesNotListedError`, which the route answers as a save's
        (STY-154).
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
        # Held before a replay is answered: a creator demoted meanwhile neither creates nor
        # replays, so no assignment outlives the role that took it (STY-166 D5).
        hold_caller_membership(session, tenant)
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
            has_scratch=False,
        )

    def publish_roadmap(  # noqa: PLR0913 - caller, key, roadmap, snapshot, precondition, note
        self,
        tenant: TenantContext,
        *,
        idempotency_key: UUID,
        roadmap_id: UUID,
        snapshot_id: UUID,
        expected_published_snapshot_id: UUID | None,
        note: str | None = None,
    ) -> RoadmapSummary:
        """Pins a chosen valid v2 snapshot of the roadmap, or replays the request that did.

        Under the roadmap lock (`open_editable_change`), checks edit rights before answering
        any replay (STY-175), loads and validates `snapshot_id` via `pin_snapshot` /
        `load_resolved_snapshot`, converges `200 OK` without a change set when the active
        publication already pins `snapshot_id` (dropping `note`), enforces
        `expected_published_snapshot_id` with `409 roadmap.publication_conflict` otherwise,
        ends any older publication and pins `snapshot_id` in one `'publish'` change set
        (STY-185 S1, S2, D3-D5, D8).
        """
        hashed = request_hash(
            {
                "op": "roadmap.publish",
                "roadmapId": str(roadmap_id),
                "snapshotId": str(snapshot_id),
                "expectedPublishedSnapshotId": _optional_id(expected_published_snapshot_id),
                "note": note,
            }
        )
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_editable_change(
                session,
                tenant,
                roadmap_id,
                "publish",
                idempotency_key=idempotency_key,
                request_hash=hashed,
                note=note,
            )
            if opened.is_replay:
                return roadmap_now(session, tenant, roadmap_id, editable=True)
            if not pin_snapshot(
                session,
                tenant_id=tenant.tenant_id,
                roadmap_id=roadmap_id,
                snapshot_id=snapshot_id,
                change_set_id=opened.change_set_id,
                precondition=PublicationPrecondition(expected_published_snapshot_id),
            ):
                return roll_back_unchanged(session, tenant, roadmap_id)
            return self._sign_off_and_commit(session, tenant, roadmap_id, change_sets, opened)

    def unpublish_roadmap(
        self,
        tenant: TenantContext,
        *,
        idempotency_key: UUID,
        roadmap_id: UUID,
        note: str | None = None,
    ) -> RoadmapSummary:
        """Ends the roadmap's active publication, or replays the request that did (STY-141 S2).

        A roadmap already unpublished keeps no change set and drops `note` (STY-141 D3,
        STY-185 D4).
        """
        hashed = request_hash(
            {
                "op": "roadmap.unpublish",
                "roadmapId": str(roadmap_id),
                "note": note,
            }
        )
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_editable_change(
                session,
                tenant,
                roadmap_id,
                "unpublish",
                idempotency_key=idempotency_key,
                request_hash=hashed,
                note=note,
            )
            if opened.is_replay:
                return roadmap_now(session, tenant, roadmap_id, editable=True)
            publications = PublicationsRepository(session, tenant.tenant_id, roadmap_id)
            active = publications.active()
            if active is None:
                return roll_back_unchanged(session, tenant, roadmap_id)
            publications.end(active.id, change_set_id=opened.change_set_id)
            return self._sign_off_and_commit(session, tenant, roadmap_id, change_sets, opened)

    @staticmethod
    def _sign_off_and_commit(
        session: Session,
        tenant: TenantContext,
        roadmap_id: UUID,
        change_sets: RoadmapChangeSetRepository,
        opened: ChangeSetOpenResult,
    ) -> RoadmapSummary:
        """Signs off and commits the change set; the roadmap as it leaves it.

        The caller's right to edit it was checked under its lock, in this transaction.
        """
        change_sets.sign_off(opened.change_set_id)
        changed = roadmap_now(session, tenant, roadmap_id, editable=True)
        session.commit()
        return changed

    @staticmethod
    def _lock_choices(lists: TenantListsRepository, roadmap: NewRoadmap) -> None:
        """Refuses a family or category not listed, and holds those that are until commit."""
        unlisted: list[ChoiceField] = [
            field
            for field, entry_id, lock in (
                ("familyId", roadmap.family_id, lists.lock_active_family),
                ("categoryId", roadmap.category_id, lists.lock_active_category),
            )
            if entry_id is not None and not lock(entry_id)
        ]
        if unlisted:
            raise ChoicesNotListedError(UnlistedChoices(fields=tuple(unlisted)))

    @staticmethod
    def _replayed(session: Session, tenant: TenantContext, read: ReadRoadmap) -> RoadmapSummary:
        """The roadmap as it is now, if the caller may still see it (ADR-019).

        A retired roadmap is seen only by who may edit it (ADR-015 Option 33).
        """
        editable = can_edit_roadmap(session, tenant, read.roadmap.id)
        if read.roadmap.retired_at is not None and not editable:
            raise ApiError(ErrorCode.NOT_FOUND)
        return _summary_with_scratch(session, tenant, read, editable=editable)


def get_roadmaps_service() -> RoadmapsService:
    return RoadmapsService()


RoadmapsSvc = Annotated[RoadmapsService, Depends(get_roadmaps_service)]
