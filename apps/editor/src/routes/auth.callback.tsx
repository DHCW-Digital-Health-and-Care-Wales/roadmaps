import { createFileRoute } from "@tanstack/react-router"

import { SigningInPage } from "@/features/auth/pages/signing-in-page"
import {
  callbackGate,
  validateCallbackSearch,
} from "@/features/auth/route-guards"

/** Where the API sends a signed-in tab back to (`STY-106` D9, STY-109 D7, D16). */
export const Route = createFileRoute("/auth/callback")({
  validateSearch: validateCallbackSearch,
  beforeLoad: callbackGate,
  staticData: { shell: "gate" },
  pendingComponent: SigningInPage,
  component: CallbackRoute,
})

/**
 * What stays once the check has answered without moving the tab on: its card, when the
 * check couldn't answer, is the root's (D16).
 */
function CallbackRoute() {
  return <SigningInPage />
}
