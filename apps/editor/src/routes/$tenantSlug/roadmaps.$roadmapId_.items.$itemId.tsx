import { createFileRoute } from "@tanstack/react-router"

import { RoadmapDetailPage } from "@/features/roadmaps/pages/roadmap-detail-page"

export const Route = createFileRoute(
  "/$tenantSlug/roadmaps/$roadmapId_/items/$itemId",
)({
  component: TenantRoadmapItemRoute,
})

function TenantRoadmapItemRoute() {
  return <RoadmapDetailPage {...Route.useParams()} />
}
