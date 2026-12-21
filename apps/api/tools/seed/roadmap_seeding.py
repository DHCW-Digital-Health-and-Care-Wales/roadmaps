"""Roadmap, assignment, timeline-event and validated private-scratch seeding.

Private companion to `tools.seed.seeder`: owns `_SeededRoadmap` state tracking from initial
`import`/`create` through assignments, ordered `SaveEvent`/`PublishEvent`/`UnpublishEvent`/
`RetireEvent` replay and `RoadmapScratchPayload`-validated scratch rows.
"""

from collections import defaultdict
from collections.abc import Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, assert_never
from uuid import UUID

from sqlalchemy import Integer, Text, Uuid, column, delete, update, values
from sqlalchemy.orm import Session

from roadmaps_api.authz import SHIPPED_ROLES, Permission, ShippedRoleKey
from roadmaps_api.models import (
    ItemOrganisation,
    ItemTag,
    Person,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    RoadmapScratch,
    Tenant,
)
from roadmaps_api.repositories.change_set import PersonRoadmapChangeKind
from roadmaps_api.scratch_payload import SCRATCH_SCHEMA_VERSION, RoadmapScratchPayload
from roadmaps_api.short_name import short_name_slug
from tools.seed.deterministic import ANCHOR_TIME, deterministic_uuidv7
from tools.seed.factories import (
    ChangeSetRequest,
    ItemOrganisationInput,
    ItemTagInput,
    PublicationInput,
    RoadmapAssignmentInput,
    RoadmapInput,
    RoadmapItemInput,
    create_item_organisation,
    create_item_tag,
    create_publication,
    create_roadmap,
    create_roadmap_assignment,
    create_roadmap_item,
    end_publication,
    latest_roadmap_snapshot_id,
    person_access_change_set,
    person_roadmap_change_set,
    system_roadmap_change_set,
)
from tools.seed.personas import TENANT_PRIMARY_ADMIN
from tools.seed.roadmaps import (
    Bilingual,
    PublishEvent,
    RetireEvent,
    RoadmapEvent,
    RoadmapItemEdit,
    RoadmapItemSpec,
    RoadmapScratchSpec,
    RoadmapSpec,
    SaveEvent,
    ScratchItemEditSpec,
    ScratchNewItemSpec,
    ScratchRoadmapEditSpec,
    TenantRoadmapsSpec,
    UnpublishEvent,
)
from tools.seed.tenants import TENANT_ROADMAPS


@dataclass(frozen=True)
class TenantListIds:
    """A tenant's seeded lists: organisations by code, the others by English name."""

    families: dict[str, UUID]
    categories: dict[str, UUID]
    organisations: dict[str, UUID]
    tags: dict[str, UUID]


@dataclass(frozen=True)
class SeedContext:
    """Shared database session, clock, deterministic seed and resolved tenant/person maps."""

    session: Session
    seed: int
    now: datetime
    tenants: dict[str, Tenant]
    people: dict[str, Person]
    active_roles: Mapping[tuple[str, str], ShippedRoleKey]


@dataclass(frozen=True)
class _TenantScope:
    ctx: SeedContext
    tenant: Tenant
    lists: TenantListIds


@dataclass
class _SeededRoadmap:
    """A seeded roadmap's live ORM state, snapshots by label, items and active publication."""

    row: Roadmap
    items: dict[str, RoadmapItem] = field(default_factory=dict)
    placements: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))
    item_tags: dict[str, list[str]] = field(default_factory=dict)
    item_orgs: dict[str, list[str]] = field(default_factory=dict)
    snapshots: dict[str, UUID] = field(default_factory=dict)
    publication: Publication | None = None
    active_leads: set[str] = field(default_factory=set)


def assert_can_create_roadmap(
    active_roles: Mapping[tuple[str, str], ShippedRoleKey],
    tenant_slug: str,
    persona_key: str,
) -> ShippedRoleKey:
    """Verifies `persona_key` holds `roadmaps:create` in `tenant_slug`, returning their role."""
    role = active_roles.get((tenant_slug, persona_key))
    if role is None or Permission.ROADMAPS_CREATE not in SHIPPED_ROLES[role]:
        msg = f"Persona {persona_key!r} cannot create roadmaps in {tenant_slug}"
        raise ValueError(msg)
    return role


