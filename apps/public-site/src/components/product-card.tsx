import { ArrowRight, Building2 } from "lucide-react"
import { useLanguage, useStrings } from "../i18n"
import { HORIZON_IDS, type Roadmap, type OrgFilter } from "../lib/types"
import {
  countItems,
  filterItems,
  formatDate,
  roadmapSummary,
} from "../lib/roadmap-helpers"
import { onNavigate, pathFor, withOrgFilter } from "../lib/router"
import { FamilyLabel } from "./family-label"
import { ContentText } from "./content-text"
import cardClasses from "./product-card.module.css"
import metadataClasses from "./roadmap-metadata.module.css"

/**
 * A landing page card linking to a roadmap. While filtered, it says how many
 * items are for the organisation and counts only those.
 */
export function ProductCard({
  roadmap,
  filter,
}: {
  roadmap: Roadmap
  filter: OrgFilter
}) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const href = withOrgFilter(pathFor(lang, roadmap.slug), filter)
  const { meta } = roadmap
  const summary = roadmapSummary(meta)
  const headingId = `product-${roadmap.slug}`

  return (
    <li data-filter-card="" data-card-focus="" className={cardClasses.card}>
      <div
        aria-hidden="true"
        className={cardClasses.band}
        style={{ backgroundColor: meta.colour }}
      />
      <div className={cardClasses.content}>
        <div className={metadataClasses.card}>
          {meta.statusLabel.en ? (
            <span>
              <ContentText value={meta.statusLabel} />
            </span>
          ) : null}
          {meta.lastUpdated ? (
            <span>
              {meta.statusLabel.en ? (
                <span aria-hidden="true" className={metadataClasses.separator}>
                  ·
                </span>
              ) : null}
              {strings.landing.updated({
                date: (
                  <time dateTime={meta.lastUpdated}>
                    {formatDate(meta.lastUpdated, strings)}
                  </time>
                ),
              })}
            </span>
          ) : null}
        </div>

        {meta.family.en ? (
          // The swatch matches the colour band, linking a family across categories.
          <FamilyLabel meta={meta} className={cardClasses.family} />
        ) : null}
        <h3 id={headingId}>
          <a data-filter-focus="" href={href} onClick={onNavigate(href)}>
            <ContentText value={meta.title} />
          </a>
        </h3>

        <p className={cardClasses.summary}>
          {summary ? <ContentText value={summary} /> : strings.roadmap.intro}
        </p>

        <div className={cardClasses.counts}>
          {filter.org ? (
            <p className={cardClasses.organisation}>
              <Building2 aria-hidden="true" />
              <span>
                <strong>
                  {strings.landing.countOf(countItems(roadmap, filter))}
                </strong>{" "}
                {strings.landing.itemsFor({
                  organisation: <ContentText value={filter.org.shortName} />,
                })}
              </span>
            </p>
          ) : null}
          <ul>
            {HORIZON_IDS.map((id, i) => (
              <li key={id}>
                <span className={cardClasses.total}>
                  {filterItems(roadmap.items[id], filter).length}
                </span>
                <span>{strings.horizons[id].label}</span>
                {i < HORIZON_IDS.length - 1 ? (
                  <span aria-hidden="true" className={cardClasses.separator}>
                    ·
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <p aria-hidden="true" className={cardClasses.viewRoadmap}>
          {strings.landing.viewRoadmap}
          <ArrowRight />
        </p>
      </div>
    </li>
  )
}
