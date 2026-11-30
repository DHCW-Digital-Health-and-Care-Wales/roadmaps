import { createFileRoute } from "@tanstack/react-router"

import { sheetsOnly } from "@/features/auth/route-guards"
import { RoadmapDetailPage } from "@/features/roadmaps/pages/roadmap-detail-page"

export const Route = createFileRoute("/roadmaps/$roadmapId")({
  beforeLoad: sheetsOnly,
  component: RoadmapDetailRoute,
})

function RoadmapDetailRoute() {
  const { roadmapId } = Route.useParams()
  return <RoadmapDetailPage roadmapId={roadmapId} />
}
