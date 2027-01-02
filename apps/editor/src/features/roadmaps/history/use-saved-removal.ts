import { useState } from "react"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { SnapshotAuthor } from "@/domain/roadmap/roadmap-snapshot"

import { useHistory } from "./use-history"

/** The save that removed an item: who made it and when, and what the item was called then. */
export interface SavedRemoval {
  readonly title: LocalisedText
  readonly author: SnapshotAuthor
  readonly removedAt: string
}

/**
 * The save that removed an item the roadmap doesn't have, by the item's history (STY-319).
 * `undefined` until that is read, while the session has ended too, and `null` where it names no
 * removal: the item was never saved here, its newest save isn't one, as when it has just come
 * back, or the history can't be read. An answer stands while the history is read again, until
 * that fails: what was read before may no longer be so.
 */
export function useSavedRemoval(
  roadmap: Pick<Roadmap, "id" | "itemsLocation">,
  itemId: string,
): SavedRemoval | null | undefined {
  const { query, problem, connected } = useHistory(roadmap, {
    kind: "item",
    id: itemId,
  })
  const [failed, setFailed] = useState(false)
  // Older saves that the open panel can't read leave the newest as it was.
  const failedNow = connected && problem !== null && !query.isFetchNextPageError
  if (failedNow && !failed) setFailed(true)
  if (query.isSuccess && failed) setFailed(false)
  if (failed) return null
  const page = query.data?.pages[0]
  if (!page) return undefined
  const newest = page.status === "loaded" ? page.page.saves[0] : undefined
  if (newest?.change.kind !== "removed") return null
  const { author, createdAt } = newest.snapshot
  return { title: newest.change.title, author, removedAt: createdAt }
}
