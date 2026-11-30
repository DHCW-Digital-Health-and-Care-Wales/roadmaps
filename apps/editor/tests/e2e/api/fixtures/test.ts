import { test as base, expect, type Page } from "@playwright/test"

import { FakeApi } from "./fake-api"

export { expect }

interface Fakes {
  /** The Roadmaps API and its provider, shared by every tab of the test's context. */
  api: FakeApi
}

/**
 * API mode's E2E `test`: a hermetic context whose only outside world is the fake API and
 * provider (`FakeApi`). Any other request is blocked and fails the test, as do uncaught
 * page errors and anything the real API would refuse.
 */
export const test = base.extend<Fakes>({
  context: async ({ context, baseURL }, use) => {
    if (!baseURL) throw new Error("baseURL is not configured")
    const appOrigin = new URL(baseURL).origin
    const external = (url: URL) => url.origin !== appOrigin
    const blocked: string[] = []

    // Registered first, so the fakes' routes, registered after, take precedence.
    await context.route(external, (route) => {
      blocked.push(route.request().url())
      return route.abort("blockedbyclient")
    })
    await context.routeWebSocket(external, (socket) => {
      blocked.push(socket.url())
      return socket.close()
    })

    await use(context)

    expect.soft(blocked, "requests outside the app and its fakes").toEqual([])
  },
  page: async ({ page }, use) => {
    const pageErrors: string[] = []
    page.on("pageerror", (error) => pageErrors.push(error.message))

    await use(page)

    expect.soft(pageErrors, "uncaught errors in the page").toEqual([])
  },
  api: [
    async ({ context, baseURL }, use) => {
      // The app's own address, with its base path: where the provider sends the tab back.
      const api = new FakeApi(new URL("./", baseURL).href)
      await api.install(context)

      await use(api)

      expect.soft(api.violations, "requests the API would refuse").toEqual([])
    },
    { auto: true },
  ],
})

/** The header's account menu, by its trigger's name ("Account", then the person's). */
export function accountTrigger(page: Page) {
  return page
    .getByRole("banner")
    .getByRole("button", { name: /^(Account|Cyfrif)/ })
}
