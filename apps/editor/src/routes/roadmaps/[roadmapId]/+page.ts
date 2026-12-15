import { getAppRuntime } from "@/app/runtime"
import { sheetsOnly } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

export const load: PageLoad = () => {
  sheetsOnly({ context: getAppRuntime().routeContext })
}
