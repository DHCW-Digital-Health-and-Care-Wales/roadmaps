import type { ReactNode } from "react"
import type { RoadmapMeta } from "../lib/types"
import { ContentText } from "./content-text"
import familyClasses from "./family-label.module.css"

/**
 * A roadmap's family name beside a swatch in the roadmap's colour, shared by
 * the landing page card and the roadmap page so the two always match.
 * `children` go straight after the name, inside the same text span.
 */
export function FamilyLabel({
  meta,
  as: Tag = "p",
  className = "",
  children,
}: {
  meta: Pick<RoadmapMeta, "family" | "colour">
  as?: "p" | "span"
  className?: string | undefined
  children?: ReactNode
}) {
  return (
    <Tag className={[familyClasses.label, className].join(" ")}>
      <span
        aria-hidden="true"
        className={familyClasses.swatch}
        style={{ backgroundColor: meta.colour }}
      />
      <span>
        <ContentText value={meta.family} />
        {children}
      </span>
    </Tag>
  )
}
