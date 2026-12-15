import { page } from "$app/state"
import { heldApiSessionOf, sessionCheckFailed } from "@/domain/auth/auth-client"

import { useAuth } from "./use-auth.svelte.ts"

/** Which frame the page sits in: the workspace's, or the header-only one (STY-109 D4). */
export type Shell = "workspace" | "gate"

/**
 * The frame for the page in view. Sheets mode's pages all sit in the workspace. In API
 * mode, a page outside any tenant (`page.data.shell === "gate"`), a session check that
 * couldn't answer, or a person with no tenant sits in the header-only frame; a member's
 * page, an expired session's included, in their workspace.
 */
export function useShell(): { readonly current: Shell } {
  const auth = useAuth()
  return {
    get current(): Shell {
      if (auth.mode === "sheets") return "workspace"
      const data: Record<string, unknown> = page.data
      if (data.shell === "gate" || sessionCheckFailed(auth.state)) {
        return "gate"
      }
      const memberships = heldApiSessionOf(auth.state)?.memberships.length ?? 0
      return memberships > 0 ? "workspace" : "gate"
    },
  }
}
