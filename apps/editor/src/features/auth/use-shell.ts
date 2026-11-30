import { useMatches } from "@tanstack/react-router"

import { heldApiSessionOf, type AuthState } from "@/domain/auth/auth-client"

import { useAuth } from "./use-auth"

/** Which frame the page sits in: the workspace's, or the header-only one (STY-109 D4). */
export type Shell = "workspace" | "gate"

/** The startup session check couldn't answer: its Try again card stands for the page (D16). */
export function sessionCheckFailed(state: AuthState): boolean {
  return state.status === "error" && state.error === "session-check-failed"
}

/**
 * The frame for the page in view. Sheets mode's pages all sit in the workspace. In API
 * mode, a page outside any tenant (`staticData.shell`), a session check that couldn't
 * answer, or a person with no tenant sits in the header-only frame; a member's page, an
 * expired session's included, in their workspace.
 */
export function useShell(): Shell {
  const { mode, state } = useAuth()
  const gatePage = useMatches({
    select: (matches) =>
      matches.some((match) => match.staticData.shell === "gate"),
  })
  if (mode === "sheets") return "workspace"
  if (gatePage || sessionCheckFailed(state)) return "gate"
  const memberships = heldApiSessionOf(state)?.memberships.length ?? 0
  return memberships > 0 ? "workspace" : "gate"
}
