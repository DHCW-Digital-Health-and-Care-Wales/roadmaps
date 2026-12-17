import { useStrings } from "../i18n"
import type { OrgFilter } from "../lib/types"
import { countInParentheses, type ShownItem } from "../lib/roadmap-helpers"
import { EmptyItems } from "./empty-items"
import { RoadmapCard } from "./roadmap-card"
import readingClasses from "./reading.module.css"

interface HorizonPhaseProps {
  label: string
  /** The items that match the organisation filter. */
  items: ShownItem[]
  /** The number of items before filtering. */
  total: number
  filter: OrgFilter
  headingId: string
}

/**
 * One horizon (Now, Next or Later) rendered as a full-width phase in the
 * sequential roadmap journey. A dark heading bar names the phase in text with
 * an item count, then the items follow in a responsive grid. From the sm
 * breakpoint the bar and grid share a bordered box; below it the cards sit
 * outside the box so they keep the full screen width. The grid keeps cards a
 * comfortable reading width while the phases themselves always stack
 * top-to-bottom. The horizon is always labelled in text, never by colour or
 * position alone.
 */
export function HorizonPhase({
  label,
  items,
  total,
  filter,
  headingId,
}: HorizonPhaseProps) {
  const strings = useStrings()
  return (
    <section
      aria-labelledby={headingId}
      data-roadmap-anchor=""
      className="sm:overflow-hidden sm:rounded-card sm:border sm:border-border sm:bg-surface"
    >
      <h3
        id={headingId}
        className="rounded-card bg-primary px-4 py-3 text-item font-bold text-inverse sm:rounded-none"
      >
        <span>{label}</span>{" "}
        <span className="text-compact font-normal text-inverse">
          {countInParentheses({ shown: items.length, total }, strings)}
        </span>
      </h3>
      <div className="mt-4 sm:mt-0 sm:p-4">
        {items.length > 0 ? (
          <div className="card-grid">
            {items.map(({ item, index }) => (
              // The place in the unfiltered list, so a card keeps its element
              // as the filter changes.
              <RoadmapCard key={index} item={item} />
            ))}
          </div>
        ) : (
          <EmptyItems
            filter={filter}
            total={total}
            headingId={headingId}
            className={readingClasses.emptyPhase}
          />
        )}
      </div>
    </section>
  )
}
