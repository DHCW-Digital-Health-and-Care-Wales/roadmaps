"""Service for `POST …/organisations`, `PATCH …/organisations/{organisationId}` and its usage.

Adds an organisation, changes one (STY-243), or retires or reinstates one (STY-244), in one
transaction that opens and signs off a `'lists'` change set, as `services/families.py` does
a family. An organisation also has a key, given it once here and never sent: the public site
knows it by that.
"""

from dataclasses import dataclass, replace
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.list_key import free_list_key
from roadmaps_api.list_limits import MAX_ORGANISATIONS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Organisation
from roadmaps_api.repositories.list_usage import ListUsageRepository, OrganisationUsage
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.list_changes import (
    ListFieldChange,
    canonical,
    listed,
    on_the_wire,
    open_lists_change,
    refuse_conflicts,
    value_after,
)
from roadmaps_api.services.list_retirement import set_retired
from roadmaps_api.services.lists import RoadmapOrganisation, organisation_entry, refuse_past_cap
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    Refusal,
    answering_conflicts,
)
from roadmaps_api.text import slug


@dataclass(frozen=True)
class NewOrganisation:
    """An organisation to add, as its request normalised it: its text trimmed and collapsed."""

    id: UUID
    abbreviation: LocalisedText | None
    short_name: LocalisedText
    name: LocalisedText
    national: bool

    @property
    def key_text(self) -> str:
        """The text its key is made from: the first of its English ones that gives a slug.

        Its abbreviation, short name, then name; empty if none does, as when each is an emoji
        (D8).
        """
        abbreviation = "" if self.abbreviation is None else self.abbreviation.en
        texts = (abbreviation, self.short_name.en, self.name.en)
        return next((text for text in texts if slug(text)), "")

    def request_hash(self) -> bytes:
        """The hash of the request this organisation was read from, tagged with its operation."""
        return request_hash(
            {
                "op": "organisation.create",
                "id": str(self.id),
                "abbreviation": on_the_wire(self.abbreviation),
                "shortName": on_the_wire(self.short_name),
                "name": on_the_wire(self.name),
                "national": self.national,
            }
        )


@dataclass(frozen=True)
class OrganisationChange:
    """A change to any of an organisation's fields, as its request normalised it.

    A field not changed is `None`; an abbreviation cleared is a change whose value is `None`.
    """

    organisation_id: UUID
    abbreviation: ListFieldChange[LocalisedText | None] | None = None
    short_name: ListFieldChange[LocalisedText] | None = None
    name: ListFieldChange[LocalisedText] | None = None
    national: ListFieldChange[bool] | None = None

    def request_hash(self) -> bytes:
        """The hash of the request, tagged with its operation and the organisation it changes."""
        return request_hash(
            {
                "op": "organisation.update",
                "organisationId": str(self.organisation_id),
                "abbreviation": canonical(self.abbreviation),
                "shortName": canonical(self.short_name),
                "name": canonical(self.name),
                "national": canonical(self.national),
            }
        )


# As `CATEGORY_CONFLICTS`, a key in use (`uq_organisations_tenant_id_key`) left out alike. An
# abbreviation says which language's is in use, so the editor can point at it (D7).
ORGANISATION_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "uq_organisations_tenant_id_abbreviation_en_key": Refusal(
        ErrorCode.ORGANISATION_ABBREVIATION_TAKEN, {"language": "en"}
    ),
    "uq_organisations_tenant_id_abbreviation_cy_key": Refusal(
        ErrorCode.ORGANISATION_ABBREVIATION_TAKEN, {"language": "cy"}
    ),
    "uq_organisations_tenant_id_name_en_key": ErrorCode.ORGANISATION_NAME_TAKEN,
    "pk_organisations": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_organisations_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
}


