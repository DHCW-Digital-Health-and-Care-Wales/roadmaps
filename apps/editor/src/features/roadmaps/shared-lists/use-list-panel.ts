import { useRef, useState } from "react"

import { useFocusNoticeOnClose } from "../editing/use-focus-notice-on-close"
import type { ListNotice, ListOutcomeNoticeProps } from "./list-notices"

export interface ListPanelOptions<Editing> {
  /** Whether a write to the list is under way in the tab's scope. */
  writing: boolean
  /** The id of the control that opens the panel or dialog for `editing`. */
  openerId: (editing: Editing) => string
}

/**
 * What is open over a shared list, one at a time: the side panel that adds or changes its
 * entries, or a dialog that asks before one is retired or reinstated (STY-247); and the
 * notice of what it did (STY-248 D8). `editing` is what it is for, and its `kind` says which
 * opens. It is kept once that closes, as it shows until it has gone, and each opening's
 * `count` starts a form or dialog of its own. As it closes, focus goes to the notice or,
 * without one, to the control that opened it, or the section's heading once that has gone.
 */
export function useListPanel<Editing extends object>({
  writing,
  openerId,
}: ListPanelOptions<Editing>) {
  const [editing, setEditing] = useState<(Editing & { count: number }) | null>(
    null,
  )
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<ListNotice | null>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const outcome = useFocusNoticeOnClose(open, () => noticeRef.current)
  // As it closes too, so a second press can't write again.
  const busy = writing || !open

  const start = (next: Editing) => {
    // A write begun before the tab left this tenant and came back is still under way.
    if (writing) return
    setNotice(null)
    setEditing((last) => ({ ...next, count: (last?.count ?? 0) + 1 }))
    setOpen(true)
  }
  /** Closes what is open, with what its write did, if anything. */
  const close = (done: ListNotice | null) => {
    if (done) outcome.confirmed()
    setNotice(done)
    setOpen(false)
  }
  const returnTarget = () =>
    (editing && document.getElementById(openerId(editing))) ??
    headingRef.current
  const onDismiss = () => {
    // The dwell clears it too, but never with focus inside, so it never moves focus.
    if (noticeRef.current?.contains(document.activeElement)) {
      returnTarget()?.focus({ preventScroll: true })
    }
    setNotice(null)
  }

  const panel = {
    open,
    busy,
    onClose: () => {
      close(null)
    },
    finalFocus: () => outcome.finalFocus(returnTarget()),
    onOpenChangeComplete: outcome.onOpenChangeComplete,
  }

  return {
    editing,
    open,
    busy,
    headingRef,
    start,
    close,
    /** The `ListOutcomeNotice`'s, while there is one to show. */
    outcomeNotice: (notice && {
      ref: noticeRef,
      notice,
      onDismiss,
    }) satisfies ListOutcomeNoticeProps | null,
    /** The `SidePanel`'s, whose `open` a section with dialogs too narrows to its own kinds. */
    panel,
    /** A dialog's (`RetirementDialogState`). */
    dialog: { ...panel, onDone: close },
  }
}
