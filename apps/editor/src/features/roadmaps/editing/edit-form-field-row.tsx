import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"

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
import type { EditFormField, FieldControl } from "./edit-form-validation"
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
        // What the form holds, so a field drawn again shows what Done keeps.
        initial={tagsOf(value)}
        inUse={field.tags.inUse}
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
      hint={hint}
    >
      {(focusOnOpen) =>
        options.map((option, index) => (
          <label
            key={option.value}
            className="flex min-h-10 cursor-pointer items-center gap-3"
          >
            <Checkbox
              ref={index === 0 ? focusOnOpen : undefined}
              checked={ticked.has(option.value)}
              disabled={disabled}
              onCheckedChange={(checked) => {
                toggle(option.value, checked)
              }}
            />
            <span lang={option.lang} className="min-w-0 wrap-break-word">
              {option.label}
            </span>
          </label>
        ))
      }
    </OpeningField>
  )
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
