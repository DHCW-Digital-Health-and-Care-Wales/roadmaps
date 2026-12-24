import type {
  MemberResponse,
  ListedInvitationResponse,
} from "@roadmaps/api-types"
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

const INVITE = {
  email: "alun@org.example",
  roleId: ROLE.id,
  provider: "local_mock",
} as const
const INVITATION = {
  ...INVITE,
  id: "0d9b2c11-5f3e-4a7d-8b21-7e6f5a4c3b20",
  invitedByKind: "person",
  invitedByPersonId: PERSON_ID,
  invitedByDisplayName: "Bethan",
  canRevoke: true,
  status: "pending",
  createdAt: "2026-12-09T10:30:00Z",
  expiresAt: "2026-12-16T10:30:00Z",
} satisfies ListedInvitationResponse
const PATH = "/api/v1/tenants/dhcw/invitations"

describe("a tenant's invitations", () => {
  it("reads the available roles with permissions and the invitations with their expiry", async () => {
    const roles = [{ ...ROLE, permissions: ["roadmaps:edit"] }]
    server.use(
      http.get("/api/v1/tenants/dhcw/roles", () =>
        HttpResponse.json({ roles }),
      ),
      http.get(PATH, () => HttpResponse.json({ invitations: [INVITATION] })),
    )
    const repository = repositoryFor()
    expect(await repository.listRoles()).toEqual(roles)
    expect(await repository.listInvitations()).toMatchObject([
      {
        id: INVITATION.id,
        expiresAt: Date.UTC(2026, 11, 16, 10, 30),
        roleId: ROLE.id,
        invitedByDisplayName: "Bethan",
      },
    ])
  })
  it.each(["create", "reissue"] as const)(
    "replays a lost %s under its own key, accepting a metadata-only answer",
    async (action) => {
      const requests: Request[] = []
      server.use(
        http.post(
          action === "create" ? PATH : PATH + "/abc%20def/reissue",
          ({ request }) => {
            requests.push(request)
            return requests.length === 1
              ? HttpResponse.error()
              : HttpResponse.json(
                  { invitation: INVITATION, token: null },
                  { status: 201 },
                )
          },
        ),
      )
      const repository = repositoryFor()
      const result =
        action === "create"
          ? await repository.createInvitation(INVITE)
          : await repository.reissueInvitation("abc def")
      expect(result).toMatchObject({
        status: "issued",
        invitation: { id: INVITATION.id },
        token: null,
      })
      const keys = requests.map((request) =>
        request.headers.get("Idempotency-Key"),
      )
      expect(keys[0]).toBeTruthy()
      expect(keys).toEqual([keys[0], keys[0]])
      for (const request of requests) {
        if (action === "create") expect(await request.json()).toEqual(INVITE)
        else expect(await request.text()).toBe("")
      }
    },
  )
  it("leaves a lost write unconfirmed when the replay fails at the server", async () => {
    server.use(
      http.post(PATH, () => HttpResponse.error(), { once: true }),
      http.post(PATH, () => new HttpResponse(null, { status: 503 })),
    )
    expect(await repositoryFor().createInvitation(INVITE)).toEqual({
      status: "unconfirmed",
    })
  })
  it.each([
    ["invitation.email_domain_not_allowed", "domain"],
    ["invitation.pending_limit_reached", "limit"],
    ["invitation.not_pending", "notPending"],
    ["invitation.already_pending", "alreadyPending"],
    ["invitation.role_not_found", "roleMissing"],
    ["auth.provider_not_enabled", "providerDisabled"],
  ] as const)("maps %s to its actionable outcome", async (code, status) => {
    server.use(
      http.post(PATH, () =>
        HttpResponse.json(
          { code, detail: "", params: {} },
          { status: status === "domain" ? 400 : 409 },
        ),
      ),
    )
    expect(await repositoryFor().createInvitation(INVITE)).toEqual({ status })
  })
  it.each(["create", "reissue"] as const)(
    "reads a lost %s whose replay is refused as its provider is off, a 400 checked after any replay (CHO-143 S1)",
    async (action) => {
      server.use(
        http.post(`${PATH}*`, () => HttpResponse.error(), { once: true }),
        http.post(`${PATH}*`, refused(400, "auth.provider_not_enabled")),
      )
      const repository = repositoryFor()
      expect(
        action === "create"
          ? await repository.createInvitation(INVITE)
          : await repository.reissueInvitation("abc def"),
      ).toEqual({ status: "providerDisabled" })
    },
  )
})

const MEMBER_PATH = `/api/v1/tenants/dhcw/members/${PERSON_ID}`
const REVOKE_PATH = `${PATH}/abc%20def/revoke`