def assert_can_edit_roadmap(
    active_roles: Mapping[tuple[str, str], ShippedRoleKey],
    tenant_slug: str,
    persona_key: str,
    *,
    slug: str,
    active_leads: set[str],
) -> ShippedRoleKey:
    """Verifies `persona_key` may edit `tenant_slug/slug`, returning their active role."""
    role = active_roles.get((tenant_slug, persona_key))
    perms = frozenset() if role is None else SHIPPED_ROLES[role]
    can_edit = Permission.ROADMAPS_EDIT_ANY in perms or (
        Permission.ROADMAPS_EDIT in perms and persona_key in active_leads
    )
    if role is None or not can_edit:
        msg = f"Persona {persona_key!r} cannot edit {tenant_slug}/{slug}"
        raise ValueError(msg)
    return role


def _pair(value: Bilingual | None) -> tuple[str | None, str | None]:
    return (None, None) if value is None else (value.en, value.cy)


def _roadmap_input(
    scope: _TenantScope, spec: RoadmapSpec, *, roadmap_id: UUID, at: datetime
) -> RoadmapInput:
    status_en, status_cy = _pair(spec.status_label)
    vision_en, vision_cy = _pair(spec.vision)
    service_en, service_cy = _pair(spec.service_description)
    return RoadmapInput(
        tenant_id=scope.tenant.id,
        roadmap_id=roadmap_id,
        short_name=spec.short_name,
        slug=spec.slug,
        title_en=spec.title.en,
        title_cy=spec.title.cy,
        family_id=None if spec.family is None else scope.lists.families[spec.family],
        category_id=None if spec.category is None else scope.lists.categories[spec.category],
        status_label_en=status_en,
        status_label_cy=status_cy,
        product_lead=spec.product_lead,
        last_updated=spec.last_updated,
        vision_en=vision_en,
        vision_cy=vision_cy,
        service_description_en=service_en,
        service_description_cy=service_cy,
        created_at=at,
    )


def _link_item_tags(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    item_key: str,
    tags: tuple[str, ...],
    *,
    at: datetime,
) -> None:
    # 1 ms offset keeps link ID order matching written order (including non-alphabetical; STY-136).
    roadmap = seeded.row
    item_row = seeded.items[item_key]
    for index, tag in enumerate(tags):
        create_item_tag(
            scope.ctx.session,
            ItemTagInput(
                tenant_id=scope.tenant.id,
                roadmap_id=roadmap.id,
                item_id=item_row.id,
                tag_id=scope.lists.tags[tag],
                created_at=at,
                item_tag_id=deterministic_uuidv7(
                    f"item-tag:{scope.tenant.slug}:{roadmap.slug}:{item_key}:{tag}",
                    at + timedelta(milliseconds=index),
                ),
            ),
        )


def _link_item_organisations(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    item_key: str,
    organisations: tuple[str, ...],
    *,
    at: datetime,
) -> None:
    roadmap = seeded.row
    item_row = seeded.items[item_key]
    for index, code in enumerate(organisations):
        create_item_organisation(
            scope.ctx.session,
            ItemOrganisationInput(
                tenant_id=scope.tenant.id,
                roadmap_id=roadmap.id,
                item_id=item_row.id,
                organisation_id=scope.lists.organisations[code],
                created_at=at,
                item_organisation_id=deterministic_uuidv7(
                    f"item-organisation:{scope.tenant.slug}:{roadmap.slug}:{item_key}:{code}",
                    at + timedelta(milliseconds=index),
                ),
            ),
        )


