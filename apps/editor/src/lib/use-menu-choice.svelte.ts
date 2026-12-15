/** A menu's item chosen, held until the menu has closed. */
export interface MenuChoice<T> {
  /** Holds `choice` for when the menu has closed: call it from the item's click/select handler. */
  choose: (choice: T) => void
  /** The menu's `onOpenChangeComplete`, which runs the choice once it has closed. */
  onOpenChangeComplete: (open: boolean) => void
}

/**
 * Runs a menu item's action once its menu has closed, when the menu has given focus back
 * to its trigger, so focus the action moves (to a dialog, a heading) stays where it put
 * it, and what the action opens returns focus to the trigger.
 */
export function useMenuChoice<T>(run: (choice: T) => void): MenuChoice<T> {
  let chosen: { readonly choice: T } | undefined = undefined
  return {
    choose: (choice) => {
      chosen = { choice }
    },
    onOpenChangeComplete: (open) => {
      if (open || chosen === undefined) return
      const pending = chosen
      chosen = undefined
      run(pending.choice)
    },
  }
}
