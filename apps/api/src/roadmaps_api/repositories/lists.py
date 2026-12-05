"""The tenant's lists: families, categories (STY-128) and organisations (STY-131).

Families and categories group a roadmap; organisations are those an item is for. Read
under tenant-scoped row-level security. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from roadmaps_api.models import Category, Family, Organisation


class TenantListsRepository:
    """One tenant's families, categories and organisations, active ones by English name."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def active_families(self) -> Sequence[Family]:
        """The families not retired, by English name, ignoring case and outer spaces."""
        return self._active(Family)

    def active_categories(self) -> Sequence[Category]:
        """The categories not retired, by English name, ignoring case and outer spaces."""
        return self._active(Category)

    def active_organisations(self) -> Sequence[Organisation]:
        """The organisations not retired, national first, then by English name.

        The name is compared ignoring case and outer spaces, as a family's is.
        """
        return self._active(Organisation, Organisation.national.desc())

    def lock_active_family(self, family_id: UUID) -> bool:
        """Locks the family against retirement until the transaction ends, if it is active."""
        return self._lock_active(Family, family_id)

    def lock_active_category(self, category_id: UUID) -> bool:
        """Locks the category against retirement until the transaction ends, if it is active."""
        return self._lock_active(Category, category_id)

    def _active[Entry: (Family, Category, Organisation)](
        self, model: type[Entry], *leading_order: ColumnElement[bool]
    ) -> Sequence[Entry]:
        # The folded name is unique in a tenant, so `id` only makes the order total.
        statement = (
            select(model)
            .where(model.tenant_id == self._tenant_id, model.retired_at.is_(None))
            .order_by(*leading_order, func.lower(func.btrim(model.name_en)), model.id)
        )
        return self._session.scalars(statement).all()

    def _lock_active(self, model: type[Family | Category], entry_id: UUID) -> bool:
        # `FOR SHARE`: a write naming the entry holds it, so retiring it waits. A foreign
        # key's own `FOR KEY SHARE` would not, since retiring changes no key.
        statement = (
            select(model.id)
            .where(
                model.tenant_id == self._tenant_id,
                model.id == entry_id,
                model.retired_at.is_(None),
            )
            .with_for_update(read=True)
        )
        return self._session.scalar(statement) is not None
