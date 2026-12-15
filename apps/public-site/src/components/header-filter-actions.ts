import {
  firstCardOnScreen,
  focusCard,
  keepInPlace,
  openOrgFilter,
  ORG_FILTER_ID,
} from "../lib/focus"
import { setOrgFilter } from "../lib/router.svelte"
import { NO_ORG_FILTER } from "../lib/types"

/** Opens the filter panel, scrolling to it. */
export function openHeaderFilter(): void {
  openOrgFilter({ scroll: true })
}

/**
 * Clears the filter, holding the first card on screen still and moving focus
 * into it, or to the filter if there is no card.
 */
export function clearHeaderFilter(): void {
  const card = firstCardOnScreen()
  keepInPlace(card, () => {
    void setOrgFilter(NO_ORG_FILTER)
  })
  if (!focusCard(card)) {
    document.querySelector<HTMLElement>(`#${ORG_FILTER_ID} summary`)?.focus()
  }
}
