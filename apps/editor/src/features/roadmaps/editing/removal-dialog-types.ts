import type { LocalisedText } from "@/domain/roadmap/localised-text"

import type { PublishAction } from "./pending-changes-store"

export interface RemovalDialogProps {
  open: boolean
  /** The item's title, which its card shows in the interface's language. */
  title: LocalisedText
  /** Whether the roadmap's changes are published or saved (S9). */
  action: PublishAction
  /** Whether the item is new, so Remove drops it at once (S10). */
  isNew: boolean
  /** Whether "Move to Not doing" is offered: not for an item in it or unplaced (S11). */
  offersNotDoing: boolean
  onMoveToNotDoing: () => void
  onRemove: () => void
  /** Cancel, the close button or Escape was chosen. */
  onClose: () => void
  /** Called once it has finished closing, whatever closed it. */
  onClosed: () => void
}
