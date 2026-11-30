import { createFileRoute } from "@tanstack/react-router"

import { AccountPage } from "@/features/auth/pages/account-page"
import { requireSignedIn } from "@/features/auth/route-guards"

export const Route = createFileRoute("/account")({
  beforeLoad: requireSignedIn,
  component: AccountPage,
})
