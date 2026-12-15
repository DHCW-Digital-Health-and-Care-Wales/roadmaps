import { getAppRuntime } from "@/app/runtime"
import { signedInGate } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

/** Where a sign-in opened in a new tab lands (STY-109 D11). */
export const load: PageLoad = () => {
  signedInGate({ context: getAppRuntime().routeContext })
}
