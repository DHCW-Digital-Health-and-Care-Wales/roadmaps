import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import CollapsibleTestHarness from "./collapsible-test-harness.svelte"

describe("Collapsible", () => {
  it("mounts CollapsibleContent only while open and unmounts immediately on close", async () => {
    render(CollapsibleTestHarness, { mode: "controlled" })

    const trigger = screen.getByRole("button", { name: "Product details" })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("What Product A does.")).not.toBeInTheDocument()

    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const content = screen
      .getByText("What Product A does.")
      .closest('[data-slot="collapsible-content"]')
    expect(content).not.toBeNull()
    expect(content).toHaveAttribute("data-open", "")

    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("What Product A does.")).not.toBeInTheDocument()
  })

  it("supports uncontrolled Collapsible with onOpenChange listener", async () => {
    const onOpenChange = vi.fn()
    render(CollapsibleTestHarness, {
      mode: "uncontrolled",
      onOpenChange,
    })

    const trigger = screen.getByRole("button", { name: "Toggle details" })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText("Uncontrolled body")).toBeInTheDocument()
    expect(onOpenChange).toHaveBeenCalledWith(true)
  })
})
