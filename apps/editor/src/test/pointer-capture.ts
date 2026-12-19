import { onTestFinished, vi } from "vitest"

/**
 * Stubs pointer capture until the test ends, so a test can press and drag a control that
 * captures its pointer (jsdom's simulated mouse has no pressed buttons, so native capture
 * never succeeds; test code only).
 */
export function stubPointerCapture(): void {
  const spy = vi
    .spyOn(Element.prototype, "setPointerCapture")
    .mockImplementation(() => undefined)
  onTestFinished(() => {
    spy.mockRestore()
  })
}
