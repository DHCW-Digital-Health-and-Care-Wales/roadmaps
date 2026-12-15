import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import TooltipTestHarness from "./tooltip-test-harness.svelte"

describe("Tooltip", () => {
  it("shows tooltip content standalone and inside TooltipProvider", async () => {
    const standalone = render(TooltipTestHarness, { mode: "standalone" })
    await userEvent.hover(
      screen.getByRole("button", { name: "Add more details" }),
    )
    const tip = await screen.findByText("Add more details", {
      selector: "[data-slot=tooltip-content]",
    })
    expect(tip).toBeVisible()
    expect(tip).toHaveAttribute("data-open", "")
    standalone.unmount()

    render(TooltipTestHarness, { mode: "provider" })
    await userEvent.hover(
      screen.getByRole("button", { name: "Product B roadmap" }),
    )
    const providerTip = await screen.findByText("Product B roadmap", {
      selector: "[data-slot=tooltip-content]",
    })
    expect(providerTip).toBeVisible()
    expect(providerTip).toHaveAttribute("data-open", "")
  })
})
