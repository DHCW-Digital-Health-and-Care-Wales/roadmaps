"""Pure v2 roadmap snapshot parser and current-list resolver (STY-184 D6, D7; STY-185 D5).

Tests the shared `roadmap_snapshot` module with no database or HTTP layer: v2 schema
validation (requiring `short_name` and `items[].id`, ignoring `retired_at` and unknown
keys), item page ordering, list-entry rank ordering and deduplication, and every closed
`Unreadable` refusal reason (`schema_version`, `content`, `list_entry`).
"""

from collections.abc import Callable, Collection, Sequence
from datetime import date
from typing import Any
from uuid import UUID, uuid7

import pytest

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, Organisation, Tag
from roadmaps_api.roadmap_snapshot import (
    ROADMAP_SNAPSHOT_VERSION,
    ResolvedSnapshotLists,
    Unreadable,
    UnreadableSnapshotError,
    parse_roadmap_snapshot,
    resolve_roadmap_snapshot,
)


class _StubListReader:
    """In-memory `SnapshotListReader` returning entries in the caller's given order."""

    def __init__(
        self,
        *,
        families: Sequence[Family] = (),
        categories: Sequence[Category] = (),
        tags: Sequence[Tag] = (),
        organisations: Sequence[Organisation] = (),
    ) -> None:
        self._families = tuple(families)
        self._categories = tuple(categories)
        self._tags = tuple(tags)
        self._organisations = tuple(organisations)
        self.requested: dict[str, frozenset[UUID]] = {}

    def families(self, ids: Collection[UUID]) -> Sequence[Family]:
        self.requested["families"] = frozenset(ids)
        return [entry for entry in self._families if entry.id in ids]

    def categories(self, ids: Collection[UUID]) -> Sequence[Category]:
        self.requested["categories"] = frozenset(ids)
        return [entry for entry in self._categories if entry.id in ids]

    def tags(self, ids: Collection[UUID]) -> Sequence[Tag]:
        self.requested["tags"] = frozenset(ids)
        return [entry for entry in self._tags if entry.id in ids]

    def organisations(self, ids: Collection[UUID]) -> Sequence[Organisation]:
        self.requested["organisations"] = frozenset(ids)
        return [entry for entry in self._organisations if entry.id in ids]


def _item_payload(
    *,
    item_id: UUID | None = None,
    placement: str = "now",
    position: int = 1,
    tag_ids: Sequence[UUID] = (),
    organisation_ids: Sequence[UUID] = (),
) -> dict[str, Any]:
    return {
        "id": str(item_id or uuid7()),
        "placement": placement,
        "position": position,
        "title_en": f"{placement} {position}",
        "title_cy": None,
        "description_en": None,
        "description_cy": None,
        "expected_outcome_en": None,
        "expected_outcome_cy": None,
        "phase_en": None,
        "phase_cy": None,
        "details_en": None,
        "details_cy": None,
        "tag_ids": [str(tag_id) for tag_id in tag_ids],
        "organisation_ids": [str(org_id) for org_id in organisation_ids],
    }


def _snapshot_payload(
    *,
    family_id: UUID | None = None,
    category_id: UUID | None = None,
    items: Sequence[dict[str, Any]] = (),
) -> dict[str, Any]:
    return {
        "short_name": "Community Nursing",
        "slug": "community-nursing",
        "title_en": "Community Nursing",
        "title_cy": "Nyrsio Cymunedol",
        "family_id": None if family_id is None else str(family_id),
        "category_id": None if category_id is None else str(category_id),
        "status_label_en": "Beta",
        "status_label_cy": None,
        "product_lead": "A Lead",
        "last_updated": "2026-11-01",
        "vision_en": "Better care",
        "vision_cy": "Gwell gofal",
        "service_description_en": None,
        "service_description_cy": None,
        "retired_at": "2026-12-01T00:00:00.000000Z",
        "items": list(items),
    }


