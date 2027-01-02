import {
  useQuery,
  useQueryClient,
  type Query,
  type QueryClient,
  type QueryKey,
  type UseQueryResult,
} from "@tanstack/react-query"
import { useEffect, useEffectEvent, useState } from "react"

import type { Member } from "@/domain/members/member"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import {
  assignmentKeysFor,
  useRoadmapAssignments,
} from "@/features/assignments/assignment-queries"
import { useAuth } from "@/features/auth/use-auth"
import { refusedRead, useSessionCheck } from "@/features/auth/use-session-check"
import type { AssignedRoadmaps } from "@/features/members/assigned-roadmaps"
import { membersKeysFor } from "@/features/members/members-queries"
import { useMemberDirectory } from "@/features/members/use-member-directory"
import { useMemberRoadmaps } from "@/features/members/use-member-roadmaps"
import {
  JOIN_READ,
  roadmapKeysFor,
} from "@/features/roadmaps/hooks/roadmap-queries"
import { useRoadmaps } from "@/features/roadmaps/hooks/use-roadmaps"
import {
  type CardLeads,
  useRoadmapsWithLeads,
} from "@/features/roadmaps/hooks/use-roadmaps-with-leads"

import type { FilterLists } from "./choice-names"
import type { ResultKind } from "./find-results"
import {
  behindKey,
  itemsBehind,
  type OrganisationItems,
  organisationItemsQueryOptions,
  searchKeysFor,
} from "./organisation-items"
import { useOrganisationItemsRepository } from "./organisation-items-repository-context"
import { useFilterLists } from "./use-filter-lists"

/**
 * Checks a search's reads again as someone searches or comes back to the results: each
 * older than a minute, which for the items is never, and each that failed (STY-320 S8,
 * S10). One under way is left to answer.
 */
export function checkSearchReads(
  client: QueryClient,
  tenantSlug: string,
): void {
  for (const queryKey of readKeysFor(tenantSlug)) {
    void client.refetchQueries(
      { queryKey, exact: true, type: "active", predicate: isDue },
      JOIN_READ,
    )
  }
}

/** Whether `checkSearchReads` has any to read, so that a name may have been added since. */
export function areReadsDue(client: QueryClient, tenantSlug: string): boolean {
  return readKeysFor(tenantSlug).some(
    (queryKey) =>
      client
        .getQueryCache()
        .findAll({ queryKey, exact: true, type: "active", predicate: isDue })
        .length > 0,
  )
}

const isDue = (query: Query) =>
  query.isStale() || query.state.status === "error"

function readKeysFor(tenantSlug: string): readonly QueryKey[] {
  const roadmapKeys = roadmapKeysFor(tenantSlug)
  return [
    roadmapKeys.list(),
    roadmapKeys.tags(),
    roadmapKeys.organisations(),
    roadmapKeys.families(),
    roadmapKeys.categories(),
    searchKeysFor(tenantSlug).items(),
    membersKeysFor(tenantSlug).list(),
    assignmentKeysFor(tenantSlug),
  ]
}

/**
 * Whether what a search needs of one kind is in, in but being checked, on its way, or not
 * to be had for now.
 */
type ReadState = "read" | "checking" | "loading" | "missing"

function stateOf({
  data,
  isError,
  fetchStatus,
}: Pick<UseQueryResult, "data" | "isError" | "fetchStatus">): ReadState {
  // One that failed with something held stays so until it is read again.
  if (isError || fetchStatus === "paused") return "missing"
  if (fetchStatus === "fetching") {
    return data === undefined ? "loading" : "checking"
  }
  return data === undefined ? "missing" : "read"
}

/** The lists that name the filters' choices. */
type FilterList = "tags" | "organisations" | "families" | "categories"

export interface SearchReads {
  /**
   * Whether `states` shows which reads the last search is having checked, as it does a moment
   * after: until then, one over a minute old is still down as read.
   */
  readonly isCheckShown: boolean
  /** As last read, and empty until then. */
  readonly roadmaps: readonly Roadmap[]
  readonly items: OrganisationItems
  /** The items of the listed roadmaps, in the list's order. */
  readonly listedItems: readonly RoadmapItem[]
  readonly members: readonly Member[]
  /** What names the filters' choices. */
  readonly lists: FilterLists
  /** Whether each of them is all there is. */
  readonly states: {
    readonly roadmaps: ReadState
    readonly items: ReadState
    readonly people: ReadState
    readonly leads: ReadState
    readonly filters: ReadState
  }
  /** The same of each list that `filters` is the worst of. */
  readonly listStates: Readonly<Record<FilterList, ReadState>>
  /** Whether each that finds results is being read, for the first time or again. */
  readonly underWay: Readonly<Record<ResultKind | "leads", boolean>>
  /** Whether each has ever answered, so that what it lacks is known not to be there. */
  readonly answered: Readonly<
    Record<ResultKind | "leads" | FilterList, boolean>
  >
  readonly leadsOf: (roadmap: Roadmap) => CardLeads
  readonly ledBy: (member: Member) => AssignedRoadmaps
}

