/** The part of a mouse event that decides whether client-side navigation intercepts it. */
interface ClickEvent {
  readonly defaultPrevented: boolean
  readonly button: number
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
}

/**
 * Whether `event` is an unprevented click of the main button with no modifier key,
 * so in-app navigation handles it in this tab while modified clicks keep native browser behaviour.
 */
export function isPlainClick(event: ClickEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}
