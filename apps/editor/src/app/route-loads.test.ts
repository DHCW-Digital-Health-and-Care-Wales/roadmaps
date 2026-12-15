import { isHttpError, isRedirect } from "@sveltejs/kit"
import { describe, expect, it, onTestFinished } from "vitest"

import { clearAppRuntime, createAppRuntime, setAppRuntime } from "@/app/runtime"
import type { AuthMode, AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createInvitationTokenStore } from "@/features/auth/invitation-token"
import { editRoadmap } from "@/features/roadmaps/editing/pending-changes"
import { load as homeLoad } from "@/routes/+page"
import { load as gateLayoutLoad } from "@/routes/(gate)/+layout"
import { load as callbackLoad } from "@/routes/(gate)/auth/callback/+page"
import { load as signedInLoad } from "@/routes/(gate)/auth/signed-in/+page"
import { load as invitationLoad } from "@/routes/(gate)/invitations/accept/+page"
import { load as signInLoad } from "@/routes/(gate)/sign-in/+page"
import { load as tenantLayoutLoad } from "@/routes/[tenantSlug]/+layout"
import { load as accountLoad } from "@/routes/account/+page"
import { load as familiesLoad } from "@/routes/families/+page"
import { load as roadmapDetailLoad } from "@/routes/roadmaps/[roadmapId]/+page"
import { createTestServices } from "@/test/test-services"

const connected = apiConnected()
const noTenant = apiConnected(createTestApiSession({ memberships: [] }))
const expired = {
  status: "expired",
  session: createTestApiSession(),
} satisfies AuthState
const signInFailed = {
  status: "error",
  error: "sign-in-failed",
} satisfies AuthState
const sessionCheckFailed = {
  status: "error",
  error: "session-check-failed",
} satisfies AuthState
const roadmap = createTestRoadmap("producta", "Product A")

function setupRuntime({
  authMode = "api",
  authState = connected,
}: {
  authMode?: AuthMode
  authState?: AuthState
} = {}) {
  const testServices = createTestServices({ authMode, authState })
  const invitationToken = createInvitationTokenStore()
  const runtime = createAppRuntime(testServices.services, invitationToken)
  setAppRuntime(runtime)
  onTestFinished(() => {
    runtime.dispose()
    clearAppRuntime(runtime)
  })
  return { ...testServices, invitationToken, runtime }
}

function hashUrl(path: string): URL {
  return new URL(
    path.startsWith("#/") ? `/${path}` : `/#${path}`,
    "http://localhost",
  )
}

function callLoad<Result>(
  loadFn: (event: never) => Result,
  path = "/",
  params: Record<string, string> = {},
): Result {
  return loadFn({ url: hashUrl(path), params } as never)
}

function expectRedirect(fn: () => unknown): {
  readonly status: number
  readonly location: string
} {
  try {
    fn()
  } catch (thrown: unknown) {
    if (isRedirect(thrown)) {
      return { status: thrown.status, location: thrown.location }
    }
    throw thrown
  }
  throw new Error("Expected SvelteKit redirect(), but load() returned normally")
}

function expectHttpError(fn: () => unknown, expectedStatus: number): void {
  try {
    fn()
  } catch (thrown: unknown) {
    if (isHttpError(thrown)) {
      expect(thrown.status).toBe(expectedStatus)
      return
    }
    throw thrown
  }
  throw new Error(
    `Expected SvelteKit error(${String(expectedStatus)}), but load() returned normally`,
  )
}

