import { useLayoutEffect, useState, type RefObject } from "react"

/**
 * What `measure` reads of the element as it is drawn at its width now, as a primitive
 * so an unchanged answer draws nothing again: measured as the layout is made, so
 * nothing moves after it is first drawn; again when `content` changes and when the
 * element's size does; and once the fonts are ready, since a font can change what is
 * inside the element without changing the element's own box. `unmeasured` until it can
 * be measured, and where the browser cannot watch sizes, a single read. `measure` is a
 * module function: a new one each render would measure again each render.
 */
export function useMeasure<Measured extends string | number | boolean>(
  elementRef: RefObject<HTMLElement | null>,
  content: string,
  measure: (element: HTMLElement) => Measured,
  unmeasured: Measured,
): Measured {
  const [measured, setMeasured] = useState(unmeasured)
  useLayoutEffect(() => {
    const current = elementRef.current
    if (!current) return
    let ended = false
    const read = () => {
      if (!ended) setMeasured(measure(current))
    }
    read()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(read)
    observer.observe(current)
    void document.fonts.ready.then(read)
    return () => {
      ended = true
      observer.disconnect()
    }
  }, [elementRef, content, measure])
  return measured
}

/**
 * Whether `element` is at least `rem` wide, in the browser's own type size. The room a
 * scrollbar takes counts, or a page near the limit that scrolls in one layout alone would
 * switch back and forth.
 */
export function hasRoomFor(element: HTMLElement, rem: number): boolean {
  const { documentElement } = document
  const scrollbar = Math.max(0, window.innerWidth - documentElement.clientWidth)
  const px = Number.parseFloat(getComputedStyle(documentElement).fontSize)
  return element.clientWidth + scrollbar >= rem * (px || 16)
}
