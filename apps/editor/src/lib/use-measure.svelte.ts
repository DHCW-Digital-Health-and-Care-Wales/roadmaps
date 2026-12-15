import type { Attachment } from "svelte/attachments"

/** Reactive measurement state paired with its Svelte 5 element attachment. */
export interface MeasuredValue<Measured extends string | number | boolean> {
  readonly current: Measured
  readonly attach: Attachment<HTMLElement>
}

/**
 * What `measure` reads of the attached element as it is drawn at its width now, as a
 * primitive so an unchanged answer draws nothing again: measured right after DOM updates,
 * so nothing moves after it is first drawn; again when `getContent()` changes and when the
 * element's size does; and once the fonts are ready, since a font can change what is
 * inside the element without changing the element's own box. `unmeasured` until it can
 * be measured, and where the browser cannot watch sizes, a single read. `measure` is a
 * module function.
 */
export function createMeasure<Measured extends string | number | boolean>(
  getContent: () => string,
  measure: (element: HTMLElement) => Measured,
  unmeasured: Measured,
): MeasuredValue<Measured> {
  let measured = $state<Measured>(unmeasured)

  const attach: Attachment<HTMLElement> = (element) => {
    // Track content changes so the element is re-measured whenever its content changes.
    void getContent()

    let ended = false
    const read = () => {
      if (!ended) measured = measure(element)
    }

    read()
    if (typeof ResizeObserver === "undefined") return

    const observer = new ResizeObserver(read)
    observer.observe(element)
    if (typeof document !== "undefined" && "fonts" in document) {
      void document.fonts.ready.then(read)
    }

    return () => {
      ended = true
      observer.disconnect()
    }
  }

  return {
    get current() {
      return measured
    },
    attach,
  }
}
