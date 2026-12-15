import { QueryClient } from "@tanstack/svelte-query"
import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { connected } from "@/test/connected-state"
import { renderWithI18n } from "@/test/render-with-i18n"

import { createAppHeldState } from "../editing/held-state"
import ContractsTestHost from "../testing/contracts-test-host.svelte"
import FormFieldHost from "../testing/form-field-host.svelte"
import StatusPanelHost from "../testing/status-panel-host.svelte"
import RefreshButton from "./refresh-button.svelte"
import RoadmapSwatch from "./roadmap-swatch.svelte"

describe("FormField and FieldError", () => {
  it("ties label, hint and error to the control via id, aria-describedby and aria-invalid", () => {
    renderWithI18n(FormFieldHost, {
      props: {
        id: "title",
        label: "Title",
        hint: "Short name",
        error: "Enter a title",
      },
    })

    const input = screen.getByLabelText("Title")
    expect(input).toHaveAttribute("aria-invalid", "true")
    expect(input).toHaveAttribute("aria-describedby", "title-hint title-error")
    expect(screen.getByText("Short name")).toHaveAttribute("id", "title-hint")
    expect(screen.getByText(/Enter a title/)).toHaveAttribute(
      "id",
      "title-error",
    )
  })
})

describe("RefreshButton", () => {
  it("runs onRefresh while connected and asks to reconnect when expired", async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient()
    const authClient = createFakeAuthClient(connected)
    const heldState = createAppHeldState(queryClient)
    const onRefresh = vi.fn()
    const onReconnect = vi.fn()

    render(ContractsTestHost, {
      queryClient,
      authClient,
      heldState,
      onReconnect,
      component: RefreshButton,
      componentProps: { fetching: false, onRefresh },
    })

    await user.click(screen.getByRole("button", { name: "Refresh" }))
    expect(onRefresh).toHaveBeenCalledOnce()
    expect(onReconnect).not.toHaveBeenCalled()

    authClient.setState({ status: "expired" })
    await user.click(screen.getByRole("button", { name: "Refresh" }))
    expect(onRefresh).toHaveBeenCalledOnce()
    expect(onReconnect).toHaveBeenCalledOnce()
  })
})

describe("RoadmapSwatch", () => {
  it("sets background-color only for a valid #rrggbb hex colour and falls back to neutral otherwise", () => {
    const valid = render(RoadmapSwatch, { colour: "#12a3c9" })
    const validSpan = valid.container.querySelector("span")
    expect(validSpan).toHaveStyle({ backgroundColor: "rgb(18, 163, 201)" })
    valid.unmount()

    const invalid = render(RoadmapSwatch, { colour: "javascript:alert(1)" })
    const invalidSpan = invalid.container.querySelector("span")
    expect(invalidSpan?.style.backgroundColor).toBe("")
    expect(invalidSpan?.className).toContain("bg-border")
    invalid.unmount()

    const none = render(RoadmapSwatch, { colour: null })
    const noneSpan = none.container.querySelector("span")
    expect(noneSpan?.style.backgroundColor).toBe("")
  })
})

describe("StatusPanel", () => {
  it("renders title heading level, description, optional icon and action", async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    render(StatusPanelHost, {
      title: "No roadmaps",
      titleAs: "h1",
      description: "Nothing is listed yet.",
      showIcon: true,
      actionLabel: "Add roadmap",
      onAction,
    })

    expect(
      screen.getByRole("heading", { level: 1, name: "No roadmaps" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Nothing is listed yet.")).toBeInTheDocument()
    expect(screen.getByTestId("panel-icon")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Add roadmap" }))
    expect(onAction).toHaveBeenCalledOnce()
  })
})
