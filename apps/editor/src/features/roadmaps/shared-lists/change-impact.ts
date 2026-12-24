import type { Category } from "@/domain/roadmap/category"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"

import type { ListNotice } from "./list-notices"

/** Roadmaps a change to a list's entry affects in one way. */
export interface AffectedRoadmaps {
  readonly roadmaps: readonly Roadmap[]
  /** How many more there are, which couldn't be named. */
  readonly others: number
}

/** What a change to an entry of a shared list affects, each roadmap in one group. */
export interface ChangeImpact {
  /** Those the public site shows the change on. */
  readonly published: AffectedRoadmaps
  /** The rest: in shared drafts only or, in Google Sheets mode, not published. */
  readonly unpublished: AffectedRoadmaps
  /** API mode's usage, which counts published versions and shared drafts apart. */
  readonly usage: {
    readonly drafts: number
    /** Of `published`, those whose shared draft no longer uses the entry. */
    readonly notInDraft: ReadonlySet<Roadmap>
    /** For an organisation: how many items use it, in shared drafts and published versions. */
    readonly items?: ListEntryUsage["itemCounts"]
  } | null
}

export function countOf({ roadmaps, others }: AffectedRoadmaps): number {
  return roadmaps.length + others
}

/** Says that the entry, now `name`, changed, and when the public site shows it if it does. */
export function changedNotice(
  { published }: ChangeImpact,
  name: LocalisedText,
): ListNotice {
  return { kind: countOf(published) > 0 ? "changedPublic" : "changed", name }
}

/** Says that an entry is no longer listed. */
export function goneNotice(list: "categories" | "organisations"): ListNotice {
  return { kind: "gone", messageKey: `roadmaps.families.${list}.gone` }
}

/**
 * Says why the entry with `id` wasn't there to change, by its list as read again since, or
 * `null` when it wasn't: it was retired, so it can be reinstated, or it is no longer listed.
 */
export function notFoundNotice(
  list: "categories" | "organisations",
  id: string,
  readAgain: readonly (Category | Organisation)[] | null,
): ListNotice {
  const entry = readAgain?.find((each) => each.id === id)
  return entry && entry.retiredAt !== null
    ? { kind: "retiredMeanwhile", name: entry.name }
    : goneNotice(list)
}

/** Whether nothing uses the entry, so a change to it needs no confirmation. */
export function affectsNothing({ published, unpublished }: ChangeImpact) {
  return countOf(published) + countOf(unpublished) === 0
}

/** Google Sheets mode's: the entry's roadmaps, by whether each is published. */
export function membersImpact(members: readonly Roadmap[]): ChangeImpact {
  return {
    published: {
      roadmaps: members.filter(({ published }) => published),
      others: 0,
    },
    unpublished: {
      roadmaps: members.filter(({ published }) => !published),
      others: 0,
    },
    usage: null,
  }
}

/** Whether `roadmaps` names every roadmap in `usage`. */
export function namesEvery(
  { draftRoadmapIds, publishedRoadmapIds }: ListEntryUsage,
  roadmaps: readonly Roadmap[],
): boolean {
  const known = new Set(roadmaps.map(({ itemsLocation }) => itemsLocation))
  return [...draftRoadmapIds, ...publishedRoadmapIds].every((id) =>
    known.has(id),
  )
}

/**
 * API mode's, from the ids the API gives. They are split before `roadmaps` names them, so
 * one it doesn't list still counts where it belongs, and what is published is what the API
 * says is, never `Roadmap.published` (STY-248 D7, D12).
 */
export function usageImpact(
  { draftRoadmapIds, publishedRoadmapIds, itemCounts }: ListEntryUsage,
  roadmaps: readonly Roadmap[],
): ChangeImpact {
  const drafts = new Set(draftRoadmapIds)
  const published = new Set(publishedRoadmapIds)
  const named = (ids: ReadonlySet<string>): AffectedRoadmaps => {
    const found = roadmaps.filter(({ itemsLocation }) => ids.has(itemsLocation))
    return { roadmaps: found, others: ids.size - found.length }
  }
  const affected = named(published)
  return {
    published: affected,
    unpublished: named(
      new Set(draftRoadmapIds.filter((id) => !published.has(id))),
    ),
    usage: {
      drafts: drafts.size,
      notInDraft: new Set(
        affected.roadmaps.filter(
          ({ itemsLocation }) => !drafts.has(itemsLocation),
        ),
      ),
      ...(itemCounts && { items: itemCounts }),
    },
  }
}
