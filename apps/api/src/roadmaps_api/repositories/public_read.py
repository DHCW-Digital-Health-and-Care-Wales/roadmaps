"""What the public read finds, as the site reader (ADR-017 _STY-157 amendments_).

A tenant by its exact slug, then the tenant's active publications with the snapshot each
pins, and the list entries those snapshots name, retired ones included. Row-level
security shows `roadmaps_site_reader` only active publications and their snapshots, but
the four lists whole within the tenant (ADR-015 _STY-157 amendments_), so every list read
here takes the ids a published snapshot names; the reads name the tenant too. Never ends
a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from roadmaps_api.database import PUBLIC_TENANT_SLUG_SETTING
from roadmaps_api.models import (
    Category,
    Family,
    Organisation,
    Publication,
    Snapshot,
    Tag,
    Tenant,
)

# Byte by byte, whatever the database's own collation: every reader sees one order.
BYTEWISE = "C"


@dataclass(frozen=True)
class FoundTenant:
    id: UUID
    slug: str
    name_en: str
    name_cy: str | None


@dataclass(frozen=True)
class PinnedSnapshot:
    """An active publication's time and the snapshot it pins."""

    snapshot_id: UUID
    published_at: datetime
    schema_version: int
    content: dict[str, Any]


class PublicTenantRepository:
    """Finds a tenant by its exact slug, the one `tenants` row the site reader may see."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def find(self, slug: str) -> FoundTenant | None:
        """The tenant of the slug, if any, setting the slug for this transaction alone."""
        self._session.execute(
            text("SELECT set_config(:setting, :slug, true)"),
            {"setting": PUBLIC_TENANT_SLUG_SETTING, "slug": slug},
        )
        row = self._session.execute(
            select(Tenant.id, Tenant.slug, Tenant.name_en, Tenant.name_cy).where(
                Tenant.slug == slug
            )
        ).one_or_none()
        if row is None:
            return None
        return FoundTenant(id=row.id, slug=row.slug, name_en=row.name_en, name_cy=row.name_cy)


class PublicReadRepository:
    """One tenant's published roadmaps and the list entries they name."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def pinned_snapshots(self) -> list[PinnedSnapshot]:
        """Each active publication's snapshot, by the slug it holds, byte by byte."""
        rows = self._session.execute(
            select(
                Snapshot.id,
                Publication.published_at,
                Snapshot.schema_version,
                Snapshot.content,
            )
            .join(
                Snapshot,
                (Snapshot.tenant_id == Publication.tenant_id)
                & (Snapshot.id == Publication.snapshot_id),
            )
            .where(Publication.tenant_id == self._tenant_id, Publication.ended_at.is_(None))
            .order_by(Snapshot.content["slug"].astext.collate(BYTEWISE), Snapshot.id)
        )
        return [
            PinnedSnapshot(
                snapshot_id=row.id,
                published_at=row.published_at,
                schema_version=row.schema_version,
                content=row.content,
            )
            for row in rows
        ]

    def families(self, ids: Collection[UUID]) -> Sequence[Family]:
        """The families of the ids, active or retired."""
        return self._session.scalars(
            select(Family).where(Family.tenant_id == self._tenant_id, Family.id.in_(ids))
        ).all()

    def categories(self, ids: Collection[UUID]) -> Sequence[Category]:
        """The categories of the ids, active or retired."""
        return self._session.scalars(
            select(Category).where(Category.tenant_id == self._tenant_id, Category.id.in_(ids))
        ).all()

    def tags(self, ids: Collection[UUID]) -> Sequence[Tag]:
        """The tags of the ids, active or retired, by lower-cased English name, then by it."""
        return self._session.scalars(
            select(Tag)
            .where(Tag.tenant_id == self._tenant_id, Tag.id.in_(ids))
            .order_by(
                func.lower(Tag.name_en).collate(BYTEWISE), Tag.name_en.collate(BYTEWISE), Tag.id
            )
        ).all()

    def organisations(self, ids: Collection[UUID]) -> Sequence[Organisation]:
        """The organisations of the ids, active or retired, national first, then by code."""
        return self._session.scalars(
            select(Organisation)
            .where(Organisation.tenant_id == self._tenant_id, Organisation.id.in_(ids))
            .order_by(
                Organisation.national.desc(), Organisation.code.collate(BYTEWISE), Organisation.id
            )
        ).all()
