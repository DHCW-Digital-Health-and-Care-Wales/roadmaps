import { useId } from "react"
import { ChevronDown } from "lucide-react"
import { useStrings } from "../i18n"
import type { RoadmapItem } from "../lib/types"
import { isExpandable, itemOrganisations } from "../lib/roadmap-helpers"
import { DetailList } from "./detail-list"
import { OrgPills } from "./org-pills"
import { RichText } from "./rich-text"
import { ContentText } from "./content-text"
import readingClasses from "./reading.module.css"

/**
 * One row in the list view. The title opens the outcome and details when the
 * item has either; otherwise it is a plain heading. Organisation pills filter
 * the page.
 */
export function RoadmapListItem({
  item,
  open,
  onToggle,
}: {
  item: RoadmapItem
  open: boolean
  onToggle: () => void
}) {
  const strings = useStrings()
  const panelId = useId()
  const expandable = isExpandable(item)
  const title = (
    <span className="text-item font-bold">
      <ContentText value={item.title} />
    </span>
  )

  return (
    <li
      data-filter-card=""
      className="border-b border-border py-card text-compact"
    >
      <h3 data-filter-focus="" tabIndex={-1} className="text-heading">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="group flex w-full items-start justify-between gap-4 text-left text-action"
          >
            <span className="underline-offset-4 group-hover:underline">
              {title}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`mt-1 h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
              strokeWidth={2.5}
            />
          </button>
        ) : (
          title
        )}
      </h3>

      {item.description.en ? (
        <RichText
          value={item.description}
          className={readingClasses.rowDescription}
        />
      ) : null}

      {expandable ? (
        <div
          id={panelId}
          hidden={!open}
          className="mt-3 space-y-3 text-foreground"
        >
          {item.outcome ? (
            <div>
              <p className="font-bold">{strings.roadmap.outcome}</p>
              <RichText
                value={item.outcome}
                className={readingClasses.rowDetail}
              />
            </div>
          ) : null}
          {item.details ? (
            <div>
              <p className="font-bold">{strings.roadmap.details}</p>
              <DetailList
                details={item.details}
                className={readingClasses.rowDetail}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {item.phase || item.tags ? (
        <p className="mt-2 flex flex-wrap gap-1.5 text-meta">
          {item.phase ? (
            <span className="rounded-sm bg-tag-blue px-2 py-0.5 font-bold text-tag-blue-text">
              <ContentText value={item.phase} />
            </span>
          ) : null}
          {item.tags?.map((tag) => (
            <span
              key={tag.en}
              className="rounded-sm bg-tag px-2 py-0.5 font-medium text-tag-text"
            >
              <ContentText value={tag} />
            </span>
          ))}
        </p>
      ) : null}

      {item.organisations ? (
        <OrgPills
          organisations={itemOrganisations(item)}
          className={readingClasses.rowOrganisations}
        />
      ) : null}
    </li>
  )
}
