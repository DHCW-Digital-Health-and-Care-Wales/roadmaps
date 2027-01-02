import { useParams } from "@tanstack/react-router"
import { CircleUserRoundIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { resolve } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { roleName } from "@/features/auth/role-name"
import { UNPUBLISHED_DRAFT_CUE } from "@/features/roadmaps/components/change-cue-definitions"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { RoadmapSwatch } from "@/features/roadmaps/components/roadmap-swatch"
import { freshVisit } from "@/features/roadmaps/navigation/address-visit"
import { FoundText } from "@/features/roadmaps/navigation/found-text"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { searchableText } from "@/features/roadmaps/searchable-text"
import { useLanguage } from "@/i18n"

import type {
  FoundResults,
  ItemResult,
  PersonResult,
  RoadmapResult,
} from "../find-results"
import { itemResultLink, unpublishedState } from "../result-facts"
import { matchesBesideTitle } from "../search"
import { partsIn, type SearchQuery } from "../search-query"
import { type BoxRow, Facts } from "./box-rows"
import { FoundContent, MatchText } from "./found-content"

/** How many of each are listed: the results page has the rest. */
const LISTED = { roadmaps: 3, items: 5, people: 2 }

/** The first results of each kind, as rows of the list under the header's box (STY-323 S1). */
export function useResultRows({
  tenantSlug,
  typed,
  query,
  found,
}: {
  tenantSlug: string
  typed: string
  query: SearchQuery
  found: FoundResults
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const here = useParams({ strict: false })
  const links = tenantLinks(tenantSlug)

  const roadmapRow = ({
    subject: roadmap,
    matches,
    titleTerms,
  }: RoadmapResult): BoxRow => {
    const match = matchesBesideTitle(
      matches,
      resolve(roadmap.title, language).language,
    )[0]
    return {
      key: `roadmap ${roadmap.itemsLocation}`,
      link: links.roadmap(roadmap.id),
      mark: <RoadmapSwatch colour={roadmap.colour} />,
      title: (
        <FoundContent
          value={roadmap.title}
          terms={[...query.terms, ...titleTerms]}
        />
      ),
      details: (
        <Facts
          facts={[
            roadmap.family && match?.field !== "family" && (
              <ContentText key="family" value={roadmap.family} />
            ),
            publicState(roadmap),
            match && <MatchText key="match" match={match} of="product" />,
          ]}
        />
      ),
      searched: typed,
    }
  }

  const itemRow = ({
    subject: { item, roadmap },
    matches,
    titleTerms,
  }: ItemResult): BoxRow => {
    const match = matchesBesideTitle(
      matches,
      resolve(item.title, language).language,
    )[0]
    return {
      key: `item ${roadmap.itemsLocation} ${item.id ?? item.title.en}`,
      link: itemResultLink(links, { item, roadmap }),
      ...(item.id !== null && {
        options: {
          state: freshVisit,
          // Its own address again is no step to go back from.
          replace: here.roadmapId === roadmap.id && here.itemId === item.id,
        },
      }),
      mark: <RoadmapSwatch colour={roadmap.colour} />,
      title: (
        <FoundContent
          value={item.title}
          terms={[...query.terms, ...titleTerms]}
        />
      ),
      details: (
        <Facts
          facts={[
            <ContentText key="roadmap" value={roadmap.title} />,
            t(
              item.placement === null
                ? "roadmaps.items.unplaced.title"
                : `roadmaps.items.placements.${item.placement}`,
            ),
            publicState(roadmap),
            match && <MatchText key="match" match={match} of="item" />,
          ]}
        />
      ),
      searched: typed,
    }
  }

  const personRow = ({ subject: person }: PersonResult): BoxRow => ({
    key: `person ${person.personId}`,
    link: links.member(person.personId),
    options: {
      state: freshVisit,
      replace: here.personId === person.personId,
    },
    mark: <CircleUserRoundIcon aria-hidden="true" />,
    title: (
      <FoundText
        text={person.displayName}
        parts={partsIn(
          { ...searchableText(person.displayName), language: null },
          query.terms,
        )}
        mark="highlight"
      />
    ),
    details: roleName(person.role, t),
    searched: typed,
  })

  /** That it isn't public yet, as its card says. */
  const publicState = (roadmap: Roadmap) => {
    const state = unpublishedState(roadmap)
    return (
      state &&
      t(
        state === "notPublished"
          ? "roadmaps.notPublished"
          : UNPUBLISHED_DRAFT_CUE.labelKey,
      )
    )
  }

  return {
    roadmaps: found.roadmaps.slice(0, LISTED.roadmaps).map(roadmapRow),
    items: found.items.slice(0, LISTED.items).map(itemRow),
    people: found.people.slice(0, LISTED.people).map(personRow),
  }
}
