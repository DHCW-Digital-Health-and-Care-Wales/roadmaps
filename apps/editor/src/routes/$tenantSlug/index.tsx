import { createFileRoute } from "@tanstack/react-router"

import { RoadmapsPage } from "@/features/roadmaps/pages/roadmaps-page"

export const Route = createFileRoute("/$tenantSlug/")({
  component: RoadmapsPage,
})
