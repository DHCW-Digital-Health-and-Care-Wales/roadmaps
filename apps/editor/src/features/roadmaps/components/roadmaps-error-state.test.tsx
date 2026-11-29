import { screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { AppError } from "@/lib/errors"
import { renderWithI18n } from "@/test/render-with-i18n"

import { RoadmapsErrorState } from "./roadmaps-error-state"

describe("RoadmapsErrorState, what the data source doesn't offer yet (S4, D11)", () => {
  it.each([
    ["roadmaps", "panel"],
    ["items", "panel"],
    ["families", "panel"],
    ["roadmaps", "alert"],
  ] as const)(
    "is a calm note for the %s %s, with no Retry",
    (subject, variant) => {
      renderWithI18n(
        <RoadmapsErrorState
          error={new AppError("not-implemented")}
          variant={variant}
          subject={subject}
          onRetry={vi.fn()}
          retrying={false}
        />,
      )

      const status = screen.getByRole("status")
      expect(status).toHaveTextContent("Not available yet")
      expect(status).toHaveTextContent(
        "This part of the editor isn't available yet.",
      )
      expect(within(status).queryByRole("button")).not.toBeInTheDocument()
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    },
  )

  it("is in Welsh", () => {
    renderWithI18n(
      <RoadmapsErrorState
        error={new AppError("not-implemented")}
        variant="panel"
        titleAs="h1"
        onRetry={vi.fn()}
        retrying={false}
      />,
      { language: "cy" },
    )

    expect(
      screen.getByRole("heading", { level: 1, name: "Ddim ar gael eto" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Dydy'r rhan hon o'r golygydd ddim ar gael eto.",
    )
  })
})
