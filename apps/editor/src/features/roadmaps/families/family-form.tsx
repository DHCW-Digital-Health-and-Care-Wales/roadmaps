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
import {
  FAMILY_NAME_MAX_LENGTH,
  type FamilyFormField,
  type FamilyInput,
  type FamilyInputProblems,
} from "@/domain/roadmap/family-changes"
import { useSessionAction } from "@/features/auth/session-action"

import { FormField } from "../components/form-field"
import { RoadmapSwatch } from "../components/roadmap-swatch"
import { BilingualFieldset } from "../shared-lists/bilingual-fieldset"
import { FamiliesUnavailable } from "./families-unavailable"

export interface FamilyFormProps {
  labelledBy: string
  /** Whether it asks for a Welsh name too: API mode only (ADR-013, STY-274). */
  bilingual: boolean
  values: FamilyInput
  /** What the last attempt found wrong, each shown by its control (S6). */
  problems: FamilyInputProblems
  /** A control to move focus to: each new request moves it once. */
  focusRequest: { field: FamilyFormField } | null
  submitLabel: string
  submitRef?: Ref<HTMLButtonElement>
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Saving waits on a read, which Cancel still gives up. */
  reading?: boolean
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  /** Why the last attempt failed, above the fields. */
  notice: ReactNode
  onChange: (values: FamilyInput) => void
  onSubmit: () => void
}

/**
 * A family's name, in English or in both languages, and its colour in the side panel, with
 * a swatch of the colour as typed, each control's problem linked to it, then the save
 * button and Cancel. Checks nothing itself: the caller checks on submit and passes the
 * problems back. Submitted after the session has expired, it asks to reconnect first, then
 * submits (STY-057).
 */
export function FamilyForm({
  labelledBy,
  bilingual,
  values,
  problems,
  focusRequest,
  submitLabel,
  submitRef,
  busy,
  reading = false,
  available,
  notice,
  onChange,
  onSubmit,
}: FamilyFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const nameEnRef = useRef<HTMLInputElement>(null)
  const nameCyRef = useRef<HTMLInputElement>(null)
  const colourRef = useRef<HTMLInputElement>(null)
  // What is being saved stays what the form shows.
  const saving = busy || reading

  useEffect(() => {
    if (focusRequest === null) return
    const refs = { nameEn: nameEnRef, nameCy: nameCyRef, colour: colourRef }
    refs[focusRequest.field].current?.focus()
  }, [focusRequest])

  const save = useSessionAction(onSubmit)
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!saving && available) save(event.nativeEvent.submitter)
  }
  const errorFor = (field: FamilyFormField) => {
    const problem = problems[field]
    if (problem === undefined) return undefined
    return problem === "too-long"
      ? t("roadmaps.edit.tooLong", { max: FAMILY_NAME_MAX_LENGTH })
      : t(`roadmaps.families.form.errors.${problem}`)
  }

  return (
    <DialogForm aria-labelledby={labelledBy} noValidate onSubmit={submit}>
      <DialogBody>
        {!available && <FamiliesUnavailable role="alert" />}
        {notice}
        {bilingual ? (
          <BilingualFieldset
            id={`${id}-name`}
            legend={t("roadmaps.sharedLists.name")}
            value={values.name}
            errors={{ en: errorFor("nameEn"), cy: errorFor("nameCy") }}
            refs={{ en: nameEnRef, cy: nameCyRef }}
            readOnly={saving}
            onChange={(name) => {
              onChange({ ...values, name })
            }}
          />
        ) : (
          <FormField
            id={`${id}-name`}
            label={t("roadmaps.families.form.name")}
            error={errorFor("nameEn")}
          >
            {(control) => (
              <Input
                ref={nameEnRef}
                value={values.name.en}
                autoComplete="off"
                readOnly={saving}
                spellCheck
                {...control}
                onChange={(event) => {
                  onChange({
                    ...values,
                    name: { ...values.name, en: event.target.value },
                  })
                }}
              />
            )}
          </FormField>
        )}
        <FormField
          id={`${id}-colour`}
          label={t("roadmaps.families.form.colour")}
          hint={t("roadmaps.families.form.colourHint")}
          error={errorFor("colour")}
        >
          {(control) => (
            <div className="flex items-stretch gap-2.5">
              <RoadmapSwatch colour={values.colour.trim().toLowerCase()} />
              <Input
                ref={colourRef}
                value={values.colour}
                autoComplete="off"
                readOnly={saving}
                spellCheck={false}
                className="max-w-40"
                {...control}
                onChange={(event) => {
                  onChange({ ...values, colour: event.target.value })
                }}
              />
            </div>
          )}
        </FormField>
      </DialogBody>
      <DialogFooter>
        <Button
          ref={submitRef}
          type="submit"
          disabled={saving || !available}
          focusableWhenDisabled
          aria-busy={saving}
        >
          {submitLabel}
        </Button>
        <DialogClose disabled={busy}>{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </DialogForm>
  )
}
