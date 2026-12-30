import { useRef } from "react"

import { useLanguage } from "@/i18n"
import { useMeasure } from "@/lib/use-measure"

/**
 * Whether the full `ReadingBar` fits on one row in the page as it is now, measured on the
 * element it gives `sizeRef`, which holds that bar at its widest. What it takes, with the
 * language, is all that changes how wide that is, as that element keeps its own size
 * whatever it holds. There is no bar where `total`, the changes to step through, is 0.
 */
export function useReadingBarRoom({
  hasSame,
  total,
}: {
  hasSame: boolean
  total: number
}) {
  const language = useLanguage()
  const sizeRef = useRef<HTMLDivElement>(null)
  const content = [language, hasSame, total].join(" ")
  const full = useMeasure(sizeRef, content, fitsInside, true)
  return { sizeRef, full }
}

function fitsInside(element: HTMLElement): boolean {
  return element.scrollWidth <= element.clientWidth
}
