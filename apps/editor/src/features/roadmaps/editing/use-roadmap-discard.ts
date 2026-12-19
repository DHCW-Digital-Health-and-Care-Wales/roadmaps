import type { TFunction } from "i18next"
import { type RefObject, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type { Roadmap } from "@/domain/roadmap/roadmap"

import type { DiscardDialogVariant } from "./discard-dialog"
import { usePendingChangesStore } from "./pending-changes-context"
import type { PendingChangesStore } from "./pending-changes-store"
import type { DiscardActionOutcome } from "./scratch-sync-policy"
import type { PublishSnapshotState } from "./use-publish-snapshot"
import type { RoadmapScratchSync } from "./use-roadmap-scratch-sync"
import type { UnpublishRoadmapState } from "./use-unpublish-roadmap"

interface UseRoadmapDiscardOptions {
  readonly roadmap: Roadmap
  readonly canDiscard: boolean
  readonly scratchSync: RoadmapScratchSync
  readonly heading: RefObject<HTMLElement | null>
  /** EPC-028: clears the retiring Google Sheets `PublishedStateNotice` when edit access ended. */
  readonly dismissPublishedStateNotice: () => void
  readonly publishSnapshot: PublishSnapshotState
  readonly unpublishRoadmap: UnpublishRoadmapState
  readonly clearDraftInputs: () => void
  readonly announce: (text: string) => void
  readonly markForbiddenDismissed: () => void
  readonly scratchNotice: () => HTMLElement | null
  readonly footFocusTarget: () => HTMLElement | null
}

type ApiDiscardEffectContext = Omit<
  UseRoadmapDiscardOptions,
  "canDiscard" | "scratchSync"
> & {
  readonly mode: DiscardDialogVariant
  readonly store: PendingChangesStore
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
        ctx.dismissPublishedStateNotice()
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

/**
 * Coordinates the confirmed Discard dialog across Google Sheets (`sheets`, retiring in
 * `EPC-028`), API private edits (`api`, `tab-only`) and unreadable scratch (`unreadable`),
 * including post-discard focus restoration and live announcements (`STY-025` S6,
 * `STY-186` 1A5/1A6).
 */
export function useRoadmapDiscard(options: UseRoadmapDiscardOptions) {
  const {
    roadmap,
    canDiscard,
    scratchSync,
    dismissPublishedStateNotice,
    scratchNotice,
    footFocusTarget,
  } = options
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
    // EPC-028: Google Sheets-mode `"sheets"` discard variant.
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
    // EPC-028: Google Sheets-mode synchronous local discard branch.
    if (controller === null) {
      if (canDiscard) {
        store.discard(roadmap.id)
        if (!roadmap.canEdit) {
          store.clearNotice(roadmap.id)
          dismissPublishedStateNotice()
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
          ...options,
          mode,
          store,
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
