import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { detailsOf, detailsValue } from "@/domain/roadmap/item-details"
import { tagsOf, tagsValue } from "@/domain/roadmap/roadmap-changes"

import { FieldName } from "../components/field-name"
import { FormField } from "../components/form-field"
import { ChoiceField, type ChoiceOption } from "./choice-field"
import { DetailsField } from "./details-field"
import type { EditFormField, FieldControl } from "./edit-form-fields"
import { FixedField } from "./fixed-field"
import { OpeningField } from "./opening-field"
import { TagsField } from "./tags-field"

interface EditFormFieldRowProps<F extends string> {
  field: EditFormField<F>
  controlId: string
  value: string
  /** Whether `value` still matches what the form opened with (for `DetailsField.asListed`). */
  isInitial: boolean
  errorMessage: string | undefined
  /** The Welsh name the error asks about, more than one tag having it (STY-317 D3). */
  sharedName: string | undefined
  onControlRef: (control: FieldControl | null) => void
  onChange: (next: string | ((current: string) => string)) => void
}

/** Renders one `EditFormField` according to its mode (fixed, checkboxes, tags, details, choice, date or text). */
export function EditFormFieldRow<F extends string>({
  field,
  controlId,
  value,
  isInitial,
  errorMessage,
  sharedName,
  onControlRef,
  onChange,
}: EditFormFieldRowProps<F>) {
  // The name of a field that has an icon carries it (STY-079).
  const name = <FieldName field={field.name}>{field.label}</FieldName>

  if (field.fixed) {
    return <FixedField label={name} {...field.fixed} />
  }
  if (field.options && field.many) {
    return (
      <ManyChoiceField
        label={name}
        options={field.options}
        many={field.many}
        value={value}
        hint={field.hint}
        disabled={field.disabled}
        onChange={onChange}
      />
    )
  }
  if (field.tags) {
    return (
      <TagsField
        ref={onControlRef}
        label={name}
        error={errorMessage}
        refusedName={sharedName}
        // What the form holds, so a field drawn again shows what Done keeps.
        initial={tagsOf(value)}
        choices={field.tags.choices}
        onChange={(tags) => {
          onChange(tagsValue(tags))
        }}
      />
    )
  }
  if (field.details) {
    return (
      <DetailsField
        ref={onControlRef}
        label={field.label}
        error={errorMessage}
        // What the form holds, so a field drawn again shows what Done keeps.
        initial={detailsOf(value)}
        asListed={isInitial ? field.details.asListed : null}
        onChange={(details) => {
          onChange(detailsValue(details))
        }}
      />
    )
  }
  if (field.options) {
    return (
      <ChoiceField
        ref={onControlRef}
        id={controlId}
        label={field.label}
        fullWidth={field.fullWidth}
        options={field.options}
        value={value}
        disabled={field.disabled}
        error={errorMessage}
        onChange={onChange}
      />
    )
  }
  if (field.date) {
    return (
      <DateInputField
        controlId={controlId}
        label={field.label}
        value={value}
        date={field.date}
        errorMessage={errorMessage}
        onControlRef={onControlRef}
        onChange={onChange}
      />
    )
  }

  const Control = field.multiline ? Textarea : Input
  return (
    <FormField id={controlId} label={field.label} error={errorMessage}>
      {(control) => (
        <Control
          ref={onControlRef}
          value={value}
          {...control}
          onChange={(event) => {
            onChange(event.target.value)
          }}
        />
      )}
    </FormField>
  )
}

/**
 * Any number of a list's options, as checkboxes in a field that opens on request. The
 * hints of the options it offers are said with its own, shut or open, so a retired one it
 * holds is known of without opening it (STY-271 S2).
 */
