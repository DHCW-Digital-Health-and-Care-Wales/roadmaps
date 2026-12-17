import type { ReactNode } from "react"
import { onNavigate } from "../lib/router"
import linkClasses from "./links.module.css"

/**
 * A link back to a page within the site, led by a left chevron as in the DHCW
 * design system's back link. The chevron is that design's filled shape rather
 * than lucide's stroked ChevronLeft. It is decorative, so the link's name is
 * just its text.
 */
export function BackLink({
  href,
  className = "",
  children,
}: {
  href: string
  className?: string | undefined
  children: ReactNode
}) {
  return (
    <a
      href={href}
      onClick={onNavigate(href)}
      className={[linkClasses.link, linkClasses.back, className].join(" ")}
    >
      <svg viewBox="0 0 7 12" aria-hidden="true" focusable="false">
        <path d="M0 6c0-.3.1-.5.3-.7l5-5a1 1 0 0 1 1.4 1.4L2.4 6l4.3 4.3a1 1 0 0 1-1.4 1.4l-5-5A1 1 0 0 1 0 6Z" />
      </svg>
      {children}
    </a>
  )
}
