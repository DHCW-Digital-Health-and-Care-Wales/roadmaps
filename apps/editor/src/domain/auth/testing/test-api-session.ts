import type { ApiSession } from "../api-session"
import type { ApiConnectedState } from "../auth-client"

export const GOOGLE_PROVIDER = {
  id: "google",
  allowedEmailDomains: ["care.example", "dhcw.example"],
} as const

export const MOCK_PROVIDER = {
  id: "local_mock",
  allowedEmailDomains: ["*.example"],
} as const

const HOUR_MS = 60 * 60 * 1000

/** A signed-in API session, an hour from its idle expiry (test code only). */
export function createTestApiSession(
  overrides: Partial<ApiSession> = {},
): ApiSession {
  const now = Date.now()
  return {
    personId: "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    displayName: "Alex Lead",
    identities: [],
    memberships: [
      {
        tenantId: "a1b2c3d4-0000-4000-8000-000000000002",
        tenantSlug: "dhcw",
        name: {
          en: "Digital Health and Care Wales",
          cy: "Iechyd a Gofal Digidol Cymru",
        },
        role: {
          id: "a1b2c3d4-0000-4000-8000-000000000003",
          name: "Product Lead",
          systemKey: null,
        },
        permissions: ["roadmaps:edit"],
      },
    ],
    idleExpiresAt: now + HOUR_MS,
    absoluteExpiresAt: now + 10 * HOUR_MS,
    signedInAt: now - 60_000,
    provider: "local_mock",
    ...overrides,
  }
}

/** A session in two organisations, `dhcw` first and then `cwm-aur` (test code only). */
export function createTestApiSessionInTwo(): ApiSession {
  const { memberships } = createTestApiSession()
  return createTestApiSession({
    memberships: [
      ...memberships,
      ...memberships.map((each) => ({
        ...each,
        tenantId: "a1b2c3d4-0000-4000-8000-000000000099",
        tenantSlug: "cwm-aur",
        name: { en: "Cwm Aur", cy: "Cwm Aur" },
      })),
    ],
  })
}

/** An API mode `connected` state for `session` (test code only). */
export function apiConnected(
  session: ApiSession = createTestApiSession(),
): ApiConnectedState {
  return { status: "connected", expiresAt: session.idleExpiresAt, session }
}
