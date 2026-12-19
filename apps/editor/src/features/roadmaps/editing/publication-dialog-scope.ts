import type { RoadmapWriteScope } from "../hooks/use-roadmap-write-scope"
import type { ScratchSyncController } from "./scratch-sync-controller"

/** How a publication confirmation dialog settles once its write promise completes. */
export type PublicationDialogSettlement = "close" | "keep-open" | "expired"

/** Controller identity and reset generation tracked by publication dialog reducers. */
export interface PublicationControllerScope {
  readonly controller: ScratchSyncController | null
  readonly generation: number
}

export function isSameControllerScope(
  a: PublicationControllerScope,
  b: PublicationControllerScope,
): boolean {
  return a.controller === b.controller && a.generation === b.generation
}

/** Publication outcome notice paired with the write scope that produced it. */
export interface ScopedPublicationNotice<TNotice> {
  readonly notice: TNotice
  readonly scope: RoadmapWriteScope
}

/**
 * Clears stale notices across controller resets/let-go while keeping a same-session
 * `403` publish refusal visible when its access recheck subsequently removes edit
 * rights and detaches the controller (`STY-187` D9, `STY-218` D7). Takes `noticeLetGo`
 * pre-evaluated in render so callers' reducers stay strictly pure.
 */
export function retainPublicationNotice<TNotice>(
  current: ScopedPublicationNotice<TNotice> | null,
  isForbiddenNotice: (notice: TNotice) => boolean,
  noticeLetGo: boolean,
): ScopedPublicationNotice<TNotice> | null {
  if (current === null) return null
  return isForbiddenNotice(current.notice) && !noticeLetGo ? current : null
}
