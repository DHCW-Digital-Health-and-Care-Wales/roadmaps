import type { ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import { onNavigate } from "../lib/router"
import infoClasses from "./information.module.css"
import linkClasses from "./links.module.css"

/**
 * A link onward to another page in the site, ending with a right arrow.
 * `clientSide` opens it without a reload; turn it off where the page should
 * load in full.
 */
export function ArrowLink({
  href,
  clientSide = true,
  children,
}: {
  href: string
  clientSide?: boolean
  children: ReactNode
}) {
  return (
    <a
      href={href}
      onClick={clientSide ? onNavigate(href) : undefined}
      className={[linkClasses.link, infoClasses.arrowLink].join(" ")}
    >
      {children}
      <ArrowRight aria-hidden="true" />
    </a>
  )
}
