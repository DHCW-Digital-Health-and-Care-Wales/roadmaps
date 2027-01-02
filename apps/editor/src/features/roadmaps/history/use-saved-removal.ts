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
 * back, or the history can't be read. An answer stands while the history is read again.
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
  if (connected && problem && !failed) setFailed(true)
  const page = query.data?.pages[0]
  if (!page) return failed ? null : undefined
  const newest = page.status === "loaded" ? page.page.saves[0] : undefined
  if (newest?.change.kind !== "removed") return null
  const { author, createdAt } = newest.snapshot
  return { title: newest.change.title, author, removedAt: createdAt }
}