def _seed_roadmap_items(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    items: tuple[RoadmapItemSpec, ...],
    *,
    at: datetime,
) -> None:
    """Appends each item to its placement inside an open change set on `seeded.row`."""
    roadmap = seeded.row
    for item in items:
        if item.key in seeded.items:
            msg = f"Duplicate item key {item.key!r} on {scope.tenant.slug}/{roadmap.slug}"
            raise ValueError(msg)
        placement_keys = seeded.placements[item.placement]
        key = f"{scope.tenant.slug}:{roadmap.slug}:{item.key}"
        description_en, description_cy = _pair(item.description)
        outcome_en, outcome_cy = _pair(item.expected_outcome)
        phase_en, phase_cy = _pair(item.phase)
        details_en, details_cy = _pair(item.details)
        row = create_roadmap_item(
            scope.ctx.session,
            RoadmapItemInput(
                tenant_id=scope.tenant.id,
                roadmap_id=roadmap.id,
                placement=item.placement,
                position=len(placement_keys) + 1,
                title_en=item.title.en,
                title_cy=item.title.cy,
                description_en=description_en,
                description_cy=description_cy,
                expected_outcome_en=outcome_en,
                expected_outcome_cy=outcome_cy,
                phase_en=phase_en,
                phase_cy=phase_cy,
                details_en=details_en,
                details_cy=details_cy,
                created_at=at,
                item_id=deterministic_uuidv7(f"roadmap-item:{key}", at),
            ),
        )
        seeded.items[item.key] = row
        _link_item_tags(scope, seeded, item.key, item.tags, at=at)
        _link_item_organisations(scope, seeded, item.key, item.organisations, at=at)
        placement_keys.append(item.key)
        seeded.item_tags[item.key] = list(item.tags)
        seeded.item_orgs[item.key] = list(item.organisations)


@contextmanager
def _event_change_set(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    event: RoadmapEvent,
    *,
    event_index: int,
    kind: PersonRoadmapChangeKind,
) -> Generator[UUID]:
    ctx, tenant, roadmap = scope.ctx, scope.tenant, seeded.row
    role = assert_can_edit_roadmap(
        ctx.active_roles,
        tenant.slug,
        event.persona_key,
        slug=roadmap.slug,
        active_leads=seeded.active_leads,
    )
    if kind in {"publish", "unpublish"} and Permission.ROADMAPS_PUBLISH not in SHIPPED_ROLES[role]:
        msg = f"Persona {event.persona_key!r} cannot publish {tenant.slug}/{roadmap.slug}"
        raise ValueError(msg)
    with person_roadmap_change_set(
        ctx.session,
        tenant.id,
        ctx.people[event.persona_key].id,
        roadmap.id,
        ChangeSetRequest.seeded(
            ctx.seed,
            f"seed:{tenant.slug}:event:{roadmap.slug}:{event_index}:{kind}",
            note=event.note,
        ),
        kind=kind,
    ) as change_set_id:
        yield change_set_id


def _end_active_publication(
    scope: _TenantScope, seeded: _SeededRoadmap, *, change_set_id: UUID, at: datetime
) -> None:
    if seeded.publication is not None:
        end_publication(
            scope.ctx.session,
            seeded.publication,
            ended_by_change_set_id=change_set_id,
            ended_at=at,
        )
        seeded.publication = None


def _apply_item_edit(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    edit: RoadmapItemEdit,
    *,
    at: datetime,
) -> None:
    row = seeded.items[edit.key]
    if edit.expected_outcome is not None:
        row.expected_outcome_en, row.expected_outcome_cy = _pair(edit.expected_outcome)
    if edit.phase is not None:
        row.phase_en, row.phase_cy = _pair(edit.phase)
    if edit.details is not None:
        row.details_en, row.details_cy = _pair(edit.details)
    if edit.placement is not None and edit.placement != row.placement:
        seeded.placements[row.placement].remove(edit.key)
        seeded.placements[edit.placement].append(edit.key)
    if edit.tags is not None:
        scope.ctx.session.execute(
            delete(ItemTag).where(
                ItemTag.tenant_id == scope.tenant.id,
                ItemTag.roadmap_id == seeded.row.id,
                ItemTag.item_id == row.id,
            )
        )
        scope.ctx.session.flush()
        _link_item_tags(scope, seeded, edit.key, edit.tags, at=at)
        seeded.item_tags[edit.key] = list(edit.tags)
    if edit.organisations is not None:
        scope.ctx.session.execute(
            delete(ItemOrganisation).where(
                ItemOrganisation.tenant_id == scope.tenant.id,
                ItemOrganisation.roadmap_id == seeded.row.id,
                ItemOrganisation.item_id == row.id,
            )
        )
        scope.ctx.session.flush()
        _link_item_organisations(scope, seeded, edit.key, edit.organisations, at=at)
        seeded.item_orgs[edit.key] = list(edit.organisations)
    row.updated_at = at


