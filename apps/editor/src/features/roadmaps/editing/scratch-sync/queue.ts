import type { AppError } from "@/lib/errors"

import {
  failAction,
  finishOutcome,
  type QueuedAction,
  type QueueSettleReason,
  settleAction,
} from "../scratch-sync-policy"

/** One active action and the FIFO behind it. Auto-sync is implicit, never queued. */
export class ScratchQueue {
  busy = false
  pendingConflictCheck = false
  active: QueuedAction | null = null
  pending: QueuedAction[] = []

  hydration() {
    if (this.active?.kind === "hydrate") return this.active
    return this.pending.find((entry) => entry.kind === "hydrate")
  }

  cancel(reason: QueueSettleReason): void {
    this.pendingConflictCheck = false
    const active = this.active
    this.active = null
    const pending = this.pending
    this.pending = []
    if (active) settleAction(active, reason)
    for (const entry of pending) settleAction(entry, reason)
  }

  /**
   * When Refresh or Load latest adopts another tab's version or discards locally on
   * server absence, refuses queued Save/Discard actions made against the earlier view.
   */
  supersedeWrites(): void {
    const remaining: QueuedAction[] = []
    for (const entry of this.pending) {
      if (entry.kind === "save") {
        finishOutcome(entry, { status: "version-conflict" })
      } else if (entry.kind === "discard") {
        finishOutcome(entry, { status: "version-conflict" })
      } else {
        remaining.push(entry)
      }
    }
    this.pending = remaining
  }

  rejectPublications(appError: AppError): void {
    const remaining: QueuedAction[] = []
    for (const entry of this.pending) {
      if (
        entry.kind === "publish-snapshot" ||
        entry.kind === "unpublish-roadmap"
      ) {
        failAction(entry, appError)
      } else {
        remaining.push(entry)
      }
    }
    this.pending = remaining
  }
}
