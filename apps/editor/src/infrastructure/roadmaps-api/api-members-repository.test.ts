import type { MemberResponse } from "@roadmaps/api-types"
import { HttpResponse } from "msw"
import { http } from "msw/http"
import { describe, expect, it, vi } from "vitest"

import type { Member } from "@/domain/members/member"
import { server } from "@/test/msw-server"

import { createApiHttpClient } from "./api-http-client"
import { ApiMembersRepository } from "./api-members-repository"

const PERSON_ID = "6f1c3a52-8a8e-4c1e-9d55-0b6a3c1e2f40"

const ROLE = {
  id: "a1b2c3d4-0000-4000-8000-000000000003",
  name: "Product Lead",
  systemKey: "product_lead",
}

function repositoryFor(tenantSlug = "dhcw") {
  const client = createApiHttpClient({
    personId: () => PERSON_ID,
    onPersonMismatch: vi.fn(),
    onActivity: vi.fn(),
  })
  return new ApiMembersRepository({ http: client, tenantSlug })
}

/** Answers `path` with the members, recording each request's path. */
function answerMembers(
  members: readonly MemberResponse[],
  path = "/api/v1/tenants/dhcw/members",
): string[] {
  const paths: string[] = []
  server.use(
    http.get(path, ({ request }) => {
      paths.push(new URL(request.url).pathname)
      return HttpResponse.json({ members })
    }),
  )
  return paths
}

// The shared seams' cases (a refusal, a lost request, a cancelled call, the path guard)
// are held once on `createApiHttpClient`; this holds the method's own mapping.
describe("ApiMembersRepository.listMembers (STY-178 S1)", () => {
  it("lists a manager's answer with each sign-in as epoch ms, in the API's order", async () => {
    answerMembers([
      {
        personId: "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20",
        displayName: "Bethan Hughes",
        role: ROLE,
        management: {
          emails: ["bethan@example.test", "b.hughes@example.test"],
          lastSignInAt: "2026-12-09T10:30:00Z",
          disabled: false,
        },
      },
      {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: { ...ROLE, name: "Auditor", systemKey: null },
        management: { emails: [], lastSignInAt: null, disabled: true },
      },
    ])

    await expect(repositoryFor().listMembers()).resolves.toEqual([
      {
        personId: "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20",
        displayName: "Bethan Hughes",
        role: ROLE,
        management: {
          emails: ["bethan@example.test", "b.hughes@example.test"],
          lastSignInAt: Date.UTC(2026, 11, 9, 10, 30),
          disabled: false,
        },
      },
      {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: { ...ROLE, name: "Auditor", systemKey: null },
        management: { emails: [], lastSignInAt: null, disabled: true },
      },
    ] satisfies Member[])
  })

  it("lists another member's answer with no management details", async () => {
    answerMembers([
      {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: ROLE,
        management: null,
      },
    ])

    await expect(repositoryFor().listMembers()).resolves.toEqual([
      {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: ROLE,
        management: null,
      },
    ] satisfies Member[])
  })

  it("reads from its own tenant, its slug one encoded segment", async () => {
    const paths = answerMembers([], "/api/v1/tenants/:tenantSlug/members")

    await repositoryFor("cwm aur").listMembers()

    expect(paths).toEqual(["/api/v1/tenants/cwm%20aur/members"])
  })

  it("rejects an answer outside the contract as invalid-response", async () => {
    server.use(
      http.get("/api/v1/tenants/dhcw/members", () =>
        HttpResponse.json({
          members: [
            { personId: PERSON_ID, displayName: "Alex Lead", role: ROLE },
          ],
        }),
      ),
    )

    await expect(repositoryFor().listMembers()).rejects.toMatchObject({
      kind: "invalid-response",
      retryable: false,
    })
  })
})