const NO_ROADMAPS: readonly Roadmap[] = []
const NO_MEMBERS: readonly Member[] = []
const NO_ITEMS: OrganisationItems = new Map()

/** The state of several reads as one: that of the one furthest from being read. */
function worstOf(states: readonly ReadState[]): ReadState {
  return (
    (["loading", "missing", "checking"] as const).find((state) =>
      states.includes(state),
    ) ?? "read"
  )
}

/**
 * What a search looks in: the tenant's roadmaps, every item of theirs, its members, who
 * leads what and the lists its filters are named by. Use it only on the results page, or
 * once a search has started, as it reads the items (S9). It checks the reads at each
 * search made, as `searches` counts them, and on coming back to one, and reads again the items of the roadmaps saved since (S10, S15).
 */
export function useSearchReads(
  tenantSlug: string,
  searches: number,
): SearchReads {
  const client = useQueryClient()
  const connected = useAuth().state.status === "connected"
  const repository = useOrganisationItemsRepository(tenantSlug)
  // Someone back in this tab after a while has come back to the results too.
  const roadmaps = useRoadmaps({ refetchOnWindowFocus: true })
  const { leads } = useRoadmapsWithLeads()
  const { members } = useMemberDirectory(tenantSlug)
  const memberRoadmaps = useMemberRoadmaps(tenantSlug)
  const { query: assignments } = useRoadmapAssignments(tenantSlug)
  const items = useQuery({
    ...organisationItemsQueryOptions(repository, tenantSlug),
    enabled: connected && repository !== null,
  })
  useSessionCheck(
    connected && refusedRead(items.error),
    items.dataUpdatedAt,
    items.errorUpdatedAt,
  )

  const [checked, setChecked] = useState(0)
  const check = useEffectEvent(() => {
    checkSearchReads(client, tenantSlug)
  })
  useEffect(() => {
    check()
    // Once what is being read again shows as such.
    const timer = setTimeout(() => {
      setChecked(searches)
    })
    return () => {
      clearTimeout(timer)
    }
  }, [searches])

  const behind =
    roadmaps.data && items.data ? itemsBehind(roadmaps.data, items.data) : null
  const changed = behind ? behindKey(behind) : ""
  // A failure may have been over a roadmap the list no longer has.
  const catchUp = useEffectEvent(() => {
    if (changed !== "" || items.isError) void items.refetch(JOIN_READ)
  })
  useEffect(() => {
    if (connected) catchUp()
  }, [connected, changed])

  const itemsRead = stateOf(items)
  const listedItems = (roadmaps.data ?? NO_ROADMAPS).flatMap(
    ({ itemsLocation }) => items.data?.get(itemsLocation)?.items ?? [],
  )
  const filters = useFilterLists(listedItems, items.dataUpdatedAt)
  // One about to be read again isn't all there is, though that read has yet to start.
  const listState = (list: "tags" | "organisations"): ReadState => {
    const state = stateOf(filters.reads[list])
    if (state !== "read" || !filters.due[list]) return state
    return connected ? "checking" : "missing"
  }
  const listStates = {
    tags: listState("tags"),
    organisations: listState("organisations"),
    families: stateOf(filters.reads.families),
    categories: stateOf(filters.reads.categories),
  }
  return {
    isCheckShown: checked === searches,
    roadmaps: roadmaps.data ?? NO_ROADMAPS,
    items: items.data ?? NO_ITEMS,
    listedItems,
    members: members.data ?? NO_MEMBERS,
    lists: filters.lists,
    states: {
      roadmaps: stateOf(roadmaps),
      items:
        itemsRead !== "missing" && behind && behind.due.length > 0
          ? connected
            ? "loading"
            : "missing"
          : itemsRead,
      people: stateOf(members),
      leads: stateOf(assignments),
      filters: worstOf(Object.values(listStates)),
    },
    listStates,
    underWay: {
      roadmaps: roadmaps.isFetching,
      items: items.isFetching,
      people: members.isFetching,
      leads: assignments.isFetching,
    },
    answered: {
      roadmaps: roadmaps.data !== undefined,
      items: roadmaps.data !== undefined && items.data !== undefined,
      people: members.data !== undefined,
      leads: assignments.data !== undefined,
      tags: filters.lists.tags !== undefined,
      organisations: filters.lists.organisations !== undefined,
      families: filters.lists.families !== undefined,
      categories: filters.lists.categories !== undefined,
    },
    leadsOf: (roadmap) => leads?.of(roadmap) ?? { kind: "unread" },
    ledBy: memberRoadmaps.of,
  }
}
