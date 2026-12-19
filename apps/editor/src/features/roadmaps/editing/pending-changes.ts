/**
 * The rules of pending edits (ADR-012, EPC-005 "The pending-edit store"): what an edit
 * keeps, what a fresh read or a publish drops, and how an edit finds its item again. Pure
 * functions over `RoadmapChanges`; the store applies them. A new item is added, edited
 * and removed by `domain/roadmap/new-item.ts`; how it shows is here (`shownNewItem`).
 * An item the roadmap holds is removed by `domain/roadmap/item-removal.ts`.
 *
 * Thin public facade over `./pending-changes/*` so callers depend on one stable seam.
 */

import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"

import {
  type ChangedPart,
  changedParts as summarizeChangedParts,
} from "./pending-changes/summary"

export {
  editItem,
  editRoadmap,
  type RoadmapValues,
  type SinceOpened,
  undoItem,
  undoRoadmap,
} from "./pending-changes/edits"
export {
  matchItemChanges,
  matchRemovals,
  pruneOrphanItemEdits,
  reconcileItems,
  reconcileRoadmap,
} from "./pending-changes/reconcile"
export {
  recordUserSaveUndos,
  type ReverseEdits,
} from "./pending-changes/save-undos"
export {
  settleAfterSave,
  settlePublished,
  settleReadBack,
} from "./pending-changes/settlement"
export {
  applyItemChanges,
  applyRoadmapChanges,
  blankItem,
  shownNewItem,
} from "./pending-changes/shown"
export {
  changedRoadmapFields,
  countChanges,
  hasChoiceChange,
  moveTurn,
  newItemTurn,
  pendingNewItems,
  publishesNoItems,
} from "./pending-changes/summary"
export type { ChangedPart }

/**
 * What a publish changes of what the roadmap holds: its own text first, then its items
 * in their order, each edited or removed; the edits beneath a removal are none of
 * them (STY-049 D5). The items new to it are no part of these: `changes.newItems`.
 */
export function changedParts(changes: RoadmapChanges): ChangedPart[] {
  return summarizeChangedParts(changes)
}
