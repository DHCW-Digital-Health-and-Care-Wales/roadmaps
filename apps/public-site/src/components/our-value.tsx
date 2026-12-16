import { useStrings } from "../i18n"
import type { RoadmapMeta } from "../lib/types"
import { ContentText } from "./content-text"

/**
 * "Our value" section, placed directly beneath the intro (which holds "Our
 * vision"). Copy comes from the product's "Service description" column on the
 * Google Sheet's roadmap list; the section is hidden when it is empty.
 */
export function OurValue({ meta }: { meta: RoadmapMeta }) {
  const strings = useStrings()
  if (!meta.serviceDescription.en) return null

  return (
    <section
      id="service-description"
      aria-labelledby="service-description-heading"
      className="page-section"
    >
      <div className="mx-auto max-w-content">
        <h2
          id="service-description-heading"
          className="text-section font-bold text-heading"
        >
          {strings.roadmap.value}
        </h2>
        <p className="mt-rhythm max-w-3xl whitespace-pre-line text-foreground">
          <ContentText value={meta.serviceDescription} />
        </p>
      </div>
    </section>
  )
}
