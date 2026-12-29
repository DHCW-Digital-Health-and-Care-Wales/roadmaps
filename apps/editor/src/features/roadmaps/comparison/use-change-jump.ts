import {
  type FocusEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { followScroll } from "@/components/layout/follow-scroll"
import { usePinnedHeight } from "@/components/layout/pinning"
import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"
import type { VersionChange } from "@/domain/roadmap/compare-versions"
import { cn } from "@/lib/utils"

import { useFocusAcrossLayouts } from "./use-focus-across-layouts"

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
  /** What the element that holds every change takes. */
  readonly contentProps: ReturnType<
    typeof useFocusAcrossLayouts
  >["contentProps"]
  /** What the element that holds the controls for `step` takes. */
  readonly stepsProps: {
    readonly id: string
    readonly onBlur: (event: FocusEvent) => void
  }
}

/** The DOM id of what holds the steps: focus there leaves a change outlined. */
const STEPS_ID = "steps-between-changes"

interface Place {
  /** The DOM id of the change the reader is at; `null` above the first. */
  readonly id: string | null
  /** What brought them there. A change gone to is outlined until they leave it. */
  readonly by: "reading" | "jump" | "step"
}

/** The change gone to, until the reader scrolls away from it. */
interface Held {
  readonly id: string
  /** The pinned header's height it rests under: at a new one, the page goes to it again. */
  readonly top: number
  /** Where the page rests at it, or ends short of it, which a change of layout moves. */
  readonly rest: number
  /** The nearest the page has come to resting there. */
  readonly nearest: number
  /** Whether the page has got there. */
  readonly arrived: boolean
  /** Whether a new layout put the page there, rather than a jump or a step. */
  readonly relaid?: boolean
}

/** Between what has focus and the window's foot, in pixels: room for its ring. */
const FOCUS_ROOM = 12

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
 *
 * Where the page draws the changes in another `layout`, the one the reader is at stays in
 * view (STY-280 S1, S6): its start goes to the pinned header at once, or as near as keeps
 * what has focus in view, with focus and outline as they were.
 */
