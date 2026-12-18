"""Shared list-entries-by-ID lookup for stored roadmap snapshots (STY-184 D6, STY-185 D5).

Reads one tenant's current list rows (active and retired) by ID in deterministic bytewise
order so `PublicReadService`, `GET …/snapshots/{snapshotId}` and publish-time validation
(`STY-185`) resolve list names identically while staying separate from `PublicReadRepository`.
Filters explicitly on `tenant_id` beside forced row-level security and works under both
`roadmaps_site_reader` and `roadmaps_app`. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from typing import Final
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from roadmaps_api.models import Category, Family, Organisation, Tag

# Byte by byte, whatever the database's own collation: every reader sees one order.
BYTEWISE: Final = "C"


class SnapshotListsRepository:
    """One tenant's current families, categories, tags and organisations, fetched by ID."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def families(self, ids: Collection[UUID]) -> Sequence[Family]:
        """The families of `ids`, active or retired."""
        if not ids:
            return ()
        return self._session.scalars(
            select(Family).where(Family.tenant_id == self._tenant_id, Family.id.in_(ids))
        ).all()

    def categories(self, ids: Collection[UUID]) -> Sequence[Category]:
        """The categories of `ids`, active or retired."""
        if not ids:
            return ()
        return self._session.scalars(
            select(Category).where(Category.tenant_id == self._tenant_id, Category.id.in_(ids))
        ).all()

    def tags(self, ids: Collection[UUID]) -> Sequence[Tag]:
        """The tags of `ids`, active or retired, by lower-cased English name, then by it."""
        if not ids:
            return ()
        return self._session.scalars(
            select(Tag)
            .where(Tag.tenant_id == self._tenant_id, Tag.id.in_(ids))
            .order_by(
                func.lower(Tag.name_en).collate(BYTEWISE), Tag.name_en.collate(BYTEWISE), Tag.id
            )
        ).all()

    def organisations(self, ids: Collection[UUID]) -> Sequence[Organisation]:
        """The organisations of `ids`, active or retired, national first, then by code."""
        if not ids:
            return ()
        return self._session.scalars(
            select(Organisation)
            .where(Organisation.tenant_id == self._tenant_id, Organisation.id.in_(ids))
            .order_by(
                Organisation.national.desc(), Organisation.code.collate(BYTEWISE), Organisation.id
            )
        ).all()
