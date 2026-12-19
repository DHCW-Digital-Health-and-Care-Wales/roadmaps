/**
 * Validation rules and error formatting for `EditForm` (STY-025, STY-036, STY-155).
 * Pure helpers over `EditFormField` definitions and string values.
 */

import type { TFunction } from "i18next"

import { isCalendarDate } from "@/domain/roadmap/calendar-date"
import { tooLong } from "@/domain/roadmap/field-length"
import { tagsOf } from "@/domain/roadmap/roadmap-changes"

import type {
  ChangedValues,
  EditFormField,
  FieldError,
} from "./edit-form-fields"

/** Result of validating an `EditForm` submission. */
type EditFormValidation<F extends string> =
  | { readonly ok: true; readonly changed: ChangedValues<F> }
  | {
      readonly ok: false
      readonly errors: Partial<Record<F, FieldError>>
      readonly firstInvalid: F
    }

function lengthError<F extends string>(
  field: EditFormField<F>,
  value: string,
  opened: string,
): FieldError | null {
  const max = field.maxLength
  if (max === undefined || value === opened) return null
  if (!field.tags) return tooLong(value, max) ? { kind: "tooLong", max } : null
  const kept = new Set(tagsOf(opened))
  const hasLongAddedTag = tagsOf(value).some(
    (tag) => !kept.has(tag) && tooLong(tag, max),
  )
  return hasLongAddedTag ? { kind: "tagTooLong", max } : null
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
 * nothing in it, text changed from `opened` to more than its `maxLength`, a tag more
 * than it that the field did not open with, a date the browser couldn't read (a
 * half-typed one reads as none), or a date changed from `opened` to one after today. A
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
  const length = lengthError(field, value, opened)
  if (length) return length
  return field.date ? dateError(field.date, value, opened, badInput) : null
}

/**
 * Validates every field of `EditForm` and returns either the trimmed changed values
 * (omitting unchanged and `fixed` fields) or the map of field errors and first invalid
 * field name to focus.
 */
export function validateEditForm<F extends string>(
  fields: readonly EditFormField<F>[],
  values: Record<F, string>,
  opened: Record<F, string>,
  { adds, isBadInput }: { adds: boolean; isBadInput: (name: F) => boolean },
): EditFormValidation<F> {
  const trimmed = Object.fromEntries(
    fields.map(({ name }) => [name, values[name].trim()]),
  ) as Record<F, string>
  const errors = Object.fromEntries(
    fields.flatMap((field) => {
      const error = fieldError(field, {
        value: trimmed[field.name],
        opened: adds ? "" : opened[field.name].trim(),
        badInput: isBadInput(field.name),
      })
      return error ? [[field.name, error]] : []
    }),
  ) as Partial<Record<F, FieldError>>
  const invalid = fields.find(({ name }) => errors[name])
  if (invalid) return { ok: false, errors, firstInvalid: invalid.name }
  const changed = Object.fromEntries(
    // A field shown read-only is no edit, whatever it held before it was fixed.
    fields.flatMap(({ name, fixed }) =>
      fixed || trimmed[name] === opened[name].trim()
        ? []
        : [[name, trimmed[name]]],
    ),
  ) as ChangedValues<F>
  return { ok: true, changed }
}

/** Formats a `FieldError` into its translated instruction, or `undefined` when valid. */
export function formatFieldError(
  error: FieldError | undefined,
  t: TFunction,
): string | undefined {
  if (!error) return undefined
  return typeof error === "string"
    ? t(`roadmaps.edit.${error}`)
    : t(`roadmaps.edit.${error.kind}`, { max: error.max })
}
