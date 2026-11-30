import { createFileRoute } from "@tanstack/react-router"

import { sheetsOnly } from "@/features/auth/route-guards"
import { FamiliesPage } from "@/features/roadmaps/pages/families-page"

export const Route = createFileRoute("/families")({
  beforeLoad: sheetsOnly,
  component: FamiliesPage,
})
