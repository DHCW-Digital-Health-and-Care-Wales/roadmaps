import type { LocalisedText } from "@/domain/roadmap/localised-text"

import type { IdentityProvider, SignInProvider } from "./api-session"

/**
 * A pending invitation as its invitee sees it before accepting (ADR-018 §Getting in,
 * STY-112 D8): which tenant, who invited them and the one role offered. Never the
 * invited email address or the token.
 */
export interface InvitationPreview {
  readonly tenant: {
    readonly slug: string
    /** The tenant's name as bilingual content (STY-112 D3). */
    readonly name: LocalisedText
  }
  /** The person who invited them, or `null` for an invitation a platform job issued. */
  readonly invitedBy: string | null
  readonly role: {
    readonly name: string
    /** The built-in role it is, if any. */
    readonly systemKey: string | null
  }
  /** The provider the invitee signs in with: the editor can't start Entra's yet. */
  readonly provider: IdentityProvider
  /** Epoch ms. */
  readonly expiresAt: number
}

/** Accepting an invitation, from its preview (STY-112 D14, D15). */
export interface RedeemInvitationRequest {
  readonly provider: SignInProvider
  /** The invitation's token, held in memory since its link was opened. */
  readonly token: string
  /** A relative path the caller has validated: where the tab lands once signed in. */
  readonly returnPath: string
  /**
   * Runs once the sign-in's address is known to be safe, just before the tab leaves for
   * it, and never when it doesn't leave: where held work the person agreed to lose goes.
   */
  readonly beforeLeave?: (() => void) | undefined
  /**
   * Aborted once the caller lets the attempt go, as its page does when it is left or a
   * new link replaces its token: the tab then neither loses held work nor leaves.
   */
  readonly signal?: AbortSignal | undefined
}

/**
 * How accepting ended without failing: the tab is leaving for the provider's sign-in, or
 * the invitation can't be used (redeemed, revoked, expired, or its provider not enabled).
 */
export type RedeemOutcome = "redirecting" | "unavailable"
