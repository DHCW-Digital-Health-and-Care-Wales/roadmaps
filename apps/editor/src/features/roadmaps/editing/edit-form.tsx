import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogFooter,
  DialogForm,
} from "@/components/ui/dialog"

import { EditFormFieldRow } from "./edit-form-field-row"
import {
  type ChangedValues,
  type EditFormField,
  type FieldControl,
  type FieldError,
  formatFieldError,
  validateEditForm,
} from "./edit-form-validation"
import { EditingHoldAlert } from "./editing-hold-alert"
import { useEditingHold } from "./editing-hold-context"

export type { EditFormField, RequiredError } from "./edit-form-validation"

export interface EditFormProps<F extends string> {
  /** The fields, in order; the dialog gives the first its focus. */
  fields: readonly EditFormField<F>[]
  /** Each field's value as the form opens: the English, pending or not. */
  initial: Record<F, string>
  /** The id of the heading naming what is edited. */
  labelledBy: string
  /**
   * Confirms the form, with each value changed from `initial` (trimmed at its ends, as
   * the comparison is): a field left as it opened is no edit, whatever has been read
   * since, and neither is one that is `fixed` when the form is confirmed.
   */
  onDone: (values: ChangedValues<F>) => void
  /** What the button that confirms the form says, if not "Done". */
  confirmLabel?: string | undefined
  /**
   * A second button that confirms the form, after the first: its label, and what it
   * is given in place of `onDone` ("Add and start another", STY-046 S4).
   */
  another?:
    { label: string; onDone: (values: ChangedValues<F>) => void } | undefined
  /** Said under the fields, above the buttons. */
  note?: ReactNode
  /**
   * Puts focus in the first field as the form is drawn. A dialog gives the form it
   * opens on its first focus (`FormDialog`); a form drawn in an open dialog, in place
   * of one just confirmed, takes it itself.
   */
  takesFocus?: boolean | undefined
  /**
   * Holds every value to its field's bounds, as changed, whatever the form opened
   * with: a form that adds, whose opening values (a quick add's title) are not yet
   * held anywhere (STY-155 S2).
   */
  adds?: boolean | undefined
}

/**
 * The editing form of the item dialog (STY-025 S1, S4; STY-044) and of the roadmap
 * dialog (STY-025 S5, STY-043): a labelled field each, typed, chosen from a list
 * (STY-028), ticked from one that opens on request (STY-034, STY-038), tags added,
 * renamed and removed (STY-037), details written as an outline (STY-039) or a date
 * picked (STY-036), or shown read-only when it can't be changed, then "Done" to keep the
 * values pending and the dialog's Cancel to leave them. The item dialog's adding form is
 * this one too, over an item with nothing in it (STY-046): its buttons are named for
 * adding, and a note says when the item is published. Its first focus, Escape and
 * closing are the dialog's (`FormDialog`). A field that is `required` holds a value, as
 * a title does, a date is a real one and not after today, and text is no longer than its
 * field may hold (STY-155 S2): confirming otherwise keeps the form open with an error
 * linked to each field, focusing the first. Writes nothing; the caller keeps the values
 * pending.
 */
export function EditForm<F extends string>({
  fields,
  initial,
  labelledBy,
  onDone,
  confirmLabel,
  another,
  note,
  takesFocus = false,
  adds = false,
}: EditFormProps<F>) {
  const { t } = useTranslation()
  const { held: editingHeld } = useEditingHold()
  const id = useId()
  const [opened] = useState(initial)
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Partial<Record<F, FieldError>>>({})
  const controlsRef = useRef(new Map<F, FieldControl>())
  const registerControl = (name: F, control: FieldControl | null) => {
    if (control) controlsRef.current.set(name, control)
    else controlsRef.current.delete(name)
  }
  const firstField = fields[0]?.name
  useEffect(() => {
    if (takesFocus && firstField !== undefined) {
      controlsRef.current.get(firstField)?.focus()
    }
  }, [takesFocus, firstField])

  const updateValue = (
    name: F,
    next: string | ((current: string) => string),
  ) => {
    setValues((current) => ({
      ...current,
      [name]: typeof next === "function" ? next(current[name]) : next,
    }))
  }

  /**
   * The values to confirm, each changed since the form opened; or `null`, with each
   * field's error shown and focus on the first, when a field keeps the form open.
   */
  const confirmed = (): ChangedValues<F> | null => {
    const result = validateEditForm(fields, values, opened, {
      adds,
      isBadInput: (name) =>
        controlsRef.current.get(name)?.validity.badInput ?? false,
    })
    if (!result.ok) {
      setErrors(result.errors)
      controlsRef.current.get(result.firstInvalid)?.focus()
      return null
    }
    setErrors({})
    return result.changed
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (editingHeld) return
    const changed = confirmed()
    if (changed) onDone(changed)
  }

  return (
    <DialogForm aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <DialogBody>
        {fields.map((field) => (
          <EditFormFieldRow
            key={field.name}
            field={field}
            controlId={`${id}-${field.name}`}
            value={values[field.name]}
            isInitial={values[field.name] === opened[field.name]}
            errorMessage={formatFieldError(errors[field.name], t)}
            onControlRef={(control) => {
              registerControl(field.name, control)
            }}
            onChange={(next) => {
              updateValue(field.name, next)
            }}
          />
        ))}
        {note}
      </DialogBody>
      <EditFormFooter
        editingHeld={editingHeld}
        confirmLabel={confirmLabel}
        another={
          another && {
            label: another.label,
            onClick: () => {
              const changed = confirmed()
              if (changed) another.onDone(changed)
            },
          }
        }
      />
    </DialogForm>
  )
}

function EditFormFooter({
  editingHeld,
  confirmLabel,
  another,
}: {
  editingHeld: boolean
  confirmLabel: string | undefined
  another: { label: string; onClick: () => void } | undefined
}) {
  const { t } = useTranslation()
  return (
    <DialogFooter>
      {editingHeld && (
        <div className="basis-full">
          <EditingHoldAlert />
        </div>
      )}
      <Button type="submit" disabled={editingHeld} focusableWhenDisabled>
        {confirmLabel ?? t("roadmaps.edit.done")}
      </Button>
      {another && (
        <Button
          type="button"
          variant="secondary"
          disabled={editingHeld}
          focusableWhenDisabled
          onClick={another.onClick}
        >
          {another.label}
        </Button>
      )}
      <DialogClose type="button">{t("common.cancel")}</DialogClose>
    </DialogFooter>
  )
}
