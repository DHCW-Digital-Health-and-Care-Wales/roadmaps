import { createFileRoute, Outlet } from "@tanstack/react-router"

import { requireTenant } from "@/features/auth/route-guards"

/** API mode's tenant workspace, `/$tenantSlug/…` (ADR-019 Option 14, STY-109 D3). */
export const Route = createFileRoute("/$tenantSlug")({
  beforeLoad: requireTenant,
  component: Outlet,
})