def test_parse_and_resolve_orders_items_and_resolves_lists_by_reader_rank() -> None:
    tenant_id = uuid7()
    snapshot_id = uuid7()
    family = Family(
        id=uuid7(), tenant_id=tenant_id, name_en="Digital", name_cy="Digidol", colour="#12a3c9"
    )
    category = Category(
        id=uuid7(),
        tenant_id=tenant_id,
        key="community",
        position=2,
        name_en="Community",
        name_cy=None,
    )
    tag_first = Tag(id=uuid7(), tenant_id=tenant_id, name_en="Alpha", name_cy=None)
    tag_second = Tag(id=uuid7(), tenant_id=tenant_id, name_en="Zeta", name_cy="Zeta cy")
    org_national = Organisation(
        id=uuid7(),
        tenant_id=tenant_id,
        key="z9",
        code="Z9",
        short_name="All Wales",
        name_en="All Wales",
        name_cy=None,
        national=True,
    )
    org_local = Organisation(
        id=uuid7(),
        tenant_id=tenant_id,
        key="a1",
        code="A1",
        short_name="Local",
        name_en="Local Board",
        name_cy=None,
        national=False,
    )

    later_id, now_2_id, now_1_id = uuid7(), uuid7(), uuid7()
    raw = _snapshot_payload(
        family_id=family.id,
        category_id=category.id,
        items=[
            _item_payload(item_id=later_id, placement="later", position=1),
            _item_payload(item_id=now_2_id, placement="now", position=2),
            _item_payload(
                item_id=now_1_id,
                placement="now",
                position=1,
                # Out of rank order with duplicates: resolver deduplicates and keeps reader rank.
                tag_ids=[tag_second.id, tag_first.id, tag_second.id],
                organisation_ids=[org_local.id, org_national.id, org_local.id],
            ),
        ],
    )
    raw["future_extra_key"] = "ignored"

    parsed = parse_roadmap_snapshot(ROADMAP_SNAPSHOT_VERSION, raw, snapshot_id=snapshot_id)
    reader = _StubListReader(
        families=[family],
        categories=[category],
        tags=[tag_first, tag_second],
        organisations=[org_national, org_local],
    )
    lists = ResolvedSnapshotLists.read(reader, (parsed,))
    resolved = resolve_roadmap_snapshot(parsed, lists, snapshot_id=snapshot_id)

    assert resolved.short_name == "Community Nursing"
    assert resolved.slug == "community-nursing"
    assert resolved.title == LocalisedText(en="Community Nursing", cy="Nyrsio Cymunedol")
    assert resolved.family is family
    assert resolved.category is category
    assert resolved.status_label == LocalisedText(en="Beta", cy=None)
    assert resolved.product_lead == "A Lead"
    assert resolved.last_updated == date(2026, 11, 1)
    assert resolved.vision == LocalisedText(en="Better care", cy="Gwell gofal")
    assert resolved.service_description is None
    assert [item.id for item in resolved.items] == [now_1_id, now_2_id, later_id]
    assert [item.position for item in resolved.items] == [1, 2, 1]
    assert resolved.items[0].tags == (tag_first, tag_second)
    assert resolved.items[0].organisations == (org_national, org_local)
    assert reader.requested == {
        "families": frozenset({family.id}),
        "categories": frozenset({category.id}),
        "tags": frozenset({tag_first.id, tag_second.id}),
        "organisations": frozenset({org_national.id, org_local.id}),
    }


