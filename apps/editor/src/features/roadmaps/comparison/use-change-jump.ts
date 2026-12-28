import { type FocusEvent, useEffect, useRef, useState } from "react"

import { usePinnedHeight } from "@/components/layout/pinning"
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

/**
 * Goes to a comparison's changes, outlining the one gone to, and knows which of them the
 * reader is at (STY-279 S3, STY-287 S4).
 */
export interface ChangeJump {
  /** The place in `changes` of the change the reader is at, or -1 above the first. */
  readonly at: number
  /** The change a step went to, until the reader leaves it: focus doesn't say, as it stays. */
  readonly steppedTo: VersionChange | null
  /** Goes to `change`, taking focus there. */
  readonly goTo: (change: VersionChange) => void
  /** Goes to the change after, or before, the one the reader is at, leaving focus alone. */
  readonly step: (by: 1 | -1) => void
  /** What the element that starts `change` takes, to be gone to. */
  readonly targetProps: (change: VersionChange) => {
    readonly id: string
    readonly tabIndex: -1
    readonly className: string
    readonly onBlur: (event: FocusEvent) => void
  }
  /** What the element that holds the controls for `step` takes. */
  readonly stepsProps: { readonly onBlur: (event: FocusEvent) => void }
}

interface Place {
  /** The DOM id of the change the reader is at; `null` above the first. */
  readonly id: string | null
  /** What brought them there. A change gone to is outlined until they leave it. */
  readonly by: "reading" | "jump" | "step"
}

/** The change gone to, and the nearest the page has come to its resting place. */
interface Held {
  readonly id: string
  nearest: number
}

/** In pixels: more than a layout's rounding, less than a scroll by the reader. */
const LEEWAY = 2

/**
 * Going to a change scrolls its start clear of the pinned header and outlines it: a
 * pointer's press shows no `:focus-visible` there, and a step leaves focus on its
 * button. The outline goes once the reader does, by scrolling to another change, or by
 * moving focus from the change, or from the steps, to something else.
 *
 * The reader is at the last of `changes` to have reached the pinned header. The one gone
 * to counts as that until the page scrolls away from it, however many it glides past on
 * the way, or where the page ends before its start can reach the header.
 */
export function useChangeJump(changes: readonly VersionChange[]): ChangeJump {
  const top = usePinnedHeight("top")
  const [place, setPlace] = useState<Place>({ id: null, by: "reading" })
  const heldRef = useRef<Held | null>(null)
  const stopScrollRef = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      stopScrollRef.current?.()
    },
    [],
  )

  useEffect(() => {
    let frame = 0
    const follow = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (heldRef.current && staysAt(heldRef.current, top)) return
        heldRef.current = null
        const id = changeAtTop(changes, top)
        setPlace((current) =>
          current.id === id ? current : { id, by: "reading" },
        )
      })
    }
    follow()
    window.addEventListener("scroll", follow, { passive: true })
    window.addEventListener("resize", follow)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", follow)
      window.removeEventListener("resize", follow)
    }
  }, [changes, top])

  const show = (change: VersionChange, by: "jump" | "step") => {
    const id = changeTargetId(change)
    const target = document.getElementById(id)
    if (!target) return
    stopScrollRef.current?.()
    // A glide still on its way to another change would look like the reader leaving this one.
    window.scrollTo({ top: window.scrollY, behavior: "instant" })
    if (by === "jump") target.focus({ preventScroll: true })
    heldRef.current = { id, nearest: Infinity }
    setPlace({ id, by })
    stopScrollRef.current = scrollBetweenBars(target, "start")
  }

  const onBlur = ({ currentTarget, relatedTarget }: FocusEvent) => {
    // A window that loses focus gives it back to what had it.
    if (currentTarget.contains(document.activeElement)) return
    // The page no longer follows the change once focus is on something else.
    stopScrollRef.current?.()
    const change = place.id === null ? null : document.getElementById(place.id)
    if (
      !currentTarget.contains(relatedTarget) &&
      !change?.contains(relatedTarget)
    ) {
      setPlace(({ id }) => ({ id, by: "reading" }))
    }
  }

  const at = changes.findIndex((each) => changeTargetId(each) === place.id)
  return {
    at,
    steppedTo: (place.by === "step" ? changes[at] : undefined) ?? null,
    goTo: (change) => {
      show(change, "jump")
    },
    step: (by) => {
      const change = changes[at + by]
      if (change) show(change, "step")
    },
    targetProps: (change) => {
      const id = changeTargetId(change)
      return {
        id,
        tabIndex: -1,
        className: cn(
          "scroll-mt-3 focus-visible:focus-ring",
          // `outline-none` would keep the outline from having a style.
          place.id === id && place.by !== "reading"
            ? "outline-3 outline-offset-2 outline-link"
            : "outline-none",
        ),
        onBlur,
      }
    },
    stepsProps: { onBlur },
  }
}

/** How far a change's start is below where going to it rests it, under the pinned header. */
function belowRest(target: Element, top: number): number {
  const { scrollMarginTop } = getComputedStyle(target)
  return (
    target.getBoundingClientRect().top -
    top -
    (Number.parseFloat(scrollMarginTop) || 0)
  )
}

/** Whether the page is still going to the change gone to, or resting there. */
function staysAt(held: Held, top: number): boolean {
  const target = document.getElementById(held.id)
  if (!target) return false
  const distance = Math.abs(belowRest(target, top))
  if (distance > held.nearest + LEEWAY) return false
  held.nearest = Math.min(held.nearest, distance)
  return true
}

/** The id of the last of `changes` to have reached the pinned header, if any has. */
function changeAtTop(
  changes: readonly VersionChange[],
  top: number,
): string | null {
  const reached = changes.map(changeTargetId).findLast((id) => {
    const target = document.getElementById(id)
    return target !== null && belowRest(target, top) <= LEEWAY
  })
  return reached ?? null
}
