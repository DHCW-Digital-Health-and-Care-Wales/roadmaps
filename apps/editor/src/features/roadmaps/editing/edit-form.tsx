import type { TFunction } from "i18next"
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
import { isCalendarDate } from "@/domain/roadmap/calendar-date"
import {
  TAG_MAX_LENGTH,
  tagNameProblem,
  tooLong,
} from "@/domain/roadmap/field-length"
import { tagsOf } from "@/domain/roadmap/roadmap-changes"

import { EditFormFieldRow } from "./edit-form-field-row"
import type {
  ChangedValues,
  EditFormField,
  FieldControl,
  FieldError,
} from "./edit-form-fields"
import { EditingHoldAlert } from "./editing-hold-alert"
import { useEditingHold } from "./editing-hold-context"
import { type TagChoices, tagsSharing } from "./item-tags"

export type { EditFormField } from "./edit-form-fields"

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
   * opens on its first focus (`SidePanel`); a form drawn in an open dialog, in place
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

function lengthError<F extends string>(
  field: EditFormField<F>,
  value: string,
  opened: string,
): FieldError | null {
  const max = field.maxLength
  if (max === undefined || value === opened) return null
  return tooLong(value, max) ? { kind: "tooLong", max } : null
}

/** The first tag of `value` that is the Welsh name of more than one of `choices`. */
function sharedNameError(
  choices: TagChoices,
  value: string,
  opened: string,
): FieldError | null {
  const kept = tagsOf(opened)
  const typed = tagsOf(value).find(
    (tag) => tagsSharing(tag, kept, choices).length > 0,
  )
  return typed === undefined ? null : { kind: "tags.shared", typed }
}

/**
 * What is wrong with the tags of `value` the field did not open with: a name more than one
 * of `choices` has in Welsh first, then length.
 */
function tagsError(
  choices: TagChoices,
  value: string,
  opened: string,
): FieldError | null {
  const shared = sharedNameError(choices, value, opened)
  if (shared) return shared
  const kept = new Set(tagsOf(opened))
  const problems = tagsOf(value)
    .filter((tag) => !kept.has(tag))
    .map(tagNameProblem)
  if (problems.includes("too-long")) {
    return { kind: "tagTooLong", max: TAG_MAX_LENGTH }
  }
  return problems.includes("invisible-character")
    ? "tagInvisibleCharacter"
    : null
}

function dateError(
  date: { today: () => string },
  value: string,
  opened: string,
  badInput: boolean,
): FieldError | null {
  if (badInput || (value !== "" && !isCalendarDate(value))) {
    return "dateInvalid"
  }
  if (value === opened) return null
  // Both `YYYY-MM-DD`, so they compare as text.
  return value > date.today() ? "dateInFuture" : null
}

/**
 * What keeps `field` from being confirmed with `value`, trimmed: a required field with
 * nothing in it, text changed from `opened` to more than its `maxLength`, a tag the field
 * did not open with that is too long, holds a character that cannot be seen (CHO-080) or
 * is the Welsh name of more than one tag (STY-317 D3), a date the browser couldn't read
 * (a half-typed one reads as none), or a date changed from `opened` to one after today. A
 * value left as it opened is no edit, so one already too long, or a date already after
 * today, never holds up the other fields; a form that adds opens on nothing held, so
 * gives `opened` as `""`.
 */
function fieldError<F extends string>(
  field: EditFormField<F>,
  {
    value,
    opened,
    badInput,
  }: { value: string; opened: string; badInput: boolean },
): FieldError | null {
  if (field.required && value === "") return field.required
  if (field.tags) return tagsError(field.tags.choices, value, opened)
  const length = lengthError(field, value, opened)
  if (length) return length
  return field.date ? dateError(field.date, value, opened, badInput) : null
}

/** The Welsh name `error` asks about, where it is that more than one tag has it. */
const sharedNameOf = (error: FieldError | null) =>
  error && typeof error === "object" && error.kind === "tags.shared"
    ? error.typed
    : undefined

/**
 * The error `field` still shows with `value`. Every other error waits for the form to be
 * confirmed again; a Welsh name that more than one tag has is answered by choosing one, which
 * leaves nothing to choose (STY-317 D3).
 */
function errorShown<F extends string>(
  field: EditFormField<F>,
  error: FieldError | undefined,
  value: string,
  opened: string,
): FieldError | null {
  if (!error) return null
  return field.tags && sharedNameOf(error) !== undefined
    ? sharedNameError(field.tags.choices, value, opened)
    : error
}

function errorText(error: FieldError, t: TFunction): string {
  if (typeof error === "string") return t(`roadmaps.edit.${error}`)
  return error.kind === "tags.shared"
    ? t(`roadmaps.edit.${error.kind}`, { typed: error.typed })
    : t(`roadmaps.edit.${error.kind}`, { max: error.max })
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
 * closing are the dialog's (`SidePanel`). A field that is `required` holds a value, as
 * a title does, a date is a real one and not after today, text is no longer than its
 * field may hold (STY-155 S2), and a tag added or renamed holds no character that cannot
 * be seen (CHO-080): confirming otherwise keeps the form open with an error linked to each
 * field, focusing the first. Writes nothing; the caller keeps the values pending.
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

  const confirm = (done: EditFormProps<F>["onDone"]) => {
    if (editingHeld) return
    const invalid: Partial<Record<F, FieldError>> = {}
    const changed: ChangedValues<F> = {}
    for (const field of fields) {
      const { name, fixed } = field
      const value = values[name].trim()
      const initialValue = opened[name].trim()
      const error = fieldError(field, {
        value,
        opened: adds ? "" : initialValue,
        badInput: controlsRef.current.get(name)?.validity.badInput ?? false,
      })
      if (error) {
        invalid[name] = error
      } else if (!fixed && value !== initialValue) {
        changed[name] = value
      }
    }
    setErrors(invalid)
    const firstInvalid = fields.find(({ name }) => invalid[name])
    if (firstInvalid !== undefined) {
      controlsRef.current.get(firstInvalid.name)?.focus()
      return
    }
    done(changed)
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    confirm(onDone)
  }

  return (
    <DialogForm aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <DialogBody>
        {fields.map((field) => {
          const error = errorShown(
            field,
            errors[field.name],
            values[field.name],
            opened[field.name],
          )
          const errorMessage = error ? errorText(error, t) : undefined
          return (
            <EditFormFieldRow
              key={field.name}
              field={field}
              controlId={`${id}-${field.name}`}
              value={values[field.name]}
              isInitial={values[field.name] === opened[field.name]}
              errorMessage={errorMessage}
              sharedName={sharedNameOf(error)}
              onControlRef={(control) => {
                registerControl(field.name, control)
              }}
              onChange={(next) => {
                updateValue(field.name, next)
              }}
            />
          )
        })}
        {note}
      </DialogBody>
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
            onClick={() => {
              confirm(another.onDone)
            }}
          >
            {another.label}
          </Button>
        )}
        <DialogClose type="button">{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </DialogForm>
  )
}