def _sync_item_positions(scope: _TenantScope, seeded: _SeededRoadmap, *, at: datetime) -> None:
    """Reconciles changed `(placement, position)` pairs in one statement (deferrable key)."""
    session = scope.ctx.session
    moves: list[tuple[UUID, str, int, RoadmapItem]] = []
    for placement, keys in seeded.placements.items():
        for position, key in enumerate(keys, start=1):
            row = seeded.items[key]
            if row.placement != placement or row.position != position:
                moves.append((row.id, placement, position, row))
    if not moves:
        return
    session.flush()
    moved = values(
        column("id", Uuid),
        column("placement", Text),
        column("position", Integer),
        name="moved",
    ).data([(item_id, placement, position) for item_id, placement, position, _ in moves])
    session.execute(
        update(RoadmapItem)
        .where(
            RoadmapItem.tenant_id == scope.tenant.id,
            RoadmapItem.roadmap_id == seeded.row.id,
            RoadmapItem.id == moved.c.id,
        )
        .values(placement=moved.c.placement, position=moved.c.position, updated_at=at)
        .execution_options(synchronize_session=False)
    )
    for _id, _placement, _position, row in moves:
        session.refresh(row)


def _apply_save_metadata(roadmap: Roadmap, event: SaveEvent, *, at: datetime) -> None:
    changed = False
    if event.status_label is not None:
        roadmap.status_label_en, roadmap.status_label_cy = _pair(event.status_label)
        changed = True
    if event.last_updated is not None:
        roadmap.last_updated = event.last_updated
        changed = True
    if event.vision is not None:
        roadmap.vision_en, roadmap.vision_cy = _pair(event.vision)
        changed = True
    if changed:
        roadmap.updated_at = at


def _apply_save_event(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    event: SaveEvent,
    *,
    event_index: int,
    at: datetime,
) -> None:
    session, tenant, roadmap = scope.ctx.session, scope.tenant, seeded.row
    with _event_change_set(scope, seeded, event, event_index=event_index, kind="save"):
        _apply_save_metadata(roadmap, event, at=at)
        for key in event.removed_items:
            row = seeded.items.pop(key)
            seeded.placements[row.placement].remove(key)
            seeded.item_tags.pop(key, None)
            seeded.item_orgs.pop(key, None)
            session.delete(row)
        if event.removed_items:
            session.flush()
        for edit in event.updated_items:
            _apply_item_edit(scope, seeded, edit, at=at)
        for placement, ordered_keys in event.reordered_placements:
            current = seeded.placements[placement]
            if set(ordered_keys) != set(current) or len(ordered_keys) != len(current):
                msg = (
                    f"Reorder for {tenant.slug}/{roadmap.slug}/{placement} does not match "
                    f"current items {current!r}: got {ordered_keys!r}"
                )
                raise ValueError(msg)
            seeded.placements[placement] = list(ordered_keys)
        _sync_item_positions(scope, seeded, at=at)
        if event.added_items:
            _seed_roadmap_items(scope, seeded, event.added_items, at=at)
    snapshot_id = latest_roadmap_snapshot_id(session, tenant.id, roadmap.id)
    seeded.snapshots["latest"] = snapshot_id
    if event.label is not None:
        seeded.snapshots[event.label] = snapshot_id


def _apply_publish_event(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    event: PublishEvent,
    *,
    event_index: int,
    at: datetime,
) -> None:
    target_key = "latest" if event.snapshot_label is None else event.snapshot_label
    snapshot_id = seeded.snapshots[target_key]
    with _event_change_set(
        scope, seeded, event, event_index=event_index, kind="publish"
    ) as change_set_id:
        _end_active_publication(scope, seeded, change_set_id=change_set_id, at=at)
        seeded.publication = create_publication(
            scope.ctx.session,
            PublicationInput(
                tenant_id=scope.tenant.id,
                roadmap_id=seeded.row.id,
                snapshot_id=snapshot_id,
                published_by_change_set_id=change_set_id,
                published_at=at,
                publication_id=deterministic_uuidv7(
                    f"publication:{scope.tenant.slug}:{seeded.row.slug}:{event_index}", at
                ),
            ),
        )


