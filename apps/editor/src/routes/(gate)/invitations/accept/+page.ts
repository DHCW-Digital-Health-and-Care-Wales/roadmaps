import { getAppRuntime } from "@/app/runtime"
import { invitationGate } from "@/features/auth/route-guards"

import type { PageLoad } from "./$types"

/** An invitation link's page, `/#/invitations/accept?token=…` (STY-112 D5, D15). */
export const load: PageLoad = ({ url }) => {
  invitationGate({ context: getAppRuntime().routeContext, url })
}
