import type { QueryClient } from "@tanstack/svelte-query"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { UnlistedChoices } from "@/domain/roadmap/roadmap-changes"

import type { RoadmapKeys } from "../hooks/roadmap-queries"

/** A list whose choices a publish found no longer listed, as its notice names them. */
type UnlistedList = "family" | "category" | "tags" | "organisations"

/** One list's choices no longer listed, by name, in the order the notice says them. */
export interface UnlistedNames {
  list: UnlistedList
  names: readonly LocalisedText[]
}

/** The lists a publish's choices are named from, as cached when it began. */
export interface ChoiceLists {
  families: readonly Family[] | null | undefined
  categories: readonly Category[] | null | undefined
  organisations: readonly Organisation[] | undefined
}

/**
 * The lists as cached now, under `keys`: taken as a publish begins, since the read after
 * it no longer lists a choice that was retired.
 */
export function cachedChoiceLists(
  queryClient: QueryClient,
  keys: RoadmapKeys,
): ChoiceLists {
  return {
    families: queryClient.getQueryData(keys.families()),
    categories: queryClient.getQueryData(keys.categories()),
    organisations: queryClient.getQueryData(keys.organisations()),
  }
}

/**
 * The choices a publish found no longer listed (STY-149 S3), by name, one list at a time:
 * the family and category chosen by their names in `lists`, the organisations by their
 * short names, English in both languages as a card shows them (ADR-014), and the retired
 * tags as the items held them. A choice `lists` doesn't name is left out, and a list
 * with none left, so a notice never shows an ID.
 */
export function unlistedNames(
  { fields, tags, organisationIds }: UnlistedChoices,
  lists: ChoiceLists,
): UnlistedNames[] {
  const chosen = (field: "familyId" | "categoryId") => {
    const list = field === "familyId" ? lists.families : lists.categories
    return fields
      .filter((each) => each.field === field)
      .map(({ id }) => list?.find((each) => each.id === id)?.name)
  }
  const named: { list: UnlistedList; names: (LocalisedText | undefined)[] }[] =
    [
      { list: "family", names: chosen("familyId") },
      { list: "category", names: chosen("categoryId") },
      { list: "tags", names: tags },
      {
        list: "organisations",
        names: organisationIds.map((id) => {
          const organisation = lists.organisations?.find(
            (each) => each.id === id,
          )
          return organisation && { en: organisation.shortName, cy: "" }
        }),
      },
    ]
  return named.flatMap(({ list, names }) => {
    const known = names.filter(
      (name): name is LocalisedText => name !== undefined,
    )
    return known.length > 0 ? [{ list, names: known }] : []
  })
}
