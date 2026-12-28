import {
  type RegisteredRouter,
  type RouteIds,
  useRouter,
} from "@tanstack/react-router"
import { type MouseEvent, type RefObject, useEffect, useRef } from "react"

import { focusPageTarget } from "@/components/layout/main-focus"
import { isPlainClick } from "@/lib/plain-click"

import type { DraftReturnFocusTarget } from "./draft-session-store"
import { useHeldState } from "./held-state-context"

type AppRouter = ReturnType<typeof useRouter>
type AppRouteId = RouteIds<RegisteredRouter["routeTree"]>

const DRAFT_ROUTE_ID = "/$tenantSlug/roadmaps/$roadmapId" satisfies AppRouteId
/** The pages of a roadmap's saved versions, one at a time or two compared (STY-278, STY-286). */
const SAVED_VERSION_ROUTE_IDS = [
  "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId",
  "/$tenantSlug/roadmaps/$roadmapId_/compare/$snapshotId/$otherSnapshotId",
  "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId_/compare/$otherSnapshotId",
] satisfies AppRouteId[]

function matchesDestination(
  router: AppRouter,
  routeIds: readonly AppRouteId[],
  tenantSlug: string,
  roadmapId: string,
): boolean {
  return router.state.matches.some(
    ({ routeId, params }) =>
      routeIds.includes(routeId) &&
      "tenantSlug" in params &&
      "roadmapId" in params &&
      params.tenantSlug === tenantSlug &&
      params.roadmapId === roadmapId,
  )
}

function isOnRoadmapRoute(
  router: AppRouter,
  tenantSlug: string,
  roadmapId: string,
): boolean {
  return matchesDestination(
    router,
    [DRAFT_ROUTE_ID, ...SAVED_VERSION_ROUTE_IDS],
    tenantSlug,
    roadmapId,
  )
}

export interface DraftSnapshotReturnOptions {
  readonly tenantSlug: string | null
  readonly roadmapId: string
  /** Wait until items and organisations are rendered before applying saved `scrollY`. */
  readonly contentReady: boolean
  readonly triggerRef: RefObject<HTMLAnchorElement | null>
  readonly seeChangesTriggerRef?:
    RefObject<HTMLAnchorElement | null> | undefined
  readonly snapshotsTriggerRef?: RefObject<HTMLButtonElement | null> | undefined
  readonly publishRoadmapTriggerRef?:
    RefObject<HTMLButtonElement | null> | undefined
  readonly publishLatestTriggerRef?:
    RefObject<HTMLAnchorElement | null> | undefined
  readonly saveTriggerRef?: RefObject<HTMLButtonElement | null> | undefined
  readonly headingRef: RefObject<HTMLHeadingElement | null>
}

function isReturnTargetAvailable(element: HTMLElement | null): boolean {
  return element?.closest('[data-stuck="true"]') === null
}

/**
 * Coordinates same-tab draft state across visits to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 D1, S8):
 *
 * - On return, restores keyboard focus to the trigger (**View published version**,
 *   **See what's changed** (`STY-278`) or **History** (`STY-251`), or heading if
 *   absent/stuck) and restores `scrollY` once the draft's items and organisations have
 *   rendered (after TanStack Router's `scrollRestoration` `onRendered` reset, and even if
 *   the queries were garbage-collected during a long snapshot reading).
 * - On leaving the draft for a snapshot or a comparison of the same roadmap (via click,
 *   history panel selection, or browser Forward), keeps `saveInputs` and history
 *   filter/position and records return state; on leaving for any other route, clears them
 *   so nothing leaks across unrelated navigations.
 */
