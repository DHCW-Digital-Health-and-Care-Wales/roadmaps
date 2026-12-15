/**
 * Whether the `Assigned leads` panel is open, and where focus goes as it closes: to More,
 * which opened it, or nowhere when it hands over to the roadmap dialog, which returns
 * focus there itself (D10), or to the notice that the person left (D7). It closes, and
 * stays closed, once the person may no longer manage the leads, as when the API stops
 * telling them who may be assigned (D9).
 */
export function useLeadsPanel(canManageLeads: boolean | (() => boolean)) {
  const getCanManageLeads =
    typeof canManageLeads === "function" ? canManageLeads : () => canManageLeads

  let isOpen = $state(false)
  let opener: HTMLElement | null = null
  let handingOff = false

  $effect.pre(() => {
    if (isOpen && !getCanManageLeads()) {
      isOpen = false
    }
  })

  return {
    get shown(): boolean {
      return isOpen && getCanManageLeads()
    },
    open: (from: HTMLElement | null) => {
      opener = from
      handingOff = false
      isOpen = true
    },
    close: () => {
      isOpen = false
    },
    /**
     * Closes the panel for what takes focus next (the roadmap dialog, or the notice that
     * the person left), returning the control that opened it.
     */
    handOff: () => {
      handingOff = true
      isOpen = false
      return opener
    },
    finalFocus: (): HTMLElement | boolean => {
      if (handingOff) return false
      return opener?.isConnected ? opener : true
    },
  }
}
