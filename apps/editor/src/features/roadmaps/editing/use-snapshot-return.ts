import { useRouter } from "@tanstack/react-router"
import { type MouseEvent, type RefObject, useEffect, useRef } from "react"

import { focusPageTarget } from "@/components/layout/main-focus"

import { useHeldState } from "./held-state-context"

type AppRouter = ReturnType<typeof useRouter>

type RoadmapRouteId =
  | "/$tenantSlug/roadmaps/$roadmapId"
  | "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId"

function matchesDestination(
  router: AppRouter,
  routeId: RoadmapRouteId,
  tenantSlug: string,
  roadmapId: string,
): boolean {
  return router.state.matches.some(
    (match) =>
      match.routeId === routeId &&
      match.params.tenantSlug === tenantSlug &&
      match.params.roadmapId === roadmapId,
  )
}

function isPrimaryPlainClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}

export interface DraftSnapshotReturnOptions {
  readonly tenantSlug: string | null
  readonly roadmapId: string
  /** Wait until items are rendered before applying saved `scrollY` (avoids clamping on cold cache). */
  readonly itemsReady: boolean
  readonly triggerRef: RefObject<HTMLAnchorElement | null>
  readonly headingRef: RefObject<HTMLHeadingElement | null>
}

/**
 * Coordinates same-tab draft state across visits to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 D1, S8):
 *
 * - On return, restores keyboard focus to the trigger (or heading if absent/stuck)
 *   and restores `scrollY` in a passive effect once the draft's items have rendered
 *   (after the router's scroll restoration, and even if the items query was garbage-
 *   collected during a long snapshot reading).
 * - On leaving the draft for a snapshot of the same roadmap (via click or browser
 *   Forward), keeps `saveInputs` and records return state; on leaving for any other
 *   route, clears both `returnState` and `saveInputs` so inputs never leak across
 *   unrelated navigations.
 */
export function useDraftSnapshotReturn({
  tenantSlug,
  roadmapId,
  itemsReady,
  triggerRef,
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
    const trigger = triggerRef.current
    const canFocusTrigger =
      returned.focusTarget === "view-published-version" &&
      trigger !== null &&
      trigger.closest('[data-stuck="true"]') === null
    focusPageTarget(canFocusTrigger ? trigger : headingRef.current, {
      preventScroll: true,
    })
  }, [draftSession, headingRef, roadmapId, tenantSlug, triggerRef])

  useEffect(() => {
    if (!itemsReady || pendingScrollYRef.current === null) return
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
  }, [itemsReady, router])

  useEffect(
    () => () => {
      if (tenantSlug === null) return
      if (
        matchesDestination(
          router,
          "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId",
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
      if (
        matchesDestination(
          router,
          "/$tenantSlug/roadmaps/$roadmapId",
          tenantSlug,
          roadmapId,
        )
      ) {
        return
      }
      draftSession.clearReturnState(tenantSlug, roadmapId)
      draftSession.clearSaveInputs(tenantSlug, roadmapId)
    },
    [draftSession, roadmapId, router, tenantSlug],
  )

  const recordTriggerVisit = (event: MouseEvent) => {
    if (tenantSlug === null || !isPrimaryPlainClick(event)) return
    recordedReturnRef.current = true
    draftSession.saveReturnState(tenantSlug, roadmapId, {
      scrollY: window.scrollY,
      focusTarget: "view-published-version",
    })
  }

  return { recordTriggerVisit }
}

/**
 * Clears held same-roadmap draft return state and save inputs if the reader leaves a
 * snapshot page for a different roadmap or section rather than returning to this
 * roadmap's draft or opening another snapshot of the same roadmap.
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
      const stayingOnRoadmap =
        matchesDestination(
          router,
          "/$tenantSlug/roadmaps/$roadmapId",
          tenantSlug,
          roadmapId,
        ) ||
        matchesDestination(
          router,
          "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId",
          tenantSlug,
          roadmapId,
        )
      if (!stayingOnRoadmap) {
        draftSession.clearReturnState(tenantSlug, roadmapId)
        draftSession.clearSaveInputs(tenantSlug, roadmapId)
      }
    },
    [draftSession, roadmapId, router, tenantSlug],
  )
}
