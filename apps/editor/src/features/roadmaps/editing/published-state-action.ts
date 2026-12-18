/**
 * Narrow header trigger contract shared by `PublishedState` (Google Sheets publish and
 * unpublish, and API-mode unpublish) and API-mode standalone `usePublishSnapshot`
 * (unpublished `"Publish roadmap"`, STY-187 S6, D8): `NotPublishedNotice` and stuck `More`
 * hand their button to `ask(from)` so `"Save to shared draft first…"` → Cancel can return
 * focus directly to the trigger.
 */
export interface PublishedStateTrigger {
  readonly publishing: boolean
  readonly available: boolean
  readonly pending: boolean
  readonly ask: (from?: HTMLElement | null) => void
}

/**
 * What the action offers now, "Publish roadmap" or "Unpublish roadmap": a button beside
 * the Not published tag, or an item in the header's More menu (STY-052 D6, STY-059 S6,
 * D7). `PublishedStateIcon` draws its icon.
 */
export function publishedStateAction(state: PublishedStateTrigger) {
  return state.publishing ? "publish" : "unpublish"
}
