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

    const error: unknown = await fetch("https://api.example.test/unhandled")
      .then(() => expect.fail("expected the request to fail"))
      .catch((reason: unknown) => reason)

    // A request that reached the network would fail on its address (`ENOTFOUND`), with
    // no word from MSW: `setup.ts`'s `onUnhandledFrame: "error"` refuses it first.
    expect(error).toBeInstanceOf(TypeError)
    expect((error as TypeError).cause).toMatchObject({
      message: expect.stringContaining(
        '[MSW] Cannot bypass a request when using the "error" strategy',
      ) as unknown,
    })
  })
})
