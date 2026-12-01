import type { MeResponse } from "@roadmaps/api-types"

import type { ApiSession } from "@/domain/auth/api-session"

import { toLocalisedText } from "./to-localised-text"

/**
 * `/api/v1/me`'s answer as the editor's session, its times as epoch ms. The domain's
 * `Permission` and `IdentityProvider` mirror the contract's: a value the API adds fails
 * this function's typecheck until the domain names it (ADR-017).
 */
export function toApiSession(me: MeResponse): ApiSession {
  return {
    personId: me.personId,
    displayName: me.displayName,
    identities: me.identities.map((identity) => ({
      id: identity.id,
      provider: identity.provider,
      email: identity.email,
      lastSignInAt:
        identity.lastSignInAt === null
          ? null
          : Date.parse(identity.lastSignInAt),
      linkedAt: Date.parse(identity.linkedAt),
    })),
    memberships: me.memberships.map((membership) => ({
      tenantId: membership.tenantId,
      tenantSlug: membership.tenantSlug,
      name: toLocalisedText(membership.name),
      role: {
        id: membership.role.id,
        name: membership.role.name,
        systemKey: membership.role.systemKey,
      },
      permissions: membership.permissions,
    })),
    idleExpiresAt: Date.parse(me.session.idleExpiresAt),
    absoluteExpiresAt: Date.parse(me.session.absoluteExpiresAt),
    signedInAt: Date.parse(me.session.signedInAt),
    provider: me.session.provider,
  }
}
