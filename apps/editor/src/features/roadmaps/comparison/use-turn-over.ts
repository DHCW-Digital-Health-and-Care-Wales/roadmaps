import { type MouseEvent, useEffect, useRef } from "react"
import { flushSync } from "react-dom"

import { REDUCED_MOTION } from "@/lib/use-media-query"

/** To its edge, and from there flat again, in milliseconds. */
const TO_EDGE = { duration: 140, easing: "ease-in", fill: "forwards" } as const
const FROM_EDGE = { duration: 180, easing: "ease-out" } as const

/**
 * How long a click waits for a second one, in milliseconds, as systems do by default: a
 * double click selects a word. A tap doesn't wait, as no second one selects anything.
 */
const SECOND_CLICK = 500

const at = (degrees: number) => ({
  transform: `perspective(60rem) rotateY(${String(degrees)}deg)`,
})

/**
 * Turns a card over about its middle: to its edge, where `swap` draws its other side, then
 * flat again, or at once where the system asks for reduced motion (STY-290 S4, S5).
 * `turnedAway` is which way it goes.
 */
export function useTurnOver(turnedAway: boolean, swap: () => void) {
  const cardRef = useRef<HTMLDivElement>(null)
  /** The card on its way to its edge, with its first side still drawn. */
  const leavingRef = useRef<Animation | null>(null)
  const secondClickRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(secondClickRef.current)
    },
    [],
  )

  const turn = () => {
    const card = cardRef.current
    if (leavingRef.current) {
      // Turned again before its other side showed, so it stays on this one.
      leavingRef.current.cancel()
      leavingRef.current = null
      return
    }
    if (!card || window.matchMedia(REDUCED_MOTION).matches) {
      swap()
      return
    }
    const edge = turnedAway ? -90 : 90
    const leaving = card.animate([at(0), at(edge)], TO_EDGE)
    leavingRef.current = leaving
    leaving.onfinish = () => {
      leavingRef.current = null
      // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- The card is flat again next, and must be drawn with its other side by then.
      flushSync(swap)
      card.animate([at(-edge), at(0)], FROM_EDGE)
      leaving.cancel()
    }
  }

  return {
    cardRef,
    turn,
    /** Turns the card for a press anywhere on it that isn't on a control or selecting. */
    onCardClick: ({ target, detail, nativeEvent }: MouseEvent) => {
      clearTimeout(secondClickRef.current)
      if (target instanceof Element && target.closest("button, a")) return
      if (isSelecting()) return
      if (
        nativeEvent instanceof PointerEvent &&
        nativeEvent.pointerType === "touch"
      ) {
        turn()
      } else if (detail < 2) {
        secondClickRef.current = setTimeout(() => {
          if (!isSelecting()) turn()
        }, SECOND_CLICK)
      }
    },
  }
}

function isSelecting(): boolean {
  return document.getSelection()?.isCollapsed === false
}
