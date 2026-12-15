import { useQueryClient } from "@tanstack/svelte-query"

import type { PublishProblem } from "@/domain/roadmap/published-state"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  markedUpdated,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import { toAppError, type AppErrorKind } from "@/lib/errors"
import { localToday } from "@/lib/local-today"

import { useRoadmapWriteScope } from "../hooks/use-roadmap-write-scope.svelte.ts"
import { useSetRoadmapPublished } from "../hooks/use-set-roadmap-published.svelte.ts"
import {
  holdAfterWrite,
  writeAnswer,
} from "../write-hold/hold-after-write.svelte.ts"
import { roadmapPageReads } from "../write-hold/read-back"
import { discardItems, openConflicts } from "./conflicts"
import {
  countChanges,
  publishesNoItems,
  settleReadBack,
} from "./pending-changes"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context.svelte.ts"
import { publishAction, type PublishNotice } from "./pending-changes-store"
import { cachedChoiceLists, unlistedNames } from "./unlisted-names"
import { CURRENT_TEXT } from "./use-publish.svelte.ts"

/** What the last publish or unpublish of the roadmap came to, as its page says it. */
export type PublishedStateOutcomeNotice =
  | { kind: "set"; published: boolean; withChanges: boolean }
  /** Nothing was written: the roadmap changed since it was shown. */
  | { kind: "changed" }
  /** Publishing was refused, as the public site's sync would fail (S4). */
  | { kind: "unpublishable"; problems: PublishProblem[]; kept: boolean }
  | { kind: "failed"; published: boolean; error: AppErrorKind; kept: boolean }

/** What the action asks, as its dialog says it. */
interface PublishedStateQuestion {
  /** Publish, the roadmap not being published, or unpublish. */
  publishing: boolean
  /** The pending changes: they go with a publish, or stay with an unpublish. */
  changes: RoadmapChanges
  /**
   * Whether a publish leaves the public site none of the roadmap's items to show
   * (STY-042 S3): never while its items are not read.
   */
  noItems: boolean
}

export interface PublishedState {
  /** What the action now offers: publish, the roadmap not being published. */
  readonly publishing: boolean
  /** Whether the action can be chosen now. */
  readonly available: boolean
  /**
   * Whether the dialog offers "Mark as updated today" (STY-036 D10): when publishing,
   * unless a date is pending, which is published instead (S7), as `asked` has it.
   */
  readonly offersMarkUpdated: boolean
  /** Whether it is ticked: unticked each time the dialog opens. */
  readonly markUpdated: boolean
  readonly setMarkUpdated: (checked: boolean) => void
  /** Whether a write is under way. */
  readonly pending: boolean
  /** Whether the dialog asking is open. */
  readonly open: boolean
  /**
   * What the dialog asks. Whether it publishes is fixed when it opens, though the
   * roadmap's state flips under it. What goes with it follows the pending changes, as a
   * read that lands while it is open can drop one, until it is confirmed: the whole
   * question is then kept while the write runs and the dialog closes.
   */
  readonly asked: PublishedStateQuestion
  readonly ask: () => void
  readonly cancel: () => void
  readonly confirm: () => void
  readonly notice: PublishedStateOutcomeNotice | null
  readonly dismissNotice: () => void
}

/**
 * Publishing or unpublishing a roadmap from its page (STY-035): asked first, then
 * written at once. Publishing sends the roadmap's pending edits with it, through the
 * pending-edit store as a publish of them goes, so a conflict opens its review (S5, S6);
 * unpublishing leaves them pending (S7). Once the roadmap and its items are not read
 * back after a write that landed, or its answer was lost, the app is held until a
 * Refresh reads them (DEF-015), any edits sent still pending; one that landed then
 * settles and says so. What its answer reads again and holds is the tenant it was made
 * in, and once that session or tenant is let go of it changes nothing the person held:
 * no changes settle, no notice shows and nothing is held (STY-142 S2, STY-149 S3).
 * Publishing can also set the roadmap's `Last updated` to today (STY-036 D10). It is
 * still allowed when the public would see no items, which the question then says, going
 * by `items`, the roadmap's items once read (STY-042 D3). Unavailable while a write of the
 * roadmap is under way, and while a conflict is still to decide.
 */
