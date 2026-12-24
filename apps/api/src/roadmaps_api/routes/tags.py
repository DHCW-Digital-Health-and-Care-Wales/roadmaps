"""Matching or adding a tenant's tag by name, for `tags:edit` (STY-144).

Takes an `Idempotency-Key` and answers the tag as an item's tags list it.
"""

from fastapi import APIRouter, Response
from pydantic import UUID7

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.routes.lists import RoadmapTagResponse, tag_response
from roadmaps_api.services.tags import NewTag, TagsSvc
from roadmaps_api.wire import ApiRequestModel, IdempotencyKey, TagNameRequest, localised_text

router = APIRouter(route_class=PolicyAPIRoute)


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
    idempotency_key: IdempotencyKey,
    response: Response,
) -> RoadmapTagResponse:
    """Answers the tenant's active tag of the name (`200`), or adds it (`201`) (STY-144).

    The name matches ignoring case and outer white space; a retired tag of the name answers
    `tag.retired`, and a new name in a tenant at its limit of tags `tag.limit_reached`
    (CHO-082). An exact retry of an addition answers the tag as it is now, with `201`
    again and no `Location`.
    """
    listed = tags.match_or_add_tag(
        tenant,
        idempotency_key=idempotency_key,
        tag=NewTag(id=body.id, name=localised_text(body.name)),
    )
    if not listed.added:
        response.status_code = 200
    return tag_response(listed.tag)
