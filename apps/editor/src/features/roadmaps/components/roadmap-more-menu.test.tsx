import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { AuthContext } from "@/features/auth/auth-context"
import { ReconnectRequestContext } from "@/features/auth/session-action"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { connected } from "@/test/connected-state"
import { renderWithI18n } from "@/test/render-with-i18n"

import type { ItemsView } from "../hooks/use-items-view"
import { RoadmapMoreMenu, type RoadmapMoreMenuProps } from "./roadmap-more-menu"

// The choice of view in More, which the header gives it from a tablet's width once
// stuck; that wiring is layout, which jsdom does not do (`roadmap-header.spec.ts`).

function renderMore(props: Partial<RoadmapMoreMenuProps> = {}) {
  const user = userEvent.setup()
  renderWithI18n(
    <AuthContext value={createFakeAuthClient(connected)}>
      <ReconnectRequestContext value={() => undefined}>
        <RoadmapMoreMenu
          fetching={false}
          onRefresh={() => undefined}
          publishedState={null}
          {...props}
        />
      </ReconnectRequestContext>
    </AuthContext>,
  )
  return user
}

async function openMore(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "More" }))
  return within(await screen.findByRole("menu"))
}

describe("More's choice of view", () => {
  it("is a group named View after Refresh, the view in use checked, and a view chosen is taken once the menu has closed, focus back on More", async () => {
    const onChoose = vi.fn<(view: ItemsView) => void>()
    const user = renderMore({ viewChoice: { current: "cards", onChoose } })

    const menu = await openMore(user)
    expect(
      Array.from(
        screen
          .getByRole("menu")
          .querySelectorAll("[role=menuitem], [role=menuitemradio]"),
        (item) => item.textContent,
      ),
    ).toEqual(["Refresh", "Cards", "Compact"])
    const group = menu.getByRole("group", { name: "View" })
    expect(
      within(group).getByRole("menuitemradio", { name: "Cards" }),
    ).toBeChecked()
    expect(
      within(group).getByRole("menuitemradio", { name: "Compact" }),
    ).not.toBeChecked()

    await user.click(
      within(group).getByRole("menuitemradio", { name: "Compact" }),
    )

    await waitFor(() => {
      expect(onChoose).toHaveBeenCalledWith("compact")
    })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus()
  })

  it("is not offered without a choice of view", async () => {
    const user = renderMore()

    const menu = await openMore(user)
    expect(menu.queryByRole("group")).toBeNull()
    expect(menu.queryByRole("menuitemradio")).toBeNull()
  })

  it.each([
    { publishing: true, label: "Publish roadmap" },
    { publishing: false, label: "Unpublish roadmap" },
  ])(
    "keeps a leading decorative icon on More -> $label (STY-249 S2, D4)",
    async ({ publishing, label }) => {
      const user = renderMore({
        publishedState: {
          publishing,
          available: true,
          pending: false,
          ask: () => undefined,
        },
      })

      const menu = await openMore(user)
      const item = menu.getByRole("menuitem", { name: label })
      expect(item.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    },
  )
})
