import type { QueryClient } from "@tanstack/react-query"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  RoadmapChoiceField,
  UnlistedChoices,
} from "@/domain/roadmap/roadmap-changes"

import type { RoadmapKeys } from "../hooks/roadmap-queries"

/**
 * One list's choices no longer listed, by name, as one line of a notice says them: the
 * roadmap's own family or category, or the tags or organisations of `item`, by its title.
 */
export type UnlistedNames = { names: readonly LocalisedText[] } & (
  | { list: "family" | "category" }
  | { list: "tags" | "organisations"; item: LocalisedText }
)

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
 * The choices a publish found no longer listed (STY-149 S3), by name, in the order its
 * notice says them: the family and category chosen by their names in `lists`, then item
 * by item the retired tags as the item held them and the organisations by their short
 * names, as a card shows them. A choice `lists` doesn't name is left out, and a line with
 * none left, so a notice never shows an ID.
 */
export function unlistedNames(
  { fields, items }: UnlistedChoices,
  lists: ChoiceLists,
): UnlistedNames[] {
  const chosen = (field: RoadmapChoiceField) => {
    const list = field === "familyId" ? lists.families : lists.categories
    return fields
      .filter((each) => each.field === field)
      .flatMap(({ id }) => list?.find((each) => each.id === id)?.name ?? [])
  }
  const shortNames = (ids: readonly string[]) =>
    ids.flatMap(
      (id) =>
        lists.organisations?.find((each) => each.id === id)?.shortName ?? [],
    )
  const named: UnlistedNames[] = [
    { list: "family", names: chosen("familyId") },
    { list: "category", names: chosen("categoryId") },
    ...items.flatMap(({ title, tags, organisationIds }): UnlistedNames[] => [
      { list: "tags", item: title, names: tags },
      {
        list: "organisations",
        item: title,
        names: shortNames(organisationIds),
      },
    ]),
  ]
  return named.filter(({ names }) => names.length > 0)
}
