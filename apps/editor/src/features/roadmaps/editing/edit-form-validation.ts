/**
 * Field schema types, validation rules and error formatting for `EditForm`
 * (STY-025, STY-036, STY-155). Pure helpers over field definitions and string values.
 */

import type { TFunction } from "i18next"
import type { ReactNode } from "react"

import { isCalendarDate } from "@/domain/roadmap/calendar-date"
import { tooLong } from "@/domain/roadmap/field-length"
import type { DetailLine } from "@/domain/roadmap/item-details"
import { tagsOf } from "@/domain/roadmap/roadmap-changes"

import type { ChoiceOption } from "./choice-field"
import type { TagInUse } from "./item-tags"

/** One field of an edit form, in the order the form shows it. */
export interface EditFormField<F extends string> {
  name: F
  label: string
  /** A text area, for text with line breaks; otherwise one line. */
  multiline: boolean
  /**
   * Typed or chosen from `options`, it must hold a value: what the form says at the
   * field when it holds none, as it does of a title (STY-025 S4, STY-046 S2).
   */
  required?: RequiredError
  /** Chosen from these, in this order, instead of typed (STY-028). */
  options?: readonly ChoiceOption[]
  /**
   * With `options`, any number of them chosen, as checkboxes, instead of one (STY-034):
   * the field's value holds the chosen ones' values as `ofValue` reads it and `toValue`
   * writes it. The checkboxes open on request (STY-038): shut, the field shows
   * `summary` of the chosen ones on one line, or `none` when that is `null`, beside a
   * button named with `subject` ("Change organisations").
   */
  many?: {
    ofValue: (value: string) => readonly string[]
    toValue: (chosen: readonly string[]) => string
    summary: (chosen: readonly string[]) => ReactNode
    none: string
    subject: string
  }
  /** Said of a checkbox group as a whole, under its label, shut or open (STY-038 S5). */
  hint?: string
  /**
   * An item's tags (STY-037), edited in a `TagsField`, which opens on request: the
   * field's value holds them as `tagsValue` gives them, with whatever is half done in
   * the field kept. `inUse` are the tags the roadmap's other items carry, to offer.
   */
  tags?: { inUse: readonly TagInUse[] }
  /**
   * An item's details (STY-039), edited in a `DetailsField`, which opens on request:
   * the field's value holds them as `detailsValue` gives them, with a detail still
   * being written kept. `asListed` are the details as the card listed them when the
   * form opened, shown until the field is first opened or the form holds others.
   */
  details?: { asListed: readonly DetailLine[] }
  /**
   * The most code points the field's value may hold, trimmed, or with `tags` each tag
   * (STY-155 S2): confirming a value changed past it keeps the form open, with an error
   * that names the bound. One left as it opened is no edit, so it never does, and
   * neither does a tag the field opened with.
   */
  maxLength?: number
  /** Held at its value, as while its options are read. */
  disabled?: boolean
  /** Shown as `text`, not edited, with a notice of why (STY-028 S6, STY-037 S20). */
  fixed?: { text: ReactNode; notice: string }
  /**
   * A calendar date, `YYYY-MM-DD` or `""` for none, in the browser's own date input
   * (STY-036 D8): none after `today()`, which "Today" fills in. Read when it is needed,
   * so a form left open past midnight takes the new day.
   */
  date?: { today: () => string }
}

/**
 * Why a field keeps the form open: its message's key under `roadmaps.edit`, with the
 * bound a length error names.
 */
export type FieldError =
  | "titleRequired"
  | "productNameRequired"
  | "placementRequired"
  | "dateInFuture"
  | "dateInvalid"
  | { kind: "tooLong" | "tagTooLong"; max: number }

/** Why a field that must hold a value keeps the form open while it holds none. */
export type RequiredError = Extract<
  FieldError,
  "titleRequired" | "productNameRequired" | "placementRequired"
>

/** A form's values as it confirms them: each changed since it opened. */
export type ChangedValues<F extends string> = Partial<Record<F, string>>

/**
 * A control the form focuses: a field's input, text area or select, or the button of
 * one that opens on request.
 */
export type FieldControl =
  HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement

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