def test_parse_and_resolve_accepts_minimal_v2_snapshot_with_all_optional_fields_null() -> None:
    """Pins the minimum v2 fields shared with `PublicReadService` (optional fields nullable)."""
    item_id = uuid7()
    minimal_raw = {
        "short_name": "Min",
        "slug": "min",
        "title_en": "Minimal",
        "title_cy": None,
        "family_id": None,
        "category_id": None,
        "status_label_en": None,
        "status_label_cy": None,
        "product_lead": None,
        "last_updated": None,
        "vision_en": None,
        "vision_cy": None,
        "service_description_en": None,
        "service_description_cy": None,
        "items": [_item_payload(item_id=item_id, placement="now", position=1)],
    }

    parsed = parse_roadmap_snapshot(ROADMAP_SNAPSHOT_VERSION, minimal_raw)
    reader = _StubListReader()
    resolved = resolve_roadmap_snapshot(parsed, ResolvedSnapshotLists.read(reader, (parsed,)))

    assert resolved.short_name == "Min"
    assert resolved.family is None
    assert resolved.category is None
    assert resolved.status_label is None
    assert resolved.product_lead is None
    assert resolved.last_updated is None
    assert resolved.vision is None
    assert resolved.service_description is None
    assert len(resolved.items) == 1
    assert resolved.items[0].id == item_id
    assert resolved.items[0].tags == ()
    assert resolved.items[0].organisations == ()
    assert reader.requested == {
        "families": frozenset(),
        "categories": frozenset(),
        "tags": frozenset(),
        "organisations": frozenset(),
    }


@pytest.mark.parametrize("schema_version", [1, 3, 0])
def test_parse_refuses_non_v2_schema_version(schema_version: int) -> None:
    snapshot_id = uuid7()
    with pytest.raises(UnreadableSnapshotError) as caught:
        parse_roadmap_snapshot(schema_version, _snapshot_payload(), snapshot_id=snapshot_id)

    assert caught.value.reason is Unreadable.SCHEMA_VERSION
    assert caught.value.snapshot_id == snapshot_id


@pytest.mark.parametrize(
    "mutate",
    [
        pytest.param(lambda d: d.pop("short_name"), id="missing short_name"),
        pytest.param(lambda d: d.pop("items"), id="missing items"),
        pytest.param(lambda d: d["items"][0].pop("id"), id="missing items[].id"),
        pytest.param(
            lambda d: d["items"][0].update(placement="someday"),
            id="invalid placement",
        ),
        pytest.param(
            lambda d: d["items"][0].update(position="not-an-int"),
            id="non-integer position",
        ),
        pytest.param(lambda d: d.update(family_id="not-a-uuid"), id="invalid family UUID"),
        pytest.param(lambda d: d.update(last_updated="not-a-date"), id="invalid last_updated"),
        pytest.param(lambda d: d.update(title_en=123), id="non-string title_en"),
    ],
)
def test_parse_refuses_corrupt_v2_content(mutate: Callable[[dict[str, Any]], object]) -> None:
    snapshot_id = uuid7()
    payload = _snapshot_payload(items=[_item_payload()])
    mutate(payload)

    with pytest.raises(UnreadableSnapshotError) as caught:
        parse_roadmap_snapshot(ROADMAP_SNAPSHOT_VERSION, payload, snapshot_id=snapshot_id)

    assert caught.value.reason is Unreadable.CONTENT
    assert caught.value.snapshot_id == snapshot_id


@pytest.mark.parametrize(
    "build_payload",
    [
        pytest.param(lambda missing: _snapshot_payload(family_id=missing), id="family"),
        pytest.param(lambda missing: _snapshot_payload(category_id=missing), id="category"),
        pytest.param(
            lambda missing: _snapshot_payload(items=[_item_payload(tag_ids=[missing])]),
            id="tag",
        ),
        pytest.param(
            lambda missing: _snapshot_payload(items=[_item_payload(organisation_ids=[missing])]),
            id="organisation",
        ),
    ],
)
def test_resolve_refuses_missing_list_entry(
    build_payload: Callable[[UUID], dict[str, Any]],
) -> None:
    snapshot_id = uuid7()
    raw = build_payload(uuid7())

    parsed = parse_roadmap_snapshot(ROADMAP_SNAPSHOT_VERSION, raw, snapshot_id=snapshot_id)
    lists = ResolvedSnapshotLists.read(_StubListReader(), (parsed,))

    with pytest.raises(UnreadableSnapshotError) as caught:
        resolve_roadmap_snapshot(parsed, lists, snapshot_id=snapshot_id)

    assert caught.value.reason is Unreadable.LIST_ENTRY
    assert caught.value.snapshot_id == snapshot_id
