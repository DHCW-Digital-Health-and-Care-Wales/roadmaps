import { useState } from "react"

import { heldApiSessionOf, type AuthState } from "@/domain/auth/auth-client"
import { LoadingPage } from "@/features/auth/pages/loading-page"
import { NoOrganisationPage } from "@/features/auth/pages/no-organisation-page"
import { useAuth } from "@/features/auth/use-auth"
import { RoadmapsPage } from "@/features/roadmaps/pages/roadmaps-page"

import { StartPage } from "./start-page"

/** Connected, or expired: the roadmaps stay put with a Reconnect prompt. */
function hasSession(status: AuthState["status"]): boolean {
  return status === "connected" || status === "expired"
}

/**
 * `/`: in Sheets mode, the roadmaps while there is a session (live or expired), otherwise
 * the start page with Connect. While connecting, it keeps whichever view started the
 * attempt, so reconnecting from the roadmaps does not flash the start page. In API mode
 * the route sends everyone else on, so it is "No organisation access" (STY-109 D12).
 */
export function HomePage() {
  const { mode, state } = useAuth()
  return mode === "api" ? (
    <ApiHomePage state={state} />
  ) : (
    <SheetsHomePage status={state.status} />
  )
}

function ApiHomePage({ state }: { state: AuthState }) {
  const session = heldApiSessionOf(state)
  return session ? <NoOrganisationPage session={session} /> : <LoadingPage />
}

function SheetsHomePage({ status }: { status: AuthState["status"] }) {
  const [showRoadmaps, setShowRoadmaps] = useState(() => hasSession(status))
  if (status !== "connecting" && hasSession(status) !== showRoadmaps) {
    // Derived from the previous render's choice (React's "storing information from
    // previous renders" pattern); no effect needed.
    setShowRoadmaps(hasSession(status))
  }

  const roadmaps = status === "connecting" ? showRoadmaps : hasSession(status)
  return roadmaps ? <RoadmapsPage /> : <StartPage />
}
