import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { publicationState, type Roadmap } from "@/domain/roadmap/roadmap"
import { useSessionAction } from "@/features/auth/session-action"

import { usePendingChangesStore } from "./pending-changes-context"
import type { PublishNotice } from "./pending-changes-store"
import type { ScratchSyncPhase } from "./scratch-sync-policy"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

interface LiveAnnouncement {
  readonly serial: number
  readonly text: string
}

const RECOVERY_PHASES: ReadonlySet<ScratchSyncPhase | null> = new Set([
  "sync-failed",
  "load-failed",
  "sync-invalid",
])

function nextAnnouncement(
  last: LiveAnnouncement | undefined,
  text: string,
): LiveAnnouncement {
  return { serial: (last?.serial ?? 0) + 1, text }
}

function syncAnnouncementKey(
  prev: ScratchSyncPhase | null,
  current: ScratchSyncPhase | null,
  wasLoadingLatest: boolean,
): "loadedLatest" | "synced" | null {
  if (current !== "synced" || prev === "synced") return null
  if (wasLoadingLatest) return "loadedLatest"
  return RECOVERY_PHASES.has(prev) ? "synced" : null
}

function dismissAndRefocus(
  dismiss: () => void,
  shouldRefocus: boolean,
  footFocusTarget: () => HTMLElement | null,
): void {
  dismiss()
  if (shouldRefocus) footFocusTarget()?.focus()
}

interface UsePublishingNoticesOptions {
  readonly roadmap: Roadmap
  readonly scratchSync: RoadmapScratchSync
  readonly outcome: PublishNotice | undefined
  readonly unpublishRoadmap: UnpublishRoadmapState
  readonly footFocusTarget: () => HTMLElement | null
}

/**
 * Coordinates `RoadmapPublishing`'s notice lifecycle, dismiss focus restoration,
 * `2C2`/confirmation cleanup (`STY-187` D9, D13; `STY-188` D11; `STY-229` D1),
 * and API-mode scratch-sync polite announcements and recovery actions (`1A3`, `1A4`).
 */
export function usePublishingNotices({
  roadmap,
  scratchSync,
  outcome,
  unpublishRoadmap,
  footFocusTarget,
}: UsePublishingNoticesOptions) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const { controller, snapshot: scratchSnapshot } = scratchSync
  const scratchPhase = scratchSnapshot?.phase ?? null
  const generation = scratchSnapshot?.generation ?? 0

  const [forbiddenDismissed, setForbiddenDismissed] = useState(false)
  const [announcement, setAnnouncement] = useState<LiveAnnouncement>()
  const prevScratchPhaseRef = useRef<ScratchSyncPhase | null>(scratchPhase)
  const wasLoadingLatestRef = useRef(false)
  const prevGenerationRef = useRef({ controller, generation })

  // Reset dismissed state when leaving `forbidden` so a future access loss always shows 1A4.
  if (forbiddenDismissed && scratchPhase !== "forbidden") {
    setForbiddenDismissed(false)
  }

  const savedId =
    outcome?.kind === "published" ? outcome.savedSnapshotId : undefined
  const publishedId = roadmap.draftStatus?.publication?.snapshotId

  // A recovered save has no reliable snapshot ID. Only a fully current publication
  // tells us that there is no longer anything to publish.
  const recoveredNowPublic =
    outcome?.kind === "saved-not-published" &&
    publicationState(roadmap)?.kind === "up-to-date"

  // STY-187 D9: clear stale `2C2` post-save notice when the controller resets/lets go or
  // live cache shows the saved snapshot is already published (kept in an effect so store
  // subscribers are never mutated during render).
  useEffect(() => {
    const prev = prevGenerationRef.current
    prevGenerationRef.current = { controller, generation }
    if (
      prev.controller !== controller ||
      prev.generation !== generation ||
      (recoveredNowPublic &&
        store.getSnapshot().notices.get(roadmap.id) === outcome)
    ) {
      store.clearDraftNotice(roadmap.id)
      return
    }
    if (savedId !== undefined && savedId === publishedId) {
      store.clearDraftNotice(roadmap.id, savedId)
    }
  }, [
    controller,
    generation,
    outcome,
    publishedId,
    recoveredNowPublic,
    savedId,
    roadmap.id,
    store,
  ])

  // Polite live announcements when API-mode sync recovers from a failure or Load latest completes.
  useEffect(() => {
    const prev = prevScratchPhaseRef.current
    prevScratchPhaseRef.current = scratchPhase
    if (controller === null) return

    const kind = syncAnnouncementKey(
      prev,
      scratchPhase,
      wasLoadingLatestRef.current,
    )
    if (kind === null) return
    if (kind === "loadedLatest") wasLoadingLatestRef.current = false
    setAnnouncement((last) =>
      nextAnnouncement(last, t(`roadmaps.privateEdits.announcements.${kind}`)),
    )
  }, [controller, scratchPhase, t])

  // A confirmation (including `2C2` / `saved-not-published`, STY-187 D13,
  // STY-188 D11, STY-229 D1) is for the page it was given on and clears on leave.
  useEffect(
    () => () => {
      if (store.getSnapshot().notices.get(roadmap.id)?.kind === "published") {
        store.clearNotice(roadmap.id)
      }
      store.clearDraftNotice(roadmap.id)
    },
    [store, roadmap.id],
  )

  const handleLoadLatest = () => {
    wasLoadingLatestRef.current = true
    void scratchSync.loadLatest().then(() => {
      if (controller?.getSnapshot().phase !== "synced") {
        wasLoadingLatestRef.current = false
      }
    })
  }

  const handleRetry = useSessionAction(() => {
    if (!controller) return
    void controller.retry()
  })

  return {
    announcement,
    announce: (text: string) => {
      setAnnouncement((last) => nextAnnouncement(last, text))
    },
    forbiddenDismissed,
    markForbiddenDismissed: () => {
      setForbiddenDismissed(true)
    },
    dismissForbidden: () => {
      setForbiddenDismissed(true)
      footFocusTarget()?.focus()
    },
    dismissOrphans: () => {
      controller?.dismissDroppedOrphans()
      footFocusTarget()?.focus()
    },
    dismissOutcome: () => {
      dismissAndRefocus(
        () => {
          store.clearNotice(roadmap.id)
        },
        !roadmap.canEdit && outcome?.kind !== "published",
        footFocusTarget,
      )
    },
    dismissUnpublishNotice: () => {
      dismissAndRefocus(
        unpublishRoadmap.dismissNotice,
        !roadmap.canEdit && unpublishRoadmap.notice?.kind !== "unpublished",
        footFocusTarget,
      )
    },
    handleLoadLatest,
    handleRetry,
  }
}
