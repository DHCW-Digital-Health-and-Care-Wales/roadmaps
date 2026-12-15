import { getContext, setContext } from "svelte"

const DIALOG_CONTEXT = Symbol("dialog-context")
const DIALOG_HEADER_TITLE_CONTEXT = Symbol("dialog-header-title-context")

export interface DialogContext {
  readonly disablePointerDismissal: boolean
}

export function setDialogContext(context: DialogContext): void {
  setContext(DIALOG_CONTEXT, context)
}

export function getDialogContext(): DialogContext | undefined {
  return getContext<DialogContext | undefined>(DIALOG_CONTEXT)
}

/**
 * Where the header's `DialogTitle` gives its id, so the header can be named by it while it
 * scrolls: the title's id is the caller's own where it sets one (`FormDialog`).
 */
export type SetHeaderTitleId = (id: string | undefined) => void

export function setDialogHeaderTitleContext(setter: SetHeaderTitleId): void {
  setContext(DIALOG_HEADER_TITLE_CONTEXT, setter)
}

export function getDialogHeaderTitleContext(): SetHeaderTitleId | undefined {
  return getContext<SetHeaderTitleId | undefined>(DIALOG_HEADER_TITLE_CONTEXT)
}
