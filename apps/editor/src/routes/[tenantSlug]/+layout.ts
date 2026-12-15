import { getAppRuntime } from "@/app/runtime"
import { requireTenant } from "@/features/auth/route-guards"

import type { LayoutLoad } from "./$types"

/** API mode's tenant workspace, `/[tenantSlug]/…` (ADR-019 Option 14, STY-109 D3). */
export const load: LayoutLoad = ({ url, params }) => {
  requireTenant({
    context: getAppRuntime().routeContext,
    url,
    params,
  })
}