export function usePublishedState(
  roadmap: Roadmap | (() => Roadmap),
  items?: readonly RoadmapItem[] | (() => readonly RoadmapItem[] | undefined),
): PublishedState {
  const getRoadmap = typeof roadmap === "function" ? roadmap : () => roadmap
  const getItems = typeof items === "function" ? items : () => items
  const store = usePendingChangesStore()
  const queryClient = useQueryClient()
  const startScope = useRoadmapWriteScope()
  const snapshot = usePendingChanges()
  const setter = useSetRoadmapPublished(getRoadmap, {
    currentText: CURRENT_TEXT,
  })
  let open = $state(false)
  let askedPublishing = $state<boolean | null>(null)
  let confirmed = $state.raw<PublishedStateQuestion | null>(null)
  let markUpdated = $state(false)
  let notice = $state.raw<PublishedStateOutcomeNotice | null>(null)

  const dismissNotice = () => {
    notice = null
  }
  const setMarkUpdated = (checked: boolean) => {
    markUpdated = checked
  }

  const publishing = $derived(!getRoadmap().published)
  const changes = $derived(snapshot.current.changes.get(getRoadmap().id))
  const asksToPublish = $derived(askedPublishing ?? publishing)
  const asked = $derived.by<PublishedStateQuestion>(() => {
    if (confirmed) return confirmed
    const currentItems = getItems()
    return {
      publishing: asksToPublish,
      changes: changes ?? NO_CHANGES,
      noItems:
        asksToPublish &&
        currentItems !== undefined &&
        publishesNoItems(currentItems, changes),
    }
  })
  const outcome = $derived(snapshot.current.notices.get(getRoadmap().id))
  const reviewing = $derived(
    outcome?.kind === "refused" &&
      openConflicts(outcome.conflicts, changes).length > 0,
  )
  const pending = $derived(
    setter.writing || snapshot.current.publishing.has(getRoadmap().id),
  )

  // Keep a confirmed dialog mounted until its outcome can take focus.
  $effect.pre(() => {
    if (open && !confirmed && !getRoadmap().canPublish) open = false
  })

  const write = async (
    { publishing: publishTarget }: PublishedStateQuestion,
    today: string | undefined,
  ) => {
    const currentRoadmap = getRoadmap()
    const roadmapId = currentRoadmap.id
    // Bind the starting tenant's store and scope synchronously at write start (STY-142 S2).
    const boundStore = store.current
    const now = boundStore.getSnapshot().changes.get(roadmapId)
    const sent = publishTarget && countChanges(now) > 0 ? now : undefined
    if (sent && !boundStore.startPublish(roadmapId)) return
    const kept = sent !== undefined
    const action = publishAction(currentRoadmap)
    const scope = startScope()
    const lists = cachedChoiceLists(queryClient, scope.keys)
    /** Ends a write whose session or tenant was let go of, holding nothing of it. */
    const endLetGo = () => {
      if (sent) boundStore.finishPublish(roadmapId, null)
    }
    let stored: PublishNotice | null = null
    let shown: PublishedStateOutcomeNotice | null = null
    try {
      const { outcome: result, readBack } = await setter.setPublished(
        publishTarget
          ? {
              published: true,
              changes:
                today === undefined
                  ? sent
                  : markedUpdated(sent ?? NO_CHANGES, today),
            }
          : { published: false },
        scope,
      )
      if (scope.letGo()) {
        endLetGo()
        return
      }
      const holding = holdAfterWrite(
        scope.hold,
        {
          write: publishTarget ? "published" : "unpublished",
          reads: roadmapPageReads(roadmapId),
          since: scope.since,
        },
        writeAnswer(result.status, "set"),
        readBack,
      )
      switch (result.status) {
        case "set": {
          const set: PublishedStateOutcomeNotice = {
            kind: "set",
            published: publishTarget,
            withChanges: kept,
          }
          const settle = () => {
            if (sent) {
              boundStore.update(roadmapId, (currentChanges) =>
                settleReadBack(
                  currentChanges,
                  sent,
                  queryClient.getQueryData(scope.keys.items(roadmapId)),
                ),
              )
            }
          }
          if (!holding) {
            settle()
            shown = set
            break
          }
          void holding.then(() => {
            if (scope.letGo()) return
            settle()
            notice = set
          })
          break
        }
        case "unconfirmed":
          // Held above, by `holdAfterWrite` (DEF-015).
          break
        case "refused":
          boundStore.update(roadmapId, (later) =>
            discardItems(later, result.missingItems),
          )
          stored = {
            action,
            kind: "refused",
            conflicts: result.conflicts,
            removed: result.missingItems.map(({ item, position }) => ({
              item,
              position,
            })),
          }
          break
        case "not-listed":
          // Only edits sent can name a choice, kept pending as a publish of them keeps them.
          stored = {
            action,
            kind: "not-listed",
            unlisted: unlistedNames(result.unlisted, lists),
          }
          break
        case "roadmap-not-found":
          // Its page says so in place of the roadmap, as a publish of its edits does.
          if (sent) boundStore.removeRoadmap(roadmapId)
          break
        case "changed":
          shown = { kind: "changed" }
          break
        case "unpublishable":
          shown = { kind: "unpublishable", problems: result.problems, kept }
          break
      }
    } catch (error) {
      if (scope.letGo()) {
        endLetGo()
        return
      }
      shown = {
        kind: "failed",
        published: publishTarget,
        error: toAppError(error).kind,
        kept,
      }
    }
    if (sent) boundStore.finishPublish(roadmapId, stored)
    notice = shown
  }

  return {
    get publishing() {
      return publishing
    },
    get available() {
      return !pending && !reviewing
    },
    get offersMarkUpdated() {
      return asked.publishing && !asked.changes.roadmap.lastUpdated
    },
    get markUpdated() {
      return markUpdated
    },
    setMarkUpdated,
    get pending() {
      return pending
    },
    get open() {
      return open
    },
    get asked() {
      return asked
    },
    ask: () => {
      askedPublishing = publishing
      confirmed = null
      markUpdated = false
      open = true
    },
    cancel: () => {
      if (!pending) open = false
    },
    confirm: () => {
      if (!open || pending || !getRoadmap().canPublish) return
      notice = null
      const question = asked
      confirmed = question
      const today =
        question.publishing && markUpdated ? localToday() : undefined
      void write(question, today).finally(() => {
        open = false
      })
    },
    get notice() {
      return notice
    },
    dismissNotice,
  }
}
