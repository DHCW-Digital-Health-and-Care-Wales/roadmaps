import { ChevronRight, Layers, Tag } from "lucide-react"
import { useStrings } from "../i18n"
import { itemOrganisations } from "../lib/roadmap-helpers"
import type { RoadmapItem } from "../lib/types"
import { DetailList } from "./detail-list"
import { OrgPills } from "./org-pills"
import { RichText } from "./rich-text"
import { ContentText } from "./content-text"
import readingClasses from "./reading.module.css"
import cardClasses from "./roadmap-card.module.css"
import hiddenClasses from "./visually-hidden.module.css"

/**
 * A single roadmap item. Shows the phase, title, description and outcome, then
 * a footer pinned to the bottom of the card (so footers line up across a grid
 * row) with the details, tags and the organisations it is for. Never shows a
 * date: the roadmap communicates priority and confidence, not committed dates.
 */
export function RoadmapCard({
  item,
  headingLevel = 4,
}: {
  item: RoadmapItem
  headingLevel?: 3 | 4
}) {
  const strings = useStrings()
  const Heading = headingLevel === 3 ? "h3" : "h4"
  const tags = item.tags ?? []
  // Each footer item has its own check below; keep this in step with them so a
  // card with none gets no empty footer.
  const hasFooter =
    item.details !== undefined ||
    tags.length > 0 ||
    item.organisations !== undefined

  return (
    <article data-filter-card="" className={cardClasses.card}>
      {item.phase ? (
        <p className={cardClasses.phase}>
          <Layers aria-hidden="true" strokeWidth={2.25} />
          <ContentText value={item.phase} />
        </p>
      ) : null}
      <Heading data-filter-focus="" tabIndex={-1} className={cardClasses.title}>
        <ContentText value={item.title} />
      </Heading>
      {item.description.en ? (
        <RichText
          value={item.description}
          className={readingClasses.cardDescription}
        />
      ) : null}
      {item.outcome ? (
        <div className={cardClasses.outcome}>
          <p className={cardClasses.outcomeLabel}>{strings.roadmap.outcome}</p>
          <RichText
            value={item.outcome}
            className={readingClasses.cardOutcome}
          />
        </div>
      ) : null}

      {hasFooter ? (
        <div className={cardClasses.footer}>
          {item.details ? (
            <details>
              <summary>
                <span>
                  {strings.roadmap.detailsFor({
                    title: <ContentText value={item.title} />,
                    hidden: (text) => (
                      <span className={hiddenClasses.visuallyHidden}>
                        {text}
                      </span>
                    ),
                  })}
                </span>
                <ChevronRight aria-hidden="true" strokeWidth={2.5} />
              </summary>
              <DetailList
                details={item.details}
                className={readingClasses.cardDetails}
              />
            </details>
          ) : null}

          {tags.length ? (
            <p className={cardClasses.tags}>
              <Tag aria-hidden="true" strokeWidth={2.25} />
              <span>
                <span className={hiddenClasses.visuallyHidden}>
                  {strings.roadmap.tags}{" "}
                </span>
                {tags.map((tag, i) => (
                  // Each dot ends the topic before it, so a wrapped line never
                  // starts with one; screen readers hear a comma instead.
                  <span key={tag.en}>
                    <span className={cardClasses.tag}>
                      <ContentText value={tag} />
                      {i < tags.length - 1 ? (
                        <>
                          <span className={hiddenClasses.visuallyHidden}>
                            ,
                          </span>
                          <span aria-hidden="true" className={cardClasses.dot}>
                            •
                          </span>
                        </>
                      ) : null}
                    </span>{" "}
                  </span>
                ))}
              </span>
            </p>
          ) : null}

          {item.organisations ? (
            <OrgPills
              organisations={itemOrganisations(item)}
              className={readingClasses.cardOrganisations}
            />
          ) : null}
        </div>
      ) : null}
    </article>
  )
}
