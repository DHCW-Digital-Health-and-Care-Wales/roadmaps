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

import {
  changeReadAt,
  changeTargetId,
  type Drawn,
  drawnAs,
  keepInView,
  LEEWAY,
  type Look,
  lookAfter,
  restWithinReach,
} from "./change-positions"
import { useFocusAcrossLayouts } from "./use-focus-across-layouts"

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
  /**
   * What each element that holds the page's content takes: not one that holds `stepsProps`'s
   * bar, as that stays on screen by itself.
   */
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

/**
 * The change kept as the reader's until they scroll away from it: one gone to, or the one
 * they were at as the page was laid out afresh.
 */
interface Held {
  readonly id: string
  /** The pinned bars' height it rests under: at a new one, the page goes to it again. */
  readonly top: number
  /** Where the page rests at it, or ends short of it, which a change of layout moves. */
  readonly rest: number
  /** The nearest the page has come to resting there. */
  readonly nearest: number
  /** Whether the page has got there, so that any other movement is the reader's. */
  readonly arrived: boolean
  /** Whether the page was put there as it was laid out afresh, not by a jump or a step. */
  readonly relaid: boolean
}

/** A new size's reflow, from the frame it is seen on until the page keeps still. */
interface Settling {
  readonly framesLeft: number
  /** Whether any of the change was in view, to be kept there. */
  readonly shown: boolean
  /** What had focus in view, to be kept there too. */
  readonly focused: Element | null
  /** Where the page was put to keep the change; `null` while it needn't be. */
  readonly to: number | null
}

/** Above the first change there is only the keyboard's place to keep in view. */
const NEAREST = { block: "nearest", behavior: "instant" } as const

/** One to draw the layout for a new width, then two for what was left of a glide. */
const SETTLING_FRAMES = 3

