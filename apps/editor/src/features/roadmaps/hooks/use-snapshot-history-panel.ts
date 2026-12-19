import { useRef, useState } from "react"

import type { SnapshotHistoryFilter } from "@/domain/roadmap/roadmap-snapshot"

import { useHeldState } from "../editing/held-state-context"

/**
 * Local open/close, focus-return and per-roadmap filter state for the **Version history**
 * panel (`STY-188` D10, D13, S8; `STY-251`). Keeps the chosen filter in
 * `HeldState.draftSession` for this `(tenantSlug, roadmapId)` only (never in the URL,
 * cleared on leaving the roadmap, sign-out, person-mismatch, or tenant removal).
 */
export function useSnapshotHistoryPanel(
  tenantSlug: string | null,
  roadmapId: string,
  available: boolean,
) {
  const { draftSession } = useHeldState()
  const [open, setOpen] = useState(false)
  const [filterState, setFilterState] = useState<{
    readonly tenantSlug: string | null
    readonly roadmapId: string
    readonly value: SnapshotHistoryFilter
  }>(() => ({
    tenantSlug,
    roadmapId,
    value: draftSession.readHistoryFilter(tenantSlug, roadmapId),
  }))
  const openerRef = useRef<HTMLElement | null>(null)
  const navigatingAwayRef = useRef(false)

  if (
    filterState.tenantSlug !== tenantSlug ||
    filterState.roadmapId !== roadmapId
  ) {
    setFilterState({
      tenantSlug,
      roadmapId,
      value: draftSession.readHistoryFilter(tenantSlug, roadmapId),
    })
  }
  if (open && !available) {
    setOpen(false)
  }

  return {
    shown: open && available,
    filter: filterState.value,
    setFilter: (next: SnapshotHistoryFilter) => {
      draftSession.writeHistoryFilter(tenantSlug, roadmapId, next)
      setFilterState({ tenantSlug, roadmapId, value: next })
    },
    open: (from: HTMLElement | null) => {
      openerRef.current = from
      navigatingAwayRef.current = false
      // Sync with store in case another route on the same roadmap updated the filter.
      const stored = draftSession.readHistoryFilter(tenantSlug, roadmapId)
      setFilterState({ tenantSlug, roadmapId, value: stored })
      setOpen(true)
    },
    close: () => {
      setOpen(false)
    },
    /** Closes the panel for navigation to a snapshot page, skipping return focus to the opener. */
    navigateAway: () => {
      navigatingAwayRef.current = true
      setOpen(false)
    },
    finalFocus: (): HTMLElement | boolean => {
      if (navigatingAwayRef.current) return false
      const opener = openerRef.current
      return opener?.isConnected ? opener : true
    },
  }
}
