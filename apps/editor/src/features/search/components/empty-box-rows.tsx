import { HistoryIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ContentText } from "@/features/roadmaps/components/content-text"
import { RoadmapSwatch } from "@/features/roadmaps/components/roadmap-swatch"
import { useRoadmapsWithLeads } from "@/features/roadmaps/hooks/use-roadmaps-with-leads"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { titleOrder } from "@/features/roadmaps/title-order"
import { useLanguage } from "@/i18n"

import { readRecentSearches, type SearchOwner } from "../recent-searches"
import { BoxRows, type BoxRowsProps } from "./box-rows"
import { usePageRows } from "./use-page-rows"

export interface EmptyBoxRowsProps extends Pick<
  BoxRowsProps,
  "onChoose" | "onRows"
> {
  owner: SearchOwner
}

/**
 * Before anything is typed in the header's box (STY-323 S4): the last searches made in this
 * tab, the roadmaps assigned to the reader, as their cards say, and the pages. It reads no
 * items, as it is no search (S6).
 */
export function EmptyBoxRows({ owner, ...rest }: EmptyBoxRowsProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const { roadmaps = [], leads } = useRoadmapsWithLeads()
  const [searches] = useState(() => readRecentSearches(owner))
  const links = tenantLinks(owner.tenantSlug)
  const assigned = roadmaps.filter((roadmap) => {
    const read = leads?.of(roadmap)
    return (
      read?.kind === "read" &&
      read.leads.some(({ personId }) => personId === owner.personId)
    )
  })
  return (
    <BoxRows
      {...rest}
      groups={[
        {
          key: "recent",
          name: t("search.box.recent"),
          rows: searches.map((words) => ({
            key: `recent ${words}`,
            link: links.search(words),
            mark: <HistoryIcon aria-hidden="true" />,
            title: words,
            searched: words,
          })),
        },
        {
          key: "assigned",
          name: t("search.box.assigned"),
          rows: assigned.toSorted(titleOrder(language)).map((roadmap) => ({
            key: `roadmap ${roadmap.itemsLocation}`,
            link: links.roadmap(roadmap.id),
            mark: <RoadmapSwatch colour={roadmap.colour} />,
            title: <ContentText value={roadmap.title} />,
          })),
        },
        {
          key: "pages",
          name: t("search.box.pages"),
          rows: usePageRows(owner.tenantSlug),
        },
      ]}
    />
  )
}
