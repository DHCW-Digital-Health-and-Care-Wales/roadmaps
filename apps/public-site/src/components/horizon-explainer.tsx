import { useStrings } from "../i18n"
import type { View } from "../lib/router"
import { placementHeadingId } from "../lib/roadmap-helpers"
import { HORIZON_IDS } from "../lib/types"
import linkClasses from "./links.module.css"
import pageClasses from "./page.module.css"
import readingClasses from "./reading.module.css"
import explainerClasses from "./horizon-explainer.module.css"

/**
 * Plain-English explainer of what Now, Next and Later mean, plus a note that
 * the work has no dates and its order isn't a priority list. The cards view
 * shows the horizons as a quiet three-column strip with the note below; the
 * list view puts the note first and the horizons in a plain list. Each
 * horizon name links to its section further down the page.
 */
export function HorizonExplainer({ view }: { view: View }) {
  const headingId = "horizons-explainer-heading"
  const strings = useStrings()
  const note = (
    <p className={[pageClasses.introduction, explainerClasses.note].join(" ")}>
      {strings.roadmap.horizonNote}
    </p>
  )
  const definitions = (
    <dl
      className={
        view === "list" ? explainerClasses.list : explainerClasses.strip
      }
    >
      {HORIZON_IDS.map((id) => (
        <div key={id}>
          <dt>
            <a
              href={`#${placementHeadingId(id)}`}
              className={linkClasses.action}
            >
              {strings.horizons[id].label}
            </a>
          </dt>
          <dd>{strings.horizons[id].definition}</dd>
        </div>
      ))}
    </dl>
  )

  return (
    <section aria-labelledby={headingId} className={pageClasses.section}>
      <div className={pageClasses.content}>
        <h2 id={headingId} className={pageClasses.sectionHeading}>
          {strings.roadmap.horizonsHeading}
        </h2>

        {view === "list" ? (
          <div className={readingClasses.listColumn}>
            {note}
            {definitions}
          </div>
        ) : (
          <>
            {definitions}
            {note}
          </>
        )}
      </div>
    </section>
  )
}
