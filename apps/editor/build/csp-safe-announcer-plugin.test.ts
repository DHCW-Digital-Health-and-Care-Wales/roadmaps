import { describe, expect, it } from "vitest"

import { cspSafeAnnouncerPlugin } from "./csp-safe-announcer-plugin.ts"

const ROOT_ID =
  "/workspace/node_modules/@sveltejs/kit/src/runtime/components/root.svelte"

function runTransform(code: string, id: string) {
  const plugin = cspSafeAnnouncerPlugin()
  const hook = plugin.transform
  if (typeof hook !== "function") {
    throw new Error("Expected transform function on cspSafeAnnouncerPlugin")
  }
  return hook.call({} as never, code, id)
}

describe("cspSafeAnnouncerPlugin", () => {
  it("replaces #svelte-announcer inline style with class='sr-only'", () => {
    const source = [
      '<div id="svelte-announcer" aria-live="assertive" aria-atomic="true" style="position: absolute; left: 0; top: 0">',
      "  {title}",
      "</div>",
    ].join("\n")

    const result = runTransform(source, ROOT_ID) as { code: string } | null
    expect(result).not.toBeNull()
    expect(result?.code).toContain(
      '<div id="svelte-announcer" aria-live="assertive" aria-atomic="true" class="sr-only">',
    )
    expect(result?.code).not.toContain("style=")
  })

  it("ignores unrelated files", () => {
    const source = '<div id="other" style="color: red"></div>'
    expect(runTransform(source, "/workspace/src/app.svelte")).toBeNull()
  })

  it("fails closed when root.svelte changes its announcer markup", () => {
    expect(() =>
      runTransform('<div id="svelte-announcer"></div>', ROOT_ID),
    ).toThrow(/expected inline style on #svelte-announcer/i)
  })
})
