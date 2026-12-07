"""The save of a person's scratch into its roadmap's shared draft (STY-147, ADR-015 _Editing_).

One transaction under the roadmap's lock, in one `'save'` change set: the caller's scratch,
at the `scratchVersion` they last wrote, merged three ways with the draft
(`roadmap_merge.py`), written whole or not at all, and deleted once saved. `STY-154`'s
route answers each refusal raised here: a scratch not at that version, a merge in
conflict and a list entry not listed each as its own error, beside the `ApiError`s for a
roadmap missing, retired or not the caller's to edit and for a reused key or an item id
held elsewhere (TM-40).
"""

import logging
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from typing import Any, Final, Literal
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.orm import Session

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import RoadmapScratch
from roadmaps_api.repositories.change_set import RoadmapChangeSetRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.roadmap_items import (
    ItemLinks,
    ItemPosition,
    RoadmapItemsRepository,
)
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository
from roadmaps_api.roadmap_merge import (
    Draft,
    DraftItem,
    DraftRoadmap,
    FieldValue,
    ItemContent,
    ItemField,
    ItemFieldWrite,
    MergeConverged,
    MergeRefused,
    MergeWrites,
    NewItem,
    OrderConflict,
    RoadmapField,
    RoadmapFieldConflict,
    RoadmapFieldWrite,
    ScratchChanges,
    merge_scratch,
)
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.services.edit_rights import can_edit_roadmap, refuse_unless_editable
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import RoadmapTag
from roadmaps_api.services.roadmaps import (
    RoadmapItemEntry,
    RoadmapSummary,
    item_entries,
    roadmap_now,
)
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)

logger = logging.getLogger(__name__)

# A new item's id another tenant's item took after the check under the lock answers as the
# check does, so neither tells another tenant's id from this one's (TM-40).
SAVE_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "pk_roadmap_items": ErrorCode.IDEMPOTENCY_CONFLICT,
}

# Each field a save writes: its English column, and the Welsh column cleared with it when
# the English is (STY-147 D4). Never `retired_at` or `published`.
_ROADMAP_COLUMNS: Final[Mapping[RoadmapField, tuple[str, str | None]]] = {
    "title": ("title_en", None),
    "statusLabel": ("status_label_en", "status_label_cy"),
    "productLead": ("product_lead", None),
    "vision": ("vision_en", "vision_cy"),
    "serviceDescription": ("service_description_en", "service_description_cy"),
    "familyId": ("family_id", None),
    "categoryId": ("category_id", None),
    "lastUpdated": ("last_updated", None),
}
_ITEM_COLUMNS: Final[Mapping[ItemField, tuple[str, str | None]]] = {
    "title": ("title_en", None),
    "description": ("description_en", "description_cy"),
    "expectedOutcome": ("expected_outcome_en", "expected_outcome_cy"),
    "phase": ("phase_en", "phase_cy"),
    "details": ("details_en", "details_cy"),
}

type ChoiceField = Literal["familyId", "categoryId"]
type ConflictValue = FieldValue | tuple[UUID, ...] | tuple[RoadmapTag, ...]


class ScratchVersionConflictError(Exception):
    """The caller has no scratch of the roadmap at the version they saved, or none at all.

    Also a scratch the save cannot read, which only a new write of it mends.
    """

    def __init__(self) -> None:
        super().__init__("The scratch is not at the version saved.")


@dataclass(frozen=True)
class SaveItemConflict:
    """An item's field someone else changed since its base: only the value it holds now.

    Tags as entries, by name, and organisations as ids, by id.
    """

    item_id: UUID
    field: ItemField
    current: ConflictValue


@dataclass(frozen=True)
class SaveRemovalConflict:
    """An item removed that someone else changed since it was loaded: the item as it is now."""

    item_id: UUID
    current: RoadmapItemEntry


