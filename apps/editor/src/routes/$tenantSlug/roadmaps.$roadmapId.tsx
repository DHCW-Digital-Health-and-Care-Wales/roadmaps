import { createFileRoute } from "@tanstack/react-router"

import { RoadmapDetailPage } from "@/features/roadmaps/pages/roadmap-detail-page"

export const Route = createFileRoute("/$tenantSlug/roadmaps/$roadmapId")({
  component: TenantRoadmapDetailRoute,
})

function TenantRoadmapDetailRoute() {
  const { roadmapId } = Route.useParams()
  return <RoadmapDetailPage roadmapId={roadmapId} />
}