def _apply_unpublish_event(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    event: UnpublishEvent,
    *,
    event_index: int,
    at: datetime,
) -> None:
    if seeded.publication is None:
        msg = f"Cannot unpublish {scope.tenant.slug}/{seeded.row.slug}: no active publication"
        raise ValueError(msg)
    with _event_change_set(
        scope, seeded, event, event_index=event_index, kind="unpublish"
    ) as change_set_id:
        _end_active_publication(scope, seeded, change_set_id=change_set_id, at=at)


def _apply_retire_event(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    event: RetireEvent,
    *,
    event_index: int,
    at: datetime,
) -> None:
    with _event_change_set(
        scope, seeded, event, event_index=event_index, kind="retire"
    ) as change_set_id:
        seeded.row.retired_at = at
        seeded.row.updated_at = at
        # A retired roadmap is never left published (ADR-015 _Publication_).
        _end_active_publication(scope, seeded, change_set_id=change_set_id, at=at)


def _seed_roadmap_assignments(
    scope: _TenantScope,
    spec: TenantRoadmapsSpec,
    roadmaps: dict[str, _SeededRoadmap],
    *,
    at: datetime,
) -> None:
    """Assigns each lead, then ends any marked `ended` in a second access change set."""
    ctx, tenant = scope.ctx, scope.tenant
    admin_id = ctx.people[TENANT_PRIMARY_ADMIN[tenant.slug]].id
    ended: list[RoadmapAssignment] = []
    with person_access_change_set(
        ctx.session,
        tenant.id,
        admin_id,
        ChangeSetRequest.seeded(
            ctx.seed, f"seed:{tenant.slug}:assignments", note=f"Assign {tenant.slug} leads"
        ),
    ):
        for index, assignment in enumerate(spec.assignments):
            assigned_at = at + timedelta(seconds=index)
            seeded = roadmaps[assignment.slug]
            if assignment.persona_key in seeded.active_leads:
                msg = (
                    f"{assignment.persona_key!r} is already assigned to "
                    f"{tenant.slug}/{assignment.slug} (auto-assigned on create)"
                )
                raise ValueError(msg)
            row = create_roadmap_assignment(
                ctx.session,
                RoadmapAssignmentInput(
                    tenant_id=tenant.id,
                    roadmap_id=seeded.row.id,
                    person_id=ctx.people[assignment.persona_key].id,
                    created_at=assigned_at,
                    assignment_id=deterministic_uuidv7(
                        f"roadmap-assignment:{tenant.slug}:{assignment.slug}:"
                        f"{assignment.persona_key}",
                        assigned_at,
                    ),
                ),
            )
            if assignment.ended:
                ended.append(row)
            else:
                seeded.active_leads.add(assignment.persona_key)
    if not ended:
        return
    ended_at = at + timedelta(minutes=15)
    with person_access_change_set(
        ctx.session,
        tenant.id,
        admin_id,
        ChangeSetRequest.seeded(
            ctx.seed, f"seed:{tenant.slug}:end-assignments", note=f"End {tenant.slug} leads"
        ),
    ):
        for row in ended:
            row.ended_at = ended_at
            row.updated_at = ended_at


def _scratch_roadmap_changes(roadmap: Roadmap, edit: ScratchRoadmapEditSpec) -> dict[str, Any]:
    changes: dict[str, Any] = {}
    if edit.status_label is not None:
        changes["statusLabel"] = {"base": roadmap.status_label_en, "value": edit.status_label}
    if edit.product_lead is not None:
        changes["productLead"] = {"base": roadmap.product_lead, "value": edit.product_lead}
    if edit.vision is not None:
        changes["vision"] = {"base": roadmap.vision_en, "value": edit.vision}
    if edit.last_updated is not None:
        changes["lastUpdated"] = {
            "base": None if roadmap.last_updated is None else roadmap.last_updated.isoformat(),
            "value": edit.last_updated.isoformat(),
            "overwrite": False,
        }
    return changes