@dataclass(frozen=True)
class SaveConflicts:
    """What refused a save in conflict: the draft's values alone, never the scratch's."""

    roadmap_conflicts: tuple[RoadmapFieldConflict, ...]
    item_conflicts: tuple[SaveItemConflict, ...]
    order_conflicts: tuple[OrderConflict, ...]
    removal_conflicts: tuple[SaveRemovalConflict, ...]
    missing_item_ids: tuple[UUID, ...]


class RoadmapSaveConflictError(Exception):
    """The save conflicts with the draft, or edits an item it no longer holds."""

    def __init__(self, conflicts: SaveConflicts) -> None:
        super().__init__("The save conflicts with the draft.")
        self.conflicts = conflicts


@dataclass(frozen=True)
class UnlistedItemChoices:
    """The tags and organisations newly given an item, new or not, that are not listed."""

    item_id: UUID
    tag_ids: tuple[UUID, ...]
    organisation_ids: tuple[UUID, ...]


@dataclass(frozen=True)
class UnlistedChoices:
    """Each list entry the save newly chose that the tenant does not list, or has retired."""

    fields: tuple[ChoiceField, ...]
    items: tuple[UnlistedItemChoices, ...]


class ChoicesNotListedError(Exception):
    """The save newly chose a family, category, tag or organisation not listed."""

    def __init__(self, unlisted: UnlistedChoices) -> None:
        super().__init__("The save chose entries not listed.")
        self.unlisted = unlisted


@dataclass(frozen=True)
class _ReadDraft:
    """The draft as read under the lock: the merge's view of it, and its items as entries."""

    draft: Draft
    entries: Mapping[UUID, RoadmapItemEntry]

    def tag_ids(self, item_id: UUID) -> frozenset[UUID]:
        return frozenset(tag.id for tag in self.entries[item_id].tags)

    def organisation_ids(self, item_id: UUID) -> frozenset[UUID]:
        return frozenset(self.entries[item_id].organisation_ids)


def _read_draft(session: Session, tenant: TenantContext, roadmap_id: UUID) -> _ReadDraft:
    """The roadmap and its items as this transaction reads them, after the open's lock."""
    roadmap = RoadmapsRepository(session, tenant.tenant_id).get(roadmap_id).roadmap
    entries = item_entries(session, tenant, roadmap_id)
    return _ReadDraft(
        draft=Draft(
            roadmap=DraftRoadmap(
                title=roadmap.title_en,
                status_label=roadmap.status_label_en,
                product_lead=roadmap.product_lead,
                vision=roadmap.vision_en,
                service_description=roadmap.service_description_en,
                family_id=roadmap.family_id,
                category_id=roadmap.category_id,
                last_updated=roadmap.last_updated,
            ),
            items=tuple(DraftItem(entry.id, _content(entry)) for entry in entries),
        ),
        entries={entry.id: entry for entry in entries},
    )


def _content(entry: RoadmapItemEntry) -> ItemContent:
    return ItemContent(
        placement=entry.placement,
        title=entry.title,
        description=entry.description,
        expected_outcome=entry.expected_outcome,
        phase=entry.phase,
        details=entry.details,
        tag_ids=frozenset(tag.id for tag in entry.tags),
        organisation_ids=frozenset(entry.organisation_ids),
    )


def _scratch_changes(
    tenant: TenantContext, scratch: RoadmapScratch | None, scratch_version: UUID
) -> ScratchChanges:
    """The scratch's edits, if it is at `scratch_version`; parsed again, trusting none of it.

    The database holds a payload only to "a JSON object of at most 2 MiB" (STY-143), so it
    passes the bounded model for its schema version again (`delivery-notes.md`), the
    details' length before their pattern and `lastUpdated` against UTC+14's today
    (CHO-005). One the save cannot read is refused as a scratch to write again, and logged
    without its content.
    """
    if scratch is None or scratch.version != scratch_version:
        raise ScratchVersionConflictError
    if scratch.schema_version != SCRATCH_SCHEMA_VERSION:
        _log_unreadable(tenant, "schema_version")
        raise ScratchVersionConflictError
    try:
        payload = RoadmapScratchPayload.model_validate(scratch.payload)
    except ValidationError:
        _log_unreadable(tenant, "payload")
        raise ScratchVersionConflictError from None
    return payload.changes()