export function useChangeJump(
  changes: readonly VersionChange[],
  layout: string,
): ChangeJump {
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

  /** The change the reader is at, and how wide the page last drew it. */
  const drawnRef = useRef<{ id: string; width: number } | null>(null)
  useLayoutEffect(() => {
    const target = place.id === null ? null : document.getElementById(place.id)
    drawnRef.current = target && { id: target.id, width: widthOf(target) }
  }, [layout, place.id])

  useEffect(
    () =>
      followScroll(() => {
        const drawn = drawnRef.current
        const at = drawn && document.getElementById(drawn.id)
        if (at && widthOf(at) !== drawn.width) {
          // A new width moves the page, not the reader, and may bring another layout.
          const rest = reachable(restOf(at, top))
          drawnRef.current = { id: at.id, width: widthOf(at) }
          heldRef.current = {
            arrived: true,
            ...heldRef.current,
            id: at.id,
            top,
            rest,
            nearest: Math.abs(rest - window.scrollY),
          }
          return
        }
        const held = heldRef.current
        const target = held && document.getElementById(held.id)
        if (target) {
          const rest = reachable(restOf(target, top))
          const distance = Math.abs(rest - window.scrollY)
          // A header that wraps or a window made taller moves this, not the reader.
          const moved = Math.abs(rest - held.rest)
          // On its way the page may come nearer. Once there, either way is the reader's.
          const settled = held.arrived && held.top === top
          const further = distance - held.nearest
          if ((settled ? Math.abs(further) : further) <= moved + LEEWAY) {
            // Else a slow scroll would never add up to leaving.
            if (settled && moved <= LEEWAY) return
            heldRef.current = {
              id: held.id,
              top,
              rest,
              nearest: Math.min(held.nearest + moved, distance),
              arrived: settled || distance <= LEEWAY,
              relaid: held.relaid === true,
            }
            return
          }
        }
        heldRef.current = null
        const id = changeAtTop(changes, top)
        setPlace((current) =>
          current.id === id ? current : { id, by: "reading" },
        )
      }),
    [changes, top],
  )

  const { inViewRef, contentProps } = useFocusAcrossLayouts(
    layout,
    top,
    (element) =>
      changes
        .map(changeTargetId)
        .find((id) => document.getElementById(id)?.contains(element)),
  )

  const laidOutRef = useRef(layout)
  useLayoutEffect(() => {
    const relaid = laidOutRef.current !== layout
    laidOutRef.current = layout
    // A new layout's header is measured after this, so its new height comes later.
    if (!relaid && !heldRef.current?.relaid) return
    const target = place.id === null ? null : document.getElementById(place.id)
    if (!target) return
    stopScrollRef.current?.()
    const rest = reachable(restOf(target, top))
    const to = reachable(rest + furtherToShow(inViewRef.current, target, rest))
    window.scrollTo({ top: to, behavior: "instant" })
    heldRef.current = {
      id: target.id,
      top,
      rest,
      nearest: to - rest,
      arrived: true,
      relaid: true,
    }
  }, [layout, top, place.id, inViewRef])

  /** Stops the page where it is, if it is still on its way to a change. */
  const halt = () => {
    stopScrollRef.current?.()
    window.scrollTo({ top: window.scrollY, behavior: "instant" })
  }

  const show = (change: VersionChange, by: "jump" | "step") => {
    const id = changeTargetId(change)
    const target = document.getElementById(id)
    if (!target) return
    // A glide still on its way to another change would look like the reader leaving this one.
    halt()
    if (by === "jump") target.focus({ preventScroll: true })
    const rest = reachable(restOf(target, top))
    const nearest = Math.abs(rest - window.scrollY)
    heldRef.current = { id, top, rest, nearest, arrived: nearest <= LEEWAY }
    setPlace({ id, by })
    stopScrollRef.current = scrollBetweenBars(target, "start")
  }

  const leave = ({ currentTarget, relatedTarget }: FocusEvent) => {
    // A window that loses focus gives it back to what had it.
    if (currentTarget.contains(document.activeElement)) return
    // The page no longer goes to the change once focus is on something else.
    const held = heldRef.current
    if (
      held &&
      !held.arrived &&
      Math.abs(held.rest - window.scrollY) > LEEWAY
    ) {
      halt()
      heldRef.current = null
      setPlace({ id: changeAtTop(changes, top), by: "reading" })
      return
    }
    stopScrollRef.current?.()
    const stays = [place.id, STEPS_ID].some(
      (id) => id && document.getElementById(id)?.contains(relatedTarget),
    )
    if (!stays) setPlace(({ id }) => ({ id, by: "reading" }))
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
        onBlur: leave,
      }
    },
    contentProps,
    stepsProps: {
      id: STEPS_ID,
      onBlur: (event) => {
        // From one step to the other, the page still goes to the change stepped to.
        if (!event.currentTarget.contains(event.relatedTarget)) leave(event)
      },
    },
  }
}

/** How far down the page scrolls to rest a change's start clear of the pinned header. */
function restOf(target: Element, top: number): number {
  const { scrollMarginTop } = getComputedStyle(target)
  return (
    window.scrollY +
    target.getBoundingClientRect().top -
    top -
    (Number.parseFloat(scrollMarginTop) || 0)
  )
}

/** `rest`, or as far down as the page scrolls where that is short of it. */
function reachable(rest: number): number {
  const { scrollHeight, clientHeight } = document.documentElement
  return Math.min(rest, scrollHeight - clientHeight)
}

/**
 * How much further down than `rest`, where `target` starts under the pinned header, the
 * page scrolls to show `focused` too: no further than puts that there instead.
 */
function furtherToShow(
  focused: Element | null,
  target: Element,
  rest: number,
): number {
  if (!focused) return 0
  const { top, bottom } = focused.getBoundingClientRect()
  const { clientHeight } = document.documentElement
  const below = bottom + window.scrollY - rest + FOCUS_ROOM - clientHeight
  return Math.max(0, Math.min(below, top - target.getBoundingClientRect().top))
}

const widthOf = (element: Element) => element.getBoundingClientRect().width

/** The id of the last of `changes` to have reached the pinned header, if any has. */
function changeAtTop(
  changes: readonly VersionChange[],
  top: number,
): string | null {
  const reached = changes.map(changeTargetId).findLast((id) => {
    const target = document.getElementById(id)
    return target !== null && restOf(target, top) <= window.scrollY + LEEWAY
  })
  return reached ?? null
}
