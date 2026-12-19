import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useLayoutEffect, useRef, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { applyPublicationUpdate } from "@/domain/roadmap/roadmap-snapshot"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import { patchQueryData } from "../hooks/use-publish-roadmap-changes"
import {
  recheckRoadmapAccess,
  type RoadmapWriteCall,
  type RoadmapWriteScope,
  useRoadmapWriteScope,
  useRoadmapWriteSettlement,
} from "../hooks/use-roadmap-write-scope"
import {
  type SnapshotMetadataLookup,
  useSnapshotMetadataLookup,
} from "../hooks/use-snapshot-metadata-lookup"
import { RoadmapScopeContext } from "../roadmap-scope"
import { holdAfterWrite } from "../write-hold/hold-after-write"
import { roadmapPageReads } from "../write-hold/read-back"
import { useHasActiveWriteHold } from "../write-hold/write-hold-context"
import { countChanges } from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context"
import type { PublishedStateTrigger } from "./published-state-action"
import type { UnpublishRoadmapActionOutcome } from "./scratch-sync-policy"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

export type UnpublishRoadmapNoticeOutcome =
  | { readonly kind: "unpublished" }
  | { readonly kind: "already-unpublished" }
  | { readonly kind: "refresh-failed"; readonly error: AppErrorKind }
  | { readonly kind: "forbidden"; readonly editLost: boolean }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

type UnpublishRecheckState = "idle" | "rechecking" | "rechecked" | "failed"

export interface UnpublishRoadmapState {
  /** Header trigger wired into `More -> Unpublish roadmap` (`STY-218` D5). */
  readonly headerTrigger: PublishedStateTrigger
  readonly open: boolean
  readonly pending: boolean
  /** Trigger element that opened the confirmation (e.g. `More`), where Cancel returns focus. */
  readonly trigger: HTMLElement | null
  /** Roadmap snapshot refreshed right before opening confirmation. */
  readonly target: Roadmap | null
  /** Metadata of the currently published snapshot (`2B5` summary), fetched by ID if off-page. */
  readonly publishedSnapshot: SnapshotMetadataLookup
  /** Number of local private edits in this tab (plus whether server holds private edits). */
  readonly privateEditCount: number
  readonly hasServerPrivateEdits: boolean
  /** Whether the session expired while the dialog is open (`3R3`, never auto-submitting). */
  readonly expired: boolean
  readonly recheck: UnpublishRecheckState
  readonly retryRecheck: () => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: UnpublishRoadmapNoticeOutcome | null
  readonly dismissNotice: () => void
}

/**
 * API-mode `More -> Unpublish roadmap` flow (`STY-218` S3, S7, D5–D7):
 *
 * 1. Refreshes the roadmap's current publication status before opening confirmation,
 *    handling already-unpublished or lost access cleanly without opening the dialog.
 * 2. Resolves currently published snapshot metadata (from cache or by ID) for `2B5`.
 * 3. Sends `POST …/unpublish` (`{}`) through `ScratchSyncController.unpublishRoadmap`
 *    under single-replay idempotency and start-bound tenant/person scope, never writing
 *    private scratch or touching the Google Sheets toggle.
 * 4. Reconciles cached roadmap status (respecting publication precedence) and both
 *    snapshot history filters (`all` and `published`), and applies Pass 2 recovery
 *    (`3W2` write hold, `3W3` distinguishing lost `canPublish` vs lost `canEdit`,
 *    `3R3` expired-session recheck without auto-submitting).
 */
