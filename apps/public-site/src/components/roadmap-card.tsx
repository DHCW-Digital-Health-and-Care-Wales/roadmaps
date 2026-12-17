import { ChevronRight, Layers, Tag } from "lucide-react"
import { useStrings } from "../i18n"
import { itemOrganisations } from "../lib/roadmap-helpers"
import type { RoadmapItem } from "../lib/types"
import { DetailList } from "./detail-list"
import { OrgPills } from "./org-pills"
import { RichText } from "./rich-text"
import { ContentText } from "./content-text"
import readingClasses from "./reading.module.css"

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
    <article
      data-filter-card=""
      className="flex flex-col rounded-card border border-border bg-surface p-card text-compact shadow-xs"
    >
      {item.phase ? (
        <p className="mb-2.5 flex items-center gap-1.5 text-meta font-semibold text-heading">
          <Layers
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
            strokeWidth={2.25}
          />
          <ContentText value={item.phase} />
        </p>
      ) : null}
      <Heading
        data-filter-focus=""
        tabIndex={-1}
        className="text-item font-bold text-heading"
      >
        <ContentText value={item.title} />
      </Heading>
      {item.description.en ? (
        <RichText
          value={item.description}
          className={readingClasses.cardDescription}
        />
      ) : null}
      {item.outcome ? (
        <div className="mt-4 rounded-card bg-surface-subtle p-3">
          <p className="text-meta font-semibold text-heading">
            {strings.roadmap.outcome}
          </p>
          <RichText
            value={item.outcome}
            className={readingClasses.cardOutcome}
          />
        </div>
      ) : null}

      {hasFooter ? (
        <div className="mt-auto space-y-3 pt-4">
          {item.details ? (
            // mb-0 overrides the margin space-y adds, so the 44px row sits
            // evenly against the rule below it.
            <details className="group mb-0 border-t border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-meta font-semibold text-action underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                <span>
                  {strings.roadmap.detailsFor({
                    title: <ContentText value={item.title} />,
                    hidden: (text) => <span className="sr-only">{text}</span>,
                  })}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
                  strokeWidth={2.5}
                />
              </summary>
              <DetailList
                details={item.details}
                className={readingClasses.cardDetails}
              />
            </details>
          ) : null}

          {tags.length ? (
            <p className="flex gap-1.5 border-t border-border pt-3 text-meta text-secondary">
              <Tag
                aria-hidden="true"
                className="mt-[3px] h-3.5 w-3.5 shrink-0 text-secondary"
                strokeWidth={2.25}
              />
              <span>
                <span className="sr-only">{strings.roadmap.tags} </span>
                {tags.map((tag, i) => (
                  // Each dot ends the topic before it, so a wrapped line never
                  // starts with one; screen readers hear a comma instead.
                  <span key={tag.en}>
                    <span className="inline-block max-w-full">
                      <ContentText value={tag} />
                      {i < tags.length - 1 ? (
                        <>
                          <span className="sr-only">,</span>
                          <span
                            aria-hidden="true"
                            className="ml-1 text-secondary"
                          >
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
