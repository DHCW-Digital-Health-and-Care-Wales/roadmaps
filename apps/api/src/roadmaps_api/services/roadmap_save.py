"""The save of a person's scratch into its roadmap's shared draft (STY-147, ADR-015 _Editing_).

One transaction under the roadmap's lock, in one `'save'` change set: the caller's scratch,
at the `scratchVersion` they last wrote, merged three ways with the draft
(`roadmap_merge.py`), written whole or not at all, and deleted once saved. `STY-154`'s
route answers each refusal raised here: a scratch not at that version, a merge in
conflict and a list entry not listed each as its own error, beside the `ApiError`s for an
unreadable stored scratch (`409 scratch.unreadable`, via `read_stored_scratch`, STY-183
D3), a roadmap missing, retired or not the caller's to edit and a reused key or an item id
held elsewhere (TM-40). A save may also publish the roadmap, in a `'publish'` change set of
the same batch and transaction (STY-148, ADR-015 Option 26): always, or only if it is
published under the lock (`PublishMode`).
"""

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from enum import Enum, auto
from typing import Annotated, Final, Literal
from uuid import UUID, uuid7

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import RoadmapScratch
from roadmaps_api.repositories.change_set import KeyedChangeSet, RoadmapChangeSetRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.publications import PublicationsRepository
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
    MergeConverged,
    MergeRefused,
    MergeWrites,
    NewItem,
    OrderConflict,
    RoadmapFieldConflict,
    ScratchChanges,
    merge_scratch,
)
from roadmaps_api.services.edit_rights import can_edit_roadmap, lock_editable
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import RoadmapTag
from roadmaps_api.services.roadmap_scratches import read_stored_scratch
from roadmaps_api.services.roadmaps import (
    ChoiceField,
    ChoicesNotListedError,
    RoadmapItemEntry,
    RoadmapSummary,
    UnlistedChoices,
    UnlistedItemChoices,
    item_entries,
    pin_snapshot,
    roadmap_now,
)
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)

# A new item's id another roadmap's item took after the check under the lock answers as
# the check does, whichever of the item's keys PostgreSQL meets first, so neither tells
# another tenant's id from this one's (TM-40).
SAVE_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "pk_roadmap_items": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_roadmap_items_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
}

type ConflictValue = FieldValue | tuple[UUID, ...] | tuple[RoadmapTag, ...]


class ScratchVersionConflictError(Exception):
    """The caller has no scratch of the roadmap at the version they saved, or none at all."""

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
class _ReadDraft:
    """The draft as read under the lock: the merge's view of it, and its items as entries."""

    roadmap: DraftRoadmap
    entries: Mapping[UUID, RoadmapItemEntry]
    contents: Mapping[UUID, ItemContent]

    @property
    def draft(self) -> Draft:
        return Draft(
            roadmap=self.roadmap,
            items=tuple(DraftItem(item_id, content) for item_id, content in self.contents.items()),
        )


