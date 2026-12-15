import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import CheckboxTestHarness from "./checkbox-test-harness.svelte"

describe("Checkbox", () => {
  it("toggles Checkbox aria-checked and indicator icon", async () => {
    const onCheckedChange = vi.fn()
    render(CheckboxTestHarness, { onCheckedChange })

    const box = screen.getByRole("checkbox", { name: "Bilingual" })
    expect(box).toHaveAttribute("data-slot", "checkbox")
    expect(box).toHaveAttribute("aria-checked", "false")
    expect(box.querySelector("svg")).toBeNull()

    await userEvent.click(box)
    expect(onCheckedChange).toHaveBeenCalledWith(true)
    expect(box).toHaveAttribute("aria-checked", "true")
    expect(box.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })
})
