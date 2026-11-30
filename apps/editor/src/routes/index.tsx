import { createFileRoute } from "@tanstack/react-router"

import { routeHome } from "@/features/auth/route-guards"
import { HomePage } from "@/features/home/pages/home-page"

export const Route = createFileRoute("/")({
  beforeLoad: routeHome,
  component: HomePage,
})
