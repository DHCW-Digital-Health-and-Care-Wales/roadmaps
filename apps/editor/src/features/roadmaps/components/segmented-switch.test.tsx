import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"

import { SegmentedSwitch } from "./segmented-switch"

type View = "all" | "assigned"

function renderSwitch(value: View = "all") {
  const onChoose = vi.fn<(view: View) => void>()
  const allRef = createRef<HTMLButtonElement>()
  render(
    <SegmentedSwitch<View>
      label="Roadmaps view"
      value={value}
      onChoose={onChoose}
      choices={[
        { value: "all", label: "All roadmaps (5)", ref: allRef },
        { value: "assigned", label: "Assigned to you (3)" },
      ]}
    />,
  )
  return { onChoose, allRef }
}

describe("SegmentedSwitch", () => {
  it("is a named group of two buttons, the choice in use pressed", () => {
    renderSwitch("assigned")

    const group = screen.getByRole("group", { name: "Roadmaps view" })
    expect(group).toContainElement(
      screen.getByRole("button", { name: "All roadmaps (5)", pressed: false }),
    )
    expect(group).toContainElement(
      screen.getByRole("button", {
        name: "Assigned to you (3)",
        pressed: true,
      }),
    )
  })

  it("chooses as a button is pressed, which keeps focus, and lends a choice's button to the page", async () => {
    const user = userEvent.setup()
    const { onChoose, allRef } = renderSwitch()

    const assigned = screen.getByRole("button", { name: "Assigned to you (3)" })
    await user.click(assigned)

    expect(onChoose).toHaveBeenCalledWith("assigned")
    expect(assigned).toHaveFocus()
    expect(allRef.current).toBe(
      screen.getByRole("button", { name: "All roadmaps (5)" }),
    )
  })
})