class OrganisationsService:
    """Adds, changes and retires a tenant's organisations, for holders of `lists:edit` (ADR-019)."""

    def add_organisation(
        self, tenant: TenantContext, *, idempotency_key: UUID, organisation: NewOrganisation
    ) -> RoadmapOrganisation:
        """Adds an active organisation, or replays the request that did (S1).

        The refusals and their order are `FamiliesService.add_family`'s. The id, name and
        abbreviation are not checked before the insert, so an id in use answers alike
        whatever tenant holds it.
        """
        with answering_conflicts(ORGANISATION_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_lists_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=organisation.request_hash(),
            )
            lists = TenantListsRepository(session, tenant.tenant_id)
            if opened.is_replay:
                return organisation_entry(listed(lists.organisation(organisation.id)))
            refuse_past_cap(
                lists,
                Organisation,
                cap=MAX_ORGANISATIONS,
                code=ErrorCode.ORGANISATION_LIMIT_REACHED,
            )
            added = RoadmapOrganisation(
                id=organisation.id,
                abbreviation=organisation.abbreviation,
                short_name=organisation.short_name,
                name=organisation.name,
                national=organisation.national,
                retired_at=None,
            )
            lists.add_organisation(
                added.id,
                key=free_list_key(
                    organisation.key_text, fallback="organisation", taken=lists.organisation_keys()
                ),
                abbreviation=added.abbreviation,
                short_name=added.short_name,
                name=added.name,
                national=added.national,
            )
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return added

    def change_organisation(
        self, tenant: TenantContext, *, idempotency_key: UUID, change: OrganisationChange
    ) -> RoadmapOrganisation:
        """Changes a listed organisation's fields from the bases given, its key kept (S2).

        The answers and their order are `FamiliesService.change_family`'s.
        """
        with answering_conflicts(ORGANISATION_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_lists_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=change.request_hash(),
            )
            lists = TenantListsRepository(session, tenant.tenant_id)
            organisation = listed(lists.organisation(change.organisation_id))
            current = organisation_entry(organisation)
            if opened.is_replay:
                return current
            refuse_conflicts(
                ErrorCode.ORGANISATION_CONFLICT,
                {
                    "abbreviation": (change.abbreviation, current.abbreviation),
                    "shortName": (change.short_name, current.short_name),
                    "name": (change.name, current.name),
                    "national": (change.national, current.national),
                },
            )
            changed = replace(
                current,
                abbreviation=value_after(change.abbreviation, current.abbreviation),
                short_name=value_after(change.short_name, current.short_name),
                name=value_after(change.name, current.name),
                national=value_after(change.national, current.national),
            )
            if changed == current:
                session.rollback()
                return current
            lists.change_organisation(
                organisation,
                abbreviation=changed.abbreviation,
                short_name=changed.short_name,
                name=changed.name,
                national=changed.national,
            )
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return changed

    def set_organisation_retired(
        self, tenant: TenantContext, *, idempotency_key: UUID, organisation_id: UUID, retired: bool
    ) -> RoadmapOrganisation:
        """Retires an organisation, or reinstates it, its name, key and abbreviation kept (S1)."""
        return set_retired(
            tenant,
            idempotency_key=idempotency_key,
            request={
                "op": "organisation.retire" if retired else "organisation.reinstate",
                "organisationId": str(organisation_id),
            },
            find=lambda lists: lists.organisation(organisation_id),
            entry=organisation_entry,
            retired=retired,
        )

    def organisation_usage(self, tenant: TenantContext, organisation_id: UUID) -> OrganisationUsage:
        """The roadmaps and items that use the tenant's organisation, active or retired (S3).

        Advisory, as `FamiliesService.family_usage` is.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            if (
                TenantListsRepository(session, tenant.tenant_id).organisation(organisation_id)
                is None
            ):
                raise ApiError(ErrorCode.NOT_FOUND)
            return ListUsageRepository(session, tenant.tenant_id).of_organisation(organisation_id)


def get_organisations_service() -> OrganisationsService:
    return OrganisationsService()


OrganisationsSvc = Annotated[OrganisationsService, Depends(get_organisations_service)]
