"""The tenant's lists: families, categories (STY-128), organisations (STY-131) and tags.

Families and categories group a roadmap; organisations are those an item is for, and tags
mark it. Read, and families (STY-132) and tags (STY-144) written, under tenant-scoped
row-level security. Never ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, func, insert, select
from sqlalchemy.orm import Session

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, Organisation, Tag


class TenantListsRepository:
    """One tenant's families, categories, organisations and tags."""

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

    def count(self, model: type[Family | Category | Organisation | Tag]) -> int:
        """How many entries the tenant's list of `model` holds, active and retired."""
        statement = select(func.count()).select_from(model)
        return self._session.scalar(statement.where(model.tenant_id == self._tenant_id)) or 0

    def family(self, family_id: UUID) -> Family | None:
        """The family, active or retired, if the tenant has it."""
        statement = select(Family).where(
            Family.tenant_id == self._tenant_id, Family.id == family_id
        )
        return self._session.scalar(statement)

    def add_family(self, family_id: UUID, *, name: LocalisedText, colour: str) -> None:
        """Inserts an active family, in the transaction's open lists change set.

        A name any of the tenant's families holds, ignoring case and outer spaces, raises
        `IntegrityError` on `uq_families_tenant_id_name_en_key`, and an id any tenant's
        family holds on `pk_families`.
        """
        self._session.execute(
            insert(Family).values(
                id=family_id,
                tenant_id=self._tenant_id,
                name_en=name.en,
                name_cy=name.cy,
                colour=colour,
            )
        )

    def change_family(
        self, family: Family, *, name_en: str | None = None, colour: str | None = None
    ) -> None:
        """Writes the English name and colour given, and only those, in the open change set.

        A name another of the tenant's families holds raises `IntegrityError` on
        `uq_families_tenant_id_name_en_key`. The Welsh name is never changed here.
        """
        if name_en is not None:
            family.name_en = name_en
        if colour is not None:
            family.colour = colour
        family.updated_at = func.now()
        self._session.flush()

    def tag(self, tag_id: UUID) -> Tag | None:
        """The tag, active or retired, if the tenant has it."""
        return self._session.scalar(
            select(Tag).where(Tag.tenant_id == self._tenant_id, Tag.id == tag_id)
        )

    def tags(self, tag_ids: Collection[UUID]) -> Sequence[Tag]:
        """The tenant's tags with `tag_ids`, active or retired, by English name then id.

        Filters explicitly on `tenant_id` in addition to tenant RLS (STY-183 D8).
        """
        if not tag_ids:
            return ()
        statement = (
            select(Tag)
            .where(Tag.tenant_id == self._tenant_id, Tag.id.in_(tag_ids))
            .order_by(func.lower(func.btrim(Tag.name_en)), Tag.id)
        )
        return self._session.scalars(statement).all()

    def tag_named(self, name_en: str) -> Tag | None:
        """The tag, active or retired, whose English name folds as `name_en` does.

        Folded as `uq_tags_tenant_id_name_en_key` folds it, by PostgreSQL's `lower` and
        `btrim`, so at most one tag matches and any tag that would collide does.
        """
        return self._session.scalar(
            select(Tag).where(
                Tag.tenant_id == self._tenant_id,
                func.lower(func.btrim(Tag.name_en)) == func.lower(func.btrim(name_en)),
            )
        )

    def add_tag(self, tag_id: UUID, *, name: LocalisedText) -> None:
        """Inserts an active tag, in the transaction's open lists change set.

        A name any of the tenant's tags holds, ignoring case and outer spaces, raises
        `IntegrityError` on `uq_tags_tenant_id_name_en_key`, and an id any tenant's tag
        holds on `pk_tags`.
        """
        self._session.execute(
            insert(Tag).values(
                id=tag_id, tenant_id=self._tenant_id, name_en=name.en, name_cy=name.cy
            )
        )

    def lock_active_family(self, family_id: UUID) -> bool:
        """Locks the family against retirement until the transaction ends, if it is active."""
        return self._lock_active(Family, family_id)

    def lock_active_category(self, category_id: UUID) -> bool:
        """Locks the category against retirement until the transaction ends, if it is active."""
        return self._lock_active(Category, category_id)

    def lock_active_tags(self, tag_ids: Collection[UUID]) -> frozenset[UUID]:
        """Locks those of the tags that are active until the transaction ends; their ids."""
        return self._lock_all_active(Tag, tag_ids)

    def lock_active_organisations(self, organisation_ids: Collection[UUID]) -> frozenset[UUID]:
        """Locks those of the organisations that are active until the transaction ends."""
        return self._lock_all_active(Organisation, organisation_ids)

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

    def _lock_all_active(
        self, model: type[Tag | Organisation], entry_ids: Collection[UUID]
    ) -> frozenset[UUID]:
        # As `_lock_active`, by id order, so two writers naming the same entries take them
        # in the same order and never deadlock.
        if not entry_ids:
            return frozenset()
        statement = (
            select(model.id)
            .where(
                model.tenant_id == self._tenant_id,
                model.id.in_(entry_ids),
                model.retired_at.is_(None),
            )
            .order_by(model.id)
            .with_for_update(read=True)
        )
        return frozenset(self._session.scalars(statement))
