/** How long a confirmation stays on screen before it clears itself. */
export const CONFIRMATION_DWELL_MS = 8_000

export interface NoticeDwellHandlers {
  readonly onpointerenter: () => void
  readonly onpointerleave: () => void
  readonly onfocusin: () => void
  readonly onfocusout: (
    event: FocusEvent & { currentTarget: HTMLElement },
  ) => void
}

/**
 * Calls `onElapse` once `getActive()` has held `true` for {@link CONFIRMATION_DWELL_MS},
 * waiting while the pointer is over the element or focus is inside it, and starting the
 * full dwell again once both leave: content is never removed from under someone reading
 * or using it (WCAG 2.2.1, 2.2.2). Spread the returned handlers on the element.
 */
export function useNoticeDwell(
  getActive: () => boolean,
  onElapse: () => void,
): NoticeDwellHandlers {
  let hovered = $state(false)
  let focused = $state(false)
  const waiting = $derived(getActive() && !hovered && !focused)

  $effect(() => {
    if (!waiting) return
    const timer = setTimeout(onElapse, CONFIRMATION_DWELL_MS)
    return () => {
      clearTimeout(timer)
    }
  })

  return {
    onpointerenter: () => {
      hovered = true
    },
    onpointerleave: () => {
      hovered = false
    },
    onfocusin: () => {
      focused = true
    },
    onfocusout: (event) => {
      // Moving between controls inside keeps it waiting.
      if (
        !(event.relatedTarget instanceof Node) ||
        !event.currentTarget.contains(event.relatedTarget)
      ) {
        focused = false
      }
    },
  }
}
