import { Link } from "@tanstack/react-router"
import type { TFunction } from "i18next"
import { ChevronRightIcon, UserCheckIcon } from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import { localise } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { formatCalendarDate, useLanguage } from "@/i18n"
import { formatNameList } from "@/i18n/format-name-list"

import { ChangedTag } from "../editing/edit-controls"
import { countChanges } from "../editing/pending-changes"
import { useRoadmapChanges } from "../editing/pending-changes-context"
import { publishAction } from "../editing/pending-changes-store"
import { useContent } from "../hooks/use-content"
import type { CardLeads } from "../hooks/use-roadmaps-with-leads"
import { ContentText } from "./content-text"
import { ListMismatchBadges } from "./list-mismatch-badges"
import { NotPublishedBadge } from "./not-published-badge"
import { RoadmapSwatch } from "./roadmap-swatch"
import { useWorkspaceLinks } from "../navigation/workspace-links"

/** The most leads a card names; the rest are counted (STY-170 D17). */
const CARD_NAMED_LEADS = { max: 2 }

export interface RoadmapCardProps {
  roadmap: Roadmap
  /**
   * Tags the roadmap "Assigned to you" when the reader may edit it: on the roadmap list
   * to a Product Lead, among every roadmap (STY-196 S1).
   */
  tagsAssigned?: boolean | undefined
  /**
   * Names the roadmap's product family before its category: where the list is not
   * grouped under the families' headings, as the roadmaps assigned to the reader are
   * (STY-170 D10).
   */
  showsFamily?: boolean | undefined
  /**
   * The roadmap's assigned leads, named in place of its public product lead where the
   * data source assigns leads (API mode, STY-170 S2, D8); left out, the public product
   * lead.
   */
  leads?: CardLeads | undefined
}

/**
 * A roadmap as DHCW's clickable card: square, bordered, with a grey bar under it, an
 * underlined link-blue title and a chevron. The whole card is one link to its detail page.
 * The link is named by the title alone; what else the card shows is its description for
 * screen readers.
 * Only what the roadmap has is shown, no empty labels, a badge while it is out of step
 * with the family or category list (STY-027 S4, S8), and a marker while it has pending
 * changes (STY-025 S7). Long titles wrap to two lines and the summary to three;
 * the link's tooltip keeps the full title. On request, it names its family and tags a
 * roadmap the reader may edit (`tagsAssigned`, `showsFamily`). Where leads are assigned,
 * its footer names them, two at most, the reader marked, in place of the public product
 * lead: a skeleton while they load, which describes nothing, and no line once they
 * can't be read (STY-170 D17, D18).
 */