def _log_unreadable(tenant: TenantContext, reason: str) -> None:
    logger.warning(
        "roadmap_save.scratch_unreadable",
        extra={
            "tenant_id": str(tenant.tenant_id),
            "person_id": str(tenant.person_id),
            "reason": reason,
        },
    )


def _conflicts(refused: MergeRefused, read: _ReadDraft) -> SaveConflicts:
    return SaveConflicts(
        roadmap_conflicts=refused.roadmap_conflicts,
        item_conflicts=tuple(
            SaveItemConflict(
                conflict.item_id,
                conflict.field,
                _conflict_value(read.entries[conflict.item_id], conflict.field, conflict.current),
            )
            for conflict in refused.item_conflicts
        ),
        order_conflicts=refused.order_conflicts,
        removal_conflicts=tuple(
            SaveRemovalConflict(conflict.item_id, read.entries[conflict.item_id])
            for conflict in refused.removal_conflicts
        ),
        missing_item_ids=refused.missing_item_ids,
    )


def _conflict_value(
    entry: RoadmapItemEntry, field: ItemField, current: FieldValue
) -> ConflictValue:
    """The value an item holds now as the conflict gives it: tags as entries."""
    if field == "tagIds":
        return entry.tags
    if field == "organisationIds":
        return entry.organisation_ids
    return current


@dataclass(frozen=True)
class _LinkChanges:
    """One list's entries a save adds to and removes from each item, new items included.

    By item, in the order written, then the new items in theirs.
    """

    added: Mapping[UUID, frozenset[UUID]]
    removed: Mapping[UUID, frozenset[UUID]]

    def links(self, by_item: Mapping[UUID, frozenset[UUID]]) -> list[ItemLinks]:
        return [ItemLinks(item_id, entry_ids) for item_id, entry_ids in by_item.items()]


def _link_changes(
    writes: MergeWrites,
    field: Literal["tagIds", "organisationIds"],
    held: Callable[[UUID], frozenset[UUID]],
    named: Callable[[NewItem], frozenset[UUID]],
) -> _LinkChanges:
    """How the save changes each item's entries of one list, from the sets it writes."""
    added: dict[UUID, frozenset[UUID]] = {}
    removed: dict[UUID, frozenset[UUID]] = {}
    for write in writes.items:
        if write.field == field and isinstance(write.value, frozenset):
            now = held(write.item_id)
            if entries := write.value - now:
                added[write.item_id] = entries
            if entries := now - write.value:
                removed[write.item_id] = entries
    for new_item in writes.new_items:
        if entries := named(new_item):
            added[new_item.id] = entries
    return _LinkChanges(added=added, removed=removed)


def _refuse_unlisted(
    lists: TenantListsRepository,
    writes: MergeWrites,
    tags: _LinkChanges,
    organisations: _LinkChanges,
) -> None:
    """Locks each list entry the save newly chooses `FOR SHARE`, refusing any not listed.

    Newly chosen: a family or category written, a tag or organisation added to an item,
    and every one a new item names. An entry the draft already holds, retired or not, is
    kept as it is (ADR-015). Families, categories, organisations, then tags, each by id,
    so writers naming the same entries never deadlock.
    """
    fields: list[ChoiceField] = []
    for write in writes.roadmap:
        if write.field == "familyId" and isinstance(write.value, UUID):
            if not lists.lock_active_family(write.value):
                fields.append("familyId")
        elif (
            write.field == "categoryId"
            and isinstance(write.value, UUID)
            and not lists.lock_active_category(write.value)
        ):
            fields.append("categoryId")
    listed_organisations = lists.lock_active_organisations(
        frozenset().union(*organisations.added.values())
    )
    listed_tags = lists.lock_active_tags(frozenset().union(*tags.added.values()))
    items: list[UnlistedItemChoices] = []
    for item_id in dict.fromkeys([*tags.added, *organisations.added]):
        unlisted_tags = tags.added.get(item_id, frozenset()) - listed_tags
        unlisted_organisations = (
            organisations.added.get(item_id, frozenset()) - listed_organisations
        )
        if unlisted_tags or unlisted_organisations:
            items.append(
                UnlistedItemChoices(
                    item_id,
                    tag_ids=tuple(sorted(unlisted_tags)),
                    organisation_ids=tuple(sorted(unlisted_organisations)),
                )
            )
    if fields or items:
        raise ChoicesNotListedError(UnlistedChoices(fields=tuple(fields), items=tuple(items)))


