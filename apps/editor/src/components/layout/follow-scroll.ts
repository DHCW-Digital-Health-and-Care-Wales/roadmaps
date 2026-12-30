/**
 * Follows the page on the next frame and after a scroll, window resize or resize of
 * `target`. While layout settles, `follow` can ask for another frame. All requests
 * share one pending frame so stopping also cancels any follow-up.
 */
export function followScroll(
  follow: (queue: () => void) => void,
  target?: Element | null,
): () => void {
  let frame = 0
  const queue = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      follow(queue)
    })
  }
  const observer =
    target && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(queue)
      : null
  if (target) observer?.observe(target)
  queue()
  window.addEventListener("scroll", queue, { passive: true })
  window.addEventListener("resize", queue)
  return () => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
    window.removeEventListener("scroll", queue)
    window.removeEventListener("resize", queue)
  }
}