function ManyChoiceField({
  label,
  options,
  many,
  value,
  hint,
  disabled,
  onChange,
}: {
  label: ReactNode
  options: readonly ChoiceOption[]
  many: NonNullable<EditFormField<string>["many"]>
  value: string
  hint: string | undefined
  disabled: boolean | undefined
  onChange: (next: (current: string) => string) => void
}) {
  const { ofValue, toValue, summary, none, subject } = many
  const chosen = ofValue(value)
  const ticked = new Set(chosen)
  const hinted = options.filter(
    ({ hint, onlyWhileChosen, value }) =>
      hint !== undefined && (!onlyWhileChosen || ticked.has(value)),
  )
  const toggle = (option: string, checked: boolean) => {
    onChange((current) => {
      const next = new Set(ofValue(current))
      if (checked) next.add(option)
      else next.delete(option)
      return toValue([...next])
    })
  }

  return (
    <OpeningField
      label={label}
      subject={subject}
      summary={summary(chosen)}
      none={none}
      hint={
        hinted.length === 0 ? (
          hint
        ) : (
          <>
            {hint !== undefined && <p>{hint}</p>}
            {hinted.map(({ value, hint }) => (
              <p key={value}>{hint}</p>
            ))}
          </>
        )
      }
    >
      {(focusOnOpen) => (
        <ChoiceCheckboxes
          options={options}
          ticked={ticked}
          disabled={disabled}
          focusOnOpen={focusOnOpen}
          onToggle={toggle}
        />
      )}
    </OpeningField>
  )
}

/** The checkboxes of an open `ManyChoiceField`, drawn afresh each time it opens. */
function ChoiceCheckboxes({
  options,
  ticked,
  disabled,
  focusOnOpen,
  onToggle,
}: {
  options: readonly ChoiceOption[]
  ticked: ReadonlySet<string>
  disabled: boolean | undefined
  focusOnOpen: (control: HTMLElement | null) => void
  onToggle: (option: string, checked: boolean) => void
}) {
  const { t } = useTranslation()
  // One offered only while chosen stays, once it is unticked, until the field shuts, so its
  // checkbox doesn't go from under the focus on it. One retired after it was unticked goes.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(() => new Set())
  const offered = options.filter(
    ({ value, onlyWhileChosen }) =>
      !onlyWhileChosen || ticked.has(value) || unticked.has(value),
  )
  // The first as the field opens takes focus, not one that comes first later, which would
  // take it from wherever it then is.
  const [opensOn] = useState(() => offered[0]?.value)
  return offered.map((option) => (
    <label
      key={option.value}
      className="flex min-h-10 cursor-pointer items-center gap-3"
    >
      <Checkbox
        ref={option.value === opensOn ? focusOnOpen : undefined}
        checked={ticked.has(option.value)}
        disabled={disabled}
        onCheckedChange={(checked) => {
          if (!checked && option.onlyWhileChosen) {
            setUnticked(new Set([...unticked, option.value]))
          }
          onToggle(option.value, checked)
        }}
      />
      <span className="min-w-0 wrap-break-word">
        <span lang={option.lang}>{option.label}</span>
        {option.retired && (
          <>
            {" "}
            <Badge>{t("roadmaps.edit.retired")}</Badge>
          </>
        )}
      </span>
    </label>
  ))
}

function DateInputField({
  controlId,
  label,
  value,
  date,
  errorMessage,
  onControlRef,
  onChange,
}: {
  controlId: string
  label: string
  value: string
  date: { today: () => string }
  errorMessage: string | undefined
  onControlRef: (control: FieldControl | null) => void
  onChange: (next: string) => void
}) {
  const { t } = useTranslation()
  // Refreshed on focus and Today, so the date limit tracks today's date past midnight
  // under React Compiler memoisation without reading the clock during render (STY-036).
  const [today, setToday] = useState(() => date.today())

  return (
    <FormField id={controlId} label={label} error={errorMessage}>
      {(control) => (
        <div className="flex flex-wrap items-center gap-3">
          <Input
            ref={onControlRef}
            type="date"
            max={today}
            value={value}
            className="w-auto"
            {...control}
            onFocus={() => {
              setToday(date.today())
            }}
            onChange={(event) => {
              onChange(event.target.value)
            }}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const current = date.today()
              setToday(current)
              onChange(current)
            }}
          >
            {t("roadmaps.edit.today")}
          </Button>
        </div>
      )}
    </FormField>
  )
}
