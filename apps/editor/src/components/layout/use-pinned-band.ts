import { type RefObject, useRef } from "react"

import { useMeasuredHeight, useScrolledPast } from "./pinning"

/**
 * One of the bands a page pins one under another, each as the page scrolls it to its
 * place, where `usePinnedHeader` pins one block. A band is as tall pinned as in the page,
 * so what they take together is known from the start: the page gives it to one
 * `usePinnedInset`.
 */
export interface PinnedBand {
  /** For what keeps the band's place in the page. */
  readonly placeRef: RefObject<HTMLDivElement | null>
  /** For the band itself, inside its place. */
  readonly bandRef: RefObject<HTMLDivElement | null>
  /** How far down the window it pins, in pixels. */
  readonly top: number
  /** Whether it pins once the page scrolls it there, in a window of this size. */
  readonly pins: boolean
  readonly stuck: boolean
  /** Whether it has left its place, for the page to draw what it holds elsewhere. */
  readonly away: boolean
  /** The band's height as last drawn, once measured. */
  readonly height: number | undefined
  /** What its place keeps while the band is out of it, so that nothing below moves. */
  readonly flowHeight: number | undefined
}

/**
 * Follows a band to `top` pixels down the window, under the bands before it, while the
 * window is tall enough for `pinning`. From there it pins, where it `pins`, or is away,
 * where it `leaves`, so that no part of it is ever under the bands before it.
 */
export function usePinnedBand(
  top: number,
  {
    pinning,
    pins,
    leaves = false,
  }: { pinning: boolean; pins: boolean; leaves?: boolean },
): PinnedBand {
  const placeRef = useRef<HTMLDivElement>(null)
  const bandRef = useRef<HTMLDivElement>(null)
  const pinsHere = pinning && pins
  const flowHeight = useMeasuredHeight(placeRef, pinning)
  // Followed whether or not it pins or leaves, to know as soon as it does.
  const there = useScrolledPast(placeRef, pinning, top + (flowHeight ?? 0))
  const stuck = there && pinsHere
  const away = there && leaves
  const height = useMeasuredHeight(bandRef, pinning && !away)
  return {
    placeRef,
    bandRef,
    top,
    pins: pinsHere,
    stuck,
    away,
    height,
    flowHeight,
  }
}
