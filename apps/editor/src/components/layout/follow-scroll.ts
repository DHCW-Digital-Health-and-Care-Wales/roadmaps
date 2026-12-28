/**
 * Calls `follow` on the next frame, and again a frame after the page scrolls or the
 * window changes size, until the returned `stop` is called.
 */
export function followScroll(follow: () => void): () => void {
  let frame = 0
  const queue = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(follow)
  }
  queue()
  window.addEventListener("scroll", queue, { passive: true })
  window.addEventListener("resize", queue)
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener("scroll", queue)
    window.removeEventListener("resize", queue)
  }
}