def _resolve_tag_id(name: str, lists: TenantListIds, pending_tags: dict[str, UUID]) -> str:
    return str(pending_tags[name]) if name in pending_tags else str(lists.tags[name])


def _scratch_item_change(
    seeded: _SeededRoadmap,
    edit: ScratchItemEditSpec,
    lists: TenantListIds,
    pending_tags: dict[str, UUID],
) -> dict[str, Any]:
    item = seeded.items[edit.key]
    fields: dict[str, Any] = {}
    if edit.description is not None:
        fields["description"] = {"base": item.description_en, "value": edit.description}
    if edit.expected_outcome is not None:
        fields["expectedOutcome"] = {
            "base": item.expected_outcome_en,
            "value": edit.expected_outcome,
        }
    if edit.phase is not None:
        fields["phase"] = {"base": item.phase_en, "value": edit.phase}
    if edit.placement is not None:
        fields["placement"] = {"base": item.placement, "value": edit.placement}
    if edit.tags is not None:
        fields["tagIds"] = {
            "base": [str(lists.tags[name]) for name in seeded.item_tags[edit.key]],
            "value": [_resolve_tag_id(name, lists, pending_tags) for name in edit.tags],
        }
    return {"itemId": str(item.id), "fields": fields}


def _baseline_text(en: str | None, cy: str | None) -> dict[str, str | None] | None:
    return None if en is None else {"en": en, "cy": cy}


def _scratch_removal(seeded: _SeededRoadmap, item_key: str, lists: TenantListIds) -> dict[str, Any]:
    item = seeded.items[item_key]
    return {
        "itemId": str(item.id),
        "baseline": {
            "placement": item.placement,
            "title": {"en": item.title_en, "cy": item.title_cy},
            "description": _baseline_text(item.description_en, item.description_cy),
            "expectedOutcome": _baseline_text(item.expected_outcome_en, item.expected_outcome_cy),
            "phase": _baseline_text(item.phase_en, item.phase_cy),
            "details": _baseline_text(item.details_en, item.details_cy),
            "tagIds": [str(lists.tags[name]) for name in seeded.item_tags[item_key]],
            "organisationIds": [
                str(lists.organisations[code]) for code in seeded.item_orgs[item_key]
            ],
        },
    }


def _scratch_new_item(
    scope: _TenantScope,
    spec: RoadmapScratchSpec,
    item: ScratchNewItemSpec,
    pending_tags: dict[str, UUID],
    *,
    at: datetime,
) -> dict[str, Any]:
    item_id = deterministic_uuidv7(
        f"scratch-item:{scope.tenant.slug}:{spec.slug}:{spec.persona_key}:{item.key}", at
    )
    return {
        "id": str(item_id),
        "title": item.title,
        "placement": item.placement,
        "description": item.description,
        "tagIds": [_resolve_tag_id(name, scope.lists, pending_tags) for name in item.tags],
        "organisationIds": [str(scope.lists.organisations[code]) for code in item.organisations],
    }


def _build_scratch_payload(
    scope: _TenantScope,
    seeded: _SeededRoadmap,
    spec: RoadmapScratchSpec,
    *,
    at: datetime,
) -> dict[str, Any]:
    pending_tags = {
        name: deterministic_uuidv7(
            f"scratch-tag:{scope.tenant.slug}:{seeded.row.slug}:{spec.persona_key}:{name}",
            at + timedelta(milliseconds=index),
        )
        for index, name in enumerate(spec.new_tags)
    }
    raw: dict[str, Any] = {
        "roadmap": (
            {} if spec.roadmap is None else _scratch_roadmap_changes(seeded.row, spec.roadmap)
        ),
        "items": [
            _scratch_item_change(seeded, edit, scope.lists, pending_tags)
            for edit in spec.item_edits
        ],
        "newItems": [
            _scratch_new_item(
                scope, spec, item, pending_tags, at=at + timedelta(milliseconds=index)
            )
            for index, item in enumerate(spec.new_items)
        ],
        "orders": [
            {
                "placement": placement,
                "base": [str(seeded.items[key].id) for key in seeded.placements[placement]],
                "items": [str(seeded.items[key].id) for key in ordered_keys],
            }
            for placement, ordered_keys in spec.reordered_placements
        ],
        "removals": [_scratch_removal(seeded, key, scope.lists) for key in spec.removed_items],
        "newTags": [
            {"id": str(tag_id), "name": {"en": name, "cy": None}}
            for name, tag_id in pending_tags.items()
        ],
    }
    return RoadmapScratchPayload.model_validate(raw).stored_payload()


