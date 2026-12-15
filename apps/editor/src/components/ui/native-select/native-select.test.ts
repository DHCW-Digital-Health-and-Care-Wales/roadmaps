import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import NativeSelectTestHarness from "./native-select-test-harness.svelte"

describe("NativeSelect", () => {
  it("renders a native select with its slots and updates bound value on selection", async () => {
    const onValue = vi.fn()
    render(NativeSelectTestHarness, { initialValue: "viewer", onValue })

    const select = screen.getByRole("combobox", { name: "Role" })
    expect(select).toHaveAttribute("data-slot", "native-select")
    expect(select).toHaveValue("viewer")

    const wrapper = select.closest('[data-slot="native-select-wrapper"]')
    expect(wrapper).not.toBeNull()
    expect(
      wrapper?.querySelector('[data-slot="native-select-icon"]'),
    ).toHaveAttribute("aria-hidden", "true")
    expect(
      select.querySelectorAll('[data-slot="native-select-option"]'),
    ).toHaveLength(3)

    await userEvent.selectOptions(select, "lead")

    expect(select).toHaveValue("lead")
    expect(onValue).toHaveBeenCalledWith("lead")
  })

  it("disables the native select when disabled", () => {
    render(NativeSelectTestHarness, { disabled: true })

    expect(screen.getByRole("combobox", { name: "Role" })).toBeDisabled()
  })
})
