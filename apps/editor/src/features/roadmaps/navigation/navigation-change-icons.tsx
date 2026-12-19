import type { RoadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"
import { cn } from "@/lib/utils"

import { NAVIGATION_CHANGE_CUE_DEFINITIONS } from "../components/change-cue-definitions"

export interface NavigationChangeIconsProps {
  /** Reconciled cues for one roadmap or closed product family. */
  cues: RoadmapChangeCues
  /** Parent focus group: `"entry"` on navigation links, `"button"` on closed family buttons. */
  focusGroup: "entry" | "button"
  /** Marks trailing icons for `Button size="sm"`'s `has-data-[icon=inline-end]:pr-2` alignment. */
  inlineEnd?: boolean | undefined
}

/**
 * Right-aligned API-mode change icons (Pass 3 design `2C1`/`2C2M` in
 * `docs/analysis/draft-and-scratch-navigation-cues-ux-analysis.md`, `STY-189` D6,
 * `STY-219`): a lone `UserRoundPen` aligns vertically with a lone `FilePenLine`; when
 * both appear, `UserRoundPen` sits immediately to the left of `FilePenLine` with no empty
 * slot. Private edits use yellow on navy and shared draft changes use white; both turn
 * dark on the yellow focus fill.
 */
export function NavigationChangeIcons({
  cues,
  focusGroup,
  inlineEnd = false,
}: NavigationChangeIconsProps) {
  const active = NAVIGATION_CHANGE_CUE_DEFINITIONS.filter(
    ({ key }) => cues[key],
  )
  if (active.length === 0) return null
  const privateColourClasses =
    focusGroup === "entry"
      ? "text-focus group-focus-visible/entry:text-focus-foreground"
      : "text-focus group-focus-visible/button:text-focus-foreground"
  return (
    <span
      aria-hidden="true"
      data-slot="navigation-change-icons"
      data-icon={inlineEnd ? "inline-end" : undefined}
      className={cn(
        "ms-auto inline-flex shrink-0 items-center gap-1.5",
        // Button variant="navigation" carries a 1 px transparent border; nudge 1 px so
        // closed-family icons align with borderless roadmap rows (2C1D).
        inlineEnd && "-me-px",
      )}
    >
      {active.map(({ key, icon: Icon }) => (
        <Icon
          key={key}
          data-cue={key}
          className={cn(
            "size-4 shrink-0",
            key === "privateEdits" && privateColourClasses,
          )}
        />
      ))}
    </span>
  )
}
