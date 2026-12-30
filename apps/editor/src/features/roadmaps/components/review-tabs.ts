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
