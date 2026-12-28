import { createFileRoute } from "@tanstack/react-router"

import { RoadmapComparisonPage } from "@/features/roadmaps/pages/roadmap-comparison-page"

export const Route = createFileRoute(
  "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId_/compare/$otherSnapshotId",
)({
  component: TenantSnapshotComparisonRoute,
})

function TenantSnapshotComparisonRoute() {
  return (
    <RoadmapComparisonPage {...Route.useParams()} startedFrom="savedVersion" />
  )
}
