import { ChevronDown } from "lucide-react"
import { useStrings } from "../i18n"
import { HORIZON_IDS, type Roadmap, type OrgFilter } from "../lib/types"
import { filterItems, placementHeadingId } from "../lib/roadmap-helpers"
import { HorizonPhase } from "./horizon-phase"
import pageClasses from "./page.module.css"
import horizonClasses from "./roadmap-horizons.module.css"

/**
 * The roadmap itself: a heading, followed by the three horizons stacked as a
 * single top-to-bottom journey (Now, then Next, then Later). This stacked
 * chronological layout is the canonical roadmap presentation pattern. Horizons
 * are never rendered as side-by-side columns. A decorative connector between
 * phases signals progression without relying on colour to carry meaning.
 */
export function RoadmapHorizons({
  roadmap,
  filter,
}: {
  roadmap: Roadmap
  filter: OrgFilter
}) {
  const strings = useStrings()
  const headingId = "roadmap-heading"
  const lastIndex = HORIZON_IDS.length - 1

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={pageClasses.sectionHeading}>
        {strings.roadmap.heading}
      </h2>

      <p className={pageClasses.introduction}>{strings.roadmap.description}</p>

      <ol className={horizonClasses.phases}>
        {HORIZON_IDS.map((id, index) => (
          <li key={id}>
            <HorizonPhase
              label={strings.horizons[id].label}
              items={filterItems(roadmap.items[id], filter)}
              total={roadmap.items[id].length}
              filter={filter}
              headingId={placementHeadingId(id)}
            />
            {index < lastIndex ? (
              <div aria-hidden="true" className={horizonClasses.connector}>
                <ChevronDown strokeWidth={2.5} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}
