import { useStrings } from "../i18n"
import { useEffect, useState, type MouseEvent } from "react"
import { ChevronUp } from "lucide-react"
import frameClasses from "./frame.module.css"

/**
 * Back-to-top button (from the Figma design). Appears after scrolling and
 * scrolls back to the top of the page. Honours reduced-motion via
 * the global stylesheet. On short screens (such as 400% zoom) it shrinks to
 * just the icon, keeping its text for screen readers.
 */
export function BackToTop() {
  // Starts hidden so the prerendered HTML matches; shows on the first scroll.
  const [visible, setVisible] = useState(false)
  const strings = useStrings()

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 300)
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
    }
  }, [])

  // iOS Safari doesn't reliably scroll to the empty, zero-size #top anchor (and
  // does nothing if the hash is already #top), so scroll explicitly. The href
  // stays as the fallback without JavaScript.
  const scrollToTop = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    // Preventing the default also skips the browser's focus-start update, so do it.
    document.getElementById("top")?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, left: 0 })
  }

  if (!visible) {
    return null
  }

  return (
    <a href="#top" onClick={scrollToTop} className={frameClasses.backToTop}>
      <ChevronUp aria-hidden="true" />
      <span>{strings.site.backToTop}</span>
    </a>
  )
}
