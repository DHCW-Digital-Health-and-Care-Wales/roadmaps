import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type Ref,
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
import { Input } from "@/components/ui/input"
import type {
  FamilyField,
  FamilyInput,
  FamilyInputProblems,
} from "@/domain/roadmap/family-changes"
import { useSessionAction } from "@/features/auth/session-action"

import { FormField } from "../components/form-field"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import { FamiliesUnavailable } from "./families-unavailable"

export interface FamilyFormProps {
  labelledBy: string
  values: FamilyInput
  /** What the last attempt found wrong, each shown by its field (S6). */
  problems: FamilyInputProblems
  /** A field to move focus to: each new request moves it once. */
  focusRequest: { field: FamilyField } | null
  submitLabel: string
  submitRef?: Ref<HTMLButtonElement>
  busy: boolean
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  /** Why the last attempt failed, above the fields. */
  notice: ReactNode
  onChange: (values: FamilyInput) => void
  onSubmit: () => void
}

const FIELDS: readonly FamilyField[] = ["name", "colour"]

/**
 * A family's English name and colour in the side panel, with a swatch of the colour as
 * typed, each field's problem linked to it, then the save button and Cancel. Checks
 * nothing itself: the caller checks on submit and passes the problems back. Submitted
 * after the session has expired, it asks to reconnect first, then submits (STY-057).
 */
export function FamilyForm({
  labelledBy,
  values,
  problems,
  focusRequest,
  submitLabel,
  submitRef,
  busy,
  available,
  notice,
  onChange,
  onSubmit,
}: FamilyFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const colourRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focusRequest === null) return
    const ref = focusRequest.field === "name" ? nameRef : colourRef
    ref.current?.focus()
  }, [focusRequest])

  const save = useSessionAction(onSubmit)
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!busy && available) save(event.nativeEvent.submitter)
  }

  return (
    <DialogForm aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <DialogBody>
        {!available && <FamiliesUnavailable role="alert" />}
        {notice}
        {FIELDS.map((field) => {
          const problem = problems[field]
          return (
            <FormField
              key={field}
              id={`${id}-${field}`}
              label={t(`roadmaps.families.form.${field}`)}
              hint={
                field === "colour" && t("roadmaps.families.form.colourHint")
              }
              error={problem && t(`roadmaps.families.form.errors.${problem}`)}
            >
              {(control) => {
                const input = (
                  <Input
                    ref={field === "name" ? nameRef : colourRef}
                    value={values[field]}
                    autoComplete="off"
                    // What is being saved stays what the form shows.
                    readOnly={busy}
                    spellCheck={field === "name"}
                    // As the API bounds a family's name (STY-134 D2).
                    maxLength={field === "name" ? 300 : undefined}
                    className={field === "colour" ? "max-w-40" : undefined}
                    {...control}
                    onChange={(event) => {
                      onChange({ ...values, [field]: event.target.value })
                    }}
                  />
                )
                return field === "colour" ? (
                  <div className="flex items-stretch gap-2.5">
                    <RoadmapSwatch
                      colour={values.colour.trim().toLowerCase()}
                    />
                    {input}
                  </div>
                ) : (
                  input
                )
              }}
            </FormField>
          )
        })}
      </DialogBody>
      <DialogFooter>
        <Button
          ref={submitRef}
          type="submit"
          disabled={busy || !available}
          focusableWhenDisabled
          aria-busy={busy}
        >
          {submitLabel}
        </Button>
        <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </DialogForm>
  )
}
