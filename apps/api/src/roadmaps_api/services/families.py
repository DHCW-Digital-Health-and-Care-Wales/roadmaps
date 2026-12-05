"""Service for `POST …/families` and `PATCH …/families/{familyId}` (STY-132).

Adds a family, or renames or recolours one, in one transaction that opens and signs off a
`'lists'` change set, which stores the tenant's lists snapshot (ADR-015 _History_). The
tenant's lists share one change-set slot, so a request's hash names its operation and,
for a change, its family: a key replays only the request that used it (D3).
"""

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated, Final, Literal
from uuid import UUID

from fastapi import Depends
from sqlalchemy.exc import IntegrityError

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Family
from roadmaps_api.repositories.change_set import ListsChangeSetRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import RoadmapFamily, family_entry
from roadmaps_api.services.unique_violations import unique_violation_code


@dataclass(frozen=True)
class NewFamily:
    """A family to add, as its request normalised it: its names trimmed."""

    id: UUID
    name: LocalisedText
    colour: str

    def request_hash(self) -> bytes:
        """The hash of the request this family was read from, tagged with its operation."""
        return request_hash(
            {
                "op": "family.create",
                "id": str(self.id),
                "name": {"en": self.name.en, "cy": self.name.cy},
                "colour": self.colour,
            }
        )


@dataclass(frozen=True)
class FieldChange:
    """One field's change: the value it was edited from, and the value it becomes."""

    base: str
    value: str

    def canonical(self) -> dict[str, str]:
        return {"base": self.base, "value": self.value}


type FamilyField = Literal["nameEn", "colour"]


@dataclass(frozen=True)
class FieldConflict:
    """A field changed by someone else since its base: only the value it holds now."""

    field: FamilyField
    current: str


@dataclass(frozen=True)
class FamilyChange:
    """A change to a family's English name, colour or both, as its request normalised it."""

    family_id: UUID
    name_en: FieldChange | None = None
    colour: FieldChange | None = None

    def request_hash(self) -> bytes:
        """The hash of the request, tagged with its operation and the family it changes."""
        return request_hash(
            {
                "op": "family.update",
                "familyId": str(self.family_id),
                "nameEn": None if self.name_en is None else self.name_en.canonical(),
                "colour": None if self.colour is None else self.colour.canonical(),
            }
        )

    def _fields(self, family: Family) -> Iterator[tuple[FamilyField, FieldChange, str]]:
        """Each field given, with the value the family holds for it now."""
        if self.name_en is not None:
            yield "nameEn", self.name_en, family.name_en
        if self.colour is not None:
            yield "colour", self.colour, family.colour

    def conflicts(self, family: Family) -> list[FieldConflict]:
        """The fields someone else changed since their base, to another value than this."""
        return [
            FieldConflict(field=field, current=current)
            for field, change, current in self._fields(family)
            if current not in {change.base, change.value}
        ]

    def changes(self, family: Family) -> dict[FamilyField, str]:
        """The values this change writes: those the family does not already hold."""
        return {
            field: change.value
            for field, change, current in self._fields(family)
            if current != change.value
        }


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_):
# a key reused with another request names none, from `open_lists_change_set`, and the
# change sets' key index is a race on one key. An id any family holds, in this tenant or
# another, names the primary key (or the tenant's own key on it), and answers as a reused
# key does, so no answer tells whose it is.
_CONFLICTS: Final[dict[str | None, ErrorCode]] = {
    "uq_families_tenant_id_name_en_key": ErrorCode.FAMILY_NAME_TAKEN,
    None: ErrorCode.IDEMPOTENCY_CONFLICT,
    "pk_families": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_families_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_change_sets_tenant_id_idempotency_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


def conflict_code(error: IntegrityError) -> ErrorCode | None:
    """The code a family write's integrity error answers, or `None` if it is the code's fault."""
    return unique_violation_code(error, _CONFLICTS)


def _listed(lists: TenantListsRepository, family_id: UUID) -> Family:
    """The tenant's family, if it is still listed (not retired); not found otherwise."""
    family = lists.family(family_id)
    if family is None or family.retired_at is not None:
        raise ApiError(ErrorCode.NOT_FOUND)
    return family


class FamiliesService:
    """Adds and changes a tenant's families, for holders of `lists:edit` (ADR-019)."""

    def add_family(
        self, tenant: TenantContext, *, idempotency_key: UUID, family: NewFamily
    ) -> RoadmapFamily:
        """Adds an active family, or replays the request that did (STY-132 S1).

        Nothing is checked before the insert, so an id in use answers alike whatever
        tenant holds it and whatever name the request gives.
        """
        try:
            with tenant.open_session() as session:
                change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
                lists = TenantListsRepository(session, tenant.tenant_id)
                opened = change_sets.open(
                    idempotency_key=str(idempotency_key), request_hash=family.request_hash()
                )
                if opened.is_replay:
                    return family_entry(_listed(lists, family.id))
                lists.add_family(family.id, name=family.name, colour=family.colour)
                change_sets.sign_off(opened.change_set_id)
                session.commit()
                return RoadmapFamily(id=family.id, name=family.name, colour=family.colour)
        except IntegrityError as error:
            code = conflict_code(error)
            if code is None:
                raise
            raise ApiError(code) from None

    def change_family(
        self, tenant: TenantContext, *, idempotency_key: UUID, change: FamilyChange
    ) -> RoadmapFamily:
        """Renames or recolours a listed family from the bases given (STY-132 S2).

        In order: an exact replay answers the family as it is now; a family not listed
        answers not found; a field changed by someone else since its base answers a
        conflict naming its current value; a change already made writes nothing; any other
        writes the fields it changes. Each refusal, and a change already made, ends with
        no change set kept.
        """
        try:
            with tenant.open_session() as session:
                change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
                lists = TenantListsRepository(session, tenant.tenant_id)
                opened = change_sets.open(
                    idempotency_key=str(idempotency_key), request_hash=change.request_hash()
                )
                # The scope's lock, taken by the open, holds every other lists writer
                # until this transaction ends, so the family read here stays current.
                family = _listed(lists, change.family_id)
                if opened.is_replay:
                    return family_entry(family)
                if conflicts := change.conflicts(family):
                    raise ApiError(
                        ErrorCode.FAMILY_CONFLICT,
                        {
                            "conflicts": [
                                {"field": c.field, "current": c.current} for c in conflicts
                            ]
                        },
                    )
                changes = change.changes(family)
                if not changes:
                    # Already made, by someone else or an earlier request: no empty change
                    # set and no new lists revision (D3).
                    unchanged = family_entry(family)
                    session.rollback()
                    return unchanged
                lists.change_family(
                    family, name_en=changes.get("nameEn"), colour=changes.get("colour")
                )
                changed = family_entry(family)
                change_sets.sign_off(opened.change_set_id)
                session.commit()
                return changed
        except IntegrityError as error:
            code = conflict_code(error)
            if code is None:
                raise
            raise ApiError(code) from None


def get_families_service() -> FamiliesService:
    return FamiliesService()


FamiliesSvc = Annotated[FamiliesService, Depends(get_families_service)]