/** Records each request to `path` and answers in turn, the last answer repeating. */
function answerInTurn(
  method: "post" | "patch" | "delete",
  path: string,
  ...answers: (() => Response)[]
): Request[] {
  const requests: Request[] = []
  server.use(
    http[method](path, ({ request }) => {
      requests.push(request)
      const answer = answers[Math.min(requests.length, answers.length) - 1]
      if (!answer) throw new Error("No answer")
      return answer()
    }),
  )
  return requests
}

const lost = () => HttpResponse.error()
const refused = (status: number, code: string) => () =>
  HttpResponse.json({ code, detail: "", params: {} }, { status })
const keysOf = (requests: readonly Request[]) =>
  requests.map((request) => request.headers.get("Idempotency-Key"))

describe("a tenant's member and invitation changes (STY-113 S3)", () => {
  it("revokes an invitation with no body, replaying a lost answer under the same key", async () => {
    const requests = answerInTurn("post", REVOKE_PATH, lost, () =>
      HttpResponse.json({
        id: INVITATION.id,
        revokedAt: "2026-12-12T10:00:00Z",
      }),
    )
    expect(await repositoryFor().revokeInvitation("abc def")).toEqual({
      status: "revoked",
    })
    expect(keysOf(requests)[0]).toBeTruthy()
    expect(new Set(keysOf(requests)).size).toBe(1)
    expect(requests).toHaveLength(2)
    for (const request of requests) {
      expect(request.headers.has("Content-Type")).toBe(false)
      expect(await request.text()).toBe("")
    }
  })

  it("changes a member's role, answering the member as they now stand", async () => {
    const requests = answerInTurn("patch", MEMBER_PATH, lost, () =>
      HttpResponse.json({
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: ROLE,
        management: null,
      }),
    )
    expect(await repositoryFor().changeMemberRole(PERSON_ID, ROLE.id)).toEqual({
      status: "changed",
      member: {
        personId: PERSON_ID,
        displayName: "Alex Lead",
        role: ROLE,
        management: null,
      },
    })
    expect(new Set(keysOf(requests)).size).toBe(1)
    for (const request of requests)
      expect(await request.json()).toEqual({ roleId: ROLE.id })
  })

  it("removes a member with a bodyless DELETE, replaying a lost answer under the same key", async () => {
    const requests = answerInTurn("delete", MEMBER_PATH, lost, () =>
      HttpResponse.json({ status: "ok" }),
    )
    expect(await repositoryFor().removeMember(PERSON_ID)).toEqual({
      status: "removed",
    })
    expect(requests.map((request) => request.method)).toEqual([
      "DELETE",
      "DELETE",
    ])
    expect(new Set(keysOf(requests)).size).toBe(1)
    expect(requests[0]?.headers.has("Content-Type")).toBe(false)
  })

  // Replay and error kinds are `sendReplayingOnce`'s and `api-error.ts`'s: one case
  // each shows the writes' shared settling hands them on.
  it("leaves a change unconfirmed when its replay is lost too", async () => {
    answerInTurn("patch", MEMBER_PATH, lost)
    expect(await write("change")).toEqual({ status: "unconfirmed" })
  })

  it.each([
    ["revoke", "post", REVOKE_PATH, "invitation.not_pending", "notPending"],
    ["change", "patch", MEMBER_PATH, "member.last_admin", "lastAdmin"],
    ["change", "patch", MEMBER_PATH, "member.role_not_found", "roleMissing"],
    ["remove", "delete", MEMBER_PATH, "member.last_admin", "lastAdmin"],
  ] as const)(
    "maps a %s refused with %s to its outcome",
    async (action, method, path, code, status) => {
      answerInTurn(method, path, refused(409, code))
      expect(await write(action)).toEqual({ status })
    },
  )

  it("rejects a change refused as not found for the page to handle", async () => {
    answerInTurn("delete", MEMBER_PATH, refused(404, "request.not_found"))
    await expect(write("remove")).rejects.toMatchObject({ kind: "not-found" })
  })

  it.each([
    [403, "authz.forbidden", "forbidden"],
    [404, "request.not_found", "not-found"],
  ] as const)(
    "rejects a change whose replay is refused with %i for the page to check the session, as the change may have ended the person's own access (STY-113 D8, D20)",
    async (status, code, kind) => {
      answerInTurn("patch", MEMBER_PATH, lost, refused(status, code))
      await expect(write("change")).rejects.toMatchObject({ kind })
    },
  )

  it("leaves a change unconfirmed when its replay is refused otherwise (CHO-143 S1)", async () => {
    answerInTurn("patch", MEMBER_PATH, lost, refused(422, "request.invalid"))
    expect(await write("change")).toEqual({ status: "unconfirmed" })
  })
})

function write(action: "revoke" | "change" | "remove") {
  const repository = repositoryFor()
  return action === "revoke"
    ? repository.revokeInvitation("abc def")
    : action === "change"
      ? repository.changeMemberRole(PERSON_ID, ROLE.id)
      : repository.removeMember(PERSON_ID)
}