describe("SvelteKit route load() guards", () => {
  describe("src/routes/+page.ts", () => {
    it("allows Sheets mode without redirecting", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expect(callLoad(homeLoad, "/")).toBeUndefined()
    })

    it("waits without redirecting in API mode while initializing", () => {
      setupRuntime({ authState: { status: "initializing" } })
      expect(callLoad(homeLoad, "/")).toBeUndefined()
    })

    it.each<[string, AuthState]>([
      ["signed out", { status: "ready" }],
      ["sign-in failed", signInFailed],
    ])("redirects %s API visits to #/sign-in", (_name, authState) => {
      setupRuntime({ authState })
      expect(expectRedirect(() => callLoad(homeLoad, "/"))).toEqual({
        status: 302,
        location: "#/sign-in",
      })
    })

    it("redirects signed-in API visits to the person's first tenant", () => {
      setupRuntime({ authState: connected })
      expect(expectRedirect(() => callLoad(homeLoad, "/"))).toEqual({
        status: 302,
        location: "#/dhcw",
      })
    })

    it("stays on / for a signed-in person with no organisation memberships", () => {
      setupRuntime({ authState: noTenant })
      expect(callLoad(homeLoad, "/")).toBeUndefined()
    })
  })

  describe("Sheets-only flat routes (/families, /roadmaps/[roadmapId])", () => {
    it.each([
      ["/families", familiesLoad],
      ["/roadmaps/producta", roadmapDetailLoad],
    ])("allows %s in Sheets mode and throws 404 in API mode", (path, fn) => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expect(callLoad(fn, path)).toBeUndefined()

      setupRuntime({ authMode: "api", authState: connected })
      expectHttpError(() => callLoad(fn, path), 404)
    })
  })

  describe("src/routes/(gate)/+layout.ts", () => {
    it('marks gate routes with `{ shell: "gate" }`', () => {
      expect(callLoad(gateLayoutLoad)).toEqual({ shell: "gate" })
    })
  })

  describe("src/routes/(gate)/sign-in/+page.ts", () => {
    it("throws 404 in Sheets mode", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expectHttpError(() => callLoad(signInLoad, "/sign-in"), 404)
    })

    it("parses search params including numeric error codes when signed out", () => {
      setupRuntime({ authState: { status: "ready" } })
      expect(
        callLoad(signInLoad, "/sign-in?error=1&returnTo=%2Fdhcw%2Ffamilies"),
      ).toEqual({
        search: { error: "1", returnTo: "/dhcw/families" },
      })
    })

    it.each([
      ["no search", "/sign-in", "#/"],
      ["a safe return path", "/sign-in?returnTo=%2Faccount", "#/account"],
      [
        "an unsafe return path",
        `/sign-in?returnTo=${encodeURIComponent("https://evil.example/")}`,
        "#/",
      ],
    ])(
      "redirects a signed-in visit with %s (%s) to %s",
      (_name, path, expectedLocation) => {
        setupRuntime({ authState: connected })
        expect(expectRedirect(() => callLoad(signInLoad, path))).toEqual({
          status: 302,
          location: expectedLocation,
        })
      },
    )

    it("keeps a signed-in visit for re-sign-in (/auth/signed-in) or a refusal (?error=...)", () => {
      setupRuntime({ authState: connected })
      expect(
        callLoad(signInLoad, "/sign-in?returnTo=%2Fauth%2Fsigned-in"),
      ).toEqual({
        search: { error: undefined, returnTo: "/auth/signed-in" },
      })
      expect(callLoad(signInLoad, "/sign-in?error=not_invited")).toEqual({
        search: { error: "not_invited", returnTo: undefined },
      })
    })
  })

  describe("src/routes/(gate)/auth/callback/+page.ts", () => {
    it("throws 404 in Sheets mode", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expectHttpError(() => callLoad(callbackLoad, "/auth/callback"), 404)
    })

    it("waits while initializing without redirecting", () => {
      setupRuntime({ authState: { status: "initializing" } })
      expect(
        callLoad(callbackLoad, "/auth/callback?returnTo=%2Fdhcw%2Ffamilies"),
      ).toEqual({
        search: { returnTo: "/dhcw/families" },
      })
    })

    it.each([
      ["a workspace page", "%2Fdhcw%2Ffamilies", "#/dhcw/families"],
      ["no returnTo", "", "#/"],
      ["an absolute URL", encodeURIComponent("https://evil.example/"), "#/"],
      ["a protocol-relative URL", encodeURIComponent("//evil.example/"), "#/"],
      ["a backslash path", encodeURIComponent("/\\evil.example/"), "#/"],
      ["a javascript: URL", encodeURIComponent("javascript:alert(1)"), "#/"],
    ])(
      "redirects a signed-in callback with %s (%s) to %s",
      (_name, returnTo, expectedLocation) => {
        setupRuntime({ authState: connected })
        const path =
          returnTo === ""
            ? "/auth/callback"
            : `/auth/callback?returnTo=${returnTo}`
        expect(expectRedirect(() => callLoad(callbackLoad, path))).toEqual({
          status: 302,
          location: expectedLocation,
        })
      },
    )

    it("redirects a signed-out callback to sign-in with error=sign_in_failed", () => {
      setupRuntime({ authState: { status: "ready" } })
      expect(
        expectRedirect(() => callLoad(callbackLoad, "/auth/callback")),
      ).toEqual({
        status: 302,
        location: "#/sign-in?error=sign_in_failed",
      })
    })

    it("stays with returnTo preserved when the session check failed", () => {
      setupRuntime({ authState: sessionCheckFailed })
      expect(
        callLoad(callbackLoad, "/auth/callback?returnTo=%2Fdhcw%2Ffamilies"),
      ).toEqual({
        search: { returnTo: "/dhcw/families" },
      })
    })
  })

  describe("src/routes/(gate)/auth/signed-in/+page.ts", () => {
    it("throws 404 in Sheets mode", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expectHttpError(() => callLoad(signedInLoad, "/auth/signed-in"), 404)
    })

    it("stays when signed in and redirects to sign-in when signed out or sign-in failed", () => {
      setupRuntime({ authState: connected })
      expect(callLoad(signedInLoad, "/auth/signed-in")).toBeUndefined()

      for (const authState of [{ status: "ready" } as const, signInFailed]) {
        setupRuntime({ authState })
        expect(
          expectRedirect(() => callLoad(signedInLoad, "/auth/signed-in")),
        ).toEqual({
          status: 302,
          location: "#/sign-in",
        })
      }
    })
  })

  describe("src/routes/(gate)/invitations/accept/+page.ts", () => {
    it("strips and holds the token via redirect in API mode, even while initializing", () => {
      const { invitationToken } = setupRuntime({
        authState: { status: "initializing" },
      })

      expect(
        expectRedirect(() =>
          callLoad(invitationLoad, "/invitations/accept?token=secret-token"),
        ),
      ).toEqual({
        status: 302,
        location: "#/invitations/accept",
      })
      expect(invitationToken.read()).toBe("secret-token")
    })

    it.each([
      "/invitations/%61ccept",
      "/invitations/accept/",
      "/invitations/accept//",
    ])("strips and holds the token for %s", (spelling) => {
      const { invitationToken } = setupRuntime({ authState: connected })
      expect(
        expectRedirect(() =>
          callLoad(invitationLoad, `${spelling}?token=secret-token`),
        ),
      ).toEqual({
        status: 302,
        location: "#/invitations/accept",
      })
      expect(invitationToken.read()).toBe("secret-token")
    })

    it("leaves a token-free API URL intact", () => {
      setupRuntime({ authState: connected })
      expect(callLoad(invitationLoad, "/invitations/accept")).toBeUndefined()
    })

    it("drops any token without holding it and throws 404 in Sheets mode", () => {
      const { invitationToken } = setupRuntime({
        authMode: "sheets",
        authState: { status: "ready" },
      })

      expect(
        expectRedirect(() =>
          callLoad(invitationLoad, "/invitations/accept?token=sheets-token"),
        ),
      ).toEqual({
        status: 302,
        location: "#/invitations/accept",
      })
      expect(invitationToken.read()).toBeNull()
      expectHttpError(
        () => callLoad(invitationLoad, "/invitations/accept"),
        404,
      )
    })
  })

  describe("src/routes/account/+page.ts", () => {
    it("throws 404 in Sheets mode", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expectHttpError(() => callLoad(accountLoad, "/account"), 404)
    })

    it.each<[string, AuthState]>([
      ["signed out", { status: "ready" }],
      ["sign-in failed", signInFailed],
    ])(
      "redirects %s visits to sign-in with returnTo=/account",
      (_name, authState) => {
        setupRuntime({ authState })
        expect(
          expectRedirect(() => callLoad(accountLoad, "/account?token=secret")),
        ).toEqual({
          status: 302,
          location: "#/sign-in?returnTo=%2Faccount",
        })
      },
    )

    it.each<[string, AuthState]>([
      ["initializing", { status: "initializing" }],
      ["connected", connected],
      ["expired", expired],
    ])("stays on /account when %s", (_name, authState) => {
      setupRuntime({ authState })
      expect(callLoad(accountLoad, "/account")).toBeUndefined()
    })
  })

  describe("src/routes/[tenantSlug]/+layout.ts", () => {
    it("throws 404 in Sheets mode", () => {
      setupRuntime({ authMode: "sheets", authState: { status: "ready" } })
      expectHttpError(
        () => callLoad(tenantLayoutLoad, "/dhcw/", { tenantSlug: "dhcw" }),
        404,
      )
    })

    it("waits while initializing", () => {
      setupRuntime({ authState: { status: "initializing" } })
      expect(
        callLoad(tenantLayoutLoad, "/dhcw/families", { tenantSlug: "dhcw" }),
      ).toBeUndefined()
    })

    it.each<[string, AuthState]>([
      ["signed out", { status: "ready" }],
      ["sign-in failed", signInFailed],
    ])(
      "redirects %s deep links to sign-in with pathname alone, stripping query params",
      (_name, authState) => {
        setupRuntime({ authState })
        expect(
          expectRedirect(() =>
            callLoad(tenantLayoutLoad, "/dhcw/families?token=secret", {
              tenantSlug: "dhcw",
            }),
          ),
        ).toEqual({
          status: 302,
          location: "#/sign-in?returnTo=%2Fdhcw%2Ffamilies",
        })
      },
    )

    it("allows a held tenant and records it in heldState, keeping expired sessions in place", () => {
      const { heldState } = setupRuntime({ authState: connected })
      expect(
        callLoad(tenantLayoutLoad, "/dhcw/families", { tenantSlug: "dhcw" }),
      ).toBeUndefined()
      expect([...heldState.getSnapshot().tenants]).toEqual(["dhcw"])

      setupRuntime({ authState: expired })
      expect(
        callLoad(tenantLayoutLoad, "/dhcw/families", { tenantSlug: "dhcw" }),
      ).toBeUndefined()
    })

    it("throws 404 for an unknown tenant never held by the tab", () => {
      setupRuntime({ authState: connected })
      expectHttpError(
        () =>
          callLoad(tenantLayoutLoad, "/other/families", {
            tenantSlug: "other",
          }),
        404,
      )
    })

    it("discards only a removed tenant's changes and redirects to / when membership is lost", async () => {
      const [dhcw] = createTestApiSession().memberships
      if (!dhcw) throw new Error("No DHCW membership")
      const { authClient, heldState } = setupRuntime({
        authState: apiConnected(
          createTestApiSession({
            memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
          }),
        ),
      })

      await callLoad(tenantLayoutLoad, "/dhcw/", { tenantSlug: "dhcw" })
      await callLoad(tenantLayoutLoad, "/cwm-aur/families", {
        tenantSlug: "cwm-aur",
      })
      for (const tenantSlug of ["dhcw", "cwm-aur"]) {
        heldState.pendingChanges
          .storeFor(tenantSlug)
          .update("producta", () =>
            editRoadmap(NO_CHANGES, roadmap, { title: "Product A2" }),
          )
      }

      authClient.setState(
        apiConnected(createTestApiSession({ memberships: [dhcw] })),
      )

      expect(
        expectRedirect(() =>
          callLoad(tenantLayoutLoad, "/cwm-aur/families", {
            tenantSlug: "cwm-aur",
          }),
        ),
      ).toEqual({
        status: 302,
        location: "#/",
      })
      expect(
        heldState.pendingChanges.storeFor("cwm-aur").getSnapshot().changes.size,
      ).toBe(0)
      expect(
        heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes.size,
      ).toBe(1)
      expect([...heldState.getSnapshot().tenants]).toEqual(["dhcw"])
      expect(heldState.getSnapshot().notice).toEqual({
        reason: "tenant-removed",
        changesDiscarded: true,
      })
    })
  })
})
