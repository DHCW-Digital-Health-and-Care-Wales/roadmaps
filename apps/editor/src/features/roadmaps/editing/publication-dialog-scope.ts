import { useState } from "react"

import type { RoadmapWriteScope } from "../hooks/use-roadmap-write-scope"
import type { ScratchSyncController } from "./scratch-sync-controller"

/**
 * A same-session 403 must survive the access recheck detaching the controller.
 * Other notices belong only to the controller generation that produced them.
 */
export function usePublicationNotice<
  T extends { kind: string; error?: string },
>(controller: ScratchSyncController | null, generation: number) {
  const [seen, setSeen] = useState({ controller, generation })
  const [current, setCurrent] = useState<{
    notice: T
    scope: RoadmapWriteScope
  } | null>(null)
  const scopeChanged =
    seen.controller !== controller || seen.generation !== generation
  if (scopeChanged) {
    setSeen({ controller, generation })
    const forbidden =
      current?.notice.kind === "forbidden" ||
      (current?.notice.kind === "failed" &&
        current.notice.error === "forbidden")
    if (!forbidden || current.scope.letGo()) setCurrent(null)
  }

  return {
    scopeChanged,
    notice: current?.notice ?? null,
    setNotice: (notice: T, scope: RoadmapWriteScope) => {
      setCurrent({ notice, scope })
    },
    dismissNotice: () => {
      setCurrent(null)
    },
  }
}
