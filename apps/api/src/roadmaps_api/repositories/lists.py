"""The tenant's lists: families, categories (STY-128), organisations (STY-131) and tags.

Families and categories group a roadmap; organisations are those an item is for, and tags
mark it. Read, and written (families STY-132, categories STY-242, organisations STY-243,
their retirement STY-244, tags STY-144), under tenant-scoped row-level security. Never
ends a transaction (ADR-017 _Layering_).
"""

from collections.abc import Collection, Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, func, insert, select
from sqlalchemy.orm import Session

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, ItemTag, Organisation, Roadmap, Tag


class TenantListsRepository:
    """One tenant's families, categories, organisations and tags."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def active_families(self) -> Sequence[Family]:
        """The families not retired, by English name, ignoring case and outer spaces."""
        return self._by_name(Family, include_retired=False)

    def categories(self, *, include_retired: bool) -> Sequence[Category]:
        """The categories, by English name, ignoring case and outer spaces."""
        return self._by_name(Category, include_retired=include_retired)

    def organisations(self, *, include_retired: bool) -> Sequence[Organisation]:
        """The organisations, national first, then by English name.

        The name is compared ignoring case and outer spaces, as a family's is.
        """
        return self._by_name(
            Organisation, Organisation.national.desc(), include_retired=include_retired
        )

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

    def change_family(self, family: Family, *, name: LocalisedText, colour: str) -> None:
        """Writes the name and colour, in the open change set, where the family's differ.

        The ORM leaves a column out of its `UPDATE` when its value stays the same. An English
        name another of the tenant's families holds raises `IntegrityError` on
        `uq_families_tenant_id_name_en_key`.
        """
        family.name_en = name.en
        family.name_cy = name.cy
        family.colour = colour
        family.updated_at = func.now()
        self._session.flush()

    def category(self, category_id: UUID) -> Category | None:
        """The category, active or retired, if the tenant has it."""
        statement = select(Category).where(
            Category.tenant_id == self._tenant_id, Category.id == category_id
        )
        return self._session.scalar(statement)

    def category_keys(self) -> frozenset[str]:
        """The key of each of the tenant's categories, active and retired."""
        statement = select(Category.key).where(Category.tenant_id == self._tenant_id)
        return frozenset(self._session.scalars(statement))

    def add_category(self, category_id: UUID, *, key: str, name: LocalisedText) -> None:
        """Inserts an active category, placed last, in the transaction's open lists change set.

        Its position is one past the tenant's last, retired ones counted. A name any of the
        tenant's categories holds, ignoring case and outer spaces, raises `IntegrityError` on
        `uq_categories_tenant_id_name_en_key`, and an id any tenant's category holds on
        `pk_categories`.
        """
        last = select(func.coalesce(func.max(Category.position), 0)).where(
            Category.tenant_id == self._tenant_id
        )
        self._session.execute(
            insert(Category).values(
                id=category_id,
                tenant_id=self._tenant_id,
                key=key,
                position=last.scalar_subquery() + 1,
                name_en=name.en,
                name_cy=name.cy,
            )
        )

    def change_category(self, category: Category, *, name: LocalisedText) -> None:
        """Writes the name, in the open change set, where the category's differs.

        As `change_family` does; an English name another of the tenant's categories holds
        raises `IntegrityError` on `uq_categories_tenant_id_name_en_key`.
        """
        category.name_en = name.en
        category.name_cy = name.cy
        category.updated_at = func.now()
        self._session.flush()

    def organisation(self, organisation_id: UUID) -> Organisation | None:
        """The organisation, active or retired, if the tenant has it."""
        statement = select(Organisation).where(
            Organisation.tenant_id == self._tenant_id, Organisation.id == organisation_id
        )
        return self._session.scalar(statement)

    def organisation_keys(self) -> frozenset[str]:
        """The key of each of the tenant's organisations, active and retired."""
        statement = select(Organisation.key).where(Organisation.tenant_id == self._tenant_id)
        return frozenset(self._session.scalars(statement))

    def add_organisation(  # noqa: PLR0913 - one keyword per field
        self,
        organisation_id: UUID,
        *,
        key: str,
        abbreviation: LocalisedText | None,
        short_name: LocalisedText,
        name: LocalisedText,
        national: bool,
    ) -> None:
        """Inserts an active organisation, in the transaction's open lists change set.

        An English name any of the tenant's organisations holds, ignoring case and outer
        spaces, raises `IntegrityError` on `uq_organisations_tenant_id_name_en_key`, and an id
        any tenant's holds on `pk_organisations`. An abbreviation shown as one of theirs is
        raises it on `uq_organisations_tenant_id_abbreviation_en_key`, or on `…_cy_key` when
        only Welsh screens show the two alike.
        """
        abbreviation_en, abbreviation_cy = _optional_columns(abbreviation)
        self._session.execute(
            insert(Organisation).values(
                id=organisation_id,
                tenant_id=self._tenant_id,
                key=key,
                abbreviation_en=abbreviation_en,
                abbreviation_cy=abbreviation_cy,
                short_name_en=short_name.en,
                short_name_cy=short_name.cy,
                name_en=name.en,
                name_cy=name.cy,
                national=national,
            )
        )

    def change_organisation(
        self,
        organisation: Organisation,
        *,
        abbreviation: LocalisedText | None,
        short_name: LocalisedText,
        name: LocalisedText,
        national: bool,
    ) -> None:
        """Writes the fields, in the open change set, where the organisation's differ.

        As `change_family` does; a name or abbreviation in use raises `IntegrityError` as
        `add_organisation` does.
        """
        organisation.abbreviation_en, organisation.abbreviation_cy = _optional_columns(abbreviation)
        organisation.short_name_en = short_name.en
        organisation.short_name_cy = short_name.cy
        organisation.name_en = name.en
        organisation.name_cy = name.cy
        organisation.national = national
        organisation.updated_at = func.now()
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

    def tags_on_shared_drafts(self) -> Sequence[Tag]:
        """The active tags on an item of a roadmap not retired, in its shared draft.

        A tag missing here may still be public, in the snapshot a publication pins. Those on
        the most roadmaps come first, however many items hold them, then by English name,
        ignoring case and outer spaces.
        """
        statement = (
            select(Tag)
            .join(ItemTag, (ItemTag.tenant_id == Tag.tenant_id) & (ItemTag.tag_id == Tag.id))
            .join(
                Roadmap,
                (Roadmap.tenant_id == ItemTag.tenant_id) & (Roadmap.id == ItemTag.roadmap_id),
            )
            .where(
                Tag.tenant_id == self._tenant_id,
                ItemTag.tenant_id == self._tenant_id,
                Roadmap.tenant_id == self._tenant_id,
                Tag.retired_at.is_(None),
                Roadmap.retired_at.is_(None),
            )
            .group_by(Tag.id)
            # The folded name is unique in a tenant, so `id` only makes the order total.
            .order_by(
                func.count(ItemTag.roadmap_id.distinct()).desc(),
                func.lower(func.btrim(Tag.name_en)),
                Tag.id,
            )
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

    def set_retired(self, entry: Category | Organisation, *, retired: bool) -> None:
        """Retires the entry now, or reinstates it, in the transaction's open lists change set.

        `retired_at` is read back, so the entry holds the time its history does.
        """
        entry.retired_at = func.now() if retired else None
        entry.updated_at = func.now()
        self._session.flush()
        self._session.refresh(entry, ["retired_at"])

    def _by_name[Entry: (Family, Category, Organisation)](
        self,
        model: type[Entry],
        *leading_order: ColumnElement[bool],
        include_retired: bool,
    ) -> Sequence[Entry]:
        # The folded name is unique in a tenant, so `id` only makes the order total.
        statement = (
            select(model)
            .where(model.tenant_id == self._tenant_id)
            .order_by(*leading_order, func.lower(func.btrim(model.name_en)), model.id)
        )
        if not include_retired:
            statement = statement.where(model.retired_at.is_(None))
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


def _optional_columns(text: LocalisedText | None) -> tuple[str | None, str | None]:
    """The `_en` and `_cy` columns of optional text, as `optional_text` reads them."""
    return (None, None) if text is None else (text.en, text.cy)
