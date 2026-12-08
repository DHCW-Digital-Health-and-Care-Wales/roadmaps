import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "./alert"

// Its look is deliberately not asserted as class names: `build/design-token-lint.ts` keeps
// its colours and radii to the tokens, and no test holds its borders or heading size.
describe("Alert", () => {
  it("announces itself by default, as an info notice holding its title and description", () => {
    render(
      <Alert>
        <AlertContent>
          <AlertTitle>Title</AlertTitle>
          <AlertDescription>Description</AlertDescription>
        </AlertContent>
      </Alert>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toHaveAttribute("data-variant", "info")
    expect(alert).toHaveTextContent("TitleDescription")
  })

  it("can be a note that does not interrupt", () => {
    render(<Alert role="note">Where the data comes from</Alert>)

    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByRole("note")).toBeInTheDocument()
  })

  it("renders its title as a heading when asked, and its action beside it", () => {
    render(
      <Alert>
        <AlertContent>
          <AlertTitle as="h2">Couldn't load</AlertTitle>
        </AlertContent>
        <AlertAction>
          <button type="button">Retry</button>
        </AlertAction>
      </Alert>,
    )

    expect(
      screen.getByRole("heading", { level: 2, name: "Couldn't load" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument()
  })
})
