import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test"

/**
 * Blocks a request or WebSocket from `context` to any origin but the app's (`baseURL`'s)
 * and `otherOrigins`, and returns the check that fails the test, at its teardown, for
 * any that was blocked. On the context, so popups are covered too; routes registered
 * after it, the fakes', take precedence. Service workers bypass routing, so each suite's
 * config blocks them.
 */
export async function guardRequests(
  context: BrowserContext,
  baseURL: string | undefined,
  otherOrigins: readonly string[] = [],
): Promise<() => void> {
  if (!baseURL) throw new Error("baseURL is not configured")
  const allowed = new Set([new URL(baseURL).origin, ...otherOrigins])
  const external = (url: URL) => !allowed.has(url.origin)
  const blocked: string[] = []

  await context.route(external, (route) => {
    blocked.push(route.request().url())
    return route.abort("blockedbyclient")
  })
  await context.routeWebSocket(external, (socket) => {
    blocked.push(socket.url())
    return socket.close()
  })

  return () => {
    expect
      .soft(blocked, "requests outside the app and the origins it allows")
      .toEqual([])
  }
}

/** Returns the check that fails the test, at its teardown, for an uncaught error in `page`. */
export function guardPageErrors(page: Page): () => void {
  const pageErrors: string[] = []
  page.on("pageerror", (error) => pageErrors.push(error.message))
  return () => {
    expect.soft(pageErrors, "uncaught errors in the page").toEqual([])
  }
}

/**
 * Playwright's `test` with nothing outside the app: a request or WebSocket to any origin
 * but the app's and `otherOrigins` is blocked and fails the test at teardown, as does an
 * uncaught error in a page. Every suite's `test` extends it, adding its fakes, if any.
 */
export function hermeticTest(otherOrigins: readonly string[] = []) {
  return base.extend({
    context: async ({ context, baseURL }, use) => {
      const check = await guardRequests(context, baseURL, otherOrigins)
      await use(context)
      check()
    },
    page: async ({ page }, use) => {
      const check = guardPageErrors(page)
      await use(page)
      check()
    },
  })
}
