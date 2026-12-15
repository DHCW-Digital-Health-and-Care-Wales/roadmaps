import { isHttpError, isRedirect } from "@sveltejs/kit"
import { QueryClient } from "@tanstack/svelte-query"
import { describe, expect, it } from "vitest"

import type { AuthMode, AuthState } from "@/domain/auth/auth-client"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { createAppHeldState } from "@/features/roadmaps/editing/held-state"

import { createInvitationTokenStore } from "./invitation-token"
import type { AppRouteContext } from "./route-context"
import {
  callbackGate,
  invitationGate,
  requireSignedIn,
  requireTenant,
  routeHome,
  sheetsOnly,
  signedInGate,
  signInGate,
  validateCallbackSearch,
  validateSignInSearch,
} from "./route-guards"
import { createFakeAuthClient } from "./testing/fake-auth-client"

function makeContext(
  authState: AuthState,
  mode: AuthMode = "api",
): AppRouteContext {
  const queryClient = new QueryClient()
  return {
    auth: createFakeAuthClient(authState, { mode }),
    heldState: createAppHeldState(queryClient),
    invitationToken: createInvitationTokenStore(),
  }
}

function hashUrl(route: string): URL {
  return new URL(`http://localhost/#${route}`)
}

function catchThrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (thrown: unknown) {
    return thrown
  }
  return undefined
}

