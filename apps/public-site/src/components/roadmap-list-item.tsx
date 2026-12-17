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
import rowClasses from "./roadmap-list-item.module.css"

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
    <span className={rowClasses.title}>
      <ContentText value={item.title} />
    </span>
  )

  return (
    <li data-filter-card="" className={rowClasses.row}>
      <h3 data-filter-focus="" tabIndex={-1}>
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className={rowClasses.toggle}
          >
            <span>{title}</span>
            <ChevronDown aria-hidden="true" strokeWidth={2.5} />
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
        <div id={panelId} hidden={!open} className={rowClasses.panel}>
          {item.outcome ? (
            <div>
              <p>{strings.roadmap.outcome}</p>
              <RichText
                value={item.outcome}
                className={readingClasses.rowDetail}
              />
            </div>
          ) : null}
          {item.details ? (
            <div>
              <p>{strings.roadmap.details}</p>
              <DetailList
                details={item.details}
                className={readingClasses.rowDetail}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {item.phase || item.tags ? (
        <p className={rowClasses.tags}>
          {item.phase ? (
            <span className={rowClasses.phase}>
              <ContentText value={item.phase} />
            </span>
          ) : null}
          {item.tags?.map((tag) => (
            <span key={tag.en} className={rowClasses.tag}>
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
