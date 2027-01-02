import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"

import { renderWithI18n } from "@/test/render-with-i18n"

import {
  chooseFromItemMenu,
  menuChoices,
  openItemMenu,
} from "../testing/item-menu"
import { expectOpeningFocus } from "../testing/opening-focus"
import { ItemMenu, type ItemMenuProps } from "./item-menu"

const EDITING = {
  editable: true,
  undo: undefined,
  remove: { disabled: false },
  move: {
    placement: "now",
    onMove: vi.fn<() => void>(),
    onReorder: vi.fn<() => void>(),
  },
  onEdit: vi.fn<() => void>(),
  onUndo: vi.fn<() => void>(),
  onRemove: vi.fn<() => void>(),
} satisfies ItemMenuProps["editing"]

const READING = {
  onOpenHistory: vi.fn<() => void>(),
  onCopyLink: () => () => undefined,
  copied: undefined,
} satisfies ItemMenuProps["reading"]

const button = createRef<HTMLButtonElement>()

const menu = (props: Partial<ItemMenuProps>) => (
  <ItemMenu
    id="booking"
    title={{ en: "GP booking", cy: "" }}
    button={button}
    editing={EDITING}
    reading={READING}
    {...props}
  />
)

// What the page reads while the menu is open can change what the item allows.
describe("An open … menu as its item changes (STY-316)", () => {
  it.each([
    {
      change: "editing is held",
      props: { editing: { ...EDITING, editable: false } },
      choices: ["Edit", "Move", "History", "Copy link", "Remove"],
    },
    {
      change: "the member may no longer edit",
      props: { editing: undefined },
      choices: ["History", "Copy link"],
    },
  ])(
    "gives up Move's choices as $change, and keeps focus in the menu",
    async ({ props, choices }) => {
      const user = userEvent.setup()
      const { rerender } = renderWithI18n(menu({}))
      await openItemMenu(user, "GP booking")
      await user.click(screen.getByRole("menuitem", { name: "Move" }))
      await expectOpeningFocus(() =>
        screen.getByRole("menuitem", { name: "Back" }),
      )

      rerender(menu(props))

      expect(menuChoices()).toEqual(choices)
      await waitFor(() => {
        expect(screen.getByRole("menu")).toContainElement(
          document.activeElement as HTMLElement,
        )
      })
      await user.keyboard("{Escape}")
      await waitFor(() => {
        expect(screen.queryByRole("menu")).toBeNull()
      })
      expect(button.current).toHaveFocus()
    },
  )

  it("does nothing for a choice the item lost as the menu closed", async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithI18n(menu({}))
    await openItemMenu(user, "GP booking")
    act(() => {
      screen.getByRole("menuitem", { name: "Remove" }).click()
      rerender(menu({ editing: undefined }))
    })
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull()
    })
    expect(EDITING.onRemove).not.toHaveBeenCalled()
  })
})

describe("“Link copied” (STY-316 D11)", () => {
  const COPIED = menu({ reading: { ...READING, copied: { key: "booking" } } })

  /** Chooses Copy link, with focus back on … as the browser is yet to answer. */
  async function chooseCopyLink() {
    const user = userEvent.setup()
    const { rerender } = renderWithI18n(menu({}))
    await chooseFromItemMenu(user, "GP booking", "Copy link")
    await waitFor(() => {
      expect(button.current).toHaveFocus()
    })
    return { user, rerender }
  }
  const expectTickAlone = async () => {
    await waitFor(() => {
      expect(screen.queryByText("Link copied")).toBeNull()
    })
    expect(button.current?.querySelector(".lucide-check")).not.toBeNull()
  }

  it.each([
    { key: "{Escape}", how: "on Escape" },
    { key: "{Shift>}{Tab}{/Shift}", how: "as focus moves on" },
  ])(
    "goes $how, leaving the tick, and is said again for the next copy",
    async ({ key }) => {
      const { user, rerender } = await chooseCopyLink()
      rerender(COPIED)
      await screen.findByText("Link copied")
      await user.keyboard(key)
      await expectTickAlone()

      await chooseFromItemMenu(user, "GP booking", "Copy link")
      expect(await screen.findByText("Link copied")).toBeVisible()
    },
  )

  it("isn't shown once focus has moved on before the browser answers", async () => {
    const { user, rerender } = await chooseCopyLink()
    await user.tab({ shift: true })
    rerender(COPIED)
    await expectTickAlone()
  })
})
