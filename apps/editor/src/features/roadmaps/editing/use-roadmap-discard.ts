import type { TFunction } from "i18next"
import { type RefObject, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { DiscardDialogVariant } from "./discard-dialog"
import { usePendingChangesStore } from "./pending-changes-context"
import type { PendingChangesStore } from "./pending-changes-store"
import type { DiscardActionOutcome } from "./scratch-sync-policy"
import type { PublishSnapshotState } from "./use-publish-snapshot"
import type { PublishedState } from "./use-published-state"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

interface ApiDiscardEffectContext {
  readonly mode: DiscardDialogVariant
  readonly roadmap: Pick<Roadmap, "id" | "canEdit">
  readonly store: PendingChangesStore
  readonly publishedState: PublishedState
  readonly publishSnapshot: PublishSnapshotState
  readonly unpublishRoadmap: UnpublishRoadmapState
  readonly clearDraftInputs: () => void
  readonly announce: (text: string) => void
  readonly markForbiddenDismissed: () => void
  readonly heading: RefObject<HTMLElement | null>
  readonly scratchNotice: () => HTMLElement | null
  readonly footFocusTarget: () => HTMLElement | null
  readonly t: TFunction
}

function applyApiDiscardOutcome(
  result: DiscardActionOutcome,
  ctx: ApiDiscardEffectContext,
): () => HTMLElement | null {
  switch (result.status) {
    case "discarded":
      ctx.clearDraftInputs()
      if (ctx.mode === "tab-only" || !ctx.roadmap.canEdit) {
        ctx.store.clearNotice(ctx.roadmap.id)
        ctx.publishedState.dismissNotice()
        ctx.publishSnapshot.dismissNotice()
        ctx.unpublishRoadmap.dismissNotice()
        ctx.markForbiddenDismissed()
        ctx.announce(
          ctx.t("roadmaps.privateEdits.announcements.discardedTabOnly"),
        )
      } else {
        ctx.announce(ctx.t("roadmaps.privateEdits.announcements.discarded"))
      }
      return () => ctx.heading.current
    case "already-saved":
      ctx.clearDraftInputs()
      ctx.announce(ctx.t("roadmaps.privateEdits.announcements.alreadySaved"))
      return () => ctx.heading.current
    case "version-conflict":
      return () => ctx.scratchNotice() ?? ctx.footFocusTarget()
    default:
      return () => ctx.footFocusTarget()
  }
}

interface UseRoadmapDiscardOptions {
  readonly roadmap: Roadmap
  readonly canDiscard: boolean
  readonly scratchSync: RoadmapScratchSync
  readonly heading: RefObject<HTMLElement | null>
  readonly publishedState: PublishedState
  readonly publishSnapshot: PublishSnapshotState
  readonly unpublishRoadmap: UnpublishRoadmapState
  readonly clearDraftInputs: () => void
  readonly announce: (text: string) => void
  readonly markForbiddenDismissed: () => void
  readonly scratchNotice: () => HTMLElement | null
  readonly footFocusTarget: () => HTMLElement | null
}

/**
 * Coordinates the confirmed Discard dialog across Google Sheets (`sheets`), API private
 * edits (`api`, `tab-only`) and unreadable scratch (`unreadable`), including post-discard
 * focus restoration and live announcements (`STY-025` S6, `STY-186` 1A5/1A6).
 */
export function useRoadmapDiscard({
  roadmap,
  canDiscard,
  scratchSync,
  heading,
  publishedState,
  publishSnapshot,
  unpublishRoadmap,
  clearDraftInputs,
  announce,
  markForbiddenDismissed,
  scratchNotice,
  footFocusTarget,
}: UseRoadmapDiscardOptions) {
  const { t } = useTranslation()
  const store = usePendingChangesStore()
  const {
    controller,
    snapshot: scratchSnapshot,
    discardHeld: scratchHoldsDiscard,
  } = scratchSync
  const scratchPhase = scratchSnapshot?.phase ?? null

  const [discardMode, setDiscardMode] = useState<DiscardDialogVariant | null>(
    null,
  )
  const [discardBusy, setDiscardBusy] = useState(false)
  const discardFocusRef = useRef<(() => HTMLElement | null) | null>(null)

  const openOrdinaryDiscard = () => {
    if (!canDiscard || scratchHoldsDiscard) return
    discardFocusRef.current = null
    if (controller === null) {
      setDiscardMode("sheets")
      return
    }
    setDiscardMode(
      scratchPhase === "forbidden" || !roadmap.canEdit ? "tab-only" : "api",
    )
  }

  const openUnreadableDiscard = () => {
    if (controller === null || scratchPhase !== "unreadable") return
    discardFocusRef.current = null
    setDiscardMode("unreadable")
  }

  const handleConfirmDiscard = async () => {
    if (discardMode === null || discardBusy) return
    if (controller === null) {
      if (canDiscard) {
        store.discard(roadmap.id)
        if (!roadmap.canEdit) {
          store.clearNotice(roadmap.id)
          publishedState.dismissNotice()
        }
      }
      setDiscardMode(null)
      return
    }

    const mode = discardMode
    setDiscardBusy(true)
    const request =
      mode === "unreadable"
        ? controller.discardUnreadable()
        : controller.discard()

    await request
      .then((result) => {
        discardFocusRef.current = applyApiDiscardOutcome(result, {
          mode,
          roadmap,
          store,
          publishedState,
          publishSnapshot,
          unpublishRoadmap,
          clearDraftInputs,
          announce,
          markForbiddenDismissed,
          heading,
          scratchNotice,
          footFocusTarget,
          t,
        })
      })
      .catch(() => {
        discardFocusRef.current = () => scratchNotice() ?? footFocusTarget()
      })
      .finally(() => {
        setDiscardBusy(false)
        setDiscardMode(null)
      })
  }

  return {
    discardMode,
    discardBusy,
    openOrdinaryDiscard,
    openUnreadableDiscard,
    confirmDiscard: () => {
      void handleConfirmDiscard()
    },
    cancelDiscard: () => {
      if (!discardBusy) setDiscardMode(null)
    },
    finalFocus: () => discardFocusRef.current?.() ?? footFocusTarget() ?? true,
  }
}

export type RoadmapDiscard = ReturnType<typeof useRoadmapDiscard>
