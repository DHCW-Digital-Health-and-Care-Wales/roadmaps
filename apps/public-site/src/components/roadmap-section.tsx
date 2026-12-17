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
    <section aria-labelledby={headingId} className="page-section">
      <div className="mx-auto max-w-content">
        <h2 id={headingId} className="text-section font-bold text-heading">
          {strings.sections[section.id].heading}{" "}
          <span className="text-item font-normal text-secondary">
            {countInParentheses({ shown: items.length, total }, strings)}
          </span>
        </h2>

        <p className="mt-rhythm max-w-3xl text-foreground">
          {strings.sections[section.id].description}
        </p>

        {items.length > 0 ? (
          <div className="card-grid mt-6">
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
            className={readingClasses.emptySection}
          />
        )}
      </div>
    </section>
  )
}
