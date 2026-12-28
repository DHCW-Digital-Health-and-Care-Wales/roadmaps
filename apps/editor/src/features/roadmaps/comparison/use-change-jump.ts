import { type FocusEvent, useEffect, useRef, useState } from "react"

import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"
import type { VersionChange } from "@/domain/roadmap/compare-versions"
import { cn } from "@/lib/utils"

/** The DOM id of where a change starts on a comparison's page, one for each change. */
function changeTargetId(change: VersionChange): string {
  switch (change.kind) {
    case "product-details":
      return "change-product-details"
    case "order":
      return `change-order-${change.placement}`
    case "changed":
      return `change-item-${change.after.id}`
    default:
      return `change-item-${change.item.id}`
  }
}

/** Goes to a change on the page, and outlines the one gone to (STY-279 S3). */
export interface ChangeJump {
  readonly goTo: (change: VersionChange) => void
  /** What the element that starts `change` takes, to be gone to. */
  readonly targetProps: (change: VersionChange) => {
    readonly id: string
    readonly tabIndex: -1
    readonly className: string
    readonly onBlur: (event: FocusEvent) => void
  }
}

/**
 * Going to a change scrolls its start clear of the pinned header, moves focus there and
 * outlines it until focus leaves it. Pressed with a pointer, no `:focus-visible` shows
 * where focus went, so the outline does.
 */
export function useChangeJump(): ChangeJump {
  const [outlined, setOutlined] = useState<string | null>(null)
  const stopScrollRef = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      stopScrollRef.current?.()
    },
    [],
  )
  return {
    goTo: (change) => {
      const id = changeTargetId(change)
      const target = document.getElementById(id)
      if (!target) return
      stopScrollRef.current?.()
      target.focus({ preventScroll: true })
      setOutlined(id)
      stopScrollRef.current = scrollBetweenBars(target, "start")
    },
    targetProps: (change) => {
      const id = changeTargetId(change)
      const isOutlined = outlined === id
      return {
        id,
        tabIndex: -1,
        className: cn(
          "scroll-mt-3 focus-visible:focus-ring",
          // `outline-none` would keep the outline from having a style.
          isOutlined
            ? "outline-3 outline-offset-2 outline-link"
            : "outline-none",
        ),
        onBlur: ({ currentTarget, relatedTarget }) => {
          // A window that loses focus gives it back to what had it.
          if (currentTarget.contains(document.activeElement)) return
          // The page no longer follows the change once focus is on something else.
          stopScrollRef.current?.()
          if (!currentTarget.contains(relatedTarget)) setOutlined(null)
        },
      }
    },
  }
}
