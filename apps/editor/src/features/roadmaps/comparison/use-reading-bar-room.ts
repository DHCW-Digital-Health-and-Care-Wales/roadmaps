import { useRef } from "react"

import { useLanguage } from "@/i18n"
import { useMeasure } from "@/lib/use-measure"

/**
 * Whether the full `ReadingBar` fits on one row in the page as it is now, measured on the
 * element it gives `sizeRef`, which holds that bar at its widest. `content` is what else
 * than the language can change how wide that is.
 */
export function useReadingBarRoom(content: string) {
  const language = useLanguage()
  const sizeRef = useRef<HTMLDivElement>(null)
  const full = useMeasure(sizeRef, `${language} ${content}`, fitsInside, true)
  return { sizeRef, full }
}

function fitsInside(element: HTMLElement): boolean {
  return element.scrollWidth <= element.clientWidth
}