export function useUnpublishRoadmap(
  roadmap: Roadmap,
  refetchList: () => Promise<{
    isError: boolean
    error?: unknown
    data?: Roadmap | null | undefined
  }>,
): UnpublishRoadmapState {
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const auth = use(AuthContext)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const hasActiveWriteHold = useHasActiveWriteHold()
  const snapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)

  const [refreshing, setRefreshing] = useState(false)
  const [writing, setWriting] = useState(false)
  const [open, setOpen] = useState(false)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [target, setTarget] = useState<Roadmap | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [expiredInDialog, setExpiredInDialog] = useState(false)
  const [recheck, setRecheck] = useState<UnpublishRecheckState>("idle")
  const [noticeState, setNoticeState] = useState<{
    readonly notice: UnpublishRoadmapNoticeOutcome
    readonly scope: RoadmapWriteScope
  } | null>(null)

  const generation = scratchSnapshot?.generation ?? 0
  const [seenScope, setSeenScope] = useState({ controller, generation })
  if (
    seenScope.controller !== controller ||
    seenScope.generation !== generation
  ) {
    setSeenScope({ controller, generation })
    if (
      noticeState !== null &&
      (noticeState.notice.kind !== "forbidden" || noticeState.scope.letGo())
    ) {
      setNoticeState(null)
    }
    if (open && !confirmed) {
      setOpen(false)
      setTarget(null)
      setExpiredInDialog(false)
      setRecheck("idle")
    }
  }

  const sessionExpired = authState.status === "expired"
  const expired = open && (sessionExpired || expiredInDialog)

  // Close an unconfirmed dialog if the member switched or signed out cleanly.
  if (
    open &&
    !confirmed &&
    !expired &&
    (!roadmap.canPublish || controller === null)
  ) {
    setOpen(false)
    setTarget(null)
  }

  const dismissNotice = () => {
    setNoticeState(null)
  }

  const activeTarget = target ?? roadmap
  const publishedSnapshotId =
    activeTarget.draftStatus?.publication?.snapshotId ?? null
  const publishedSnapshot = useSnapshotMetadataLookup(
    open ? activeTarget : null,
    publishedSnapshotId,
    open && !expired && publishedSnapshotId !== null,
    {
      onUnauthenticated: () => {
        setExpiredInDialog(true)
        auth?.reportUnauthenticated()
      },
    },
  )

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    snapshot.publishing.has(roadmap.id)
  const privateEditCount = countChanges(snapshot.changes.get(roadmap.id))
  const hasServerPrivateEdits = activeTarget.hasScratch

  const runRecheckRef = useRef<() => void>(() => undefined)

  const recheckStatusAfterReconnect = () => {
    const scope = startScope()
    setRecheck("rechecking")
    void refetchList().then((result) => {
      if (scope.letGo()) return
      if (result.isError) {
        const appError = toAppError(result.error)
        if (appError.kind === "unauthenticated") {
          setExpiredInDialog(true)
          setRecheck("idle")
          auth?.reportUnauthenticated()
          return
        }
        setRecheck("failed")
        return
      }
      const fresh = result.data
      if (!fresh) {
        setOpen(false)
        setTarget(null)
        setRecheck("idle")
        store.removeRoadmap(roadmap.id)
        return
      }
      if (!fresh.canPublish) {
        setOpen(false)
        setTarget(null)
        setRecheck("idle")
        setNoticeState({
          notice: { kind: "forbidden", editLost: !fresh.canEdit },
          scope,
        })
        return
      }
      if (!fresh.published) {
        setOpen(false)
        setTarget(null)
        setRecheck("idle")
        setNoticeState({
          notice: { kind: "already-unpublished" },
          scope,
        })
        return
      }
      setTarget(fresh)
      setExpiredInDialog(false)
      setRecheck("rechecked")
    })
  }
  useLayoutEffect(() => {
    runRecheckRef.current = recheckStatusAfterReconnect
  })

  // `3R3`: when the same person reconnects while the dialog is open after a 401,
  // recheck access and publication status automatically — never auto-submit!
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
      runRecheckRef.current()
    }
  }, [authState.status, open, personId])

  const ask = (from?: HTMLElement | null) => {
    if (
      pending ||
      refreshing ||
      hasActiveWriteHold ||
      !roadmap.published ||
      !roadmap.canPublish ||
      controller === null
    ) {
      return
    }
    const scope = startScope()
    setTrigger(from ?? null)
    setNoticeState(null)
    setRefreshing(true)
    void refetchList()
      .then((result) => {
        if (scope.letGo()) return
        if (result.isError) {
          const appError = toAppError(result.error)
          if (appError.kind === "unauthenticated") {
            auth?.reportUnauthenticated()
            return
          }
          if (appError.kind === "forbidden") {
            void Promise.all(
              recheckRoadmapAccess(queryClient, auth, tenantSlug),
            )
            setNoticeState({
              notice: { kind: "forbidden", editLost: !roadmap.canEdit },
              scope,
            })
            return
          }
          setNoticeState({
            notice: { kind: "refresh-failed", error: appError.kind },
            scope,
          })
          return
        }
        const fresh = result.data
        if (!fresh) {
          store.removeRoadmap(roadmap.id)
          return
        }
        if (!fresh.canPublish) {
          setNoticeState({
            notice: { kind: "forbidden", editLost: !fresh.canEdit },
            scope,
          })
          return
        }
        if (!fresh.published) {
          setNoticeState({
            notice: { kind: "already-unpublished" },
            scope,
          })
          return
        }
        setTarget(fresh)
        setConfirmed(false)
        setExpiredInDialog(false)
        setRecheck("idle")
        setOpen(true)
      })
      .finally(() => {
        setRefreshing(false)
      })
  }

  const write = (currentTarget: Roadmap): Promise<boolean> => {
    if (controller === null) return Promise.resolve(true)
    const scope = startScope()
    const startedAtMs = Date.now()
    const settle = (
      result: UnpublishRoadmapActionOutcome | null,
      error: Error | null,
    ): Promise<{ readonly readBack: boolean; readonly letGo: boolean }> => {
      const call: RoadmapWriteCall = { scope, readBack: false }
      return settleWrite(result, error, call).then(() => ({
        readBack: call.readBack,
        letGo: scope.letGo(),
      }))
    }
    const hold = (answer: "landed" | "lost", readBack: boolean) =>
      holdAfterWrite(
        scope.hold,
        {
          write: "unpublished",
          reads: roadmapPageReads(roadmap.id),
          since: scope.since,
        },
        answer,
        readBack,
      )

    return controller.unpublishRoadmap(currentTarget).then(
      (result) => {
        if (
          scope.letGo() ||
          result.status === "blocked" ||
          result.status === "let-go"
        ) {
          return true
        }
        store.clearDraftNotice(roadmap.id)
        switch (result.status) {
          case "unpublished": {
            patchQueryData<readonly Roadmap[]>(
              queryClient,
              scope.keys.list(),
              (roadmaps) =>
                applyPublicationUpdate(roadmaps, result.roadmap, {
                  replayed: result.replayed,
                  startedAtMs,
                }),
            )
            return settle(result, null).then(({ readBack, letGo }) => {
              if (letGo) return true
              const holding = hold("landed", readBack)
              if (!holding) {
                setNoticeState({ notice: { kind: "unpublished" }, scope })
                return true
              }
              void holding.then(() => {
                if (scope.letGo()) return
                setNoticeState({ notice: { kind: "unpublished" }, scope })
              })
              return true
            })
          }
          case "unconfirmed":
            return settle(result, null).then(({ readBack, letGo }) => {
              if (letGo) return true
              void hold("lost", readBack)
              return true
            })
          case "roadmap-not-found":
            return settle(result, null).then(({ letGo }) => {
              if (letGo) return true
              store.removeRoadmap(roadmap.id)
              return true
            })
        }
      },
      (caught: unknown) => {
        const appError = toAppError(caught)
        if (scope.letGo()) return true
        if (appError.kind === "unauthenticated") {
          // `3R3`: keep the dialog open so the member can sign in again in a new tab
          // and recheck before reconfirming — never auto-submit!
          setExpiredInDialog(true)
          setConfirmed(false)
          auth?.reportUnauthenticated()
          return false
        }
        return settle(null, appError).then(({ letGo }) => {
          if (letGo) return true
          if (appError.kind === "forbidden") {
            store.clearDraftNotice(roadmap.id)
            const refreshed = queryClient
              .getQueryData<readonly Roadmap[]>(scope.keys.list())
              ?.find((each) => each.id === roadmap.id)
            const editLost = refreshed ? !refreshed.canEdit : false
            // When edit access was lost while local edits remain, `1A4` ScratchSyncNotice
            // carries STY-181's private-copy removal notice; when only `canPublish` ended
            // (or no local edits exist), show our targeted notice without false claims.
            if (!(
              editLost &&
              countChanges(store.getSnapshot().changes.get(roadmap.id)) > 0
            )) {
              setNoticeState({
                notice: { kind: "forbidden", editLost },
                scope,
              })
            }
            return true
          }
          setNoticeState({
            notice: { kind: "failed", error: appError.kind },
            scope,
          })
          return true
        })
      },
    )
  }

  const available =
    !pending &&
    !refreshing &&
    !hasActiveWriteHold &&
    roadmap.published &&
    roadmap.canPublish &&
    controller !== null

  return {
    headerTrigger: {
      publishing: false,
      available,
      pending: pending || refreshing,
      ask,
    },
    open,
    pending,
    trigger,
    target: activeTarget,
    publishedSnapshot,
    privateEditCount,
    hasServerPrivateEdits,
    expired,
    recheck,
    retryRecheck: recheckStatusAfterReconnect,
    cancel: () => {
      if (pending) return
      setOpen(false)
      setTarget(null)
      setExpiredInDialog(false)
      setRecheck("idle")
    },
    confirm: () => {
      if (
        !open ||
        pending ||
        expired ||
        recheck === "rechecking" ||
        recheck === "failed" ||
        hasActiveWriteHold ||
        !activeTarget.canPublish ||
        controller === null
      ) {
        return
      }
      setNoticeState(null)
      setConfirmed(true)
      setWriting(true)
      void write(activeTarget)
        .then((shouldClose) => {
          if (shouldClose) {
            setOpen(false)
            setTarget(null)
            setExpiredInDialog(false)
            setRecheck("idle")
          }
        })
        .finally(() => {
          setWriting(false)
        })
    },
    notice: noticeState?.notice ?? null,
    dismissNotice,
  }
}
