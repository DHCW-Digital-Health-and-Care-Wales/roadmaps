import { describe, expect, it } from "vitest"

import { firstMounted } from "./first-mounted"

describe("firstMounted", () => {
  it("reads the first getter that holds an element, each time it is called", () => {
    let field: HTMLElement | null = null
    let button: HTMLElement | null = null
    const target = firstMounted(
      () => field,
      () => button,
    )
    expect(target()).toBeNull()

    button = document.createElement("button")
    expect(target()).toBe(button)

    field = document.createElement("input")
    expect(target()).toBe(field)

    field = null
    expect(target()).toBe(button)
  })
})
