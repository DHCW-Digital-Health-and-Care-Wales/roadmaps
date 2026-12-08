import { describe, expect, it, onTestFinished, vi } from "vitest"

// That a registered handler answers is MSW's own: every MSW-backed test relies on it.
describe("test harness network", () => {
  it("fails a request that has no handler by MSW's own refusal, not the network's, keeping tests hermetic", async () => {
    // MSW logs the request it refused; the assertion below reads its refusal instead.
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    onTestFinished(() => {
      logged.mockRestore()
    })

    // A request that reached the network would fail on its address (`ENOTFOUND`), with
    // no word from MSW: `setup.ts`'s `onUnhandledFrame: "error"` refuses it first.
    await expect(fetch("https://api.example.test/unhandled")).rejects.toThrow(
      expect.objectContaining({
        name: "TypeError",
        cause: expect.objectContaining({
          message: expect.stringContaining(
            '[MSW] Cannot bypass a request when using the "error" strategy',
          ) as unknown,
        }) as unknown,
      }),
    )
  })
})
