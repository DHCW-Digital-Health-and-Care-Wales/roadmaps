import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Button } from "./button"
import { ButtonGroup, ButtonGroupSeparator } from "./button-group"

describe("ButtonGroup", () => {
  it("renders a horizontal role=group with a vertical separator", () => {
    render(
      <ButtonGroup aria-label="Save options">
        <Button>Save</Button>
        <ButtonGroupSeparator variant="default" />
        <Button size="icon" aria-label="More options">
          +
        </Button>
      </ButtonGroup>,
    )

    const group = screen.getByRole("group", { name: "Save options" })
    expect(group).toHaveAttribute("data-orientation", "horizontal")
    const separator = screen.getByRole("separator")
    expect(separator).toHaveAttribute("aria-orientation", "vertical")
    expect(separator).not.toHaveAttribute("data-disabled")
  })

  it("propagates disabled state onto the separator", () => {
    render(
      <ButtonGroup aria-label="Save options" orientation="vertical">
        <Button disabled>Save</Button>
        <ButtonGroupSeparator orientation="horizontal" disabled />
        <Button disabled>Publish</Button>
      </ButtonGroup>,
    )

    const group = screen.getByRole("group", { name: "Save options" })
    expect(group).toHaveAttribute("data-orientation", "vertical")
    const separator = screen.getByRole("separator")
    expect(separator).toHaveAttribute("aria-orientation", "horizontal")
    expect(separator).toHaveAttribute("data-disabled")
  })
})
