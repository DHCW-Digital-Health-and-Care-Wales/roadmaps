import type {
  CheckPrivateEditsOutcome,
  ReadScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"

import type { ScratchPresenceConfirmation } from "../../hooks/roadmap-queries"

export interface ControllerScratchPresenceObserver {
  /**
   * Returns a monotonic observation token for the caller's list cache so scratch reads
   * can detect when a newer list refresh supersedes a delayed GET (`STY-189` D11).
   */
  readonly readToken: () => number
  /**
   * Called after a confirmed server response establishes whether this caller holds a
   * server private scratch for this roadmap (`STY-189` D11–D13), only while the
   * controller's run generation and tenant write-hold scope remain live.
   */
  readonly confirmed: (
    hasScratch: boolean,
    confirmation: ScratchPresenceConfirmation,
  ) => void
}

/** Direct snapshot checks race the writer; only the latest confirmation can patch the list. */
export class ScratchPresence {
  sequence = 0
  readonly #observer: ControllerScratchPresenceObserver | undefined

  constructor(observer: ControllerScratchPresenceObserver | undefined) {
    this.#observer = observer
  }

  readToken(): number {
    return this.#observer?.readToken() ?? 0
  }

  reportPresence(
    hasScratch: boolean,
    confirmation: ScratchPresenceConfirmation,
  ): void {
    this.sequence += 1
    this.#observer?.confirmed(hasScratch, confirmation)
  }

  reportPresenceFromStatus(
    status: (ReadScratchOutcome | CheckPrivateEditsOutcome)["status"],
    listRevisionAtStart: number,
  ): void {
    const confirmation: ScratchPresenceConfirmation = {
      origin: "read",
      listRevisionAtStart,
    }
    if (
      status === "loaded" ||
      status === "present" ||
      status === "unreadable"
    ) {
      this.reportPresence(true, confirmation)
    } else if (status === "absent") {
      this.reportPresence(false, confirmation)
    }
  }
}
