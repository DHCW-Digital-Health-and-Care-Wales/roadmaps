import type { ReactNode, Ref, SubmitEvent } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogFooter,
  DialogForm,
} from "@/components/ui/dialog"
import { useSessionAction } from "@/features/auth/session-action"

export interface ListEntryFormProps {
  labelledBy: string
  submitLabel: string
  submitRef?: Ref<HTMLButtonElement> | undefined
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Saving waits on a read, which Cancel still gives up. */
  reading?: boolean
  /** Whether saving is available. */
  available?: boolean
  onSubmit: () => void
  /** The notices, then the fields. */
  children: ReactNode
}

/**
 * The side panel's form for a shared list's entry: its fields, then the save button and
 * Cancel. Checks nothing itself. Submitted after the session has expired, it asks to
 * reconnect first, then submits (STY-057).
 */
export function ListEntryForm({
  labelledBy,
  submitLabel,
  submitRef,
  busy,
  reading = false,
  available = true,
  onSubmit,
  children,
}: ListEntryFormProps) {
  const { t } = useTranslation()
  const saving = busy || reading
  const save = useSessionAction(onSubmit)
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!saving && available) save(event.nativeEvent.submitter)
  }
  return (
    <DialogForm aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <DialogBody>{children}</DialogBody>
      <DialogFooter>
        <Button
          ref={submitRef}
          type="submit"
          disabled={saving || !available}
          focusableWhenDisabled
          aria-busy={saving}
        >
          {submitLabel}
        </Button>
        <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </DialogForm>
  )
}
