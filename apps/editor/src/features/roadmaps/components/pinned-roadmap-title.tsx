import type { ReactNode, Ref } from "react"

import { NavigationMenuButton } from "@/components/layout/navigation-drawer"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { cn } from "@/lib/utils"

import { ContentText } from "./content-text"

export interface PinnedRoadmapTitleProps {
  title: LocalisedText
  stuck: boolean
  headingRef?: Ref<HTMLHeadingElement> | undefined
  focusable?: boolean | undefined
  after?: ReactNode
  className?: string | undefined
}

/**
 * Shared roadmap `<h1>` + stuck-state `NavigationMenuButton` typography used by the
 * draft header (`RoadmapHeader`), framed-paper snapshot (`FramedPaperSnapshot`) and
 * latest-draft snapshot view.
 */
export function PinnedRoadmapTitle({
  title,
  stuck,
  headingRef,
  focusable = false,
  after,
  className,
}: PinnedRoadmapTitleProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-x-3 gap-y-2", className)}>
      {stuck && <NavigationMenuButton variant="secondary" />}
      <h1
        ref={headingRef}
        tabIndex={focusable ? -1 : undefined}
        className={cn(
          focusable && "outline-none focus-visible:focus-ring",
          stuck
            ? // Two lines on a phone, one from 640px, cut with an ellipsis.
              "line-clamp-2 min-w-0 text-heading-xs wrap-break-word sm:line-clamp-1 sm:text-heading-s"
            : "min-w-0 text-heading-l text-pretty wrap-break-word sm:text-heading-xl",
        )}
      >
        <ContentText value={title} />
      </h1>
      {!stuck && after}
    </div>
  )
}
