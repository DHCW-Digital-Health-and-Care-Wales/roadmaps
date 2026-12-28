import { REDUCED_MOTION } from "@/lib/use-media-query"

/** How long a scroll follows the pinned bars as they settle. */
const SETTLING_MS = 1000

/**
 * Scrolls the page until `element` is in the room between the pinned header and foot
 * bar, which `scroll-padding` keeps clear: gliding, or in one jump where the system asks
 * for reduced motion (STY-071 S4, D8). `block` is where in that room, as
 * `scrollIntoView` takes it. The bars may still be settling: a menu or dialog closing
 * lets go of the page's scroll a moment later, and a foot bar just brought, or a header
 * sticking as the page glides, sets its height on the document (`usePinnedInset`) a few
 * frames on. So the page is scrolled two frames on, and again as the document's style
 * changes, for a second, unless the reader scrolls or the returned `stop` is called
 * first: once there is no more reason to show `element`, a bar going must not scroll the
 * page back to it, away from where focus went (an "Undo order" just after a move).
 */
export function scrollBetweenBars(
  element: Element,
  block: "nearest" | "start",
): () => void {
  const reduced = window.matchMedia(REDUCED_MOTION).matches
  const scroll = () => {
    element.scrollIntoView({
      block,
      behavior: reduced ? "instant" : "smooth",
    })
  }
  const settling = new MutationObserver(scroll)
  settling.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style"],
  })
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(scroll)
  })
  const stop = () => {
    settling.disconnect()
    window.removeEventListener("wheel", stop)
    window.removeEventListener("touchmove", stop)
    cancelAnimationFrame(frame)
    clearTimeout(settled)
  }
  const settled = setTimeout(stop, SETTLING_MS)
  window.addEventListener("wheel", stop, { passive: true })
  window.addEventListener("touchmove", stop, { passive: true })
  return stop
}