def _columns(
    writes: Iterable[RoadmapFieldWrite | ItemFieldWrite],
    names: Mapping[Any, tuple[str, str | None]],
) -> dict[str, Any]:
    """The columns the writes set, a cleared English field's Welsh with it (STY-147 D4)."""
    columns: dict[str, Any] = {}
    for write in writes:
        english, welsh = names[write.field]
        columns[english] = write.value
        if write.clears_welsh and welsh is not None:
            columns[welsh] = None
    return columns


def _apply(  # noqa: PLR0913 - the merge's writes, the draft read and each list's link changes
    session: Session,
    tenant: TenantContext,
    roadmap_id: UUID,
    *,
    writes: MergeWrites,
    read: _ReadDraft,
    links: tuple[_LinkChanges, _LinkChanges],
) -> None:
    """Writes what the merge found, in the open change set: fields, items, positions, links.

    `links` are the tags' changes, then the organisations'.
    """
    if writes.roadmap:
        RoadmapsRepository(session, tenant.tenant_id).change(
            roadmap_id, _columns(writes.roadmap, _ROADMAP_COLUMNS)
        )
    items = RoadmapItemsRepository(session, tenant.tenant_id)
    if writes.removals:
        items.delete(roadmap_id, writes.removals)
    edited: dict[UUID, list[ItemFieldWrite]] = {}
    for write in writes.items:
        if write.field in _ITEM_COLUMNS:
            edited.setdefault(write.item_id, []).append(write)
    for item_id, item_writes in edited.items():
        items.change(roadmap_id, item_id, _columns(item_writes, _ITEM_COLUMNS))
    # Each item of a placement whose items change, at its place once merged: those read
    # are moved where they differ, in one statement, and the new ones inserted there.
    positions = {
        item_id: ItemPosition(item_id, placement.placement, position)
        for placement in writes.placements
        for item_id, position in placement.positions
    }
    moved = [
        at
        for item_id, at in positions.items()
        if (entry := read.entries.get(item_id)) is not None
        and (entry.placement, entry.position) != (at.placement, at.position)
    ]
    if moved:
        items.move(roadmap_id, moved)
    if writes.new_items:
        items.add(
            roadmap_id,
            [_new_item_columns(new_item, positions[new_item.id]) for new_item in writes.new_items],
        )
    tags, organisations = links
    items.unlink_tags(roadmap_id, tags.links(tags.removed))
    items.unlink_organisations(roadmap_id, organisations.links(organisations.removed))
    items.link_tags(roadmap_id, tags.links(tags.added))
    items.link_organisations(roadmap_id, organisations.links(organisations.added))


def _new_item_columns(new_item: NewItem, at: ItemPosition) -> dict[str, Any]:
    return {
        "id": new_item.id,
        "placement": at.placement,
        "position": at.position,
        "title_en": new_item.title,
        "description_en": new_item.description,
        "expected_outcome_en": new_item.expected_outcome,
        "phase_en": new_item.phase,
        "details_en": new_item.details,
    }


