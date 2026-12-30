import { type RefObject, useRef } from "react"

import { usePinnedInset, usePinning } from "@/components/layout/pinning"
import {
  type PinnedBand,
  usePinnedBand,
} from "@/components/layout/use-pinned-band"
import { useLanguage } from "@/i18n"
import { useMeasure } from "@/lib/use-measure"

import type { ReadingBarPlace } from "./reading-bar-place"
import type { ReviewTabs } from "./review-tabs"
import { fitsOnStrip } from "./strip-room"

/**
 * What of a `TwoBarPaper` pins as the page scrolls: the strip, and never more than one row
 * under it.
 */
interface TwoBars {
  readonly strip: PinnedBand
  /** What `fitsOnStrip` measures. */
  readonly stripRowRef: RefObject<HTMLDivElement | null>
  /** `away` while the strip holds the tabs. */
  readonly tabsBand: PinnedBand
  /** Whether the strip takes the tabs once the page's own go under it. */
  readonly stripTakesTabs: boolean
  readonly readingBar: ReadingBarPlace
}

export function useTwoBars({
  tabs,
  hasReadingBar,
  wordsOnStrip,
}: {
  tabs: ReviewTabs | undefined
  hasReadingBar: boolean
  /** Whether the strip has words beside **Copy link**. */
  wordsOnStrip: boolean
}): TwoBars {
  const pinning = usePinning()
  const language = useLanguage()
  const stripRowRef = useRef<HTMLDivElement>(null)
  const labels = tabs ? Object.values(tabs.labels) : []
  const stripHoldsTabs = useMeasure(
    stripRowRef,
    [language, wordsOnStrip, ...labels].join(" "),
    fitsOnStrip,
    true,
  )

  const strip = usePinnedBand(0, { pinning, pins: true })
  const under = strip.height ?? 0
  const tabsPin = tabs !== undefined && !stripHoldsTabs && !hasReadingBar
  const tabsBand = usePinnedBand(under, {
    pinning,
    pins: tabsPin,
    leaves: tabs !== undefined && stripHoldsTabs,
  })
  const bar = usePinnedBand(under, { pinning, pins: hasReadingBar })

  const row = hasReadingBar ? bar : tabsPin ? tabsBand : null
  usePinnedInset(
    "top",
    strip.height === undefined ? undefined : under + (row?.height ?? 0),
    pinning,
  )
  return {
    strip,
    stripRowRef,
    tabsBand,
    stripTakesTabs: pinning && stripHoldsTabs,
    readingBar: {
      band: bar,
      mayBeFull: !tabs || !pinning || stripHoldsTabs,
      tabs,
      offersPages: tabs !== undefined && !stripHoldsTabs && bar.stuck,
    },
  }
}
