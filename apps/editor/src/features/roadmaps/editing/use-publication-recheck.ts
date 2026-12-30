import { useEffect, useEffectEvent, useRef, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import { type AppError, toAppError } from "@/lib/errors"

import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import {
  type RoadmapWriteScope,
  useRoadmapWriteScope,
} from "../hooks/use-roadmap-write-scope"

export type PublicationRecheckStatus =
  "idle" | "rechecking" | "rechecked" | "failed"

type RefetchRoadmapOutcome = Awaited<ReturnType<RefetchRoadmap>>

/**
 * Shared branching for a refreshed roadmap read across `3R3` reconnect rechecks,
 * `Manage -> Unpublish roadmap` pre-confirm refreshes, and `403` private-edit rights
 * rechecks (`STY-218` D4, D5, D7).
 */
export function settleRefreshedRoadmap(
  result: RefetchRoadmapOutcome,
  handlers: {
    readonly onUnauthenticated: () => void
    readonly onError: (error: AppError) => void
    readonly onMissing: () => void
    readonly onForbidden: (fresh: Roadmap) => void
    readonly onFresh: (fresh: Roadmap) => void
  },
): void {
  if (result.isError) {
    const appError = toAppError(result.error)
    if (appError.kind === "unauthenticated") {
      handlers.onUnauthenticated()
      return
    }
    handlers.onError(appError)
    return
  }
  const fresh = result.data
  if (!fresh) {
    handlers.onMissing()
    return
  }
  if (!fresh.canPublish) {
    handlers.onForbidden(fresh)
    return
  }
  handlers.onFresh(fresh)
}

export interface PublicationRecheckOptions {
  readonly open: boolean
  readonly refetchRoadmap: RefetchRoadmap
  readonly onMissing: (scope: RoadmapWriteScope) => void
  readonly onForbidden: (fresh: Roadmap, scope: RoadmapWriteScope) => void
  readonly onFresh: (fresh: Roadmap, scope: RoadmapWriteScope) => void
}

export interface PublicationRecheckHandle {
  /** Whether authentication is currently expired while the dialog is open (`3R3`). */
  readonly expired: boolean
  readonly recheck: PublicationRecheckStatus
  /** Records a `401` encountered inside the dialog before `authState` propagates. */
  readonly markExpired: () => void
  /** Clears expired and recheck state when opening or closing the dialog. */
  readonly reset: () => void
  /** A fresh read. Only an explicit confirmation supplies a one-off submit callback. */
  readonly check: (verified?: (fresh: Roadmap) => void) => void
  /** Retries the post-reconnect status recheck (never auto-submitting). */
  readonly retryRecheck: () => void
}

/**
 * Shared `3R3` expired-session and post-reconnect recheck state machine for API-mode
 * publication and unpublish confirmation dialogs (`STY-218` S6, D7):
 *
 * - Keeps the dialog open on `401` while disabling Confirm.
 * - Watches a single `expired -> connected` transition for the same person and runs
 *   `refetchRoadmap` once (never auto-submitting the interrupted write).
 * - Clears `expiredInDialog` as soon as the post-reconnect recheck starts so a network
 *   or `503` failure during rechecking exposes Retry instead of trapping the user behind
 *   the expired-session alert.
 */
export function usePublicationRecheck({
  open,
  refetchRoadmap,
  onMissing,
  onForbidden,
  onFresh,
}: PublicationRecheckOptions): PublicationRecheckHandle {
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const startScope = useRoadmapWriteScope()

  const [expiredInDialog, setExpiredInDialog] = useState(false)
  const [recheck, setRecheck] = useState<PublicationRecheckStatus>("idle")
  const activeRunRef = useRef(0)

  const performRecheck = (verified?: (fresh: Roadmap) => void) => {
    const run = activeRunRef.current + 1
    activeRunRef.current = run
    const scope = startScope()
    setExpiredInDialog(false)
    setRecheck("rechecking")
    void refetchRoadmap().then((result) => {
      if (scope.letGo() || activeRunRef.current !== run) return
      settleRefreshedRoadmap(result, {
        onUnauthenticated: () => {
          setExpiredInDialog(true)
          setRecheck("idle")
        },
        onError: () => {
          setRecheck("failed")
        },
        onMissing: () => {
          setRecheck("idle")
          onMissing(scope)
        },
        onForbidden: (fresh) => {
          setRecheck("idle")
          onForbidden(fresh, scope)
        },
        onFresh: (fresh) => {
          setRecheck("rechecked")
          if (verified) verified(fresh)
          else onFresh(fresh, scope)
        },
      })
    })
  }

  const onReconnected = useEffectEvent(() => {
    performRecheck()
  })

  // Cancel any in-flight recheck if the dialog closes or unmounts.
  useEffect(() => {
    if (!open) {
      activeRunRef.current += 1
    }
  }, [open])
  useEffect(
    () => () => {
      activeRunRef.current += 1
    },
    [],
  )

  const sawAuthExpiredRef = useRef(false)
  const expiredPersonRef = useRef<string | null>(null)
  useEffect(() => {
    if (!open) {
      sawAuthExpiredRef.current = false
      expiredPersonRef.current = null
      return
    }
    if (authState.status === "expired") {
      sawAuthExpiredRef.current = true
      if (personId !== null) expiredPersonRef.current = personId
      return
    }
    if (
      sawAuthExpiredRef.current &&
      authState.status === "connected" &&
      (expiredPersonRef.current === null ||
        personId === expiredPersonRef.current)
    ) {
      sawAuthExpiredRef.current = false
      expiredPersonRef.current = null
      onReconnected()
    }
  }, [authState.status, open, personId])

  const markExpired = () => {
    setExpiredInDialog(true)
    setRecheck("idle")
  }

  const reset = () => {
    setExpiredInDialog(false)
    setRecheck("idle")
  }

  const retryRecheck = () => {
    performRecheck()
  }

  return {
    expired: open && (authState.status === "expired" || expiredInDialog),
    recheck,
    check: performRecheck,
    markExpired,
    reset,
    retryRecheck,
  }
}
