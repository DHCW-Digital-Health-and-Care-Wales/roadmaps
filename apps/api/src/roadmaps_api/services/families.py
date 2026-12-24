"""Service for `POST …/families`, `PATCH …/families/{familyId}` (STY-132) and its usage.

Adds a family, or renames or recolours one, in one transaction that opens and signs off a
`'lists'` change set, which stores the tenant's lists snapshot (ADR-015 _History_). The
tenant's lists share one change-set slot, so a request's hash names its operation and,
for a change, its family: a key replays only the request that used it (D3). Reads which roadmaps
use one, for a change to be confirmed against (STY-273).
"""

from dataclasses import dataclass
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.list_limits import MAX_FAMILIES
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Family
from roadmaps_api.repositories.change_set import ListsChangeSetRepository
from roadmaps_api.repositories.list_usage import ListEntryUsage, ListUsageRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.caller_membership import hold_caller_membership
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.list_changes import (
    ListFieldChange,
    canonical,
    listed,
    refuse_conflicts,
    value_after,
)
from roadmaps_api.services.lists import RoadmapFamily, family_entry, refuse_past_cap
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)


@dataclass(frozen=True)
class NewFamily:
    """A family to add, as its request normalised it: its names trimmed and collapsed."""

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
class FamilyChange:
    """A change to a family's name, colour or both, as its request normalised it."""

    family_id: UUID
    name: ListFieldChange[LocalisedText] | None = None
    colour: ListFieldChange[str] | None = None

    def request_hash(self) -> bytes:
        """The hash of the request, tagged with its operation and the family it changes."""
        return request_hash(
            {
                "op": "family.update",
                "familyId": str(self.family_id),
                "name": canonical(self.name),
                "colour": canonical(self.colour),
            }
        )


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_),
# beside a reused key's: an id any family holds, in this tenant or another, names the
# primary key (or the tenant's own key on it), and answers as a reused key does, so no
# answer tells whose it is.
FAMILY_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "uq_families_tenant_id_name_en_key": ErrorCode.FAMILY_NAME_TAKEN,
    "pk_families": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_families_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
}


class FamiliesService:
    """Adds and changes a tenant's families, for holders of `lists:edit` (ADR-019)."""

    def add_family(
        self, tenant: TenantContext, *, idempotency_key: UUID, family: NewFamily
    ) -> RoadmapFamily:
        """Adds an active family, or replays the request that did (STY-132 S1).

        A caller removed, disabled or moved to another role meanwhile is refused, a replay
        included (CHO-101). A tenant at its limit of families is refused, with no change
        set kept, whatever id or name the request gives (CHO-082 S1). Neither is checked
        before the insert, so an id in use answers alike whatever tenant holds it and
        whatever name the request gives.
        """
        with answering_conflicts(FAMILY_CONFLICTS), tenant.open_session() as session:
            change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
            lists = TenantListsRepository(session, tenant.tenant_id)
            opened = change_sets.open(
                idempotency_key=str(idempotency_key), request_hash=family.request_hash()
            )
            hold_caller_membership(session, tenant)
            if opened.is_replay:
                return family_entry(listed(lists.family(family.id)))
            refuse_past_cap(lists, Family, cap=MAX_FAMILIES, code=ErrorCode.FAMILY_LIMIT_REACHED)
            lists.add_family(family.id, name=family.name, colour=family.colour)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return RoadmapFamily(id=family.id, name=family.name, colour=family.colour)

    def change_family(
        self, tenant: TenantContext, *, idempotency_key: UUID, change: FamilyChange
    ) -> RoadmapFamily:
        """Renames or recolours a listed family from the bases given (STY-132 S2).

        In order: a caller removed, disabled or moved to another role meanwhile is refused
        (CHO-101); an exact replay answers the family as it is now; a family not listed
        answers not found; a field changed by someone else since its base answers a
        conflict naming its current value; a change already made writes nothing; any other
        writes the columns it changes, so a name's other language stays as stored. Each
        refusal, and a change already made, ends with no change set kept.
        """
        with answering_conflicts(FAMILY_CONFLICTS), tenant.open_session() as session:
            change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
            lists = TenantListsRepository(session, tenant.tenant_id)
            opened = change_sets.open(
                idempotency_key=str(idempotency_key), request_hash=change.request_hash()
            )
            hold_caller_membership(session, tenant)
            # The scope's lock, taken by the open, holds every other lists writer
            # until this transaction ends, so the family read here stays current.
            family = listed(lists.family(change.family_id))
            current = family_entry(family)
            if opened.is_replay:
                return current
            refuse_conflicts(
                ErrorCode.FAMILY_CONFLICT,
                {
                    "name": (change.name, current.name),
                    "colour": (change.colour, current.colour),
                },
            )
            changed = RoadmapFamily(
                id=current.id,
                name=value_after(change.name, current.name),
                colour=value_after(change.colour, current.colour),
            )
            if changed == current:
                # Already made, by someone else or an earlier request: no empty change
                # set and no new lists revision (D3).
                session.rollback()
                return current
            lists.change_family(family, name=changed.name, colour=changed.colour)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return changed

    def family_usage(self, tenant: TenantContext, family_id: UUID) -> ListEntryUsage:
        """The roadmaps that use the tenant's family, active or retired (STY-273 S6).

        Advisory: read in one snapshot that takes no lock, so a save or publish may change
        it at once.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            if TenantListsRepository(session, tenant.tenant_id).family(family_id) is None:
                raise ApiError(ErrorCode.NOT_FOUND)
            return ListUsageRepository(session, tenant.tenant_id).of_family(family_id)


def get_families_service() -> FamiliesService:
    return FamiliesService()


FamiliesSvc = Annotated[FamiliesService, Depends(get_families_service)]