def _read_draft(session: Session, tenant: TenantContext, roadmap_id: UUID) -> _ReadDraft:
    """The roadmap and its items as this transaction reads them, after the open's lock."""
    roadmap = RoadmapsRepository(session, tenant.tenant_id).get(roadmap_id).roadmap
    entries = item_entries(session, tenant, [roadmap_id])[roadmap_id]
    return _ReadDraft(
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
        entries={entry.id: entry for entry in entries},
        contents={entry.id: _content(entry) for entry in entries},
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


def _read_scratch(scratch: RoadmapScratch | None, scratch_version: UUID) -> ScratchChanges:
    """The scratch's edits, if it is at `scratch_version`, via the shared stored reader.

    Missing or mismatched versions answer `ScratchVersionConflictError` first; an
    unreadable row at the requested version answers `409 scratch.unreadable` (STY-183 D3).
    """
    if scratch is None or scratch.version != scratch_version:
        raise ScratchVersionConflictError
    return read_stored_scratch(scratch).changes()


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


def _item_links(by_item: Mapping[UUID, frozenset[UUID]]) -> list[ItemLinks]:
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


def _lock_chosen_entries(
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
    chosen = {write.field: write.value for write in writes.roadmap}
    fields: list[ChoiceField] = [
        field
        for field, lock in (
            ("familyId", lists.lock_active_family),
            ("categoryId", lists.lock_active_category),
        )
        if isinstance(entry_id := chosen.get(field), UUID) and not lock(entry_id)
    ]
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
        RoadmapsRepository(session, tenant.tenant_id).write_fields(roadmap_id, writes.roadmap)
    items = RoadmapItemsRepository(session, tenant.tenant_id)
    if writes.removals:
        items.delete(roadmap_id, writes.removals)
    items.write_fields(roadmap_id, writes.items)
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
        items.add(roadmap_id, [(new_item, positions[new_item.id]) for new_item in writes.new_items])
    tags, organisations = links
    items.unlink_tags(roadmap_id, _item_links(tags.removed))
    items.unlink_organisations(roadmap_id, _item_links(organisations.removed))
    items.link_tags(roadmap_id, _item_links(tags.added))
    items.link_organisations(roadmap_id, _item_links(organisations.added))


class PublishMode(Enum):
    """Whether a save also publishes the roadmap, in its transaction (STY-148 D3).

    `NONE` saves alone (`POST …/save`); `IF_PUBLISHED` also publishes when, under the
    roadmap's lock, it is published, never republishing one a co-lead unpublished (D1;
    `republishIfPublished`); `ALWAYS` publishes whatever its state
    (`POST …/save-and-publish`).
    """

    NONE = auto()
    IF_PUBLISHED = auto()
    ALWAYS = auto()


def _request_hash(
    roadmap_id: UUID,
    scratch_version: UUID,
    publish: PublishMode,
    *,
    note: str | None,
) -> bytes:
    """The request's hash, naming its route, mode and note, so a key replays only its own call."""
    request: dict[str, object] = {
        "roadmapId": str(roadmap_id),
        "scratchVersion": str(scratch_version),
        "note": note,
    }
    if publish is PublishMode.ALWAYS:
        return request_hash({"op": "roadmap.save_and_publish", **request})
    return request_hash(
        {
            "op": "roadmap.save",
            **request,
            "republishIfPublished": publish is PublishMode.IF_PUBLISHED,
        }
    )


@dataclass(frozen=True)
class _SaveCall:
    """One call to save: who saves which scratch of which roadmap, under which key and note."""

    tenant: TenantContext
    roadmap_id: UUID
    scratch_version: UUID
    key: str
    hashed: bytes
    note: str | None

    @property
    def may_publish(self) -> bool:
        return Permission.ROADMAPS_PUBLISH in self.tenant.permissions

    def replays(self, kept: KeyedChangeSet) -> bool:
        """Whether the change set kept under the key is this call's, made already."""
        return (
            kept.scope == "roadmap"
            and kept.scope_id == self.roadmap_id
            and kept.kind in {"save", "publish"}
            and kept.actor_person_id == self.tenant.person_id
            and kept.request_hash == self.hashed
        )


def _publish(
    session: Session,
    call: _SaveCall,
    *,
    idempotency_key: str,
    batch_ref: UUID | None,
    note: str | None,
) -> bool:
    """Validates and publishes the roadmap's latest snapshot in a signed-off `'publish'` change set.

    Under the call's request hash, in `batch_ref`'s batch if given, carrying `note` (the
    caller passes `None` when a `'save'` in the batch owns it; STY-224, STY-185 D6). Runs
    `load -> validate (load_resolved_snapshot) -> convergent no-op` via `pin_snapshot`
    (STY-185 D5); an unreadable or pre-v2 snapshot raises `409 roadmap.snapshot_unreadable`,
    rolling back the transaction and keeping the caller's scratch. Returns `False`, keeping
    the change set open to be rolled back, when the roadmap is published at its latest
    snapshot already, which only a call whose save wrote nothing meets.
    """
    change_sets = RoadmapChangeSetRepository(
        session, call.tenant.tenant_id, roadmap_id=call.roadmap_id, kind="publish"
    )
    opened = change_sets.open(
        idempotency_key=idempotency_key,
        request_hash=call.hashed,
        note=note,
        batch_ref=batch_ref,
    )
    publications = PublicationsRepository(session, call.tenant.tenant_id, call.roadmap_id)
    latest = publications.latest_snapshot_id()
    if not pin_snapshot(
        session,
        tenant_id=call.tenant.tenant_id,
        roadmap_id=call.roadmap_id,
        snapshot_id=latest,
        change_set_id=opened.change_set_id,
        publications=publications,
    ):
        return False
    change_sets.sign_off(opened.change_set_id)
    return True


def _commit_and_answer(session: Session, call: _SaveCall) -> RoadmapSummary:
    """Commits what the call wrote; the roadmap as it leaves it, read under the lock."""
    # The statements before wrote past the session's objects: read the roadmap anew.
    session.expire_all()
    saved = roadmap_now(session, call.tenant, call.roadmap_id, editable=True)
    session.commit()
    return saved


class RoadmapSaveService:
    """Saves a person's scratch of a roadmap they may edit into its draft (STY-147).

    And publishes it in the same transaction when asked (STY-148).
    """

    def save_roadmap(  # noqa: PLR0913 - the caller, key, roadmap, scratch, publish mode and note
        self,
        tenant: TenantContext,
        *,
        idempotency_key: UUID,
        roadmap_id: UUID,
        scratch_version: UUID,
        publish: PublishMode = PublishMode.NONE,
        note: str | None = None,
    ) -> RoadmapSummary:
        """Saves the caller's scratch, at `scratch_version`, or replays the call that did.

        A missing or retired roadmap answers `404` to every caller before one they may not
        edit answers `403`, checked before the roadmap's lock and again under it, which
        also refuses a replay (STY-141 D3). Under the lock, a replay is answered before the
        scratch is looked for, since the save it replays deleted it (S1); a key kept for any
        other call answers `409 request.idempotency_conflict`. Otherwise the scratch at that
        version is saved whole, or refused writing nothing and kept: see
        `ScratchVersionConflictError`, `RoadmapSaveConflictError` and
        `ChoicesNotListedError`, `409 scratch.unreadable` (via `read_stored_scratch`,
        STY-183 D3) for an unreadable stored scratch, and `409 request.idempotency_conflict`
        for a new item's id another roadmap holds, in any tenant (TM-40, S2). A save that
        writes nothing keeps no `'save'` change set (S1).

        When `publish` asks for it, the roadmap's latest snapshot is then published in a
        `'publish'` change set of the same batch and transaction, both kept or neither
        (STY-148 S1); a caller without `roadmaps:publish` is refused that with nothing
        written. `note`, when supplied, is hashed into idempotency across every mode,
        stored on `'save'` when `'save'` commits (keeping any paired `'publish'` note
        `None`), stored on `'publish'` when `'save'` converges and only `'publish'`
        commits, and dropped cleanly when the call converges to a no-op (STY-224,
        STY-185 D4, D6).
        """
        call = _SaveCall(
            tenant=tenant,
            roadmap_id=roadmap_id,
            scratch_version=scratch_version,
            key=str(idempotency_key),
            hashed=_request_hash(roadmap_id, scratch_version, publish, note=note),
            note=note,
        )
        with answering_conflicts(SAVE_CONFLICTS), tenant.open_session() as session:
            # Locked first, so a replay of a call still saving waits for it, and the key
            # and publication read below hold until this transaction ends (D4).
            lock_editable(session, tenant, roadmap_id)
            change_sets = RoadmapChangeSetRepository(
                session, tenant.tenant_id, roadmap_id=roadmap_id, kind="save"
            )
            if (kept := change_sets.keyed(call.key)) is not None:
                return self._replayed(session, call, kept, change_sets)
            publishes = publish is PublishMode.ALWAYS or (
                publish is PublishMode.IF_PUBLISHED
                and PublicationsRepository(session, tenant.tenant_id, roadmap_id).active()
                is not None
            )
            if publishes and not call.may_publish:
                raise ApiError(ErrorCode.FORBIDDEN)
            return self._save(session, call, change_sets, publishes=publishes)

    def _save(
        self,
        session: Session,
        call: _SaveCall,
        change_sets: RoadmapChangeSetRepository,
        *,
        publishes: bool,
    ) -> RoadmapSummary:
        """Saves the scratch under the key, then publishes in the same batch if asked.

        The `'save'` opens in a savepoint, so a save that converges rolls back to it and
        still holds the roadmap's lock to publish under the key itself (D4).
        """
        tenant, roadmap_id = call.tenant, call.roadmap_id
        batch_ref = uuid7() if publishes else None
        savepoint = session.begin_nested()
        opened = change_sets.open(
            idempotency_key=call.key,
            request_hash=call.hashed,
            note=call.note,
            batch_ref=batch_ref,
        )

        scratches = RoadmapScratchesRepository(session, tenant.tenant_id, tenant.person_id)
        changes = _read_scratch(scratches.get(roadmap_id), call.scratch_version)
        new_item_ids = [new_item.id for new_item in changes.new_items]
        if new_item_ids and RoadmapItemsRepository(session, tenant.tenant_id).ids_taken_elsewhere(
            roadmap_id, new_item_ids
        ):
            raise ApiError(ErrorCode.IDEMPOTENCY_CONFLICT)

        read = _read_draft(session, tenant, roadmap_id)
        outcome = merge_scratch(read.draft, changes)
        if isinstance(outcome, MergeRefused):
            raise RoadmapSaveConflictError(_conflicts(outcome, read))
        if isinstance(outcome, MergeConverged):
            savepoint.rollback()
            return self._converged(session, call, scratches, publishes=publishes)

        links = (
            _link_changes(
                outcome,
                "tagIds",
                lambda item_id: read.contents[item_id].tag_ids,
                lambda item: item.tag_ids,
            ),
            _link_changes(
                outcome,
                "organisationIds",
                lambda item_id: read.contents[item_id].organisation_ids,
                lambda item: item.organisation_ids,
            ),
        )
        _lock_chosen_entries(TenantListsRepository(session, tenant.tenant_id), outcome, *links)
        _apply(session, tenant, roadmap_id, writes=outcome, read=read, links=links)
        change_sets.sign_off(opened.change_set_id)
        savepoint.commit()
        if publishes:
            # Always published: the save just stored a snapshot newer than any pinned.
            # Paired `'publish'` keeps `note=None` so history avoids duplicating the save's
            # note (STY-224, STY-185 D6).
            _publish(
                session, call, idempotency_key=f"{call.key}:publish", batch_ref=batch_ref, note=None
            )
        # A `PUT …/scratch` landing since the read gave the scratch a new version: that
        # scratch is newer than this save, so the save is refused and it stays.
        if not scratches.delete(roadmap_id, version=call.scratch_version):
            raise ScratchVersionConflictError
        return _commit_and_answer(session, call)

    @staticmethod
    def _replayed(
        session: Session,
        call: _SaveCall,
        kept: KeyedChangeSet,
        change_sets: RoadmapChangeSetRepository,
    ) -> RoadmapSummary:
        """The roadmap as it is now, if the change set kept under the key is this call's.

        The caller's right to edit it was checked under the lock; a call that published,
        under the key or its own derived key, is replayed only to who may still publish.
        """
        if not call.replays(kept):
            raise ApiError(ErrorCode.IDEMPOTENCY_CONFLICT)
        published = kept.kind == "publish" or change_sets.keyed(f"{call.key}:publish") is not None
        if published and not call.may_publish:
            raise ApiError(ErrorCode.FORBIDDEN)
        return roadmap_now(session, call.tenant, call.roadmap_id, editable=True)

    @staticmethod
    def _converged(
        session: Session,
        call: _SaveCall,
        scratches: RoadmapScratchesRepository,
        *,
        publishes: bool,
    ) -> RoadmapSummary:
        """A call whose save writes nothing: published under its key, or nothing kept.

        Its `'save'` already rolled back to its savepoint, the roadmap's lock still held. A
        call that publishes a roadmap not yet published at its latest snapshot publishes it
        under the key itself (D4); any other rolls back so no change set is kept and a retry
        with the key is judged afresh (STY-147 S1), then deletes the scratch at the version
        saved before reading the roadmap and caller scratch presence so `hasScratch` reflects
        the deletion (STY-183 D7). A scratch written since stays and answers `hasScratch: true`.
        """
        if publishes and _publish(
            session, call, idempotency_key=call.key, batch_ref=None, note=call.note
        ):
            scratches.delete(call.roadmap_id, version=call.scratch_version)
            return _commit_and_answer(session, call)
        session.rollback()
        scratches.delete(call.roadmap_id, version=call.scratch_version)
        editable = can_edit_roadmap(session, call.tenant, call.roadmap_id)
        current = roadmap_now(session, call.tenant, call.roadmap_id, editable=editable)
        session.commit()
        return current


def get_roadmap_save_service() -> RoadmapSaveService:
    return RoadmapSaveService()


RoadmapSaveSvc = Annotated[RoadmapSaveService, Depends(get_roadmap_save_service)]
