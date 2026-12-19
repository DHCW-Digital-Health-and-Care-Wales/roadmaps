import type {
  CheckPrivateEditsOutcome,
  ReadScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"

import type { ScratchPresenceConfirmation } from "../../hooks/roadmap-queries"

import type { ControllerScratchPresenceObserver } from "./contract"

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
