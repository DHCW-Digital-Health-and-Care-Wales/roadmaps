import { fireEvent, screen, waitFor } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { flushSync } from "svelte"
import { afterEach, describe, expect, it, vi } from "vitest"

import { matchMediaQueries } from "@/test/media-query"
import { renderWithI18n } from "@/test/render-with-i18n"

import LayoutBehavioursTestHarness from "./layout-behaviours.test.harness.svelte"

const PINNING_QUERY = "(min-height: 500px)"

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.style.removeProperty("--pinned-top")
  document.documentElement.style.removeProperty("--pinned-bottom")
  window.history.replaceState(null, "", "/")
})

describe("StickyHeader", () => {
  it("sticks when scrolled past, preserves placeholder height, updates --pinned-top, and handles LEFT_OUT focus via onfocusin", async () => {
    matchMediaQueries(PINNING_QUERY)

    const resizeCallbacks = new Map<Element, ResizeObserverCallback>()
    class MockResizeObserver implements ResizeObserver {
      private readonly cb: ResizeObserverCallback
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb
      }
      observe(target: Element) {
        resizeCallbacks.set(target, this.cb)
        this.cb([], this)
      }
      unobserve(target: Element) {
        resizeCallbacks.delete(target)
      }
      disconnect() {
        // Disconnect removes this instance's entries.
        for (const [el, cb] of resizeCallbacks) {
          if (cb === this.cb) resizeCallbacks.delete(el)
        }
      }
    }

    const intersection: {
      cb: IntersectionObserverCallback | null
      target: Element | null
    } = { cb: null, target: null }
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = ""
      readonly scrollMargin = ""
      readonly thresholds = []
      constructor(cb: IntersectionObserverCallback) {
        intersection.cb = cb
      }
      observe(target: Element) {
        intersection.target = target
      }
      unobserve() {
        return
      }
      disconnect() {
        intersection.cb = null
      }
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver)
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver)

    let currentOffsetHeight = 120
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
      () => currentOffsetHeight,
    )

    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView

    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "sticky-header" },
    })

    const sticky = document.querySelector<HTMLElement>(
      '[data-slot="sticky-header"]',
    )
    expect(sticky).not.toBeNull()
    expect(sticky).not.toHaveAttribute("data-stuck")

    // Focus a control before sticking; sticking must not drop focus.
    const addButton = screen.getByRole("button", { name: "Add an item" })
    addButton.focus()
    expect(addButton).toHaveFocus()

    // Scroll past the placeholder: header shrinks to 64px while stuck.
    currentOffsetHeight = 64
    if (!intersection.target)
      throw new Error("IntersectionObserver not observing")
    const observedTarget = intersection.target
    const rect = {
      bottom: -10,
      height: 120,
      left: 0,
      right: 100,
      top: -130,
      width: 100,
      x: 0,
      y: -130,
      toJSON: () => ({}),
    }
    const entry: IntersectionObserverEntry = {
      boundingClientRect: rect,
      intersectionRatio: 0,
      intersectionRect: rect,
      isIntersecting: false,
      rootBounds: null,
      target: observedTarget,
      time: 0,
    }
    flushSync(() => {
      intersection.cb?.([entry], {} as IntersectionObserver)
    })

    await waitFor(() => {
      expect(sticky).toHaveAttribute("data-stuck", "")
    })
    expect(addButton).toHaveFocus()
    expect(sticky?.parentElement?.style.height).toBe("120px")
    expect(
      document.documentElement.style.getPropertyValue("--pinned-top"),
    ).toBe("64px")
    expect(screen.getByTestId("pinned-top")).toHaveTextContent("64")

    // Focus entering a LEFT_OUT part from before passes on to the next control ("Add an item").
    const menuButton = screen.getByRole("button", { name: "Menu" })
    const detailsButton = screen.getByRole("button", { name: "Details action" })
    await fireEvent.focusIn(detailsButton, { relatedTarget: menuButton })
    expect(addButton).toHaveFocus()

    // Focus entering a LEFT_OUT part from after releases the header via scrollIntoView.
    await fireEvent.focusIn(detailsButton, { relatedTarget: addButton })
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" })
  })
})

describe("PinnedFoot", () => {
  it("pins when the viewport is tall enough, sets --pinned-bottom and exposes usePinnedHeight", () => {
    matchMediaQueries(PINNING_QUERY)
    class ImmediateResizeObserver implements ResizeObserver {
      private readonly cb: ResizeObserverCallback
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb
      }
      observe() {
        this.cb([], this)
      }
      unobserve() {
        return
      }
      disconnect() {
        return
      }
    }
    vi.stubGlobal("ResizeObserver", ImmediateResizeObserver)
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(88)

    const { unmount } = renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "pinned-foot" },
    })

    const foot = document.querySelector<HTMLElement>(
      '[data-slot="pinned-foot"]',
    )
    expect(foot).toHaveAttribute("data-pinned", "")
    expect(
      document.querySelector('[data-slot="pinned-notices"]'),
    ).toBeInTheDocument()
    expect(
      document.documentElement.style.getPropertyValue("--pinned-bottom"),
    ).toBe("88px")
    expect(screen.getByTestId("pinned-bottom")).toHaveTextContent("88")

    unmount()
    expect(
      document.documentElement.style.getPropertyValue("--pinned-bottom"),
    ).toBe("")
  })

  it("stays in flow when the viewport is too short", () => {
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "pinned-foot" },
    })

    const foot = document.querySelector<HTMLElement>(
      '[data-slot="pinned-foot"]',
    )
    expect(foot).not.toHaveAttribute("data-pinned")
    expect(screen.getByTestId("pinned-bottom")).toHaveTextContent("0")
  })
})