/**
 * Going to a change scrolls its start clear of the pinned bars and outlines it: a
 * pointer's press shows no `:focus-visible` there, and a step leaves focus on its
 * button. The outline goes once the reader does, by scrolling to another change, or by
 * moving focus from the change, or from the steps, to something else.
 *
 * The reader is at the last of `changes` to have reached the pinned bars, or the last of
 * all once they scroll to the end of the page with it in view. The one gone to counts as
 * that until the page scrolls away from it, however many it glides past on the way, or
 * where the page ends before its start can reach them.
 *
 * Where the page draws the changes in another `layout`, or a new size moves the one the
 * reader is at from the pinned bars, that one stays in view (STY-280 S1, S6): its start
 * goes to them at once, or a little above to show what has focus as well, with
 * focus and outline as they were.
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

  /** The change the reader is at, if any, as the page last drew it. */
  const drawnRef = useRef<Drawn>(null)
  const drawnForRef = useRef<string>(null)
  useLayoutEffect(() => {
    // Not again as a page hidden behind another shows once more, perhaps at a new size.
    const drawing = `${layout} ${String(place.id)}`
    if (drawnForRef.current === drawing) return
    drawnForRef.current = drawing
    // Nor as the bars' height changes, which a new size of window can bring: the
    // size it was last drawn in would be lost. `settle` measures against the bars.
    drawnRef.current = drawnAs(place.id, 0)
  }, [layout, place.id])
  const settlingRef = useRef<Settling | null>(null)
  const lookRef = useRef<Look>({ scrollY: 0, length: 0, goingDown: false })
  // Before the effects that move the page: they read what this one gives focus back to.
  const { inViewRef, contentProps } = useFocusAcrossLayouts(
    layout,
    top,
    (element) =>
      changes
        .map(changeTargetId)
        .find((id) => document.getElementById(id)?.contains(element)),
  )

  useEffect(() => {
    /** Keeps the change the reader is at through a new size; `false` once it is kept. */
    const settle = (): boolean => {
      const last = drawnRef.current
      const drawn = drawnAs(place.id, top)
      drawnRef.current = drawn
      if (
        last &&
        (last.width !== drawn.width || last.height !== drawn.height)
      ) {
        // The page moved, not the reader, and may yet be drawn in another layout.
        settlingRef.current = {
          framesLeft: SETTLING_FRAMES,
          shown: settlingRef.current?.shown ?? last.shown,
          focused: inViewRef.current,
          to: null,
        }
        return true
      }
      const settling = settlingRef.current
      if (!settling) return false
      const { framesLeft, shown, focused } = settling
      let { to } = settling
      const target =
        place.id === null ? null : document.getElementById(place.id)
      const strayed =
        to === null
          ? // The reader hasn't left it, or a glide to it won't get there now.
            heldRef.current !== null ||
            (shown && !drawn.shown) ||
            changeReadAt(changes, top, place.id) !== place.id
          : Math.abs(window.scrollY - to) > LEEWAY
      if (!target) focused?.scrollIntoView(NEAREST)
      else if (strayed) {
        stopScrollRef.current?.()
        const kept = keepInView(target, top, focused)
        heldRef.current = laidOutAt(target.id, top, kept)
        to = kept.to
      }
      settlingRef.current =
        framesLeft > 1 ? { ...settling, framesLeft: framesLeft - 1, to } : null
      return true
    }
    const follow = (queue: () => void) => {
      const { goingDown } = (lookRef.current = lookAfter(lookRef.current))
      if (settle()) {
        queue()
        return
      }
      const held = heldRef.current
      const target = held && document.getElementById(held.id)
      if (target) {
        const rest = restWithinReach(target, top)
        const distance = Math.abs(rest - window.scrollY)
        // A bar that wraps or a window made taller moves this, not the reader.
        const moved = Math.abs(rest - held.rest)
        // On its way the page may come nearer. Once there, either way is the reader's.
        const settled = held.arrived && held.top === top
        const further = distance - held.nearest
        if ((settled ? Math.abs(further) : further) <= moved + LEEWAY) {
          // Else a slow scroll would never add up to leaving.
          if (settled && moved <= LEEWAY) return
          heldRef.current = {
            ...held,
            top,
            rest,
            nearest: Math.min(held.nearest + moved, distance),
            arrived: settled || distance <= LEEWAY,
          }
          return
        }
      }
      heldRef.current = null
      const id = changeReadAt(changes, top, place.id, goingDown)
      setPlace((current) =>
        current.id === id ? current : { id, by: "reading" },
      )
    }
    // The page can be given another width without the window: by folding the navigation.
    const target = place.id === null ? null : document.getElementById(place.id)
    return followScroll(follow, target)
    // A new layout is followed from its first frame, as it settles.
  }, [changes, top, layout, place.id, inViewRef])

  const laidOutRef = useRef(layout)
  useLayoutEffect(() => {
    const relaid = laidOutRef.current !== layout
    laidOutRef.current = layout
    const held = heldRef.current
    // The page is at rest there, but its bars grew over the change's start, as they do when
    // **Copy link** says it has copied, or shrank away from it.
    const barsResized = held?.arrived && held.top !== top
    // A new layout's bars are measured after this, so their new height comes later.
    if (!relaid && !held?.relaid && !barsResized) return
    const target = place.id === null ? null : document.getElementById(place.id)
    const focused = inViewRef.current
    let to: number | null = null
    if (target) {
      stopScrollRef.current?.()
      const kept = keepInView(target, top, focused)
      heldRef.current = laidOutAt(target.id, top, kept)
      to = kept.to
    }
    settlingRef.current = {
      framesLeft: SETTLING_FRAMES,
      shown: true,
      focused,
      to,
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
    const rest = restWithinReach(target, top)
    const nearest = Math.abs(rest - window.scrollY)
    const arrived = nearest <= LEEWAY
    heldRef.current = { id, top, rest, nearest, arrived, relaid: false }
    settlingRef.current = null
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
      setPlace(({ id }) => ({
        id: changeReadAt(changes, top, id),
        by: "reading",
      }))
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

/** A change held where the page was put to keep it in view. */
function laidOutAt(
  id: string,
  top: number,
  { rest, to }: ReturnType<typeof keepInView>,
): Held {
  return { id, top, rest, nearest: to - rest, arrived: true, relaid: true }
}
