import { useState } from "react"

import type { VersionChange } from "@/domain/roadmap/compare-versions"

import { changeTargetId } from "./change-positions"

/** Which cards of **Before and after** are turned to their older side (STY-290 S4). */
export interface TurnedCards {
  readonly isTurned: (change: VersionChange) => boolean
  readonly turn: (change: VersionChange) => void
}

/** Cards that all show the newer version at first, and stay turned in another layout. */
export function useTurnedCards(): TurnedCards {
  const [turned, setTurned] = useState<ReadonlySet<string>>(() => new Set())
  return {
    isTurned: (change) => turned.has(changeTargetId(change)),
    turn: (change) => {
      const id = changeTargetId(change)
      setTurned((current) => {
        const next = new Set(current)
        if (!next.delete(id)) next.add(id)
        return next
      })
    },
  }
}
