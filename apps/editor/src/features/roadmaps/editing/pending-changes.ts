/**
 * The rules of pending edits (ADR-012, EPC-005 "The pending-edit store"): what an edit
 * keeps, what a fresh read or a publish drops, and how an edit finds its item again. Pure
 * functions over `RoadmapChanges`; the store applies them. A new item is added, edited
 * and removed by `domain/roadmap/new-item.ts`; how it shows is here (`shownNewItem`).
 * An item the roadmap holds is removed by `domain/roadmap/item-removal.ts`.
 *
 * Thin public facade over `./pending-changes/*` so callers depend on one stable seam.
 */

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
  type ChangedPart,
  changedParts,
  changedRoadmapFields,
  countChanges,
  hasChoiceChange,
  moveTurn,
  newItemTurn,
  pendingNewItems,
  publishesNoItems,
} from "./pending-changes/summary"
