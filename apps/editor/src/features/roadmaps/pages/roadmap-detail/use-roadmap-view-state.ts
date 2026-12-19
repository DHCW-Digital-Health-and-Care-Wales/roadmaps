import { type RefetchOptions, useQueryClient } from "@tanstack/react-query"
import { use } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError } from "@/lib/errors"

import { groupPageItems, usePageItems } from "../../editing/page-items"
import {
  applyRoadmapChanges,
  countChanges,
  hasChoiceChange,
} from "../../editing/pending-changes"
import { useRoadmapChanges } from "../../editing/pending-changes-context"
import { editAction } from "../../editing/pending-changes-store"
import { useRoadmapScratchSync } from "../../editing/use-roadmap-scratch-sync"
import { hasGroupedItems } from "../../group-roadmap-items"
import { JOIN_READ, type RefetchRoadmap } from "../../hooks/roadmap-queries"
import { invalidateRoadmapSnapshots } from "../../hooks/snapshot-queries"
import { useOrganisations } from "../../hooks/use-organisations"
import { useRoadmapItems } from "../../hooks/use-roadmap-items"
import { useRoadmapLeads } from "../../hooks/use-roadmap-leads"
import { useRoadmapLists } from "../../hooks/use-roadmap-lists"
import { RoadmapScopeContext } from "../../roadmap-scope"

interface RoadmapViewStateOptions {
  readonly roadmap: Roadmap
  readonly listProblem: AppError | null
  readonly listFetching: boolean
  readonly refetchList: (options?: RefetchOptions) => ReturnType<RefetchRoadmap>
}

/**
 * Coordinates the synced state for one roadmap detail view (`RoadmapView`): queries
 * (`items`, `organisations`, `lists`, `leads`, `changes`), the private-edit scratch-sync
 * controller (`useRoadmapScratchSync`, supplying `editingHold` and `draftMode`), derived
 * item groups, and full-page `refresh()` with auth/tenant-scoped snapshot invalidation.
 */
export function useRoadmapViewState({
  roadmap,
  listProblem,
  listFetching,
  refetchList,
}: RoadmapViewStateOptions) {
  const queryClient = useQueryClient()
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const tenantSlug = use(RoadmapScopeContext)
  const changes = useRoadmapChanges(roadmap.id)
  // The same queries the items area and the form read, for the page's Refresh.
  const items = useRoadmapItems(roadmap.id)
  const organisations = useOrganisations()
  const lists = useRoadmapLists(hasChoiceChange(changes))
  const leads = useRoadmapLeads(roadmap, listFetching)
  const shown = applyRoadmapChanges(roadmap, changes, lists.lists)
  const scratchSync = useRoadmapScratchSync({
    roadmap,
    listFetching,
    listError: listProblem !== null,
    items: items.data,
    itemsFetching: items.isFetching,
    itemsError: items.isError,
    refetchList,
    refetchItems: items.refetch,
  })
  const draftMode = scratchSync.controller !== null
  const pendingCount = countChanges(changes)
  const hasPrivateEdits = draftMode && pendingCount > 0
  const action = editAction(roadmap, draftMode)
  const pageItems = usePageItems(roadmap.id, items.data)
  const groups = groupPageItems(pageItems)
  const contentReady =
    items.data !== undefined && organisations.data !== undefined
  // As the items area shows its placements, each with a heading to jump to: once both
  // reads are in, with an item to show (`RoadmapItemsArea`, `RoadmapItems`).
  const placementsShown = contentReady && hasGroupedItems(groups)
  const fetching =
    listFetching ||
    items.isFetching ||
    organisations.isFetching ||
    leads.fetching ||
    scratchSync.refreshing

  const refresh = () => {
    // The lists, where any part of the page needs them, are read again too; in API mode,
    // `scratchSync.refresh()` awaits list + items and checks `GET …/scratch` (STY-186 D12),
    // and cached snapshot history reconciles under its own scope (STY-188 D14).
    void lists.refetch()
    void scratchSync.refresh()
    void organisations.refetch(JOIN_READ)
    void invalidateRoadmapSnapshots(
      queryClient,
      personId,
      tenantSlug,
      roadmap.id,
    )
    leads.refetch(JOIN_READ)
  }

  return {
    tenantSlug,
    changes,
    items: items.data,
    itemsUpdatedAt: items.dataUpdatedAt,
    organisations: organisations.data,
    leads,
    shown,
    scratchSync,
    draftMode,
    pendingCount,
    hasPrivateEdits,
    action,
    pageItems,
    groups,
    contentReady,
    placementsShown,
    fetching,
    refresh,
  }
}
