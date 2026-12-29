"""The contract's routes, which the editor and later the public read rely on."""

from fastapi import APIRouter

from roadmaps_api.authz import PolicyAPIRoute
from roadmaps_api.routes import (
    auth,
    categories,
    families,
    invitation_lookup,
    invitations,
    lists,
    members,
    organisations,
    roadmap_assignments,
    roadmap_history,
    roadmap_snapshots,
    roadmaps,
    tags,
)

router = APIRouter(prefix="/api/v1", route_class=PolicyAPIRoute)
router.include_router(auth.router)
router.include_router(invitation_lookup.router)
router.include_router(lists.router, prefix="/tenants/{tenantSlug}")
router.include_router(families.router, prefix="/tenants/{tenantSlug}")
router.include_router(categories.router, prefix="/tenants/{tenantSlug}")
router.include_router(organisations.router, prefix="/tenants/{tenantSlug}")
router.include_router(tags.router, prefix="/tenants/{tenantSlug}")
router.include_router(roadmaps.router, prefix="/tenants/{tenantSlug}")
router.include_router(roadmap_snapshots.router, prefix="/tenants/{tenantSlug}")
router.include_router(roadmap_history.router, prefix="/tenants/{tenantSlug}")
router.include_router(roadmap_assignments.router, prefix="/tenants/{tenantSlug}")
router.include_router(invitations.router, prefix="/tenants/{tenantSlug}")
router.include_router(members.router, prefix="/tenants/{tenantSlug}")
