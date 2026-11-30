import { createFileRoute } from "@tanstack/react-router"

import { SignInPage } from "@/features/auth/pages/sign-in-page"
import { signInGate, validateSignInSearch } from "@/features/auth/route-guards"

export const Route = createFileRoute("/sign-in")({
  validateSearch: validateSignInSearch,
  beforeLoad: signInGate,
  staticData: { shell: "gate" },
  component: SignInRoute,
})

function SignInRoute() {
  const search = Route.useSearch()
  return <SignInPage search={search} />
}
