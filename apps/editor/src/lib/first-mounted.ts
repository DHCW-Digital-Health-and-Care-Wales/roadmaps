/** A getter reading a DOM element, or `null` when it is not mounted. */
export type ElementGetter = () => HTMLElement | null

/**
 * Returns a getter yielding the element of the first of `getters` that holds one, read
 * each time it is called: for a control that may have gone, or been swapped for another,
 * by the time it is used, as a dialog's opener is as it closes.
 */
export function firstMounted(
  ...getters: readonly ElementGetter[]
): ElementGetter {
  return () => {
    for (const get of getters) {
      const element = get()
      if (element !== null) return element
    }
    return null
  }
}
