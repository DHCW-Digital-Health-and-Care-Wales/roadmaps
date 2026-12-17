import { useStrings } from "../i18n"
import type { RoadmapMeta } from "../lib/types"
import { ContentText } from "./content-text"
import pageClasses from "./page.module.css"
import readingClasses from "./reading.module.css"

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
      className={pageClasses.section}
    >
      <div className={pageClasses.content}>
        <h2
          id="service-description-heading"
          className={pageClasses.sectionHeading}
        >
          {strings.roadmap.value}
        </h2>
        <p
          className={[pageClasses.introduction, readingClasses.statement].join(
            " ",
          )}
        >
          <ContentText value={meta.serviceDescription} />
        </p>
      </div>
    </section>
  )
}
