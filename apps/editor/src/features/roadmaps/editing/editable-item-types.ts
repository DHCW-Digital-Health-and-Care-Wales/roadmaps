/** A control of an item's card or row that focus can return to. */
export type ItemControl = "edit" | "move" | "remove" | "undo-removal"

/** A mutable box holding a mounted DOM element, shared between a page and its item. */
export interface ElementBox<T extends HTMLElement = HTMLElement> {
  current: T | null
}
