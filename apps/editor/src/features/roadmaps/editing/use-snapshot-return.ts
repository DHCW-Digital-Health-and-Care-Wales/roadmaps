import {
  type RegisteredRouter,
  type RouteIds,
  useRouter,
} from "@tanstack/react-router"
import {
  type MouseEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { focusPageTarget } from "@/components/layout/main-focus"
import { usePinning } from "@/components/layout/pinning"
import { isPlainClick } from "@/lib/plain-click"

import type { DraftReturnFocusTarget } from "./draft-session-store"
import { useHeldState } from "./held-state-context"
import { useReturnToControl } from "./use-return-to-control"

type AppRouter = ReturnType<typeof useRouter>
type AppRouteId = RouteIds<RegisteredRouter["routeTree"]>

/** The shared draft's page, at the roadmap's own address or one of its items' (STY-315). */
const DRAFT_ROUTE_IDS = [
  "/$tenantSlug/roadmaps/$roadmapId",
  "/$tenantSlug/roadmaps/$roadmapId_/items/$itemId",
] satisfies AppRouteId[]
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
    [...DRAFT_ROUTE_IDS, ...SAVED_VERSION_ROUTE_IDS],
    tenantSlug,
    roadmapId,
  )
}

export interface DraftSnapshotReturnOptions {
  readonly tenantSlug: string | null
  readonly roadmapId: string
  /** Which visit to an item's address this is, if it is one (`useAddressVisit`, STY-315). */
  readonly itemVisit: string | undefined
  /**
   * The page has done with taking the reader to that item. Until then, as while it says that it
   * doesn't have it, going back to the item's address is no return but a visit like any other,
   * which goes there or says so again, and with focus (STY-319).
   */
  readonly itemSettledRef: RefObject<boolean>
  /** Wait until items and organisations are rendered before applying saved `scrollY`. */
  readonly contentReady: boolean
  readonly triggerRef: RefObject<HTMLAnchorElement | null>
  readonly reviewTriggerRef?: RefObject<HTMLAnchorElement | null> | undefined
  readonly snapshotsTriggerRef?: RefObject<HTMLButtonElement | null> | undefined
  readonly saveTriggerRef?: RefObject<HTMLButtonElement | null> | undefined
  readonly headingRef: RefObject<HTMLHeadingElement | null>
}

/**
 * Whether `returned` is for this visit to the draft's page: an item's address opened from a
 * saved version goes to its item, unless the reader left that visit for the version.
 */
function returnsTo(
  itemVisit: string | undefined,
  returned: { readonly itemVisit?: string | undefined } | null,
): boolean {
  return (
    returned !== null &&
    (itemVisit === undefined || returned.itemVisit === itemVisit)
  )
}

function isReturnTargetAvailable(element: HTMLElement | null): boolean {
  return element?.closest('[data-stuck="true"]') === null
}

// The intersection observer runs after the scroll. A fully passed header will
// bring History back into view without losing the reader's place.
function historyWillPin(button: Element, pinning: boolean): boolean {
  const header = button.closest('[data-slot="sticky-header"]')
  return pinning && header !== null && header.getBoundingClientRect().bottom < 0
}

/**
 * Coordinates same-tab draft state across visits to a saved snapshot of the same
 * roadmap (`draft → snapshot → Back to shared draft`, STY-188 D11, STY-229 D1, S8):
 *
 * - On return, restores focus to the trigger and the saved scroll position once
 *   items and organisations render, adjusting for a link that moved. If the trigger
 *   went away or is hidden in a pinned header, show and focus the heading at the top.
 * - After a history of an item or of the product details, the trigger is the control with
 *   the `id` recorded (`useReturnToControl`, STY-316).
 * - On leaving the draft for a snapshot or a comparison of the same roadmap (via click,
 *   history panel selection, or browser Forward), keeps `saveInputs` and history
 *   filter/position and records return state; on leaving for any other route, clears them
 *   so nothing leaks across unrelated navigations.
 */
