import { render, screen, waitFor, within } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { connected } from "@/test/connected-state"
import { createTestServices } from "@/test/test-services"

import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
import ContractsTestHost from "../testing/contracts-test-host.svelte"
import type { RoadmapMoreMenuProps } from "./roadmap-more-menu-types"
import RoadmapMoreMenu from "./roadmap-more-menu.svelte"

// The choice of view in More, which the header gives it from a tablet's width once
// stuck; that wiring is layout, which jsdom does not do (`roadmap-header.spec.ts`).

function renderMore(props: Partial<RoadmapMoreMenuProps> = {}) {
  const user = userEvent.setup()
  const services = createTestServices({ authState: connected })
  render(ContractsTestHost, {
    queryClient: services.queryClient,
    authClient: services.authClient,
    heldState: services.heldState,
    roadmapRepositoryFor: services.roadmapRepositoryFor,
    assignmentsRepositoryFor: services.assignmentsRepositoryFor,
    i18n: services.i18n,
    component: RoadmapMoreMenu,
    componentProps: {
      fetching: false,
      onRefresh: () => undefined,
      publishedState: null,
      ...props,
    },
  })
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
        (item) => item.textContent.trim(),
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
})
