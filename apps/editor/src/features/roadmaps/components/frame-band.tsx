import type { ReactNode } from "react"

import { PAGE_CONTAINER_WIDTH_CLASSES } from "@/components/layout/page-container"
import type { PinnedBand } from "@/components/layout/use-pinned-band"
import { cn } from "@/lib/utils"

import { FRAME_SIDES_CLASSES } from "./paper-parts"

/** A band across the plum frame, drawn over it where it pins. */
export function FrameBand({
  slot,
  band: { placeRef, bandRef, stuck, flowHeight, top, away },
  shadow,
  className,
  children,
}: {
  slot: string
  band: PinnedBand
  /** Whether it casts one where it pins. */
  shadow: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      ref={placeRef}
      className={className}
      style={stuck || away ? { height: flowHeight } : undefined}
    >
      {!away && (
        <div
          ref={bandRef}
          data-slot={slot}
          data-stuck={stuck || undefined}
          className={cn(
            stuck && "fixed right-0 left-(--navigation-width) z-40",
          )}
          style={stuck ? { top } : undefined}
        >
          <div
            className={cn(
              stuck && PAGE_CONTAINER_WIDTH_CLASSES,
              stuck && FRAME_SIDES_CLASSES,
              stuck && shadow && "shadow-popup",
            )}
          >
            {children}
          </div>
        </div>
      )}
    </div>
  )
}