def _seed_roadmap_scratches(
    scope: _TenantScope,
    spec: TenantRoadmapsSpec,
    roadmaps: dict[str, _SeededRoadmap],
    *,
    at: datetime,
) -> None:
    """Seeds validated private scratches, verifying each owner can currently edit its roadmap."""
    ctx, tenant = scope.ctx, scope.tenant
    for index, scratch_spec in enumerate(spec.scratches):
        seeded = roadmaps[scratch_spec.slug]
        ctx.session.refresh(seeded.row)
        if seeded.row.retired_at is not None:
            msg = f"Cannot seed scratch on retired roadmap {tenant.slug}/{scratch_spec.slug}"
            raise ValueError(msg)
        assert_can_edit_roadmap(
            ctx.active_roles,
            tenant.slug,
            scratch_spec.persona_key,
            slug=scratch_spec.slug,
            active_leads=seeded.active_leads,
        )
        scratch_at = at + timedelta(minutes=index)
        payload = _build_scratch_payload(scope, seeded, scratch_spec, at=scratch_at)
        ctx.session.add(
            RoadmapScratch(
                tenant_id=tenant.id,
                roadmap_id=seeded.row.id,
                person_id=ctx.people[scratch_spec.persona_key].id,
                schema_version=SCRATCH_SCHEMA_VERSION,
                base_revision=seeded.row.revision,
                version=deterministic_uuidv7(
                    f"roadmap-scratch:{tenant.slug}:{scratch_spec.slug}:{scratch_spec.persona_key}",
                    scratch_at,
                ),
                payload=payload,
                warned_at=None,
                created_at=scratch_at,
                updated_at=scratch_at,
            )
        )
        ctx.session.flush()


def _validate_person_created_roadmap(tenant_slug: str, spec: RoadmapSpec) -> None:
    """Checks a `created_by` spec matches `services.roadmaps.NewRoadmap` (empty, slug matches)."""
    expected_slug = short_name_slug(spec.short_name)
    if spec.slug != expected_slug:
        msg = (
            f"Person-created roadmap {tenant_slug}/{spec.slug} must match "
            f"short_name_slug({spec.short_name!r}) == {expected_slug!r}"
        )
        raise ValueError(msg)
    if (
        spec.items
        or spec.status_label is not None
        or spec.last_updated is not None
        or spec.vision is not None
        or spec.service_description is not None
    ):
        msg = (
            f"Person-created roadmap {tenant_slug}/{spec.slug} cannot seed items or "
            "post-create fields in its 'create' change set; move them to its first SaveEvent"
        )
        raise ValueError(msg)


