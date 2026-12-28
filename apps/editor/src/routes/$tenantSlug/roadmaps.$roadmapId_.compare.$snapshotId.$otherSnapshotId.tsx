import { createFileRoute } from "@tanstack/react-router"

import { RoadmapComparisonPage } from "@/features/roadmaps/pages/roadmap-comparison-page"

export const Route = createFileRoute(
  "/$tenantSlug/roadmaps/$roadmapId_/compare/$snapshotId/$otherSnapshotId",
)({
  component: TenantRoadmapComparisonRoute,
})

function TenantRoadmapComparisonRoute() {
  return <RoadmapComparisonPage {...Route.useParams()} startedFrom="draft" />
}
