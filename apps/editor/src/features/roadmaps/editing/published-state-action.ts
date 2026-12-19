/**
 * Narrow header trigger contract shared by Google Sheets `PublishedState`, API-mode
 * `Publish roadmap` navigation (opening the latest saved snapshot page for review;
 * STY-218 D2), and API-mode `useUnpublishRoadmap` (`More -> Unpublish roadmap`,
 * STY-218 D5). `NotPublishedNotice` and `More` pass their trigger element to `ask(from)`
 * so returning from a snapshot or cancelling unpublish restores focus accurately.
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
 * D7). `PublishedStateIcon` draws its icon inside More (STY-249 D4).
 */
export function publishedStateAction(state: PublishedStateTrigger) {
  return state.publishing ? "publish" : "unpublish"
}
