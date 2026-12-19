import { useQueryClient } from "@tanstack/react-query"
import { use, useEffect, useLayoutEffect, useRef, useState } from "react"

import { heldApiSessionOf } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  applyPublicationUpdate,
  publicSnapshotItemCount,
  type EffectiveSnapshotStatus,
  type RoadmapSnapshotDetail,
  type RoadmapSnapshotMetadata,
} from "@/domain/roadmap/roadmap-snapshot"
import { AuthContext } from "@/features/auth/auth-context"
import { useAuth } from "@/features/auth/use-auth"
import { type AppErrorKind, toAppError } from "@/lib/errors"

import {
  cachedSnapshotMetadata,
  snapshotKeysFor,
} from "../hooks/snapshot-queries"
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
import type { PublishSnapshotActionOutcome } from "./scratch-sync-policy"
import {
  useScratchSyncController,
  useScratchSyncSnapshot,
} from "./use-scratch-sync"

type SnapshotPrivateEditsStatus =
  | { readonly kind: "none" }
  | { readonly kind: "checking" }
  | { readonly kind: "local-synced"; readonly count: number }
  | { readonly kind: "local-unsynced"; readonly count: number }
  | { readonly kind: "server-present" }
  /** Direct-visit private-edit read failed while access and publication are known (`S8`). */
  | { readonly kind: "check-failed" }

type SnapshotPublishConflict =
  | {
      readonly kind: "replaced"
      readonly publishedSnapshotId: string
      readonly publishedAt: string
    }
  | { readonly kind: "unpublished" }
  | { readonly kind: "already-published" }

export type SnapshotPublishNoticeOutcome =
  | { readonly kind: "published" }
  | { readonly kind: "snapshot-unreadable" }
  | {
      readonly kind: "forbidden"
      readonly editLost: boolean
      readonly hasLocalEdits: boolean
    }
  | { readonly kind: "failed"; readonly error: AppErrorKind }

type SnapshotPublishRecheckState =
  "idle" | "rechecking" | "rechecked" | "failed"

export interface SnapshotPublicationReviewState {
  readonly open: boolean
  readonly pending: boolean
  readonly canOpen: boolean
  readonly publicItemCount: number
  readonly expectedPublishedSnapshotId: string | null
  readonly expectedPublishedAt: string | undefined
  readonly effectiveIsLatestDraft: boolean
  /** `true` when a newer shared draft was saved after this dialog opened (`D6`). */
  readonly staleLatestWording: boolean
  readonly replacedSnapshot: SnapshotMetadataLookup
  readonly latestDraftMetadata: RoadmapSnapshotMetadata | undefined
  readonly privateEdits: SnapshotPrivateEditsStatus
  readonly conflict: SnapshotPublishConflict | null
  readonly expired: boolean
  readonly recheck: SnapshotPublishRecheckState
  readonly hasActiveWriteHold: boolean
  readonly trigger: HTMLElement | null
  readonly ask: (from?: HTMLElement | null) => void
  readonly retryPrivateEditsCheck: () => void
  readonly retryRecheck: () => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: SnapshotPublishNoticeOutcome | null
  readonly dismissNotice: () => void
}

/**
 * Exact-version publication confirmation and Pass 2 recovery on a saved snapshot page
 * (`STY-218` S3, S4, S7, S8, D3–D7):
 *
 * - Resolves replaced-version metadata from cache or by ID (`D3`) without blocking on a
 *   non-`401` lookup failure.
 * - Checks both local (`PendingChangesStore`) and server (`GET …/scratch`) private edits
 *   even on direct snapshot visits (`S4`, `D4`); enters `S8` retryable warning only when
 *   access and publication status are known, session is not expired, and no write hold
 *   is active (`D4`).
 * - Sends `POST …/publish` with `{ snapshotId, expectedPublishedSnapshotId }` (explicit
 *   `null` on first publish) through `ScratchSyncController.publishSnapshot` under
 *   single-replay idempotency (`D6`, `D7`).
 * - Handles `409 roadmap.publication_conflict` (`3W1`/`3W4`/already-published) in-place
 *   keeping the reviewed version selected and requiring fresh confirmation (`S7`, `D6`),
 *   `409 roadmap.snapshot_unreadable` (`3R2`), `401` expired session (`3R3`, never
 *   auto-submitting), `403` access loss (`3W3`, distinguishing lost `canEdit` vs
 *   `canPublish` alone), and `3W2` lost-answer write holds.
 */