export function RoadmapCard({
  roadmap,
  tagsAssigned = false,
  showsFamily = false,
  leads,
}: RoadmapCardProps) {
  const { t } = useTranslation()
  const links = useWorkspaceLinks()
  const language = useLanguage()
  const content = useContent()
  const id = useId()
  const changed = countChanges(useRoadmapChanges(roadmap.id)) > 0

  const title = localise(roadmap.title, language)
  const family = showsFamily && roadmap.family ? content(roadmap.family) : null
  const assigned = tagsAssigned && roadmap.canEdit
  const category = roadmap.category && content(roadmap.category)
  const status = roadmap.statusLabel && content(roadmap.statusLabel)
  const summary =
    roadmap.serviceDescription && content(roadmap.serviceDescription)
  // Where leads are assigned, they stand in for the public product lead (STY-170 D8).
  const productLead = leads === undefined ? roadmap.productLead : null
  const leadNames =
    leads?.kind === "read" ? namesOf(leads.leads, leads.personId, t) : null
  const updated =
    roadmap.lastUpdated === null
      ? null
      : (formatCalendarDate(roadmap.lastUpdated, t) ?? null)
  // Which parts the roadmap has. Each is its own description, so a screen reader pauses
  // between them; the keys are the suffixes of the ids the JSX gives the parts.
  const has = {
    family: family !== null,
    category: category !== null,
    status: status !== null,
    outOfStep: roadmap.outOfStep,
    familyNotListed: roadmap.familyNotListed,
    notPublished: !roadmap.published,
    assigned,
    changes: changed,
    summary: summary !== null,
    productLead: productLead !== null,
    leads: leadNames !== null,
    updated: updated !== null,
  }
  const hasHeader =
    has.family ||
    has.category ||
    has.status ||
    has.outOfStep ||
    has.familyNotListed ||
    has.notPublished ||
    has.assigned ||
    has.changes
  const hasFooter =
    has.productLead || has.leads || leads?.kind === "loading" || has.updated
  const describedBy = Object.entries(has)
    .filter(([, present]) => present)
    .map(([part]) => `${id}-${part}`)

  return (
    <div className="group relative flex h-full min-h-18 items-stretch gap-3.5 border bg-card p-4 text-card-foreground shadow-card-bar hover:border-input has-focus-visible:focus-ring">
      <RoadmapSwatch colour={roadmap.colour} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {/* The link is the title alone, stretched over the whole card, so its name is the
            visible label (WCAG 2.5.3) and the rest of the card is its description. */}
        <Link
          {...links.roadmap(roadmap.id)}
          title={title}
          aria-describedby={
            describedBy.length > 0 ? describedBy.join(" ") : undefined
          }
          className="line-clamp-2 text-heading-xs wrap-anywhere text-link underline outline-none after:absolute after:inset-0 hover:text-link-hover hover:no-underline"
        >
          <ContentText value={roadmap.title} />
        </Link>
        {/* Read as the link's description, not a second time as content. */}
        <div aria-hidden="true" className="flex flex-1 flex-col gap-2">
          {hasHeader && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-xs text-muted-foreground">
              {family !== null && (
                <>
                  {/* A line of its own on a phone, where the category's dot goes;
                      a long word breaks rather than scroll the page sideways. */}
                  <span
                    id={`${id}-family`}
                    lang={family.lang}
                    className="font-bold wrap-anywhere text-foreground max-sm:basis-full"
                  >
                    {family.text}
                  </span>
                  {category !== null && (
                    <span className="max-sm:hidden">·</span>
                  )}
                </>
              )}
              {category !== null && (
                <span id={`${id}-category`} lang={category.lang}>
                  {category.text}
                </span>
              )}
              {status !== null && (
                <Badge id={`${id}-status`} lang={status.lang} variant="neutral">
                  {status.text}
                </Badge>
              )}
              <ListMismatchBadges roadmap={roadmap} id={id} />
              {!roadmap.published && (
                <NotPublishedBadge id={`${id}-notPublished`} />
              )}
              {assigned && (
                <Badge id={`${id}-assigned`} variant="success">
                  <UserCheckIcon data-icon="inline-start" aria-hidden="true" />
                  {t("roadmaps.assignedToYou")}
                </Badge>
              )}
              {changed && (
                <ChangedTag
                  id={`${id}-changes`}
                  label={t(`roadmaps.publish.marker.${publishAction(roadmap)}`)}
                />
              )}
            </div>
          )}
          {summary !== null && (
            <p
              id={`${id}-summary`}
              lang={summary.lang}
              className="line-clamp-3 text-body-xs text-pretty text-muted-foreground"
            >
              {summary.text}
            </p>
          )}
          {hasFooter && (
            <div className="mt-auto flex flex-col gap-0.5 pt-1 text-body-xs text-muted-foreground">
              {productLead !== null && (
                <span id={`${id}-productLead`} className="wrap-anywhere">
                  {t("roadmaps.facts.productLead", { name: productLead })}
                </span>
              )}
              {leadNames !== null && (
                <span id={`${id}-leads`} className="wrap-anywhere">
                  {t("roadmaps.facts.assignedLeads", { names: leadNames })}
                </span>
              )}
              {leads?.kind === "loading" && (
                <Skeleton
                  aria-hidden="true"
                  className="my-0.5 h-4 w-48 max-w-full"
                />
              )}
              {updated !== null && (
                <span id={`${id}-updated`}>
                  {t("roadmaps.facts.updated", { date: updated })}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      {/* DHCW's chevron: a link-blue circle, which turns with the title on hover. */}
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-link text-background group-hover:bg-link-hover"
      >
        <ChevronRightIcon className="size-4" />
      </span>
    </div>
  )
}

/** The leads as a card names them: two at most, the reader marked, or none. */
function namesOf(
  leads: readonly Lead[],
  personId: string | null,
  t: TFunction,
): string {
  if (leads.length === 0) return t("roadmaps.assignedLeads.none")
  return formatNameList(
    leads.map((lead) =>
      lead.personId === personId
        ? t("roadmaps.assignedLeads.you", { name: lead.displayName })
        : lead.displayName,
    ),
    t,
    CARD_NAMED_LEADS,
  )
}
