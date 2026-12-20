import {
  zInvitationLookupRequest,
  zInvitationLookupResponse,
  zSignInStartRequest,
  zSignInStartResponse,
  type InvitationLookupResponse,
  type SignInStartResponse,
} from "@roadmaps/api-types"

import type {
  InvitationPreview,
  RedeemInvitationRequest,
  RedeemOutcome,
} from "@/domain/auth/invitation"
import { AppError, toAppError } from "@/lib/errors"

import { ApiError } from "../api-error"
import type { ApiHttpClient } from "../api-http-client"
import { safeAuthorizationUrl } from "../authorization-url"
import { toLocalisedText } from "../to-localised-text"

/** The lookup's answer as the editor's preview, its expiry as epoch ms. */
function toInvitationPreview(
  answer: InvitationLookupResponse,
): InvitationPreview {
  return {
    tenant: {
      slug: answer.tenant.slug,
      name: toLocalisedText(answer.tenant.name),
    },
    invitedBy:
      answer.invitedByKind === "person" ? answer.invitedByDisplayName : null,
    role: { name: answer.role.name, systemKey: answer.role.systemKey },
    provider: answer.provider,
    expiresAt: Date.parse(answer.expiresAt),
  }
}

/**
 * A redeeming sign-in the API refused because the invitation can't be used: any token
 * but a valid pending one's, or a provider it no longer enables (STY-112 D14). Read here,
 * so the UI never reads an error code (ADR-002, ADR-008).
 */
function isUnavailableInvitation(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === "invitation.unavailable" ||
      error.code === "auth.provider_not_enabled")
  )
}

/**
 * An invitation's preview (STY-112 S1, D15). A token outside the contract's bounds is
 * refused here as the API would refuse it, unsent; the auth state is never touched.
 */
export async function lookupApiInvitation(
  http: ApiHttpClient,
  token: string,
  { signal }: { readonly signal?: AbortSignal | undefined } = {},
): Promise<InvitationPreview> {
  const request = zInvitationLookupRequest.safeParse({ token })
  if (!request.success) {
    throw new AppError("not-found", {
      message: "The invitation token is not one the API could hold",
    })
  }
  // Public: the invitee is not signed in yet, or signed in as someone else.
  const answer = await http.post(
    "/invitations/lookup",
    zInvitationLookupResponse,
    { access: "public", activity: false, body: request.data, signal },
  )
  return toInvitationPreview(answer)
}

/**
 * Accepts an invitation with a redeeming sign-in (STY-112 S2, D14, D15), off the state:
 * whatever session the tab holds stays as it is until the provider's callback replaces
 * it. Held work goes (`beforeLeave`) only once the tab is certain to leave.
 */
export async function redeemApiInvitation(
  http: ApiHttpClient,
  navigate: (url: string) => void,
  { provider, token, returnPath, beforeLeave, signal }: RedeemInvitationRequest,
): Promise<RedeemOutcome> {
  const body = zSignInStartRequest.safeParse({
    provider,
    purpose: "redeem",
    invitationToken: token,
    returnPath,
  })
  if (!body.success) return "unavailable"
  let started: SignInStartResponse
  try {
    started = await http.post("/auth/sign-in", zSignInStartResponse, {
      access: "public",
      body: body.data,
      signal,
    })
  } catch (error) {
    if (isUnavailableInvitation(error)) return "unavailable"
    throw toAppError(error)
  }
  const address = safeAuthorizationUrl(started.authorizationUrl, provider)
  // Let go of meanwhile: the person is no longer on the page they accepted from.
  signal?.throwIfAborted()
  beforeLeave?.()
  navigate(address)
  return "redirecting"
}
