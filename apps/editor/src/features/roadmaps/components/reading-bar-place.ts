import { createContext, use } from "react"

import type { PinnedBand } from "@/components/layout/use-pinned-band"

import type { ReviewTabs } from "./review-tabs"

export interface ReadingBarPlace {
  readonly band: PinnedBand
  /**
   * Whether the bar may take its full form, where that fits. It may not where the strip
   * can't hold a review's tabs: its menu offers the pages there once it pins, and it keeps
   * the one form throughout.
   */
  readonly mayBeFull: boolean
  /** Given whether or not the bar offers them, as one chosen from it may open later. */
  readonly tabs: ReviewTabs | undefined
  /** Whether the bar is what offers the review's pages, while its `tabs` are off screen. */
  readonly offersPages: boolean
}

export const ReadingBarPlaceContext = createContext<ReadingBarPlace | null>(
  null,
)

/** Where the paper's reading bar is, which changes what it holds. */
export function useReadingBarPlace(): ReadingBarPlace {
  const place = use(ReadingBarPlaceContext)
  if (!place) throw new Error("A reading bar outside its TwoBarPaper")
  return place
}