describe("UnpublishedAnnouncement", () => {
  it("stays silent initially at 0, announces changes, ignores language switches, and announces 0 after changes clear", async () => {
    const { rerender, i18n } = renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "unpublished-announcement", unpublishedCount: 0 },
    })
    const liveRegion = document.querySelector('[aria-live="polite"]')
    expect(liveRegion).not.toBeNull()
    expect(liveRegion).toHaveTextContent("")

    await rerender({ unpublishedCount: 2 })
    expect(liveRegion).toHaveTextContent("2 roadmaps have unpublished changes")

    // Language switch must NOT re-announce while the count is unchanged.
    await i18n.changeLanguage("cy")
    expect(liveRegion).toHaveTextContent("2 roadmaps have unpublished changes")

    // Subsequent count change speaks the new language, including back to 0.
    await rerender({ unpublishedCount: 0 })
    expect(liveRegion).toHaveTextContent(
      "Dim mapiau trywydd â newidiadau heb eu cyhoeddi",
    )
  })
})

describe("SkipLink", () => {
  it("focuses <main> without mutating window.location.hash", async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, "", "/#/roadmaps/alpha")
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "skip-link" },
    })

    await user.click(screen.getByRole("link", { name: "Skip to main content" }))

    expect(screen.getByRole("main")).toHaveFocus()
    expect(window.location.hash).toBe("#/roadmaps/alpha")
  })
})

describe("useReturnFocus", () => {
  it("restores focus to the element active before the dialog mounted", async () => {
    const user = userEvent.setup()
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "return-focus" },
    })

    const opener = screen.getByRole("button", { name: "Open dialog" })
    await user.click(opener)
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Close dialog" }))
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(opener).toHaveFocus()
  })

  it("falls back to <main> when the captured element is disconnected before close", async () => {
    const user = userEvent.setup()
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "return-focus" },
    })

    await user.click(screen.getByRole("button", { name: "Open dialog" }))
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument()

    // Remove the opener from the DOM before closing the dialog (background is aria-hidden while modal is open).
    await fireEvent.click(
      screen.getByRole("button", { name: "Remove opener", hidden: true }),
    )
    await user.click(screen.getByRole("button", { name: "Close dialog" }))
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(screen.getByRole("main")).toHaveFocus()
  })

  it("restores focus to an explicit target when provided", async () => {
    const user = userEvent.setup()
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "return-focus", returnFocusExplicitTarget: true },
    })

    await user.click(screen.getByRole("button", { name: "Open dialog" }))
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Close dialog" }))
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })
    expect(
      screen.getByRole("button", { name: "Explicit target" }),
    ).toHaveFocus()
  })
})

describe("main-focus & HeaderOnlyShell", () => {
  it("rescues focus to <main> when a focused control inside <main> disappears, and moves focus on frame change", async () => {
    const { rerender } = renderWithI18n(LayoutBehavioursTestHarness, {
      props: {
        mode: "rescue-and-frame-focus",
        frame: "gate",
        showDisappearingButton: true,
      },
    })

    const connectButton = screen.getByRole("button", { name: "Connect" })
    connectButton.focus()
    expect(connectButton).toHaveFocus()

    await rerender({ showDisappearingButton: false })
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })

    // Switching frame focuses the new frame's <main>.
    screen.getByRole("button", { name: "Account" }).focus()
    await rerender({ frame: "workspace" })
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveFocus()
    })
  })
})

describe("DismissibleNotice, InsetText and NotFoundPage", () => {
  it("renders title, description, action, dismiss button, inset text, and home link via resolve()", async () => {
    const user = userEvent.setup()
    const onDismissNotice = vi.fn()
    renderWithI18n(LayoutBehavioursTestHarness, {
      props: { mode: "misc", onDismissNotice },
    })

    expect(screen.getByText("Notice title")).toBeInTheDocument()
    expect(screen.getByText("Notice body")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Dismiss message" }))
    expect(onDismissNotice).toHaveBeenCalledOnce()

    const inset = screen
      .getByText("Supporting note")
      .closest('[data-slot="inset-text"]')
    expect(inset).toBeInTheDocument()

    const homeLink = screen.getByRole("link", { name: "Go to the home page" })
    expect(homeLink).toHaveAttribute("href", "#/")
  })
})
