import { getAppRuntime } from "@/app/runtime"
import { requireSignedIn } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

export const load: PageLoad = ({ url }) => {
  requireSignedIn({ context: getAppRuntime().routeContext, url })
}
