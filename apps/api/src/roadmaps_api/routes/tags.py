"""Matching or adding a tenant's tag by name, for `tags:edit` (STY-144).

Takes an `Idempotency-Key` and answers the tag as an item's tags list it.
"""

import re
from typing import Annotated, Final
from uuid import UUID

from fastapi import APIRouter, Header, Response
from pydantic import UUID7, AfterValidator, Field
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import TAG_NAME_FORBIDDEN_PATTERN, TAG_NAME_MAX_LENGTH
from roadmaps_api.routes.lists import RoadmapTagResponse, tag_response
from roadmaps_api.services.tags import NewTag, TagsSvc
from roadmaps_api.wire import COLLAPSED_TEXT, STORED_TEXT, ApiRequestModel

router = APIRouter(route_class=PolicyAPIRoute)

_TAG_NAME_SEPARATOR: Final = re.compile(TAG_NAME_FORBIDDEN_PATTERN)


def _without_separators(value: str) -> str:
    """The name as sent, or `tag_name_separator` for a comma or line break anywhere in it.

    Checked before white space is collapsed, so a line break is refused, not made a space.
    """
    if _TAG_NAME_SEPARATOR.search(value):
        error_type = "tag_name_separator"
        raise PydanticCustomError(error_type, "A tag's name holds no comma or line break.")
    return value


# Storable, with no separator, then collapsed and bounded as its column holds it (D2, D4).
TagNameValue = Annotated[
    str,
    STORED_TEXT,
    AfterValidator(_without_separators),
    COLLAPSED_TEXT,
    Field(min_length=1, max_length=TAG_NAME_MAX_LENGTH),
]


class TagNameRequest(ApiRequestModel):
    """A tag's name: English always, Welsh optional (absent or `null`)."""

    en: TagNameValue
    cy: TagNameValue | None = None


class MatchOrAddTagRequest(ApiRequestModel):
    """A tag the editor names on an item; its id is used only if the tag is added."""

    # The editor makes the id, so a retry whose answer was lost names the same tag.
    id: UUID7
    name: TagNameRequest


@router.post(
    "/tags",
    dependencies=[tenant_permission(Permission.TAGS_EDIT)],
    status_code=201,
    responses={
        200: {"model": RoadmapTagResponse, "description": "The active tag of the name"},
        201: {"description": "The tag added, or the tag an exact retry added"},
    },
)
def match_or_add_tag(
    tenant: CurrentTenant,
    tags: TagsSvc,
    body: MatchOrAddTagRequest,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
    response: Response,
) -> RoadmapTagResponse:
    """Answers the tenant's active tag of the name (`200`), or adds it (`201`) (STY-144).

    The name matches ignoring case and outer white space; a retired tag of the name answers
    `tag.retired`. An exact retry of an addition answers the tag as it is now, with `201`
    again and no `Location`.
    """
    listed = tags.match_or_add_tag(
        tenant,
        idempotency_key=idempotency_key,
        tag=NewTag(id=body.id, name=LocalisedText(en=body.name.en, cy=body.name.cy)),
    )
    if not listed.added:
        response.status_code = 200
    return tag_response(listed.tag)
