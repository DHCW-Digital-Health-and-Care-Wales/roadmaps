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
 * window is tall enough for `pinning`: it pins there where it `pins`, and is away once
 * wholly above there where it `leaves`.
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
  // Followed whether or not it leaves, to know as soon as it does.
  const away = useScrolledPast(placeRef, pinning, top) && leaves
  const height = useMeasuredHeight(bandRef, pinning && !away)
  const pinsHere = pinning && pins
  const stuck = useScrolledPast(placeRef, pinsHere, top + (height ?? 0))
  const flowHeight = useMeasuredHeight(bandRef, pinning && !away && !stuck)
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