export function useDraftSnapshotReturn({
  tenantSlug,
  roadmapId,
  itemVisit,
  itemSettledRef,
  contentReady,
  triggerRef,
  reviewTriggerRef,
  snapshotsTriggerRef,
  saveTriggerRef,
  headingRef,
}: DraftSnapshotReturnOptions) {
  const router = useRouter()
  const { draftSession } = useHeldState()
  const pinning = usePinning()
  const recordedReturnRef = useRef(false)
  const pendingScrollYRef = useRef<number | null>(null)
  const soughtIdRef = useRef<string | null>(null)
  // Read as the page mounts: the effect below takes it.
  const [returning] = useState(() =>
    returnsTo(itemVisit, draftSession.peekReturnState(tenantSlug, roadmapId)),
  )

  useEffect(() => {
    const returned = draftSession.takeReturnState(tenantSlug, roadmapId)
    if (!returned || !returnsTo(itemVisit, returned)) return
    if (typeof returned.focusTarget === "object") {
      soughtIdRef.current = returned.focusTarget.id
      pendingScrollYRef.current = returned.scrollY
      return
    }
    const trigger = (() => {
      switch (returned.focusTarget) {
        case "view-published-version":
          return triggerRef.current
        case "review":
          return reviewTriggerRef?.current ?? null
        case "snapshots":
          return snapshotsTriggerRef?.current ?? null
        case "save":
          return saveTriggerRef?.current ?? null
        case "heading":
          return null
      }
    })()
    const restoreTrigger = isReturnTargetAvailable(trigger)
    // Publication can remove the review link. Its old offset may hide the heading.
    pendingScrollYRef.current =
      restoreTrigger || returned.focusTarget === "heading"
        ? returned.scrollY
        : 0
    focusPageTarget(restoreTrigger ? trigger : headingRef.current, {
      preventScroll: true,
    })
  }, [
    draftSession,
    headingRef,
    itemVisit,
    roadmapId,
    saveTriggerRef,
    reviewTriggerRef,
    snapshotsTriggerRef,
    tenantSlug,
    triggerRef,
  ])

  // Between taking the return state above and the scroll below, as its effects run in order.
  const { controlRef, keepInView } = useReturnToControl({
    soughtIdRef,
    pendingScrollYRef,
    contentReady,
    headingRef,
  })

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
      // Product details remounts closed and the viewport may have changed size.
      // Either can leave the focused control above the restored viewport.
      const active = document.activeElement
      if (active && active === controlRef.current) {
        keepInView()
        return
      }
      if (
        active &&
        (active === triggerRef.current ||
          active === reviewTriggerRef?.current ||
          (active === snapshotsTriggerRef?.current &&
            !historyWillPin(active, pinning)))
      ) {
        active.scrollIntoView({ block: "nearest", behavior: "instant" })
      }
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
  }, [
    contentReady,
    controlRef,
    keepInView,
    pinning,
    reviewTriggerRef,
    router,
    snapshotsTriggerRef,
    triggerRef,
  ])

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
            itemVisit: itemSettledRef.current ? itemVisit : undefined,
            scrollY: window.scrollY,
            focusTarget: "heading",
          })
        }
        return
      }
      // Stay quiet if still on this draft route (e.g. React StrictMode effect re-run).
      if (matchesDestination(router, DRAFT_ROUTE_IDS, tenantSlug, roadmapId)) {
        return
      }
      draftSession.forgetRoadmap(tenantSlug, roadmapId)
    },
    [draftSession, itemSettledRef, itemVisit, roadmapId, router, tenantSlug],
  )

  const saveTarget = (focusTarget: DraftReturnFocusTarget) => {
    if (tenantSlug === null) return
    recordedReturnRef.current = true
    draftSession.saveReturnState(tenantSlug, roadmapId, {
      itemVisit: itemSettledRef.current ? itemVisit : undefined,
      scrollY: focusTarget === "heading" ? 0 : window.scrollY,
      focusTarget,
    })
  }

  const recordTriggerVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("view-published-version")
  }

  const recordReviewVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("review")
  }

  const recordHistoryVisit = () => {
    saveTarget("snapshots")
  }

  /**
   * From the history of an item or of the product details, back to the control with `id`, or to
   * the title for an item no longer on the page, which has none.
   */
  const recordContentHistoryVisit = (id: string | undefined) => {
    saveTarget(id === undefined ? "heading" : { id })
  }

  // A save notice clears on leave and Manage closes. Return to the visible title.
  const recordTransientVisit = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return
    saveTarget("heading")
  }

  return {
    /** The page opened as a return, which puts the reader back where they were. */
    returning,
    recordTriggerVisit,
    recordReviewVisit,
    recordHistoryVisit,
    recordContentHistoryVisit,
    recordTransientVisit,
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
