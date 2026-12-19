import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import { PageContainer } from "./page-container"
import {
  STICKY_HEADER_FIXED_CLASSES,
  usePinnedHeader,
} from "./use-pinned-header"

export interface StickyHeaderProps {
  /**
   * The header, drawn slim while `stuck`: one set of controls, never a copy. Slim a
   * control by its props or classes, in place: moving it to another parent remounts it,
   * and focus on it is lost as the row sticks. A part it leaves out visually but keeps
   * reachable carries `LEFT_OUT` (`./left-out`) while stuck.
   */
  children: (stuck: boolean) => ReactNode
}

/**
 * A page's header that sticks to the top of the screen once it has scrolled wholly out
 * of view, as a band across the screen beside the shell's navigation, slimmed by its own
 * `children` (STY-052 D5). Its place in the page keeps the height it had there, so
 * nothing below it moves as it sticks or lets go. It never sticks where the viewport is
 * too short (`usePinning`), and while stuck its height keeps focus clear of it
 * (`usePinnedInset`). Focus reaching a part it leaves out lets it go, or passes it by
 * when tabbed into from before (`LEFT_OUT`).
 */
export function StickyHeader({ children }: StickyHeaderProps) {
  const { placeRef, headerRef, stuck, flowHeight, onFocus } = usePinnedHeader()

  return (
    <div ref={placeRef} style={stuck ? { height: flowHeight } : undefined}>
      <div
        ref={headerRef}
        data-slot="sticky-header"
        data-stuck={stuck || undefined}
        onFocus={onFocus}
        className={cn(
          stuck && STICKY_HEADER_FIXED_CLASSES,
          stuck && "border-b-4 border-border bg-background py-3",
        )}
      >
        <PageContainer
          // In the page's flow its own container frames it already.
          className={cn(!stuck && "max-w-none px-0 md:px-0")}
        >
          {children(stuck)}
        </PageContainer>
      </div>
    </div>
  )
}
