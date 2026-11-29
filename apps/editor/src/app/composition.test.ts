import { HttpResponse } from "msw"
import { http } from "msw/http"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { AppServices } from "@/app/providers"
import { apiSessionOf } from "@/domain/auth/auth-client"
import { authScopedQueryKey } from "@/features/auth/auth-scoped-queries"
import { createTestMeResponse } from "@/infrastructure/roadmaps-api/testing/me-response"
import { server } from "@/test/msw-server"

import { composeApp } from "./composition"
import { parseConfig } from "./config"

const me = createTestMeResponse()

let services: AppServices | undefined

afterEach(() => {
  // Stops the client's timers and listeners, which the port does not name.
  const client: object | undefined = services?.authClient
  if (client && "dispose" in client && typeof client.dispose === "function") {
    ;(client.dispose as () => void)()
  }
  services = undefined
})

describe("composeApp, Google Sheets mode (S1, S2)", () => {
  it("wires the Google client, whose token never leaves the composition root", () => {
    services = composeApp(
      parseConfig({
        VITE_GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
        VITE_GOOGLE_SPREADSHEET_ID: "sheet-1",
      }),
    )

    expect(services.authClient.mode).toBe("sheets")
    expect(services.authClient).not.toHaveProperty("getAccessToken")
  })
})

describe("composeApp, API mode (S1, D8, D13)", () => {
  async function composeSignedIn() {
    server.use(
      http.get("/api/v1/me", () => HttpResponse.json(createTestMeResponse())),
    )
    services = composeApp(
      parseConfig({
        VITE_DATA_SOURCE: "api",
        VITE_AUTH_PROVIDER: "local_mock",
      }),
    )
    const { authClient } = services
    await vi.waitFor(() => {
      expect(authClient.getSnapshot().status).toBe("connected")
    })
    return services
  }

  it("wires the API's client and the stub repository on the editor's origin", async () => {
    const { authClient, roadmapRepository } = await composeSignedIn()

    expect(authClient.mode).toBe("api")
    expect(apiSessionOf(authClient.getSnapshot())?.personId).toBe(me.personId)
    await expect(roadmapRepository.listRoadmaps()).rejects.toMatchObject({
      kind: "not-implemented",
    })
  })

  it("asserts the confirmed person, and signs the tab out, dropping its data, when the API finds another", async () => {
    const { authClient, queryClient } = await composeSignedIn()
    queryClient.setQueryData([...authScopedQueryKey, "roadmaps"], "cached")
    let asserted: string | null = null
    server.use(
      http.post("/api/v1/auth/extend", ({ request }) => {
        asserted = request.headers.get("X-Roadmaps-Person-Id")
        return HttpResponse.json(
          { detail: "d", code: "auth.person_mismatch", params: {} },
          { status: 409 },
        )
      }),
    )

    authClient.connect()

    await vi.waitFor(() => {
      expect(authClient.getSnapshot()).toEqual({
        status: "ready",
        lastError: "person-mismatch",
      })
    })
    expect(asserted).toBe(me.personId)
    expect(
      queryClient.getQueryData([...authScopedQueryKey, "roadmaps"]),
    ).toBeUndefined()
  })

  it("drops the session's data on a confirmed sign-out", async () => {
    const { authClient, queryClient } = await composeSignedIn()
    queryClient.setQueryData([...authScopedQueryKey, "roadmaps"], "cached")
    server.use(
      http.post("/api/v1/auth/sign-out", () =>
        HttpResponse.json({ status: "ok" }),
      ),
    )

    authClient.disconnect()

    await vi.waitFor(() => {
      expect(authClient.getSnapshot()).toEqual({ status: "ready" })
    })
    expect(
      queryClient.getQueryData([...authScopedQueryKey, "roadmaps"]),
    ).toBeUndefined()
  })
})
