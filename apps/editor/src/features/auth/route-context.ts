import type { AuthClient } from "@/domain/auth/auth-client"
import type { HeldState } from "@/features/roadmaps/editing/held-state"

import type { InvitationTokenStore } from "./invitation-token"

/**
 * What every route's `load` reads (ADR-004's router, STY-109 D16): the auth client,
 * whose state decides where a tab may be, what the tab holds for its session, and the
 * token an invitation link carried in (STY-112 D15).
 */
export interface AppRouteContext {
  readonly auth: AuthClient
  readonly heldState: HeldState
  readonly invitationToken: InvitationTokenStore
}
