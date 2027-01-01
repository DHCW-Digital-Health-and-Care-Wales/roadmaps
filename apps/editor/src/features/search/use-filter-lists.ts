import { useQuery } from "@tanstack/react-query"
import { useEffect, useEffectEvent } from "react"

import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { useEnabledWhileConnected } from "@/features/roadmaps/hooks/enabled-while-connected"
import {
  categoryListQueryOptions,
  familyListQueryOptions,
  tagListQueryOptions,
} from "@/features/roadmaps/hooks/roadmap-queries"
import { useOrganisations } from "@/features/roadmaps/hooks/use-organisations"
import { useRoadmapRepository } from "@/features/roadmaps/roadmap-repository-context"
import { useRoadmapKeys } from "@/features/roadmaps/roadmap-scope"

import type { FilterLists } from "./filter-names"

/**
 * The organisation's lists of tags, organisations, families and categories, which name the
 * filters' choices (STY-322 D3). One of `items` may have a tag or an organisation added
 * since its list was read: that list is read again, once for each time the items are, and
 * until then it doesn't say that a tag is retired.
 */
export function useFilterLists(
  items: readonly RoadmapItem[],
  itemsReadAt: number,
) {
  const repository = useRoadmapRepository()
  const keys = useRoadmapKeys()
  const tags = useQuery(
    useEnabledWhileConnected(tagListQueryOptions(repository, keys)),
  )
  const organisations = useOrganisations()
  const families = useQuery(
    useEnabledWhileConnected(familyListQueryOptions(repository, keys)),
  )
  const categories = useQuery(
    useEnabledWhileConnected(categoryListQueryOptions(repository, keys)),
  )

  const unlistedTag = lacks(
    tags.data,
    items.flatMap((item) => item.tags),
  )
  const unlistedOrganisation = lacks(
    organisations.data,
    items.flatMap(({ organisationIds }) =>
      organisationIds.map((id) => ({ id })),
    ),
  )
  const tagsOld = tags.dataUpdatedAt < itemsReadAt
  const organisationsOld = organisations.dataUpdatedAt < itemsReadAt
  const readAgain = useEffectEvent(() => {
    if (unlistedTag && tagsOld) void tags.refetch()
    if (unlistedOrganisation && organisationsOld) void organisations.refetch()
  })
  useEffect(() => {
    readAgain()
  }, [itemsReadAt, unlistedTag, unlistedOrganisation])

  const lists: FilterLists = {
    tags: tags.data,
    tagsAreCurrent: !tagsOld,
    organisations: organisations.data,
    families: families.data,
    categories: categories.data,
  }
  return { lists, reads: [tags, organisations, families, categories] }
}

/** Whether `list`, once read, has no entry for one of `used`. */
function lacks(
  list: readonly { readonly id: string | null }[] | null | undefined,
  used: readonly { readonly id: string | null }[],
): boolean {
  if (!list) return false
  const listed = new Set(list.map(({ id }) => id))
  return used.some(({ id }) => id !== null && !listed.has(id))
}
