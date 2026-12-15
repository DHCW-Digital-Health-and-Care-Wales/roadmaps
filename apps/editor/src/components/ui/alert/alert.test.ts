import { render, screen } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"

import AlertTestHarness from "./alert-test-harness.svelte"

// Its look is deliberately not asserted as class names: `build/design-token-lint.ts` keeps
// its colours and radii to the tokens, and no test holds its borders or heading size.
describe("Alert", () => {
  it("announces itself by default, as an info notice holding its title and description", () => {
    render(AlertTestHarness, { mode: "default" })

    const alert = screen.getByRole("alert")
    expect(alert).toHaveAttribute("data-slot", "alert")
    expect(alert).toHaveAttribute("data-variant", "info")
    expect(alert).toHaveTextContent("Title Description")
  })

  it("can be a note that does not interrupt", () => {
    render(AlertTestHarness, { mode: "note" })

    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByRole("note")).toBeInTheDocument()
  })

  it("renders its title as a heading when asked, and its action beside it", () => {
    render(AlertTestHarness, { mode: "heading-with-action" })

    expect(
      screen.getByRole("heading", { level: 2, name: "Couldn't load" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument()
  })
})