export function useDraftSnapshotReturn({
  tenantSlug,
  roadmapId,
  contentReady,
  triggerRef,
  seeChangesTriggerRef,
  snapshotsTriggerRef,
  publishRoadmapTriggerRef,
  publishLatestTriggerRef,
  saveTriggerRef,
  headingRef,
}: DraftSnapshotReturnOptions) {
  const router = useRouter()
  const { draftSession } = useHeldState()
  const recordedReturnRef = useRef(false)
  const pendingScrollYRef = useRef<number | null>(null)

  useEffect(() => {
    const returned = draftSession.takeReturnState(tenantSlug, roadmapId)
    if (!returned) return
    pendingScrollYRef.current = returned.scrollY
    const trigger = (() => {
      switch (returned.focusTarget) {
        case "view-published-version":
          return triggerRef.current
        case "see-changes":
          return seeChangesTriggerRef?.current ?? null
        case "snapshots":
          return snapshotsTriggerRef?.current ?? null
        case "publish-roadmap":
          return publishRoadmapTriggerRef?.current ?? null
        case "publish-latest":
          return publishLatestTriggerRef?.current ?? null
        case "save":
          return saveTriggerRef?.current ?? null
        case "heading":
          return null
      }
    })()
    focusPageTarget(
      isReturnTargetAvailable(trigger) ? trigger : headingRef.current,
      {
        preventScroll: true,
      },
    )
  }, [
    draftSession,
    headingRef,
    publishLatestTriggerRef,
    publishRoadmapTriggerRef,
    roadmapId,
    saveTriggerRef,
    seeChangesTriggerRef,
    snapshotsTriggerRef,
    tenantSlug,
    triggerRef,
  ])

  useEffect(() => {
    if (!contentReady || pendingScrollYRef.current === null) return
    let unsubscribe: (() => void) | undefined
    const applyScroll = () => {
      unsubscribe?.()
      unsubscribe = undefined
      if (pendingScrollYRef.current === null) return
      const top = pendingScrollYRef.current
      pendingScrollYRef.current = null
      window.scrollTo({ top, behavior: "instant" })
    }
    // TanStack Router's `scrollRestoration` listens on `onRendered` (registered when the
    // router is created) and resets scroll to `{ top: 0 }` on forward `<Link>` clicks.
    // While the transition is still `"pending"`, subscribe to `onRendered` so our restore
    // runs synchronously right after `scrollRestoration` in the same batch; once `"idle"`,
    // `onRendered` has already completed so restore immediately.
    if (router.state.status === "pending") {
      unsubscribe = router.subscribe("onRendered", applyScroll)
      return () => {
        unsubscribe?.()
      }
    }
    applyScroll()
    return undefined
  }, [contentReady, router])

  useEffect(
    () => () => {
      if (tenantSlug === null) return
      if (
        matchesDestination(
          router,
          SAVED_VERSION_ROUTE_IDS,
          tenantSlug,
          roadmapId,
        )
      ) {
        if (!recordedReturnRef.current) {
          draftSession.saveReturnState(tenantSlug, roadmapId, {
            scrollY: window.scrollY,
            focusTarget: "heading",
          })
        }
        return
      }
      // Stay quiet if still on this draft route (e.g. React StrictMode effect re-run).
      if (matchesDestination(router, [DRAFT_ROUTE_ID], tenantSlug, roadmapId)) {
        return
      }
      draftSession.forgetRoadmap(tenantSlug, roadmapId)
    },
    [draftSession, roadmapId, router, tenantSlug],
  )

  const saveTarget = (focusTarget: DraftReturnFocusTarget) => {
    if (tenantSlug === null) return
    recordedReturnRef.current = true
    draftSession.saveReturnState(tenantSlug, roadmapId, {
      scrollY: window.scrollY,
      focusTarget,
    })
  }

  const recordTriggerVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("view-published-version")
  }

  const recordSeeChangesVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("see-changes")
  }

  const recordHistoryVisit = () => {
    saveTarget("snapshots")
  }

  const recordPublishRoadmapVisit = (from?: HTMLElement | null) => {
    const trigger = publishRoadmapTriggerRef?.current ?? null
    saveTarget(
      trigger !== null && from === trigger ? "publish-roadmap" : "heading",
    )
  }

  const recordPublishLatestVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("publish-latest")
  }

  return {
    recordTriggerVisit,
    recordSeeChangesVisit,
    recordHistoryVisit,
    recordPublishRoadmapVisit,
    recordPublishLatestVisit,
  }
}

/**
 * Clears held same-roadmap draft return state and save inputs if the reader leaves a
 * snapshot or a comparison for a different roadmap or section rather than returning to
 * this roadmap's draft or opening another of its snapshots or comparisons.
 */
export function useSnapshotExitCleanup(
  tenantSlug: string | null,
  roadmapId: string,
) {
  const router = useRouter()
  const { draftSession } = useHeldState()

  useEffect(
    () => () => {
      if (tenantSlug === null) return
      if (!isOnRoadmapRoute(router, tenantSlug, roadmapId)) {
        draftSession.forgetRoadmap(tenantSlug, roadmapId)
      }
    },
    [draftSession, roadmapId, router, tenantSlug],
  )
}

/**
 * Records that leaving a saved snapshot via **Return to draft to save** should restore
 * focus to the shared draft's Save split button (`STY-218` D8), keeping all return-state
 * writes inside `use-snapshot-return.ts`.
 */
export function useRecordReturnToSave(
  tenantSlug: string | null,
  roadmapId: string,
): () => void {
  const { draftSession } = useHeldState()
  return () => {
    if (tenantSlug === null) return
    draftSession.saveReturnState(tenantSlug, roadmapId, {
      scrollY: 0,
      focusTarget: "save",
    })
  }
}
