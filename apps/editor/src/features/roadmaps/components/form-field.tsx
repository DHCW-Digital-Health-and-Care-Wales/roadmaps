import type { ComponentProps, ReactNode } from "react"

import { Label } from "@/components/ui/label"

import { FieldError } from "./field-error"

/** What a field's control takes to be named, described and marked by the field. */
interface FormFieldControl {
  id: string
  "aria-invalid": true | undefined
  "aria-describedby": string | undefined
}

export interface FormFieldProps {
  /** The control's id, which the label, the hint and the message are tied to. */
  id: string
  label: string
  /** `sm` under a legend that names what the field is one of. */
  labelSize?: ComponentProps<typeof Label>["size"]
  /** Beside the label and no part of the control's name, as a `LanguageTag` is. */
  tag?: ReactNode
  /** Said of the field under its label, whatever it holds. */
  hint?: ReactNode
  /** What is wrong with the field, as an instruction. */
  error?: string | undefined
  /** Put an inline refusal below its control, as for the invitation address. */
  errorBelow?: boolean
  /** The control, given what ties it to the field. */
  children: (control: FormFieldControl) => ReactNode
}

/**
 * One field of a form: its label, then a hint, any error above or below the
 * control, which the hint and the message describe and the message marks invalid.
 */
export function FormField({
  id,
  label,
  labelSize,
  tag,
  hint,
  error,
  errorBelow = false,
  children,
}: FormFieldProps) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(
    (each) => each !== null,
  )
  const message = error && <FieldError id={errorId}>{error}</FieldError>
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        {tag}
        <Label htmlFor={id} size={labelSize}>
          {label}
        </Label>
      </div>
      {Boolean(hint) && (
        <p id={hintId} className="text-muted-foreground">
          {hint}
        </p>
      )}
      {!errorBelow && message}
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby":
          describedBy.length > 0 ? describedBy.join(" ") : undefined,
      })}
      {errorBelow && message}
    </div>
  )
}
