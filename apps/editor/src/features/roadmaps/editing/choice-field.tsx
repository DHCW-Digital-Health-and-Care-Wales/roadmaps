import type { ReactNode, Ref } from "react"

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"

import { FormField } from "../components/form-field"
import { RoadmapSwatch } from "../components/roadmap-swatch"

/** One choice of a field chosen from a list. */
export interface ChoiceOption {
  value: string
  label: string
  /** The label's `lang`: set only for a list's English name in Welsh. */
  lang?: ContentLanguage | undefined
  /** Its colour, shown beside the field while it is chosen; `null` for none. */
  colour?: string | null
  /** Offered, but can't be chosen, as none for an item to place (STY-031 S4). */
  disabled?: boolean
  /** Retired, so marked beside its label where there is room to (STY-271 S2). */
  retired?: boolean
  /**
   * Shown only while it is chosen, and never to choose: what a save would refuse
   * (STY-271 S2).
   */
  onlyWhileChosen?: boolean
  /** Said under the field's label while the choice is offered, or in a select chosen. */
  hint?: ReactNode
}

export interface ChoiceFieldProps {
  id: string
  label: string
  /** The choices, in this order. */
  options: readonly ChoiceOption[]
  fullWidth?: boolean | undefined
  value: string
  /** Held at its value, as while its options are read or a write is under way. */
  disabled?: boolean | undefined
  error?: string | undefined
  ref?: Ref<HTMLSelectElement>
  onChange: (value: string) => void
}

/**
 * A field chosen from a list (STY-028): a select, with the chosen option's colour beside
 * it when the options have colours, and its hint under the label.
 */
export function ChoiceField({
  id,
  label,
  options,
  fullWidth,
  value,
  disabled,
  error,
  ref,
  onChange,
}: ChoiceFieldProps) {
  const chosen = options.find((option) => option.value === value)
  const coloured = options.some(({ colour }) => colour !== undefined)
  return (
    <FormField id={id} label={label} hint={chosen?.hint} error={error}>
      {(control) => (
        <div className="flex items-stretch gap-2.5">
          {coloured && <RoadmapSwatch colour={chosen?.colour ?? null} />}
          <NativeSelect
            className={fullWidth ? "w-full" : undefined}
            ref={ref}
            value={value}
            disabled={disabled}
            {...control}
            onChange={(event) => {
              onChange(event.target.value)
            }}
          >
            {options
              .filter((option) => !option.onlyWhileChosen || option === chosen)
              .map((option) => (
                <NativeSelectOption
                  key={option.value}
                  value={option.value}
                  lang={option.lang}
                  disabled={option.disabled ?? option.onlyWhileChosen}
                >
                  {option.label}
                </NativeSelectOption>
              ))}
          </NativeSelect>
        </div>
      )}
    </FormField>
  )
}
