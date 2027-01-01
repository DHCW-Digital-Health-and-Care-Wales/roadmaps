/**
 * Field schema types and field-list builder for `EditForm` (STY-025, STY-036, STY-155).
 */

import type { ReactNode } from "react"

import type { DetailLine } from "@/domain/roadmap/item-details"

import type { ChoiceOption } from "./choice-field"
import type { TagChoices } from "./item-tags"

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
  /** Let a single choice fill the same width as a text field. */
  fullWidth?: boolean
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
   * the field kept. `choices` are the tags it offers. A tag the field did not open with is
   * held to `tagNameProblem`, and may not be the Welsh name of more than one of them
   * (STY-317 D3): confirming one refused keeps the form open.
   */
  tags?: { choices: TagChoices }
  /**
   * An item's details (STY-039), edited in a `DetailsField`, which opens on request:
   * the field's value holds them as `detailsValue` gives them, with a detail still
   * being written kept. `asListed` are the details as the card listed them when the
   * form opened, shown until the field is first opened or the form holds others.
   */
  details?: { asListed: readonly DetailLine[] }
  /**
   * The most code points the field's value may hold, trimmed (STY-155 S2): confirming a
   * value changed past it keeps the form open, with an error that names the bound. One
   * left as it opened is no edit, so it never does.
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
 * bound a length error names, or the tag's name typed.
 */
export type FieldError =
  | "titleRequired"
  | "productNameRequired"
  | "placementRequired"
  | "dateInFuture"
  | "dateInvalid"
  | "tagInvisibleCharacter"
  | { kind: "tooLong" | "tagTooLong"; max: number }
  | { kind: "tags.notes.shared"; typed: string }

/** Why a field that must hold a value keeps the form open while it holds none. */
type RequiredError = Extract<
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

/**
 * An edit form's text fields, in `names`' order, and their values as it opens: `text`
 * gives each value. A field is a text area when `multiline` names it or its text
 * already breaks, must hold a value when `required` says what to say of it empty, and
 * holds no more code points than `maxLength` gives it (STY-155 S2).
 */
export function editFormFields<F extends string>(
  names: readonly F[],
  text: (field: F) => string,
  label: (field: F) => string,
  {
    multiline,
    required,
    maxLength,
  }: {
    multiline: ReadonlySet<F>
    required: Partial<Record<F, RequiredError>>
    maxLength: Readonly<Record<F, number>>
  },
): { fields: EditFormField<F>[]; initial: Record<F, string> } {
  const initial = Object.fromEntries(
    names.map((field) => [field, text(field)]),
  ) as Record<F, string>
  const fields = names.map((field) => ({
    name: field,
    label: label(field),
    multiline: multiline.has(field) || initial[field].includes("\n"),
    maxLength: maxLength[field],
    ...(required[field] && { required: required[field] }),
  }))
  return { fields, initial }
}
