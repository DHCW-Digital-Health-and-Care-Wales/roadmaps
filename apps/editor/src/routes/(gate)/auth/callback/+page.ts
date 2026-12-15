import { getAppRuntime } from "@/app/runtime"
import { callbackGate } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

/** Where the API sends a signed-in tab back to (STY-106 D9, STY-109 D7, D16). */
export const load: PageLoad = ({ url }) => ({
  search: callbackGate({ context: getAppRuntime().routeContext, url }),
})