def _seed_initial_roadmap(
    scope: _TenantScope, roadmap_spec: RoadmapSpec, *, at: datetime
) -> _SeededRoadmap:
    ctx, tenant = scope.ctx, scope.tenant
    roadmap_id = deterministic_uuidv7(f"roadmap:{tenant.slug}:{roadmap_spec.slug}", at)
    request = ChangeSetRequest.seeded(
        ctx.seed,
        f"seed:{tenant.slug}:roadmap:{roadmap_spec.slug}",
        note=f"Seed {tenant.slug} roadmap {roadmap_spec.slug}",
    )
    creator_role: ShippedRoleKey | None = None
    if roadmap_spec.created_by is None:
        change_set = system_roadmap_change_set(ctx.session, tenant.id, roadmap_id, request)
    else:
        creator_role = assert_can_create_roadmap(
            ctx.active_roles, tenant.slug, roadmap_spec.created_by
        )
        _validate_person_created_roadmap(tenant.slug, roadmap_spec)
        change_set = person_roadmap_change_set(
            ctx.session,
            tenant.id,
            ctx.people[roadmap_spec.created_by].id,
            roadmap_id,
            request,
            kind="create",
        )
    with change_set:
        row = create_roadmap(
            ctx.session, _roadmap_input(scope, roadmap_spec, roadmap_id=roadmap_id, at=at)
        )
        seeded = _SeededRoadmap(row=row)
        _seed_roadmap_items(scope, seeded, roadmap_spec.items, at=at)
    # Mirror `services.roadmaps.create_roadmap`: a Product Lead creator is auto-assigned
    # in a follow-up access change set immediately after the `'create'` change set signs off.
    if (
        roadmap_spec.created_by is not None
        and creator_role is not None
        and Permission.ROADMAPS_EDIT in SHIPPED_ROLES[creator_role]
    ):
        creator_id = ctx.people[roadmap_spec.created_by].id
        with person_access_change_set(
            ctx.session,
            tenant.id,
            creator_id,
            ChangeSetRequest.seeded(
                ctx.seed,
                f"seed:{tenant.slug}:roadmap:{roadmap_spec.slug}:access",
                note=f"Auto-assign creator on {tenant.slug}/{roadmap_spec.slug}",
            ),
        ):
            create_roadmap_assignment(
                ctx.session,
                RoadmapAssignmentInput(
                    tenant_id=tenant.id,
                    roadmap_id=row.id,
                    person_id=creator_id,
                    created_at=at,
                    assignment_id=deterministic_uuidv7(
                        f"roadmap-assignment:{tenant.slug}:{roadmap_spec.slug}:"
                        f"{roadmap_spec.created_by}",
                        at,
                    ),
                ),
            )
            seeded.active_leads.add(roadmap_spec.created_by)
    initial_snapshot = latest_roadmap_snapshot_id(ctx.session, tenant.id, roadmap_id)
    seeded.snapshots["initial"] = initial_snapshot
    seeded.snapshots["latest"] = initial_snapshot
    return seeded


def seed_tenant_roadmaps(
    ctx: SeedContext, tenant_slug: str, lists: TenantListIds, *, minute_offset: int
) -> None:
    """Seeds initial roadmaps, assignments, event timelines and validated private scratches."""
    scope = _TenantScope(ctx=ctx, tenant=ctx.tenants[tenant_slug], lists=lists)
    spec = TENANT_ROADMAPS[tenant_slug]
    created_at = ANCHOR_TIME + timedelta(hours=5, minutes=minute_offset)
    roadmaps: dict[str, _SeededRoadmap] = {}
    for index, roadmap_spec in enumerate(spec.roadmaps):
        roadmaps[roadmap_spec.slug] = _seed_initial_roadmap(
            scope, roadmap_spec, at=created_at + timedelta(seconds=index)
        )

    _seed_roadmap_assignments(scope, spec, roadmaps, at=created_at + timedelta(minutes=30))

    # Timestamps stay strictly ordered and collision-free while each tenant has < 60 roadmaps
    # and each roadmap has < 24 events (scratches start at `timeline_start + 1 day`).
    timeline_start = created_at + timedelta(hours=1)
    for roadmap_index, roadmap_spec in enumerate(spec.roadmaps):
        seeded = roadmaps[roadmap_spec.slug]
        for event_index, event in enumerate(roadmap_spec.events, start=1):
            event_at = timeline_start + timedelta(
                hours=event_index, minutes=roadmap_index, seconds=event_index
            )
            match event:
                case SaveEvent():
                    _apply_save_event(scope, seeded, event, event_index=event_index, at=event_at)
                case PublishEvent():
                    _apply_publish_event(scope, seeded, event, event_index=event_index, at=event_at)
                case UnpublishEvent():
                    _apply_unpublish_event(
                        scope, seeded, event, event_index=event_index, at=event_at
                    )
                case RetireEvent():
                    _apply_retire_event(scope, seeded, event, event_index=event_index, at=event_at)
                case _:
                    assert_never(event)

    _seed_roadmap_scratches(scope, spec, roadmaps, at=timeline_start + timedelta(days=1))
