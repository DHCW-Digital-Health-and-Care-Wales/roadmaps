import { render, screen, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import AuthTestHost from "@/features/auth/testing/auth-test-host.svelte"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { AppError } from "@/lib/errors"
import { renderWithI18n } from "@/test/render-with-i18n"

import RoadmapsErrorState from "./roadmaps-error-state.svelte"

describe("RoadmapsErrorState, what the data source doesn't offer yet (S4, D11)", () => {
  it.each([
    ["roadmaps", "panel"],
    ["items", "panel"],
    ["families", "panel"],
    ["roadmaps", "alert"],
  ] as const)(
    "is a calm note for the %s %s, with no Retry",
    (subject, variant) => {
      renderWithI18n(RoadmapsErrorState, {
        props: {
          error: new AppError("not-implemented"),
          variant,
          subject,
          onRetry: vi.fn(),
          retrying: false,
        },
      })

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
    renderWithI18n(RoadmapsErrorState, {
      props: {
        error: new AppError("not-implemented"),
        variant: "panel",
        titleAs: "h1",
        onRetry: vi.fn(),
        retrying: false,
      },
      language: "cy",
    })

    expect(
      screen.getByRole("heading", { level: 1, name: "Ddim ar gael eto" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Dydy'r rhan hon o'r golygydd ddim ar gael eto.",
    )
  })

  it("offers Retry on retryable errors and Reconnect / Sign in again on expired sessions", async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    const sheets = createFakeAuthClient({ status: "expired" })
    const { unmount } = render(AuthTestHost, {
      client: sheets,
      component: RoadmapsErrorState,
      componentProps: {
        error: new AppError("network"),
        variant: "panel",
        onRetry,
        retrying: false,
      },
    })

    await user.click(screen.getByRole("button", { name: "Retry" }))
    expect(onRetry).toHaveBeenCalledOnce()
    unmount()

    const api = createFakeAuthClient({ status: "expired" }, { mode: "api" })
    render(AuthTestHost, {
      client: api,
      component: RoadmapsErrorState,
      componentProps: {
        error: new AppError("unauthenticated"),
        variant: "alert",
        onRetry,
        retrying: false,
      },
    })
    expect(
      screen.getByRole("link", { name: "Sign in again (opens in a new tab)" }),
    ).toBeInTheDocument()
  })
})
