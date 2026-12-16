import { useStrings } from "../i18n"
import type { View } from "../lib/router"
import { placementHeadingId } from "../lib/roadmap-helpers"
import { HORIZON_IDS } from "../lib/types"

const horizonLinkClasses =
  "text-action underline underline-offset-4 hover:decoration-2"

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
  const note = strings.roadmap.horizonNote

  return (
    <section aria-labelledby={headingId} className="page-section">
      <div className="mx-auto max-w-content">
        <h2 id={headingId} className="text-section font-bold text-heading">
          {strings.roadmap.horizonsHeading}
        </h2>

        {view === "list" ? (
          <div className="max-w-3xl">
            <p className="mt-rhythm text-secondary">{note}</p>
            <dl className="mt-6 divide-y divide-border border-y border-border">
              {HORIZON_IDS.map((id) => (
                <div key={id} className="py-3">
                  <dt className="text-item font-bold">
                    <a
                      href={`#${placementHeadingId(id)}`}
                      className={horizonLinkClasses}
                    >
                      {strings.horizons[id].label}
                    </a>
                  </dt>
                  <dd className="mt-1 text-foreground">
                    {strings.horizons[id].definition}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <>
            <dl className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-3">
              {HORIZON_IDS.map((id) => (
                <div key={id}>
                  <dt className="font-bold">
                    <a
                      href={`#${placementHeadingId(id)}`}
                      className={horizonLinkClasses}
                    >
                      {strings.horizons[id].label}
                    </a>
                  </dt>
                  <dd className="mt-1 text-secondary">
                    {strings.horizons[id].definition}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="mt-rhythm max-w-3xl text-secondary">{note}</p>
          </>
        )}
      </div>
    </section>
  )
}
