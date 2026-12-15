import { describe, expect, it, vi } from "vitest"

import { useMenuChoice } from "./use-menu-choice.svelte.ts"

function createChoice() {
  const run = vi.fn<(choice: string) => void>()
  const menu = useMenuChoice(run)
  return { run, menu }
}

describe("useMenuChoice", () => {
  it("runs the item chosen once the menu has closed, and only then", () => {
    const { run, menu } = createChoice()

    menu.choose("refresh")
    expect(run).not.toHaveBeenCalled()

    menu.onOpenChangeComplete(false)
    expect(run).toHaveBeenCalledExactlyOnceWith("refresh")
  })

  it("runs it once, not again as the menu next closes", () => {
    const { run, menu } = createChoice()
    menu.choose("refresh")
    menu.onOpenChangeComplete(false)

    menu.onOpenChangeComplete(true)
    menu.onOpenChangeComplete(false)

    expect(run).toHaveBeenCalledOnce()
  })

  it("runs nothing when the menu closes with nothing chosen, or as it opens", () => {
    const { run, menu } = createChoice()

    menu.onOpenChangeComplete(false)
    menu.choose("refresh")
    menu.onOpenChangeComplete(true)

    expect(run).not.toHaveBeenCalled()
  })

  it("preserves exact object identity of chosen values", () => {
    const payload = { id: "item-1" }
    const run = vi.fn<(choice: { id: string }) => void>()
    const menu = useMenuChoice(run)

    menu.choose(payload)
    menu.onOpenChangeComplete(false)

    expect(run).toHaveBeenCalledOnce()
    expect(run.mock.calls[0]?.[0]).toBe(payload)
  })

  it("runs when the chosen value is undefined", () => {
    const run = vi.fn<(choice: undefined) => void>()
    const menu = useMenuChoice<undefined>(run)

    menu.choose(undefined)
    menu.onOpenChangeComplete(false)

    expect(run).toHaveBeenCalledExactlyOnceWith(undefined)
  })
})
