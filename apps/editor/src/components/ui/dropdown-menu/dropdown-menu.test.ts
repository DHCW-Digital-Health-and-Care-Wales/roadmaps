import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import DropdownMenuTestHarness from "./dropdown-menu-test-harness.svelte"

describe("DropdownMenu", () => {
  it("opens, runs item actions, ignores disabled items, updates RadioGroup and fires onOpenChangeComplete", async () => {
    const onMenuAction = vi.fn()
    const onDisabledAction = vi.fn()
    const onRadioSelect = vi.fn()
    const onOpenChangeComplete = vi.fn()

    render(DropdownMenuTestHarness, {
      onMenuAction,
      onDisabledAction,
      onRadioSelect,
      onOpenChangeComplete,
    })

    const trigger = screen.getByRole("button", { name: "Options" })
    expect(trigger).toHaveAttribute("data-slot", "dropdown-menu-trigger")
    await userEvent.click(trigger)

    const menu = await screen.findByRole("menu")
    expect(menu).toHaveAttribute("data-slot", "dropdown-menu-content")
    expect(menu).toHaveAttribute("data-open", "")

    const disabledItem = within(menu).getByRole("menuitem", {
      name: "Disabled action",
    })
    await fireEvent.click(disabledItem)
    expect(onDisabledAction).not.toHaveBeenCalled()

    await userEvent.click(
      within(menu).getByRole("menuitemradio", { name: "Cymraeg" }),
    )
    expect(onRadioSelect).toHaveBeenCalledWith("cy")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(onOpenChangeComplete).toHaveBeenCalledWith(false)
    })

    await userEvent.click(trigger)
    const reopened = await screen.findByRole("menu")
    expect(
      within(reopened).getByRole("menuitemradio", { name: "Cymraeg" }),
    ).toHaveAttribute("aria-checked", "true")
    await userEvent.click(
      within(reopened).getByRole("menuitem", { name: "Refresh" }),
    )
    expect(onMenuAction).toHaveBeenCalledTimes(1)
  })
})