class RoadmapSaveService:
    """Saves a person's scratch of a roadmap they may edit into its draft (STY-147)."""

    def save_roadmap(
        self,
        tenant: TenantContext,
        *,
        idempotency_key: UUID,
        roadmap_id: UUID,
        scratch_version: UUID,
    ) -> RoadmapSummary:
        """Saves the caller's scratch, at `scratch_version`, or replays the save that did.

        A missing or retired roadmap answers `404` to every caller before one they may not
        edit answers `403`, checked before the open and again under its lock, which also
        refuses a replay (STY-141 D3). A replay is answered before the scratch is looked
        for, since the save it replays deleted it (S1). Otherwise the scratch at that
        version is saved whole, or refused writing nothing and kept: see
        `ScratchVersionConflictError`, `RoadmapSaveConflictError` and
        `ChoicesNotListedError`, and `409 request.idempotency_conflict` for a new item's id
        another roadmap holds, in any tenant (TM-40, S2). A save that writes nothing keeps
        no change set and deletes the scratch alone (S1).
        """
        with answering_conflicts(SAVE_CONFLICTS), tenant.open_session() as session:
            refuse_unless_editable(session, tenant, roadmap_id)
            change_sets = RoadmapChangeSetRepository(
                session, tenant.tenant_id, roadmap_id=roadmap_id, kind="save"
            )
            opened = change_sets.open(
                idempotency_key=str(idempotency_key),
                request_hash=request_hash(
                    {
                        "op": "roadmap.save",
                        "roadmapId": str(roadmap_id),
                        "scratchVersion": str(scratch_version),
                    }
                ),
            )
            refuse_unless_editable(session, tenant, roadmap_id)
            if opened.is_replay:
                return roadmap_now(session, tenant, roadmap_id, editable=True)

            scratches = RoadmapScratchesRepository(session, tenant.tenant_id, tenant.person_id)
            changes = _scratch_changes(tenant, scratches.get(roadmap_id), scratch_version)
            new_item_ids = [new_item.id for new_item in changes.new_items]
            if new_item_ids and RoadmapItemsRepository(
                session, tenant.tenant_id
            ).ids_taken_elsewhere(roadmap_id, new_item_ids):
                raise ApiError(ErrorCode.IDEMPOTENCY_CONFLICT)

            read = _read_draft(session, tenant, roadmap_id)
            outcome = merge_scratch(read.draft, changes)
            if isinstance(outcome, MergeRefused):
                raise RoadmapSaveConflictError(_conflicts(outcome, read))
            if isinstance(outcome, MergeConverged):
                return self._converged(session, tenant, roadmap_id, scratches, scratch_version)

            links = (
                _link_changes(outcome, "tagIds", read.tag_ids, lambda item: item.tag_ids),
                _link_changes(
                    outcome,
                    "organisationIds",
                    read.organisation_ids,
                    lambda item: item.organisation_ids,
                ),
            )
            _refuse_unlisted(TenantListsRepository(session, tenant.tenant_id), outcome, *links)
            _apply(session, tenant, roadmap_id, writes=outcome, read=read, links=links)
            change_sets.sign_off(opened.change_set_id)
            # A `PUT …/scratch` landing since the read gave the scratch a new version: that
            # scratch is newer than this save, so the save is refused and it stays.
            if not scratches.delete(roadmap_id, version=scratch_version):
                raise ScratchVersionConflictError
            # The statements above wrote past the session's objects: read the roadmap anew.
            session.expire_all()
            saved = roadmap_now(session, tenant, roadmap_id, editable=True)
            session.commit()
            return saved

    @staticmethod
    def _converged(
        session: Session,
        tenant: TenantContext,
        roadmap_id: UUID,
        scratches: RoadmapScratchesRepository,
        scratch_version: UUID,
    ) -> RoadmapSummary:
        """Rolls back the open of a save that writes nothing; deletes the scratch alone.

        No empty change set is kept and the revision stays, so a retry with the key is
        judged afresh, and finds no scratch (STY-147 S1, STY-141 D3). The scratch is
        deleted only at the version saved: one written since stays. Read anew after the
        rollback, the caller's right too.
        """
        session.rollback()
        scratches.delete(roadmap_id, version=scratch_version)
        current = roadmap_now(
            session, tenant, roadmap_id, editable=can_edit_roadmap(session, tenant, roadmap_id)
        )
        session.commit()
        return current
