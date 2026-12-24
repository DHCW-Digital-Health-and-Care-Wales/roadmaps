"""Service for `POST …/tags` (STY-144): a tag matched by its name, or added.

The editor names each new tag on an item by name alone, so the tenant's tag of that name,
folded as its unique index folds it, answers in place of a new one: an active tag as it
is, with nothing written (D4); a retired one is refused, since only reinstating it would
list it again. Otherwise the tag is added under the editor's id, in one transaction that
opens and signs off a `'lists'` change set, whose change summary is the tag's history: no
snapshot holds a tag (ADR-015 _CHO-134 amendments_). A tenant at its limit of tags adds
no more (CHO-082). The tenant's lists share one change-set slot, so a request's hash names
its operation: a key replays only the request that used it (D3).
"""

from dataclasses import dataclass
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.list_limits import MAX_TAGS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Tag
from roadmaps_api.repositories.change_set import ListsChangeSetRepository
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.services.caller_membership import hold_caller_membership
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.lists import RoadmapTag, refuse_past_cap, tag_entry
from roadmaps_api.services.unique_violations import (
    IDEMPOTENCY_CONFLICTS,
    ConflictCodes,
    answering_conflicts,
)


@dataclass(frozen=True)
class NewTag:
    """A tag to match or add, as its request normalised it: its names collapsed."""

    id: UUID
    name: LocalisedText

    def request_hash(self) -> bytes:
        """The hash of the request this tag was read from, tagged with its operation."""
        return request_hash(
            {
                "op": "tag.create",
                "id": str(self.id),
                "name": {"en": self.name.en, "cy": self.name.cy},
            }
        )


@dataclass(frozen=True)
class ListedTag:
    """The tag a request answers, and whether this request or its replay added it."""

    tag: RoadmapTag
    added: bool


# A unique violation's answer, by the constraint it names (ADR-017 _STY-128 amendments_),
# beside a reused key's: an id any tag holds, in this tenant or another, names the primary
# key (or the tenant's own key on it), and answers as a reused key does, so no answer
# tells whose it is. The name index is the record's race safeguard (S2): the lists lock
# holds every tag writer and the match folds as the index does, so only a match that
# missed reaches it. It answers the same 409 for the client, which retries under a new
# key and meets the tag, though its detail speaks of a key or id; the route's match
# tests, not this answer, catch such a miss.
TAG_CONFLICTS: Final[ConflictCodes] = {
    **IDEMPOTENCY_CONFLICTS,
    "pk_tags": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_tags_tenant_id_id": ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_tags_tenant_id_name_en_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


class TagsService:
    """Matches or adds a tenant's tags, for holders of `tags:edit` (ADR-019)."""

    def match_or_add_tag(
        self, tenant: TenantContext, *, idempotency_key: UUID, tag: NewTag
    ) -> ListedTag:
        """Answers the tag of the request's name, adding it if none has it (STY-144 S1).

        In order: a caller removed, disabled or moved to another role meanwhile is refused
        (CHO-101); an exact replay answers the tag it added as it is now, or not found once
        retired; an active tag of the name answers as it is, with no change set kept; a
        retired one answers `tag.retired`, with none kept; a tenant at its limit of tags is
        refused, with none kept (CHO-082 S1); otherwise the tag is added.
        Nothing about the id is checked before the insert, so an id in use answers alike
        whatever tenant holds it.
        """
        with answering_conflicts(TAG_CONFLICTS), tenant.open_session() as session:
            change_sets = ListsChangeSetRepository(session, tenant.tenant_id)
            lists = TenantListsRepository(session, tenant.tenant_id)
            opened = change_sets.open(
                idempotency_key=str(idempotency_key), request_hash=tag.request_hash()
            )
            hold_caller_membership(session, tenant)
            if opened.is_replay:
                added = lists.tag(tag.id)
                if added is None or added.retired_at is not None:
                    raise ApiError(ErrorCode.NOT_FOUND)
                return ListedTag(tag=tag_entry(added), added=True)
            # The scope's lock, taken by the open, holds every other lists writer until
            # this transaction ends, so no tag of the name can be added after this read.
            if (named := lists.tag_named(tag.name.en)) is not None:
                if named.retired_at is not None:
                    raise ApiError(ErrorCode.TAG_RETIRED)
                # No empty change set and no new lists revision, so a later request with
                # this key is judged afresh (D4).
                matched = tag_entry(named)
                session.rollback()
                return ListedTag(tag=matched, added=False)
            refuse_past_cap(lists, Tag, cap=MAX_TAGS, code=ErrorCode.TAG_LIMIT_REACHED)
            lists.add_tag(tag.id, name=tag.name)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return ListedTag(tag=RoadmapTag(id=tag.id, name=tag.name), added=True)


def get_tags_service() -> TagsService:
    return TagsService()


TagsSvc = Annotated[TagsService, Depends(get_tags_service)]
