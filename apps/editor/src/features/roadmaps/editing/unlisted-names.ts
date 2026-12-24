import type { QueryClient } from "@tanstack/react-query"

import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type {
  RoadmapChanges,
  RoadmapChoiceField,
  UnlistedChoices,
  UnlistedItemChoices,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import type { RoadmapKeys } from "../hooks/roadmap-queries"
import { applyItemChanges } from "./pending-changes"

/** The tags that are retired and the item given them, by its title. */
export interface RetiredTags {
  item: LocalisedText
  names: readonly LocalisedText[]
}

/**
 * One list's choices no longer listed, by name, as one line of a notice says them: the
 * roadmap's own family or category, or the tags or organisations of `item`, by its title.
 * A `null` stands for the organisations no list names.
 */
export type UnlistedNames =
  | { list: "family" | "category"; names: readonly LocalisedText[] }
  | ({ list: "tags" } & RetiredTags)
  | {
      list: "organisations"
      item: LocalisedText
      names: readonly (LocalisedText | null)[]
    }

/** The lists a publish's choices are named from, as cached when it began. */
export interface ChoiceLists {
  families: readonly Family[] | null | undefined
  categories: readonly Category[] | null | undefined
  organisations: readonly Organisation[] | undefined
}

/** What the page shows of the roadmap's items: those last read, and the edits to them. */
export interface PageOfItems {
  items: readonly RoadmapItem[] | undefined
  changes: RoadmapChanges | undefined
}

/**
 * The lists as cached now, under `keys`: taken as a publish begins, since the read after
 * it no longer lists a family that has gone, nor, in Google Sheets mode, a category.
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
 * An item's title as its card on `page` shows it, which a co-lead may have changed since
 * it was edited here; as it was sent where `page` doesn't hold it.
 */
function titleOn(
  page: PageOfItems | undefined,
  { itemId, title }: UnlistedItemChoices,
): LocalisedText {
  const item = page?.items?.find(({ id }) => id !== null && id === itemId)
  if (!item) return title
  const entry = page?.changes?.items.find((each) => each.item.id === itemId)
  return applyItemChanges(item, entry).title
}

/** The retired tags of each of `items` given any, by its title on `page` (CHO-082). */
export function retiredTags(
  items: readonly UnlistedItemChoices[],
  page?: PageOfItems,
): RetiredTags[] {
  return items
    .filter(({ tags }) => tags.length > 0)
    .map((each) => ({ item: titleOn(page, each), names: each.tags }))
}

/**
 * The choices a publish found no longer listed (STY-149 S3), by name, in the order its
 * notice says them: the family and category chosen by their names in `lists`, then item
 * by item, by its title on `page`, the retired tags as the item held them and the
 * organisations by their short names, as a card shows them. A family or category `lists`
 * doesn't name is left out, but an item always has its line, its organisations' names
 * `null` where `lists` has none, so a notice never shows an ID.
 */
export function unlistedNames(
  { fields, items }: UnlistedChoices,
  lists: ChoiceLists,
  page?: PageOfItems,
): UnlistedNames[] {
  const chosen = (field: RoadmapChoiceField) => {
    const list = field === "familyId" ? lists.families : lists.categories
    return fields
      .filter((each) => each.field === field)
      .flatMap(({ id }) => list?.find((each) => each.id === id)?.name ?? [])
  }
  const shortNames = (ids: readonly string[]) => {
    const known = ids.flatMap(
      (id) =>
        lists.organisations?.find((each) => each.id === id)?.shortName ?? [],
    )
    return known.length < ids.length ? [...known, null] : known
  }
  const named: UnlistedNames[] = [
    { list: "family", names: chosen("familyId") },
    { list: "category", names: chosen("categoryId") },
    ...items.flatMap((each): UnlistedNames[] => [
      ...retiredTags([each], page).map((tags) => ({
        list: "tags" as const,
        ...tags,
      })),
      {
        list: "organisations",
        item: titleOn(page, each),
        names: shortNames(each.organisationIds),
      },
    ]),
  ]
  return named.filter(({ names }) => names.length > 0)
}
