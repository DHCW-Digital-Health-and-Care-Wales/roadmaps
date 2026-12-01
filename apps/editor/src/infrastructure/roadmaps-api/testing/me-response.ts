import type { MeResponse } from "@roadmaps/api-types"

const MINUTE = 60_000

function iso(ms: number): string {
  return new Date(ms).toISOString()
}

/**
 * `GET /api/v1/me`'s answer for one Product Lead of one tenant (test code only), signed
 * in five minutes before `now`, an hour from its idle expiry and ten from its absolute.
 */
export function createTestMeResponse(
  now: number = Date.now(),
  overrides: Partial<MeResponse> = {},
): MeResponse {
  const signedInAt = now - 5 * MINUTE
  return {
    personId: "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40",
    displayName: "Alex Lead",
    identities: [
      {
        id: "a1b2c3d4-0000-4000-8000-000000000001",
        provider: "local_mock",
        email: "alex@example.test",
        lastSignInAt: iso(signedInAt),
        linkedAt: iso(now - 100 * MINUTE),
      },
    ],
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
          systemKey: "product_lead",
        },
        permissions: ["roadmaps:edit", "roadmaps:publish"],
      },
    ],
    session: {
      idleExpiresAt: iso(now + 60 * MINUTE),
      absoluteExpiresAt: iso(now + 600 * MINUTE),
      signedInAt: iso(signedInAt),
      provider: "local_mock",
    },
    ...overrides,
  }
}
