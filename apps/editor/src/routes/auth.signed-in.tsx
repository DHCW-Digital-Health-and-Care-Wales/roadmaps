import { createFileRoute } from "@tanstack/react-router"

import { SignedInPage } from "@/features/auth/pages/signed-in-page"
import { signedInGate } from "@/features/auth/route-guards"

/** Where a sign-in opened in a new tab lands (STY-109 D11). */
export const Route = createFileRoute("/auth/signed-in")({
  beforeLoad: signedInGate,
  staticData: { shell: "gate" },
  component: SignedInPage,
})
