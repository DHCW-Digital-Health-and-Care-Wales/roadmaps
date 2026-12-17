import { useStrings } from "../i18n"
import type { OrgFilter } from "../lib/types"
import type { SECTIONS } from "../lib/content"
import {
  countInParentheses,
  placementHeadingId,
  type ShownItem,
} from "../lib/roadmap-helpers"
import { EmptyItems } from "./empty-items"
import { RoadmapCard } from "./roadmap-card"
import pageClasses from "./page.module.css"
import readingClasses from "./reading.module.css"

/**
 * One of the fixed sections around the horizons: "Recently delivered", "Other
 * work we have delivered this year" or "Not doing right now".
 */
export function RoadmapSection({
  section,
  items,
  total,
  filter,
}: {
  section: (typeof SECTIONS)[number]
  /** The items that match the organisation filter. */
  items: ShownItem[]
  /** The number of items before filtering. */
  total: number
  filter: OrgFilter
}) {
  const strings = useStrings()
  const headingId = placementHeadingId(section.id)

  return (
    <section aria-labelledby={headingId} className={pageClasses.section}>
      <div className={pageClasses.content}>
        <h2 id={headingId} className={pageClasses.sectionHeading}>
          {strings.sections[section.id].heading}{" "}
          <span className={readingClasses.sectionCount}>
            {countInParentheses({ shown: items.length, total }, strings)}
          </span>
        </h2>

        <p className={pageClasses.introduction}>
          {strings.sections[section.id].description}
        </p>

        {items.length > 0 ? (
          <div
            className={[
              readingClasses.cardGrid,
              readingClasses.sectionItems,
            ].join(" ")}
          >
            {items.map(({ item, index }) => (
              // The place in the unfiltered list, so a card keeps its element
              // as the filter changes.
              <RoadmapCard key={index} item={item} headingLevel={3} />
            ))}
          </div>
        ) : (
          <EmptyItems
            filter={filter}
            total={total}
            headingId={headingId}
            className={readingClasses.sectionItems}
          />
        )}
      </div>
    </section>
  )
}
