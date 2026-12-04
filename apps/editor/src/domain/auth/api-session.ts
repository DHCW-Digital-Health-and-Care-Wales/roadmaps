import type { LocalisedText } from "@/domain/roadmap/localised-text"

/** Where a person signs in (ADR-018). */
export type IdentityProvider = "google" | "entra" | "local_mock"

/** A provider the editor can start a sign-in with: Entra is not one yet (ADR-018). */
export type SignInProvider = Exclude<IdentityProvider, "entra">

/** What a role lets a member do in a tenant (ADR-019). */
export type Permission =
  | "roadmaps:create"
  | "roadmaps:edit"
  | "roadmaps:edit-any"
  | "roadmaps:publish"
  | "tags:edit"
  | "lists:edit"
  | "members:manage"
  | "assignments:manage"
  | "content:redact"
  | "tenant:settings"

/** One of the person's sign-in identities. Times are epoch ms. */
interface PersonIdentity {
  readonly id: string
  readonly provider: IdentityProvider
  readonly email: string
  /** `null` until the identity's first sign-in. */
  readonly lastSignInAt: number | null
  readonly linkedAt: number
}

/** The person's membership of one tenant, with its one role (ADR-019). */
export interface TenantMembership {
  readonly tenantId: string
  readonly tenantSlug: string
  /** The tenant's name as bilingual content (STY-103 D3). */
  readonly name: LocalisedText
  readonly role: {
    readonly id: string
    readonly name: string
    /** The built-in role it is, if any. */
    readonly systemKey: string | null
  }
  readonly permissions: readonly Permission[]
}

/**
 * The signed-in person's session with the API (ADR-018): who they are, the tenants they
 * belong to and when the session ends. Times are epoch ms. It holds no token: the session
 * lives in an `HttpOnly` cookie the editor never reads.
 */
export interface ApiSession {
  readonly personId: string
  readonly displayName: string
  readonly identities: readonly PersonIdentity[]
  /** In the API's deterministic order. */
  readonly memberships: readonly TenantMembership[]
  /** The session ends this long after its last request to the API (60 minutes). */
  readonly idleExpiresAt: number
  /** The session ends this long after sign-in (10 hours), whatever its activity. */
  readonly absoluteExpiresAt: number
  readonly signedInAt: number
  /** The provider this session signed in with. */
  readonly provider: IdentityProvider
}
