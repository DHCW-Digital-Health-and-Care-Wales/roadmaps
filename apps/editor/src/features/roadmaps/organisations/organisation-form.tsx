import {
  createRef,
  useEffect,
  useId,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"

import { Checkbox } from "@/components/ui/checkbox"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import {
  ORGANISATION_FIELDS,
  ORGANISATION_MAX_LENGTH,
  type OrganisationField,
  type OrganisationInput,
  type OrganisationInputProblems,
  type OrganisationText,
} from "@/domain/roadmap/organisation-changes"

import { BilingualFieldset } from "../shared-lists/bilingual-fieldset"
import { ListEntryForm } from "../shared-lists/list-entry-form"
import { OrganisationPreview } from "./organisation-preview"

export interface OrganisationFormProps {
  /** Whether it adds an organisation, so reinstating a retired one may do instead. */
  action: "add" | "change"
  labelledBy: string
  values: OrganisationInput
  /** What the last attempt found wrong, each shown by its input. */
  problems: OrganisationInputProblems
  /** An input to move focus to: each new request moves it once. */
  focusRequest: { field: OrganisationField } | null
  /** Another organisation shows the same short name, which saving allows. */
  shortNameShared: boolean
  submitLabel: string
  submitRef?: Ref<HTMLButtonElement>
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Saving waits on a read, which Cancel still gives up. */
  reading?: boolean
  /** Why the last attempt failed, above the fields. */
  notice: ReactNode
  onChange: (values: OrganisationInput) => void
  onSubmit: () => void
}

function createInputRefs(): Record<
  OrganisationField,
  RefObject<HTMLInputElement | null>
> {
  return {
    nameEn: createRef(),
    nameCy: createRef(),
    shortNameEn: createRef(),
    shortNameCy: createRef(),
    abbreviationEn: createRef(),
    abbreviationCy: createRef(),
  }
}

/**
 * An organisation's full name, short name and optional abbreviation, each in English and,
 * optionally, Welsh, and whether it is national, in the side panel, with how it will show.
 * Checks nothing itself: the caller checks on submit and passes the problems back.
 */
export function OrganisationForm({
  action,
  values,
  problems,
  focusRequest,
  shortNameShared,
  busy,
  reading = false,
  notice,
  onChange,
  ...form
}: OrganisationFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const [refs] = useState(createInputRefs)

  useEffect(() => {
    if (focusRequest) refs[focusRequest.field].current?.focus()
  }, [focusRequest, refs])

  const errorFor = (text: OrganisationText, language: ContentLanguage) => {
    const problem = problems[ORGANISATION_FIELDS[text][language]]
    if (problem === undefined) return undefined
    switch (problem) {
      case "too-long":
        return t("roadmaps.edit.tooLong", {
          max: ORGANISATION_MAX_LENGTH[text],
        })
      case "invisible-character":
      case "needs-english":
        return t(`roadmaps.families.organisations.errors.${problem}`)
      case "blank":
        return text === "shortName"
          ? t("roadmaps.families.organisations.errors.shortNameBlank")
          : t("roadmaps.families.organisations.errors.nameBlank")
      case "taken":
        return text === "abbreviation"
          ? t("roadmaps.families.organisations.errors.abbreviationTaken")
          : t("roadmaps.families.organisations.errors.nameTaken")
      case "taken-by-retired":
        return text === "abbreviation"
          ? t(
              `roadmaps.families.organisations.errors.abbreviationTakenByRetired.${action}`,
            )
          : t(
              `roadmaps.families.organisations.errors.nameTakenByRetired.${action}`,
            )
    }
  }
  const fieldset = (
    text: OrganisationText,
    legend: string,
    hint?: string | null,
  ) => (
    <BilingualFieldset
      id={`${id}-${text}`}
      legend={legend}
      value={values[text]}
      errors={{ en: errorFor(text, "en"), cy: errorFor(text, "cy") }}
      refs={{
        en: refs[ORGANISATION_FIELDS[text].en],
        cy: refs[ORGANISATION_FIELDS[text].cy],
      }}
      // What is being saved stays what the form shows.
      readOnly={busy || reading}
      hint={hint}
      onChange={(value) => {
        onChange({ ...values, [text]: value })
      }}
    />
  )

  return (
    <ListEntryForm busy={busy} reading={reading} {...form}>
      {notice}
      {fieldset("name", t("roadmaps.families.organisations.columns.name"))}
      {fieldset(
        "shortName",
        t("roadmaps.families.organisations.columns.shortName"),
        shortNameShared
          ? t("roadmaps.families.organisations.form.shortNameShared")
          : null,
      )}
      {fieldset(
        "abbreviation",
        t("roadmaps.families.organisations.form.abbreviation"),
      )}
      <div className="flex flex-col gap-1.5">
        <label className="flex w-fit cursor-pointer items-center gap-2 font-bold">
          <Checkbox
            size="sm"
            checked={values.national}
            readOnly={busy || reading}
            aria-describedby={`${id}-national-hint`}
            onCheckedChange={(national) => {
              onChange({ ...values, national })
            }}
          />
          {t("roadmaps.families.organisations.form.national")}
        </label>
        <p id={`${id}-national-hint`} className="text-muted-foreground">
          {t("roadmaps.families.organisations.form.nationalHint")}
        </p>
      </div>
      <OrganisationPreview
        shortName={values.shortName}
        abbreviation={values.abbreviation}
      />
    </ListEntryForm>
  )
}