export function useSnapshotPublicationReview({
  roadmap,
  snapshot,
  status,
  refetchRoadmap,
}: {
  readonly roadmap: Roadmap
  readonly snapshot: RoadmapSnapshotDetail
  readonly status: EffectiveSnapshotStatus
  readonly refetchRoadmap: () => Promise<{
    isError: boolean
    error?: unknown
    data?: Roadmap | null | undefined
  }>
}): SnapshotPublicationReviewState {
  const queryClient = useQueryClient()
  const tenantSlug = use(RoadmapScopeContext)
  const auth = use(AuthContext)
  const { state: authState } = useAuth()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const keys = snapshotKeysFor(personId, tenantSlug)
  const store = usePendingChangesStore()
  const pendingSnapshot = usePendingChanges()
  const controller = useScratchSyncController(roadmap.id)
  const scratchSnapshot = useScratchSyncSnapshot(controller)
  const startScope = useRoadmapWriteScope()
  const settleWrite = useRoadmapWriteSettlement(roadmap.id)
  const hasActiveWriteHold = useHasActiveWriteHold()

  const [open, setOpen] = useState(false)
  const [writing, setWriting] = useState(false)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const [expectedPublishedId, setExpectedPublishedId] = useState<string | null>(
    null,
  )
  const [expectedPublishedAt, setExpectedPublishedAt] = useState<
    string | undefined
  >(undefined)
  const [openedAsLatestDraft, setOpenedAsLatestDraft] = useState(false)
  const [discoveredLatestId, setDiscoveredLatestId] = useState<
    string | undefined
  >(undefined)
  const [privateEdits, setPrivateEdits] = useState<SnapshotPrivateEditsStatus>({
    kind: "none",
  })
  const [conflict, setConflict] = useState<SnapshotPublishConflict | null>(null)
  const [expiredInDialog, setExpiredInDialog] = useState(false)
  const [recheck, setRecheck] = useState<SnapshotPublishRecheckState>("idle")
  const [noticeState, setNoticeState] = useState<{
    readonly notice: SnapshotPublishNoticeOutcome
    readonly scope: RoadmapWriteScope
  } | null>(null)

  const checkAbortRef = useRef<AbortController | null>(null)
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
    if (open && !writing) {
      setOpen(false)
      setConflict(null)
      setExpiredInDialog(false)
      setRecheck("idle")
    }
  }

  const sessionExpired = authState.status === "expired"
  const expired = open && (sessionExpired || expiredInDialog)

  if (
    open &&
    !writing &&
    !expired &&
    (!roadmap.canPublish || controller === null)
  ) {
    setOpen(false)
    setConflict(null)
  }

  // Abort any in-flight private-edits check when the dialog closes or unmounts.
  // Keep close and unmount in separate effects so opening (`false -> true`) never
  // aborts the fresh check started inside `ask()`.
  useEffect(() => {
    if (!open) {
      checkAbortRef.current?.abort()
      checkAbortRef.current = null
    }
  }, [open])
  useEffect(
    () => () => {
      checkAbortRef.current?.abort()
      checkAbortRef.current = null
    },
    [],
  )

  const liveLatestId =
    discoveredLatestId ?? roadmap.draftStatus?.latestSnapshotId
  const effectiveIsLatestDraft =
    liveLatestId !== undefined
      ? liveLatestId === snapshot.id
      : status.isLatestDraft
  const staleLatestWording = openedAsLatestDraft && !effectiveIsLatestDraft

  // If a background read confirms this snapshot is already published while the dialog is open,
  // switch calmly to the already-published conflict state without claiming a new publication.
  const livePublication = roadmap.draftStatus?.publication ?? null
  if (
    open &&
    !writing &&
    livePublication?.snapshotId === snapshot.id &&
    conflict?.kind !== "already-published"
  ) {
    setConflict({ kind: "already-published" })
    setExpectedPublishedId(livePublication.snapshotId)
    setExpectedPublishedAt(livePublication.publishedAt)
  }

  const replacedSnapshot = useSnapshotMetadataLookup(
    open ? roadmap : null,
    expectedPublishedId,
    open &&
      !expired &&
      expectedPublishedId !== null &&
      expectedPublishedId !== snapshot.id,
    {
      onUnauthenticated: () => {
        setExpiredInDialog(true)
        auth?.reportUnauthenticated()
      },
    },
  )

  const latestDraftMetadata =
    open && !effectiveIsLatestDraft && liveLatestId !== undefined
      ? cachedSnapshotMetadata(queryClient, keys, roadmap.id, liveLatestId)
      : undefined

  const dismissNotice = () => {
    setNoticeState(null)
  }

  const runPrivateEditsCheck = (
    targetRoadmap: Roadmap = roadmap,
    scopeOverride?: RoadmapWriteScope,
  ) => {
    checkAbortRef.current?.abort()
    checkAbortRef.current = null

    const localChanges = store.getSnapshot().changes.get(targetRoadmap.id)
    const localCount = countChanges(localChanges)
    const phase = controller?.getSnapshot().phase ?? null

    if (localCount > 0) {
      setPrivateEdits(
        phase === "sync-failed" || phase === "sync-invalid"
          ? { kind: "local-unsynced", count: localCount }
          : { kind: "local-synced", count: localCount },
      )
      return
    }
    if (phase === "unreadable" || phase === "stale-conflict") {
      setPrivateEdits({ kind: "server-present" })
      return
    }
    if (!targetRoadmap.canEdit || controller === null) {
      setPrivateEdits({ kind: "none" })
      return
    }
    if (hasActiveWriteHold) {
      setPrivateEdits({ kind: "none" })
      return
    }

    const scope = scopeOverride ?? startScope()
    const abort = new AbortController()
    checkAbortRef.current = abort
    setPrivateEdits({ kind: "checking" })

    void controller
      .checkPrivateEdits(targetRoadmap, { signal: abort.signal })
      .then(
        (outcome) => {
          if (abort.signal.aborted || scope.letGo()) return
          switch (outcome.status) {
            case "present":
            case "unreadable":
              setPrivateEdits({ kind: "server-present" })
              return
            case "absent":
              setPrivateEdits({ kind: "none" })
              return
            case "not-found":
              setOpen(false)
              store.removeRoadmap(targetRoadmap.id)
              return
          }
        },
        (caught: unknown) => {
          if (abort.signal.aborted || scope.letGo()) return
          const appError = toAppError(caught)
          if (appError.kind === "unauthenticated") {
            // `D4`: S8 never bypasses an expired session.
            setExpiredInDialog(true)
            setPrivateEdits({ kind: "none" })
            auth?.reportUnauthenticated()
            return
          }
          if (appError.kind === "forbidden") {
            // `D4`: S8 never bypasses access checks; recheck rights (`3W3`).
            void Promise.all([
              refetchRoadmap(),
              ...recheckRoadmapAccess(queryClient, auth, tenantSlug),
            ]).then(([refreshedResult]) => {
              if (scope.letGo()) return
              if (refreshedResult.isError) {
                const recheckError = toAppError(refreshedResult.error)
                if (recheckError.kind === "unauthenticated") {
                  setExpiredInDialog(true)
                  setPrivateEdits({ kind: "none" })
                  auth?.reportUnauthenticated()
                  return
                }
                setOpen(false)
                setNoticeState({
                  notice: {
                    kind: "forbidden",
                    editLost: false,
                    hasLocalEdits: false,
                  },
                  scope,
                })
                return
              }
              const refreshed = refreshedResult.data
              if (!refreshed) {
                setOpen(false)
                store.removeRoadmap(targetRoadmap.id)
                return
              }
              if (!refreshed.canPublish) {
                setOpen(false)
                const hasLocal =
                  countChanges(
                    store.getSnapshot().changes.get(targetRoadmap.id),
                  ) > 0
                if (!refreshed.canEdit) {
                  void controller.syncAccess(refreshed, [])
                }
                setNoticeState({
                  notice: {
                    kind: "forbidden",
                    editLost: !refreshed.canEdit,
                    hasLocalEdits: hasLocal,
                  },
                  scope,
                })
                return
              }
              // Edit access ended while publish access remained: no private edits can exist.
              setPrivateEdits({ kind: "none" })
            })
            return
          }
          // `S8`: only allow publishing with warning when access and publication status
          // are known (`hasActiveWriteHold` was already ruled out before starting, `D4`).
          if (
            targetRoadmap.canPublish &&
            targetRoadmap.draftStatus !== undefined
          ) {
            setPrivateEdits({ kind: "check-failed" })
            return
          }
          setOpen(false)
          setNoticeState({
            notice: { kind: "failed", error: appError.kind },
            scope,
          })
        },
      )
      .finally(() => {
        if (checkAbortRef.current === abort) checkAbortRef.current = null
      })
  }

  const runRecheckRef = useRef<() => void>(() => undefined)

  const recheckAfterReconnect = () => {
    const scope = startScope()
    setRecheck("rechecking")
    void refetchRoadmap().then((result) => {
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
        setRecheck("idle")
        store.removeRoadmap(roadmap.id)
        return
      }
      if (!fresh.canPublish) {
        setOpen(false)
        setRecheck("idle")
        const hasLocal =
          countChanges(store.getSnapshot().changes.get(roadmap.id)) > 0
        if (!fresh.canEdit) {
          void controller?.syncAccess(fresh, [])
        }
        setNoticeState({
          notice: {
            kind: "forbidden",
            editLost: !fresh.canEdit,
            hasLocalEdits: hasLocal,
          },
          scope,
        })
        return
      }
      const freshPublication = fresh.draftStatus?.publication ?? null
      setDiscoveredLatestId(fresh.draftStatus?.latestSnapshotId)
      setExpectedPublishedId(freshPublication?.snapshotId ?? null)
      setExpectedPublishedAt(freshPublication?.publishedAt)
      if (freshPublication?.snapshotId === snapshot.id) {
        setConflict({ kind: "already-published" })
      } else {
        setConflict(null)
      }
      setExpiredInDialog(false)
      setRecheck("rechecked")
      runPrivateEditsCheck(fresh, scope)
    })
  }
  useLayoutEffect(() => {
    runRecheckRef.current = recheckAfterReconnect
  })

  // `3R3`: when the same person signs back in after a 401 during confirmation, recheck
  // access, publication status and private edits automatically — never auto-submit!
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

  const pending =
    writing ||
    scratchSnapshot?.phase === "saving" ||
    pendingSnapshot.publishing.has(roadmap.id)

  const canOpen =
    roadmap.canPublish &&
    !status.isPublished &&
    controller !== null &&
    !hasActiveWriteHold

  const ask = (from?: HTMLElement | null) => {
    if (pending || !canOpen) return
    const currentPublication = roadmap.draftStatus?.publication ?? null
    setNoticeState(null)
    setTrigger(from ?? null)
    setExpectedPublishedId(currentPublication?.snapshotId ?? null)
    setExpectedPublishedAt(currentPublication?.publishedAt)
    setOpenedAsLatestDraft(status.isLatestDraft)
    setDiscoveredLatestId(roadmap.draftStatus?.latestSnapshotId)
    setConflict(null)
    setExpiredInDialog(false)
    setRecheck("idle")
    setOpen(true)
    runPrivateEditsCheck(roadmap)
  }

  const write = (expectedId: string | null): Promise<boolean> => {
    if (controller === null) return Promise.resolve(true)
    const scope = startScope()
    const startedAtMs = Date.now()
    const settle = (
      result: PublishSnapshotActionOutcome | null,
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
          write: "published",
          reads: roadmapPageReads(roadmap.id),
          since: scope.since,
        },
        answer,
        readBack,
      )

    return controller
      .publishSnapshot(roadmap, {
        snapshotId: snapshot.id,
        expectedPublishedSnapshotId: expectedId,
      })
      .then(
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
            case "published": {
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
                  setNoticeState({ notice: { kind: "published" }, scope })
                  return true
                }
                void holding.then(() => {
                  if (scope.letGo()) return
                  setNoticeState({ notice: { kind: "published" }, scope })
                })
                return true
              })
            }
            case "changed": {
              // `S7` (`3W1`/`3W4`, `D6`): refresh current status, keep this snapshot
              // selected in the dialog and require fresh confirmation (or show
              // already-published calmly without claiming a new publication).
              patchQueryData<readonly Roadmap[]>(
                queryClient,
                scope.keys.list(),
                (roadmaps) =>
                  applyPublicationUpdate(roadmaps, result.roadmap, {
                    replayed: false,
                  }),
              )
              return settle(result, null).then(({ letGo }) => {
                if (letGo) return true
                const freshPub = result.roadmap.draftStatus?.publication ?? null
                setDiscoveredLatestId(
                  result.roadmap.draftStatus?.latestSnapshotId,
                )
                setExpectedPublishedId(freshPub?.snapshotId ?? null)
                setExpectedPublishedAt(freshPub?.publishedAt)
                if (freshPub?.snapshotId === snapshot.id) {
                  setConflict({ kind: "already-published" })
                } else if (freshPub !== null) {
                  setConflict({
                    kind: "replaced",
                    publishedSnapshotId: freshPub.snapshotId,
                    publishedAt: freshPub.publishedAt,
                  })
                } else {
                  setConflict({ kind: "unpublished" })
                }
                return false
              })
            }
            case "snapshot-unreadable":
              return settle(result, null).then(({ letGo }) => {
                if (letGo) return true
                setNoticeState({
                  notice: { kind: "snapshot-unreadable" },
                  scope,
                })
                return true
              })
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
            // `3R3`: keep selected snapshot and dialog on screen; recheck on reconnect,
            // never auto-submit!
            setExpiredInDialog(true)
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
              const hasLocalEdits =
                countChanges(store.getSnapshot().changes.get(roadmap.id)) > 0
              if (editLost && refreshed !== undefined) {
                void controller.syncAccess(refreshed, [])
              }
              setNoticeState({
                notice: { kind: "forbidden", editLost, hasLocalEdits },
                scope,
              })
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

  return {
    open,
    pending,
    canOpen,
    publicItemCount: publicSnapshotItemCount(snapshot.items),
    expectedPublishedSnapshotId: expectedPublishedId,
    expectedPublishedAt,
    effectiveIsLatestDraft,
    staleLatestWording,
    replacedSnapshot,
    latestDraftMetadata,
    privateEdits,
    conflict,
    expired,
    recheck,
    hasActiveWriteHold,
    trigger,
    ask,
    retryPrivateEditsCheck: () => {
      if (!open || pending || expired) return
      runPrivateEditsCheck(roadmap)
    },
    retryRecheck: recheckAfterReconnect,
    cancel: () => {
      if (pending) return
      setOpen(false)
      setConflict(null)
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
        privateEdits.kind === "checking" ||
        conflict?.kind === "already-published" ||
        hasActiveWriteHold ||
        !roadmap.canPublish ||
        controller === null
      ) {
        return
      }
      setNoticeState(null)
      setWriting(true)
      void write(expectedPublishedId)
        .then((shouldClose) => {
          if (shouldClose) {
            setOpen(false)
            setConflict(null)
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
