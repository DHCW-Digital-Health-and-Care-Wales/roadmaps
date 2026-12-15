import { getAppRuntime } from "@/app/runtime"
import { routeHome } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

export const load: PageLoad = () => {
  routeHome({ context: getAppRuntime().routeContext })
}
