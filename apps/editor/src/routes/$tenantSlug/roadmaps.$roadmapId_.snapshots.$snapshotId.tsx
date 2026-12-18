import { createFileRoute } from "@tanstack/react-router"

import { RoadmapSnapshotPage } from "@/features/roadmaps/pages/roadmap-snapshot-page"

export const Route = createFileRoute(
  "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId",
)({
  component: TenantRoadmapSnapshotRoute,
})

function TenantRoadmapSnapshotRoute() {
  const { roadmapId, snapshotId } = Route.useParams()
  return <RoadmapSnapshotPage roadmapId={roadmapId} snapshotId={snapshotId} />
}
