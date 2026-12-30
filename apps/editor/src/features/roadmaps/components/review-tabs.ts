import type { RefObject } from "react"

/** What a review of a draft can be read as: its changes, or either version in full. */
export type ReviewPage = "changes" | "draft" | "baseline"

/** The pages of a review, as tabs along the top of the paper of the one `open`. */
export interface ReviewTabs {
  readonly open: ReviewPage
  readonly labels: Readonly<Record<ReviewPage, string>>
  readonly onChoose: (page: ReviewPage) => void
  /**
   * What chooses the page from where the reader is, which takes focus as the page chosen
   * opens: the open page's tab, or the menu that offers the pages in the tabs' place.
   */
  readonly controlRef: RefObject<HTMLButtonElement | null>
}

export const REVIEW_PAGES = ["changes", "draft", "baseline"] as const

/**
 * Focuses what chooses the page, wherever it is drawn now. The page keeps its place, unless
 * that is one of the paper's tabs and the pinned strip covers it, or it is above the window.
 * Tabs that pin come into view by themselves, and where nothing pins they scroll away.
 */
export function focusPageControl(
  control: HTMLElement | null | undefined,
): void {
  if (!control) return
  control.focus({ preventScroll: true })
  if (control.closest("[data-pins]")) return
  const strip = control
    .closest('[data-slot="tabs"]')
    ?.querySelector<HTMLElement>('[data-slot="paper-strip"][data-pins]')
  if (strip && control.getBoundingClientRect().top < strip.offsetHeight)
    control.scrollIntoView({ block: "nearest", behavior: "instant" })
}