describe("route-guards (SvelteKit 3 hash mode)", () => {
  const session = createTestApiSession()
  const connected = apiConnected(session)

  describe("search validators", () => {
    it("reads sign-in and callback search params from hash-mode URLs", () => {
      expect(
        validateSignInSearch(
          hashUrl("/sign-in?error=access_denied&returnTo=%2Fdhcw"),
        ),
      ).toEqual({ error: "access_denied", returnTo: "/dhcw" })
      expect(validateSignInSearch(hashUrl("/sign-in"))).toEqual({
        error: undefined,
        returnTo: undefined,
      })
      expect(
        validateCallbackSearch(hashUrl("/auth/callback?returnTo=%2Faccount")),
      ).toEqual({ returnTo: "/account" })
    })
  })

  describe("sheetsOnly", () => {
    it("allows Sheets mode and throws 404 in API mode", () => {
      expect(() => {
        sheetsOnly({ context: makeContext({ status: "ready" }, "sheets") })
      }).not.toThrow()

      const thrown = catchThrown(() => {
        sheetsOnly({ context: makeContext(connected, "api") })
      })
      expect(isHttpError(thrown, 404)).toBe(true)
    })
  })

  describe("routeHome", () => {
    it("allows Sheets mode and initializing API mode non-blockingly", () => {
      expect(() => {
        routeHome({ context: makeContext({ status: "ready" }, "sheets") })
      }).not.toThrow()
      expect(() => {
        routeHome({ context: makeContext({ status: "initializing" }, "api") })
      }).not.toThrow()
    })

    it("redirects signed-out API tabs to #/sign-in and members to their first tenant", () => {
      const signedOut = catchThrown(() => {
        routeHome({ context: makeContext({ status: "ready" }) })
      })
      expect(isRedirect(signedOut)).toBe(true)
      if (isRedirect(signedOut)) {
        expect(signedOut.status).toBe(302)
        expect(signedOut.location).toBe("#/sign-in")
      }

      const member = catchThrown(() => {
        routeHome({ context: makeContext(connected) })
      })
      expect(isRedirect(member)).toBe(true)
      if (isRedirect(member)) {
        expect(member.location).toBe("#/dhcw")
      }
    })

    it("stays on / for a signed-in person with zero tenants", () => {
      const zeroTenants = apiConnected(
        createTestApiSession({ memberships: [] }),
      )
      expect(() => {
        routeHome({ context: makeContext(zeroTenants) })
      }).not.toThrow()
    })
  })

  describe("requireSignedIn", () => {
    it("redirects signed-out tabs to #/sign-in?returnTo=... and keeps failed session checks", () => {
      const thrown = catchThrown(() => {
        requireSignedIn({
          context: makeContext({ status: "ready" }),
          url: hashUrl("/account?secret=1"),
        })
      })
      expect(isRedirect(thrown)).toBe(true)
      if (isRedirect(thrown)) {
        expect(thrown.location).toBe("#/sign-in?returnTo=%2Faccount")
      }

      expect(() => {
        requireSignedIn({
          context: makeContext({
            status: "error",
            error: "session-check-failed",
          }),
          url: hashUrl("/account"),
        })
      }).not.toThrow()
    })
  })

  describe("requireTenant", () => {
    it("holds a member's tenant, discards and redirects a removed held tenant, and 404s an unknown tenant", () => {
      const context = makeContext(connected)
      requireTenant({
        context,
        url: hashUrl("/dhcw/families"),
        params: { tenantSlug: "dhcw" },
      })
      expect(context.heldState.getSnapshot().tenants.has("dhcw")).toBe(true)

      // Unknown tenant never held -> 404.
      const unknown = catchThrown(() => {
        requireTenant({
          context,
          url: hashUrl("/other"),
          params: { tenantSlug: "other" },
        })
      })
      expect(isHttpError(unknown, 404)).toBe(true)

      // Previously held tenant removed from session -> discard + redirect to #/.
      context.heldState.holdTenant("removed")
      const removed = catchThrown(() => {
        requireTenant({
          context,
          url: hashUrl("/removed"),
          params: { tenantSlug: "removed" },
        })
      })
      expect(isRedirect(removed)).toBe(true)
      if (isRedirect(removed)) {
        expect(removed.location).toBe("#/")
      }
      expect(context.heldState.getSnapshot().notice).toEqual({
        reason: "tenant-removed",
        changesDiscarded: false,
      })
    })
  })

  describe("signInGate, callbackGate, signedInGate", () => {
    it("redirects already signed-in tabs from sign-in unless reading an error or opening the new-tab return path", () => {
      const redirected = catchThrown(() => {
        signInGate({
          context: makeContext(connected),
          url: hashUrl("/sign-in?returnTo=%2Fdhcw%2Ffamilies"),
        })
      })
      expect(isRedirect(redirected)).toBe(true)
      if (isRedirect(redirected)) {
        expect(redirected.location).toBe("#/dhcw/families")
      }

      // Unsafe returnTo falls back to #/.
      const unsafe = catchThrown(() => {
        signInGate({
          context: makeContext(connected),
          url: hashUrl("/sign-in?returnTo=https%3A%2F%2Fevil.example"),
        })
      })
      expect(isRedirect(unsafe)).toBe(true)
      if (isRedirect(unsafe)) {
        expect(unsafe.location).toBe("#/")
      }

      // Trailing-slash refused paths fall back to #/.
      const trailingSlashRefused = catchThrown(() => {
        signInGate({
          context: makeContext(connected),
          url: hashUrl("/sign-in?returnTo=%2Finvitations%2Faccept%2F"),
        })
      })
      expect(isRedirect(trailingSlashRefused)).toBe(true)
      if (isRedirect(trailingSlashRefused)) {
        expect(trailingSlashRefused.location).toBe("#/")
      }

      // Untrusted returnTo with SvelteKit route-ID syntax is never passed to `resolve()`:
      // `[x]` and `[x+NaN]` do not throw or strip, and `(g)` is not stripped to bypass REFUSED_PATHNAMES.
      for (const [raw, expected] of [
        ["/[x]", "#/[x]"],
        ["/[x+NaN]", "#/[x+NaN]"],
        ["/(g)/invitations/accept", "#/(g)/invitations/accept"],
      ] as const) {
        const encoded = encodeURIComponent(raw)
        const fromSignIn = catchThrown(() => {
          signInGate({
            context: makeContext(connected),
            url: hashUrl(`/sign-in?returnTo=${encoded}`),
          })
        })
        expect(isRedirect(fromSignIn)).toBe(true)
        if (isRedirect(fromSignIn)) {
          expect(fromSignIn.location).toBe(expected)
        }

        const fromCallback = catchThrown(() => {
          callbackGate({
            context: makeContext(connected),
            url: hashUrl(`/auth/callback?returnTo=${encoded}`),
          })
        })
        expect(isRedirect(fromCallback)).toBe(true)
        if (isRedirect(fromCallback)) {
          expect(fromCallback.location).toBe(expected)
        }
      }

      // Refusal or SIGNED_IN_PATH stays on sign-in.
      expect(
        signInGate({
          context: makeContext(connected),
          url: hashUrl("/sign-in?error=access_denied"),
        }),
      ).toEqual({ error: "access_denied", returnTo: undefined })
      expect(
        signInGate({
          context: makeContext(connected),
          url: hashUrl("/sign-in?returnTo=%2Fauth%2Fsigned-in"),
        }),
      ).toEqual({ error: undefined, returnTo: "/auth/signed-in" })
    })

    it("routes callback to returnTo when connected, to sign-in error when ready, and stays on initializing/error", () => {
      const ok = catchThrown(() => {
        callbackGate({
          context: makeContext(connected),
          url: hashUrl("/auth/callback?returnTo=%2Faccount"),
        })
      })
      expect(isRedirect(ok)).toBe(true)
      if (isRedirect(ok)) {
        expect(ok.location).toBe("#/account")
      }

      const failed = catchThrown(() => {
        callbackGate({
          context: makeContext({ status: "ready" }),
          url: hashUrl("/auth/callback"),
        })
      })
      expect(isRedirect(failed)).toBe(true)
      if (isRedirect(failed)) {
        expect(failed.location).toBe("#/sign-in?error=sign_in_failed")
      }

      expect(
        callbackGate({
          context: makeContext({ status: "initializing" }),
          url: hashUrl("/auth/callback?returnTo=%2Fdhcw"),
        }),
      ).toEqual({ returnTo: "/dhcw" })
    })

    it("redirects signed-out tabs away from /auth/signed-in", () => {
      const thrown = catchThrown(() => {
        signedInGate({ context: makeContext({ status: "ready" }) })
      })
      expect(isRedirect(thrown)).toBe(true)
      if (isRedirect(thrown)) {
        expect(thrown.location).toBe("#/sign-in")
      }
      expect(() => {
        signedInGate({ context: makeContext(connected) })
      }).not.toThrow()
    })
  })

  describe("invitationGate", () => {
    it("strips the token into memory and redirects to #/invitations/accept even while initializing", () => {
      const context = makeContext({ status: "initializing" })
      const thrown = catchThrown(() => {
        invitationGate({
          context,
          url: hashUrl("/invitations/accept?token=secret-token"),
        })
      })
      expect(isRedirect(thrown)).toBe(true)
      if (isRedirect(thrown)) {
        expect(thrown.location).toBe("#/invitations/accept")
      }
      expect(context.invitationToken.read()).toBe("secret-token")

      // Clean URL passes through in API mode and 404s in Sheets mode.
      expect(() => {
        invitationGate({ context, url: hashUrl("/invitations/accept") })
      }).not.toThrow()

      const sheets = makeContext({ status: "ready" }, "sheets")
      const sheetsRedirect = catchThrown(() => {
        invitationGate({
          context: sheets,
          url: hashUrl("/invitations/accept?token=drop-me"),
        })
      })
      expect(isRedirect(sheetsRedirect)).toBe(true)
      expect(sheets.invitationToken.read()).toBeNull()

      const sheetsClean = catchThrown(() => {
        invitationGate({ context: sheets, url: hashUrl("/invitations/accept") })
      })
      expect(isHttpError(sheetsClean, 404)).toBe(true)
    })
  })
})
