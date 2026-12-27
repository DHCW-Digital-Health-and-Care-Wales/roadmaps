/** What STY-921's patch can't hold: with a patch's plus before it, a decorator reads as an email address. */
export const TAG_ROUTE = {
  "apps/api/src/roadmaps_api/routes/tag_usage.py": `"""The roadmaps that use a tag, for \`tags:edit\` (STY-921)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.services.tags import TagsSvc
from roadmaps_api.wire import ApiResponseModel

router = APIRouter(route_class=PolicyAPIRoute)


class TaggedRoadmapsResponse(ApiResponseModel):
    """The roadmaps not retired whose shared draft uses a tag, in id order."""

    roadmap_ids: list[UUID]


@router.get(
    "/tags/{tagId}/roadmaps",
    dependencies=[tenant_permission(Permission.TAGS_EDIT)],
)
def list_roadmaps_with_tag(
    tenant: CurrentTenant,
    tags: TagsSvc,
    tag_id: Annotated[UUID, Path(alias="tagId")],
) -> TaggedRoadmapsResponse:
    """The roadmaps whose shared draft uses the tag, active or retired (STY-921 S1)."""
    return TaggedRoadmapsResponse(roadmap_ids=list(tags.roadmaps_with_tag(tenant, tag_id)))
`,
}
