import type { ReactNode, RefObject } from "react"

import { PAGE_CONTAINER_WIDTH_CLASSES } from "@/components/layout/page-container"
import {
  STICKY_HEADER_FIXED_CLASSES,
  usePinnedHeader,
} from "@/components/layout/use-pinned-header"
import { cn } from "@/lib/utils"

import {
  FoldedCorner,
  FRAME_SIDES_CLASSES,
  PaperBanner,
  PaperFrame,
  PaperSheet,
  PaperStrip,
  type PaperStripProps,
  StackedSheets,
} from "./paper-parts"

export interface FramedPaperProps extends PaperStripProps {
  /** The banner's accessible name: what the paper shows. */
  label: string
  bannerRef: RefObject<HTMLDivElement | null>
  /** The top of the paper, slimmed while `stuck` to the top of the screen. */
  banner: (stuck: boolean) => ReactNode
  children: ReactNode
}

/**
 * The plum frame and folded paper that a saved version opened by itself is read on
 * (`FramedPaperSnapshot`): the strip, then stacked sheets, a dog-ear corner and the
 * `banner`, which pin to the top of the screen as one block and end at the dotted line.
 * `children` is the rest of the paper, which scrolls away. A comparison, and either of
 * a review's versions in full, is on `TwoBarPaper`.
 */
export function FramedPaper({
  label,
  bannerRef,
  banner,
  children,
  ...strip
}: FramedPaperProps) {
  const { placeRef, headerRef, stuck, flowHeight, onFocus } = usePinnedHeader()
  return (
    <PaperFrame>
      <div ref={placeRef} style={stuck ? { height: flowHeight } : undefined}>
        <div
          ref={headerRef}
          data-slot="snapshot-sticky-header"
          data-stuck={stuck || undefined}
          onFocus={onFocus}
          className={cn(stuck && STICKY_HEADER_FIXED_CLASSES)}
        >
          <div
            className={cn(
              stuck && PAGE_CONTAINER_WIDTH_CLASSES,
              stuck && FRAME_SIDES_CLASSES,
              stuck && "shadow-popup",
            )}
          >
            <PaperStrip {...strip} />
            <StackedSheets />
            <div
              className={cn(
                "relative bg-card text-card-foreground",
                !stuck && "shadow-popup",
              )}
            >
              <FoldedCorner />
              <PaperBanner
                bannerRef={bannerRef}
                label={label}
                className={stuck ? "py-2.5 sm:py-3" : "py-3.5 sm:py-4"}
              >
                {banner(stuck)}
              </PaperBanner>
            </div>
          </div>
        </div>
      </div>
      <PaperSheet>{children}</PaperSheet>
    </PaperFrame>
  )
}
