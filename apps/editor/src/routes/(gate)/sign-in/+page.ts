import { getAppRuntime } from "@/app/runtime"
import { signInGate } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

export const load: PageLoad = ({ url }) => ({
  search: signInGate({ context: getAppRuntime().routeContext, url }),
})
