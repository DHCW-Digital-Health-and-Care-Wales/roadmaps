import {
  type RegisteredRouter,
  type RouteIds,
  useRouter,
} from "@tanstack/react-router"
import { type MouseEvent, type RefObject, useEffect, useRef } from "react"

import { focusPageTarget } from "@/components/layout/main-focus"

import { useHeldState } from "./held-state-context"

type AppRouter = ReturnType<typeof useRouter>
type AppRouteId = RouteIds<RegisteredRouter["routeTree"]>

const DRAFT_ROUTE_ID = "/$tenantSlug/roadmaps/$roadmapId" satisfies AppRouteId
const SNAPSHOT_ROUTE_ID =
  "/$tenantSlug/roadmaps/$roadmapId_/snapshots/$snapshotId" satisfies AppRouteId

function matchesDestination(
  router: AppRouter,
  routeId: typeof DRAFT_ROUTE_ID | typeof SNAPSHOT_ROUTE_ID,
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

function isOnRoadmapRoute(
  router: AppRouter,
  tenantSlug: string,
  roadmapId: string,
): boolean {
  return (
    matchesDestination(router, DRAFT_ROUTE_ID, tenantSlug, roadmapId) ||
    matchesDestination(router, SNAPSHOT_ROUTE_ID, tenantSlug, roadmapId)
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
  /** Wait until items and organisations are rendered before applying saved `scrollY`. */
  readonly contentReady: boolean
  readonly triggerRef: RefObject<HTMLAnchorElement | null>
  readonly headingRef: RefObject<HTMLHeadingElement | null>
}

/**
 * Coordinates same-tab draft state across visits to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 D1, S8):
 *
 * - On return, restores keyboard focus to the trigger (or heading if absent/stuck)
 *   and restores `scrollY` once the draft's items and organisations have rendered
 *   (after TanStack Router's `scrollRestoration` `onRendered` reset, and even if the
 *   queries were garbage-collected during a long snapshot reading).
 * - On leaving the draft for a snapshot of the same roadmap (via click or browser
 *   Forward), keeps `saveInputs` and records return state; on leaving for any other
 *   route, clears both `returnState` and `saveInputs` so inputs never leak across
 *   unrelated navigations.
 */
export function useDraftSnapshotReturn({
  tenantSlug,
  roadmapId,
  contentReady,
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
        matchesDestination(router, SNAPSHOT_ROUTE_ID, tenantSlug, roadmapId)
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
      if (matchesDestination(router, DRAFT_ROUTE_ID, tenantSlug, roadmapId)) {
        return
      }
      draftSession.forgetRoadmap(tenantSlug, roadmapId)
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
      if (!isOnRoadmapRoute(router, tenantSlug, roadmapId)) {
        draftSession.forgetRoadmap(tenantSlug, roadmapId)
      }
    },
    [draftSession, roadmapId, router, tenantSlug],
  )
}
