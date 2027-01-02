import { fireEvent, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

import { connected } from "@/test/connected-state"
import { WIDE_DESKTOP_WIDTH } from "@/lib/use-media-query"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { useSearchShortcut } from "./search-shortcut"
import { banner, headerBox, main, openSearch } from "./testing/open-search"

// Ctrl+K and ⌘K (STY-323 S3).

const open = (path = "/dhcw/families") => {
  matchMediaQueries(WIDE_DESKTOP_WIDTH)
  return openSearch({ path })
}

/** Presses the shortcut where focus is; whether the browser was left to do its own thing. */
const press = (keys: KeyboardEventInit = { ctrlKey: true }) =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "k",
    ...keys,
  })

const onAMac = () => {
  const spy = vi
    .spyOn(navigator, "userAgent", "get")
    .mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")
  onTestFinished(() => {
    spy.mockRestore()
  })
}

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe("The search shortcut (S3)", () => {
  it("goes to the box and opens its list from the page, from a field and from the box itself", async () => {
    await open("/dhcw/search?q=letters")
    expect(banner().getByText("Ctrl+K")).toBeInTheDocument()

    expect(press()).toBe(false)
    expect(headerBox()).toHaveFocus()
    expect(screen.getByRole("listbox")).toBeInTheDocument()

    fireEvent.keyDown(headerBox(), { key: "Escape" })
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    press({ ctrlKey: true, key: "K" })
    expect(screen.getByRole("listbox")).toBeInTheDocument()

    main().getByRole("searchbox").focus()
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    })
    press()
    expect(headerBox()).toHaveFocus()
  })

  it("opens the box where the header has only its button, and then leaves the keys alone", async () => {
    await openSearch({ path: "/dhcw/families" })

    press()

    expect(headerBox()).toHaveFocus()
    expect(press()).toBe(true)
  })

  it.each<[string, KeyboardEventInit]>([
    ["⌘K", { metaKey: true }],
    ["Ctrl+Shift+K", { ctrlKey: true, shiftKey: true }],
    ["AltGr+K", { ctrlKey: true, altKey: true }],
    ["Ctrl+J", { ctrlKey: true, key: "j" }],
    ["a letter being composed", { ctrlKey: true, isComposing: true }],
  ])("leaves %s to the browser", (_, keys) => {
    const onShortcut = vi.fn()
    renderHook(() => {
      useSearchShortcut(onShortcut)
    })

    expect(press(keys)).toBe(true)
    expect(onShortcut).not.toHaveBeenCalled()
  })

  it("is ⌘K on a Mac, where Ctrl+K cuts text", async () => {
    onAMac()
    await open()
    expect(banner().getByText("⌘K")).toBeInTheDocument()
    expect(headerBox()).toHaveAttribute("aria-keyshortcuts", "Meta+K")

    expect(press({ ctrlKey: true })).toBe(true)
    expect(headerBox()).not.toHaveFocus()

    expect(press({ metaKey: true })).toBe(false)
    expect(headerBox()).toHaveFocus()
  })

  it.each(["dialog", "alertdialog", "menu"])(
    "does nothing while a %s is open",
    (role) => {
      const onShortcut = vi.fn()
      renderHook(() => {
        useSearchShortcut(onShortcut)
      })
      const overlay = document.createElement("div")
      overlay.setAttribute("role", role)
      document.body.append(overlay)
      onTestFinished(() => {
        overlay.remove()
      })

      expect(press()).toBe(true)
      expect(onShortcut).not.toHaveBeenCalled()

      // On its way out, it has given the keyboard back.
      overlay.setAttribute("data-closed", "")
      expect(press()).toBe(false)
      expect(onShortcut).toHaveBeenCalledOnce()
    },
  )

  it("does nothing in Google Sheets mode, or signed out", async () => {
    const { unmount } = await renderWithProviders({ authState: connected })
    expect(press()).toBe(true)
    unmount()

    await renderWithProviders({
      authMode: "api",
      authState: { status: "ready" },
    })
    expect(press()).toBe(true)
  })
})
