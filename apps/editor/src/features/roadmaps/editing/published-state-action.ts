/**
 * Google Sheets publishing and unpublishing, and API unpublishing. The notice
 * and More pass the trigger to `ask` so dismissing the dialog restores focus.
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
