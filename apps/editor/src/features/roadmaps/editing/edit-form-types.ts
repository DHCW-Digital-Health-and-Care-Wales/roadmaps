import type { Snippet } from "svelte"

import type { DetailLine } from "@/domain/roadmap/item-details"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"

import type { ShownContent } from "../shown-content"
import type { TagInUse } from "./item-tags"

/** One choice of a field chosen from a list. */
export interface ChoiceOption {
  value: string
  label: string
  /** The label's `lang`: set only for a list's English name in Welsh. */
  lang?: ContentLanguage | undefined
  /** Its colour, shown beside the field while it is chosen; `null` for none. */
  colour?: string | null
  /** Shown while the value is none, but never chosen (STY-031 S4). */
  disabled?: boolean
}

/** What a read-only (`fixed`) field displays as its text. */
export type FixedText = string | ShownContent | Snippet

/** Why a field keeps the form open: its message's key under `roadmaps.edit`, with the bound a length error names. */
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
    summary: (chosen: readonly string[]) => ShownContent | string | null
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
  fixed?: { text: FixedText; notice: string }
  /**
   * A calendar date, `YYYY-MM-DD` or `""` for none, in the browser's own date input
   * (STY-036 D8): none after `today()`, which "Today" fills in. Read when it is needed,
   * so a form left open past midnight takes the new day.
   */
  date?: { today: () => string }
}

/** A form's values as it confirms them: each changed since it opened. */
export type ChangedValues<F extends string> = Partial<Record<F, string>>
