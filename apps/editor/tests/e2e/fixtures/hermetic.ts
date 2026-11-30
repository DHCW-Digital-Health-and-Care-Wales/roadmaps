import { test as base, expect } from "@playwright/test"

/**
 * Playwright's `test` with nothing outside the app: a request or WebSocket to any origin
 * but the app's and `otherOrigins` is blocked and fails the test at teardown, as does an
 * uncaught error in a page. Every suite's `test` extends it, adding its fakes, if any.
 */
export function hermeticTest(otherOrigins: readonly string[] = []) {
  return base.extend({
    context: async ({ context, baseURL }, use) => {
      if (!baseURL) throw new Error("baseURL is not configured")
      const allowed = new Set([new URL(baseURL).origin, ...otherOrigins])
      const external = (url: URL) => !allowed.has(url.origin)
      const blocked: string[] = []

      // On the context, so popups are covered too; routes registered after it, the
      // fakes', take precedence. Service workers bypass routing, so each suite's config
      // blocks them.
      await context.route(external, (route) => {
        blocked.push(route.request().url())
        return route.abort("blockedbyclient")
      })
      await context.routeWebSocket(external, (socket) => {
        blocked.push(socket.url())
        return socket.close()
      })

      await use(context)

      expect
        .soft(blocked, "requests outside the app and the origins it allows")
        .toEqual([])
    },
    page: async ({ page }, use) => {
      const pageErrors: string[] = []
      page.on("pageerror", (error) => pageErrors.push(error.message))

      await use(page)

      expect.soft(pageErrors, "uncaught errors in the page").toEqual([])
    },
  })
}
