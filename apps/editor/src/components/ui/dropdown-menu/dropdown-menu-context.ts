import { getContext, setContext } from "svelte"

const DROPDOWN_MENU_CONTEXT_KEY = Symbol("dropdown-menu")

export interface DropdownMenuContext {
  /** The trigger's DOM id so the popup names itself via `aria-labelledby`. */
  triggerId: string | undefined
}

export function setDropdownMenuContext(context: DropdownMenuContext): void {
  setContext(DROPDOWN_MENU_CONTEXT_KEY, context)
}

export function getDropdownMenuContext(): DropdownMenuContext | undefined {
  return getContext<DropdownMenuContext | undefined>(DROPDOWN_MENU_CONTEXT_KEY)
}
